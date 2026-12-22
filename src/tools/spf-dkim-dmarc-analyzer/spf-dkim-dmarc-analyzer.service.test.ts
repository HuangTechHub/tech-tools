import { describe, expect, it } from 'vitest';
import {
  buildDmarcRecord,
  buildSpfRecord,
  detectRecordType,
  estimateDkimKeyBits,
  isValidDomain,
  lookupDomainEmailAuth,
  normalizeDomain,
  normalizeTxtData,
  parseDkimRecord,
  parseDmarcRecord,
  parseSpfRecord,
  resolveSpfTotalLookups,
} from './spf-dkim-dmarc-analyzer.service';

/**
 * Builds a minimal valid DER-encoded SubjectPublicKeyInfo containing an RSA modulus
 * of the requested bit length (e.g. 512, 1024, 2048) for deterministic testing.
 */
function makeMockRsaSpkiBase64(bits: number): string {
  const encodeLen = (len: number): number[] => {
    if (len < 128) {
      return [len];
    }
    if (len < 256) {
      return [0x81, len];
    }
    return [0x82, (len >> 8) & 0xFF, len & 0xFF];
  };
  const wrap = (tag: number, content: number[]): number[] => [tag, ...encodeLen(content.length), ...content];

  const byteLen = Math.ceil(bits / 8);
  const topBitMask = 1 << ((bits - 1) % 8);
  const modBytes = Array.from({ length: byteLen }, () => 0xAB);
  modBytes[0] = topBitMask;
  // Add leading 0x00 if MSB is set (ASN.1 unsigned positive INTEGER encoding)
  const signedMod = (modBytes[0] & 0x80) !== 0 ? [0x00, ...modBytes] : modBytes;

  const modulusInt = wrap(0x02, signedMod);
  const exponentInt = wrap(0x02, [0x01, 0x00, 0x01]);
  const rsaPubKeySeq = wrap(0x30, [...modulusInt, ...exponentInt]);
  const bitString = wrap(0x03, [0x00, ...rsaPubKeySeq]);
  // rsaEncryption OID 1.2.840.113549.1.1.1 + NULL
  const algId = wrap(0x30, [0x06, 0x09, 0x2A, 0x86, 0x48, 0x86, 0xF7, 0x0D, 0x01, 0x01, 0x01, 0x05, 0x00]);
  const spki = wrap(0x30, [...algId, ...bitString]);

  return btoa(String.fromCharCode(...spki));
}

describe('spf-dkim-dmarc-analyzer', () => {
  describe('domain and TXT helpers', () => {
    it('normalizes and validates domains', () => {
      expect(normalizeDomain('  https://Example.COM/path  ')).toBe('example.com');
      expect(normalizeDomain('example.com.')).toBe('example.com');
      expect(isValidDomain('google.com')).toBe(true);
      expect(isValidDomain('sub.domain.co.uk')).toBe(true);
      expect(isValidDomain('not-a-domain')).toBe(false);
      expect(isValidDomain('')).toBe(false);
    });

    it('unquotes and joins multi-chunk DNS TXT strings', () => {
      expect(normalizeTxtData('"v=spf1 include:_spf.google.com ~all"')).toBe('v=spf1 include:_spf.google.com ~all');
      expect(normalizeTxtData('"v=DKIM1; k=rsa; p=AAAA" "BBBB"')).toBe('v=DKIM1; k=rsa; p=AAAABBBB');
      expect(normalizeTxtData('v=DMARC1; p=reject')).toBe('v=DMARC1; p=reject');
    });
  });

  describe('parseSpfRecord', () => {
    it('parses a valid strict SPF record', () => {
      const res = parseSpfRecord('v=spf1 include:_spf.google.com ip4:192.0.2.0/24 ip6:2001:db8::/32 -all');
      expect(res.valid).toBe(true);
      expect(res.version).toBe('spf1');
      expect(res.allQualifier).toBe('-');
      expect(res.directDnsLookups).toBe(1);
      expect(res.status).toBe('pass');
      expect(res.mechanisms).toHaveLength(4);
    });

    it('flags insecure +all, deprecated ptr, and invalid IPs', () => {
      const res = parseSpfRecord('v=spf1 ptr ip4:999.invalid +all');
      expect(res.valid).toBe(false);
      expect(res.status).toBe('error');
      expect(res.diagnostics.some(d => d.message.includes('+all'))).toBe(true);
      expect(res.diagnostics.some(d => d.message.includes('ptr'))).toBe(true);
      expect(res.diagnostics.some(d => d.message.includes('Invalid IPv4'))).toBe(true);
    });

    it('errors when direct DNS lookups exceed 10', () => {
      const includes = Array.from({ length: 11 }, (_, i) => `include:s${i}.example.com`).join(' ');
      const res = parseSpfRecord(`v=spf1 ${includes} -all`);
      expect(res.directDnsLookups).toBe(11);
      expect(res.valid).toBe(false);
      expect(res.diagnostics.some(d => d.severity === 'error' && d.message.includes('10'))).toBe(true);
    });

    it('rejects records not starting with v=spf1', () => {
      const res = parseSpfRecord('include:_spf.google.com -all');
      expect(res.valid).toBe(false);
      expect(res.version).toBeNull();
    });
  });

  describe('parseDmarcRecord', () => {
    it('parses a strict valid DMARC record', () => {
      const res = parseDmarcRecord('v=DMARC1; p=reject; sp=reject; adkim=s; aspf=s; pct=100; rua=mailto:dmarc@example.com');
      expect(res.valid).toBe(true);
      expect(res.policy).toBe('reject');
      expect(res.subdomainPolicy).toBe('reject');
      expect(res.adkim).toBe('s');
      expect(res.aspf).toBe('s');
      expect(res.percentage).toBe(100);
      expect(res.rua).toEqual(['mailto:dmarc@example.com']);
      expect(res.status).toBe('pass');
    });

    it('warns on p=none and missing rua', () => {
      const res = parseDmarcRecord('v=DMARC1; p=none');
      expect(res.valid).toBe(true);
      expect(res.status).toBe('warning');
      expect(res.diagnostics.some(d => d.message.includes('p=none'))).toBe(true);
      expect(res.diagnostics.some(d => d.message.includes('rua='))).toBe(true);
    });

    it('errors on invalid policy, pct, and non-mailto rua', () => {
      const res = parseDmarcRecord('v=DMARC1; p=drop; pct=150; rua=dmarc@example.com');
      expect(res.valid).toBe(false);
      expect(res.status).toBe('error');
      expect(res.diagnostics.filter(d => d.severity === 'error').length).toBeGreaterThanOrEqual(3);
    });
  });

  describe('parseDkimRecord', () => {
    it('validates 2048-bit RSA DKIM key as pass', () => {
      const key2048 = makeMockRsaSpkiBase64(2048);
      expect(estimateDkimKeyBits(key2048, 'rsa')).toBe(2048);
      const res = parseDkimRecord(`v=DKIM1; k=rsa; p=${key2048}`, 'google', 'example.com');
      expect(res.valid).toBe(true);
      expect(res.keyBits).toBe(2048);
      expect(res.status).toBe('pass');
    });

    it('warns on 1024-bit RSA key and errors on 512-bit RSA key', () => {
      const res1024 = parseDkimRecord(`v=DKIM1; k=rsa; p=${makeMockRsaSpkiBase64(1024)}`);
      expect(res1024.valid).toBe(true);
      expect(res1024.keyBits).toBe(1024);
      expect(res1024.status).toBe('warning');

      const res512 = parseDkimRecord(`v=DKIM1; k=rsa; p=${makeMockRsaSpkiBase64(512)}`);
      expect(res512.valid).toBe(false);
      expect(res512.keyBits).toBe(512);
      expect(res512.status).toBe('error');
    });

    it('validates 256-bit Ed25519 DKIM key', () => {
      const res = parseDkimRecord('v=DKIM1; k=ed25519; p=11qYAYKxCrfVS/7TyWQHOg7hcvPapiMlrwIaaPcHURo=');
      expect(res.valid).toBe(true);
      expect(res.keyType).toBe('ed25519');
      expect(res.keyBits).toBe(256);
      expect(res.status).toBe('pass');
    });

    it('detects revoked key (empty p=) and testing flag (t=y)', () => {
      const res = parseDkimRecord('v=DKIM1; t=y; p=');
      expect(res.valid).toBe(true);
      expect(res.isRevoked).toBe(true);
      expect(res.isTesting).toBe(true);
      expect(res.status).toBe('warning');
    });
  });

  describe('detectRecordType and builders', () => {
    it('auto-detects SPF, DMARC, DKIM, and unknown', () => {
      expect(detectRecordType('v=spf1 ~all')).toBe('spf');
      expect(detectRecordType('v=DMARC1; p=none')).toBe('dmarc');
      expect(detectRecordType('v=DKIM1; k=rsa; p=AAAA')).toBe('dkim');
      expect(detectRecordType('k=rsa; p=AAAA')).toBe('dkim');
      expect(detectRecordType('google-site-verification=abc')).toBe('unknown');
    });

    it('builds valid SPF and DMARC records', () => {
      const spf = buildSpfRecord({
        includes: ['_spf.google.com'],
        ip4: ['192.0.2.1'],
        ip6: [],
        includeA: true,
        includeMx: false,
        allPolicy: '-all',
      });
      expect(spf).toBe('v=spf1 a ip4:192.0.2.1 include:_spf.google.com -all');
      expect(parseSpfRecord(spf).valid).toBe(true);

      const dmarc = buildDmarcRecord({
        policy: 'reject',
        subdomainPolicy: 'quarantine',
        percentage: 100,
        adkim: 's',
        aspf: 'r',
        rua: 'dmarc@example.com',
        ruf: '',
        fo: '1',
        ri: 86400,
      });
      expect(dmarc).toBe('v=DMARC1; p=reject; sp=quarantine; adkim=s; rua=mailto:dmarc@example.com; fo=1');
      expect(parseDmarcRecord(dmarc).valid).toBe(true);
    });
  });

  describe('recursive DNS lookup and full domain report', () => {
    it('resolves nested SPF includes and flags >10 total lookups', async () => {
      const dnsMap: Record<string, string[]> = {
        'a.example.com': ['"v=spf1 include:b.example.com mx a -all"'],
        'b.example.com': ['"v=spf1 mx a include:c.example.com -all"'],
        'c.example.com': ['"v=spf1 a mx include:d.example.com include:e.example.com include:f.example.com -all"'],
        'd.example.com': ['"v=spf1 ip4:192.0.2.1 -all"'],
        'e.example.com': ['"v=spf1 ip4:192.0.2.2 -all"'],
        'f.example.com': ['"v=spf1 ip4:192.0.2.3 -all"'],
      };

      const mockFetch = (async (input: RequestInfo | URL) => {
        const url = new URL(String(input));
        const name = url.searchParams.get('name') ?? '';
        const records = dnsMap[name] ?? [];
        return {
          ok: true,
          status: 200,
          json: async () => ({
            Status: 0,
            Answer: records.map(data => ({ name, type: 16, TTL: 300, data })),
          }),
        } as Response;
      }) as typeof fetch;

      const base = parseSpfRecord('v=spf1 include:a.example.com -all');
      const resolved = await resolveSpfTotalLookups('example.com', base, mockFetch);
      // 1 (root) + 3 (a) + 3 (b) + 5 (c) = 12 lookups
      expect(resolved.totalDnsLookups).toBe(12);
      expect(resolved.status).toBe('error');
    });

    it('produces a full domain email auth report from mocked DoH responses', async () => {
      const dnsMap: Record<string, string[]> = {
        'example.com': ['"v=spf1 include:_spf.example.net -all"'],
        '_spf.example.net': ['"v=spf1 ip4:203.0.113.0/24 -all"'],
        '_dmarc.example.com': ['"v=DMARC1; p=reject; rua=mailto:dmarc@example.com"'],
        's1._domainkey.example.com': ['"v=DKIM1; k=ed25519; p=11qYAYKxCrfVS/7TyWQHOg7hcvPapiMlrwIaaPcHURo="'],
      };

      const mockFetch = (async (input: RequestInfo | URL) => {
        const url = new URL(String(input));
        const name = url.searchParams.get('name') ?? '';
        const records = dnsMap[name] ?? [];
        return {
          ok: true,
          status: 200,
          json: async () => ({
            Status: 0,
            Answer: records.map(data => ({ name, type: 16, TTL: 300, data })),
          }),
        } as Response;
      }) as typeof fetch;

      const report = await lookupDomainEmailAuth('example.com', ['s1', 'missing'], mockFetch);
      expect(report.spf?.status).toBe('pass');
      expect(report.spf?.totalDnsLookups).toBe(1);
      expect(report.dmarc?.status).toBe('pass');
      expect(report.dkimResults.find(r => r.selector === 's1')?.found).toBe(true);
      expect(report.dkimResults.find(r => r.selector === 'missing')?.found).toBe(false);
    });
  });
});
