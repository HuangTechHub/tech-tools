export type DiagnosticSeverity = 'pass' | 'info' | 'warning' | 'error';

export interface DiagnosticItem {
  severity: DiagnosticSeverity
  message: string
}

export interface SpfMechanism {
  raw: string
  qualifier: '+' | '-' | '~' | '?'
  qualifierLabel: string
  mechanism: string
  value: string
  countsTowardLookupLimit: boolean
  description: string
}

export interface SpfAnalysis {
  raw: string
  valid: boolean
  version: string | null
  mechanisms: SpfMechanism[]
  allQualifier: '+' | '-' | '~' | '?' | null
  redirect: string | null
  directDnsLookups: number
  totalDnsLookups: number | null
  includedRecords: Array<{ domain: string; record: string | null; lookups: number; error?: string }>
  diagnostics: DiagnosticItem[]
  status: DiagnosticSeverity
}

export interface DmarcTag {
  tag: string
  value: string
  label: string
  description: string
}

export interface DmarcAnalysis {
  raw: string
  valid: boolean
  version: string | null
  policy: string | null
  subdomainPolicy: string | null
  percentage: number | null
  adkim: 'r' | 's'
  aspf: 'r' | 's'
  rua: string[]
  ruf: string[]
  tags: DmarcTag[]
  diagnostics: DiagnosticItem[]
  status: DiagnosticSeverity
}

export interface DkimTag {
  tag: string
  value: string
  label: string
  description: string
}

export interface DkimAnalysis {
  selector: string
  domain?: string
  raw: string
  valid: boolean
  version: string | null
  keyType: string
  publicKey: string | null
  keyBits: number | null
  isRevoked: boolean
  isTesting: boolean
  tags: DkimTag[]
  diagnostics: DiagnosticItem[]
  status: DiagnosticSeverity
}

export interface DnsJsonAnswer {
  name: string
  type: number
  TTL: number
  data: string
}

export interface DnsJsonResponse {
  Status: number
  Answer?: DnsJsonAnswer[]
  Authority?: DnsJsonAnswer[]
}

export interface DomainEmailAuthReport {
  domain: string
  spfRecords: string[]
  spf: SpfAnalysis | null
  spfDiagnostics: DiagnosticItem[]
  dmarcRecords: string[]
  dmarc: DmarcAnalysis | null
  dmarcDiagnostics: DiagnosticItem[]
  dkimResults: Array<{
    selector: string
    found: boolean
    analysis: DkimAnalysis | null
    error?: string
  }>
}

export const COMMON_DKIM_SELECTORS = [
  'google',
  'selector1',
  'selector2',
  'default',
  'dkim',
  'k1',
  's1',
  's2',
  'mail',
  'mandrill',
  'zendesk1',
  'protonmail',
];

export interface SpfBuilderInput {
  includes: string[]
  ip4: string[]
  ip6: string[]
  includeA: boolean
  includeMx: boolean
  allPolicy: '-all' | '~all' | '?all' | '+all'
}

export interface DmarcBuilderInput {
  policy: 'none' | 'quarantine' | 'reject'
  subdomainPolicy: '' | 'none' | 'quarantine' | 'reject'
  percentage: number
  adkim: 'r' | 's'
  aspf: 'r' | 's'
  rua: string
  ruf: string
  fo: string
  ri: number | null
}

const DOMAIN_REGEX = /^(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,63}$/;
const IPV4_CIDR_REGEX = /^(?:\d{1,3}\.){3}\d{1,3}(?:\/(?:[0-9]|[12]\d|3[0-2]))?$/;
const IPV6_CIDR_REGEX = /^[0-9a-fA-F:]+(?:\/(?:\d|[1-9]\d|1[01]\d|12[0-8]))?$/;

export function normalizeDomain(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
    .replace(/\.$/, '');
}

export function isValidDomain(domain: string): boolean {
  const normalized = normalizeDomain(domain);
  return normalized.length > 0 && normalized.length <= 253 && DOMAIN_REGEX.test(normalized);
}

/**
 * Unquotes and concatenates multi-string DNS TXT record values
 * (e.g. `"v=DKIM1; p=abc" "def"` -> `v=DKIM1; p=abcdef`).
 */
export function normalizeTxtData(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('"')) {
    return trimmed;
  }

  const chunks: string[] = [];
  let i = 0;
  while (i < trimmed.length) {
    while (i < trimmed.length && /\s/.test(trimmed[i])) {
      i++;
    }
    if (i >= trimmed.length) {
      break;
    }
    if (trimmed[i] === '"') {
      i++;
      let chunk = '';
      while (i < trimmed.length && trimmed[i] !== '"') {
        if (trimmed[i] === '\\' && i + 1 < trimmed.length) {
          i++;
          chunk += trimmed[i];
        }
        else {
          chunk += trimmed[i];
        }
        i++;
      }
      if (i < trimmed.length && trimmed[i] === '"') {
        i++;
      }
      chunks.push(chunk);
    }
    else {
      let rest = '';
      while (i < trimmed.length && !/\s/.test(trimmed[i])) {
        rest += trimmed[i];
        i++;
      }
      chunks.push(rest);
    }
  }
  return chunks.join('');
}

function worstStatus(diagnostics: DiagnosticItem[]): DiagnosticSeverity {
  if (diagnostics.some(d => d.severity === 'error')) {
    return 'error';
  }
  if (diagnostics.some(d => d.severity === 'warning')) {
    return 'warning';
  }
  return 'pass';
}

function getQualifierLabel(q: '+' | '-' | '~' | '?'): string {
  switch (q) {
    case '+': return 'Pass';
    case '-': return 'Hard Fail';
    case '~': return 'Soft Fail';
    case '?': return 'Neutral';
  }
}

function describeSpfMechanism(mech: string, value: string, qualifier: '+' | '-' | '~' | '?'): string {
  const qDesc = getQualifierLabel(qualifier);
  switch (mech) {
    case 'include':
      return `Includes SPF policy of ${value || '(missing domain)'} (${qDesc} on match)`;
    case 'ip4':
      return `Authorizes IPv4 address/range ${value || '(missing IP)'} (${qDesc})`;
    case 'ip6':
      return `Authorizes IPv6 address/range ${value || '(missing IP)'} (${qDesc})`;
    case 'a':
      return value ? `Matches A/AAAA records of ${value} (${qDesc})` : `Matches domain's own A/AAAA records (${qDesc})`;
    case 'mx':
      return value ? `Matches MX hosts of ${value} (${qDesc})` : `Matches domain's own MX hosts (${qDesc})`;
    case 'ptr':
      return `Reverse-DNS PTR check${value ? ` for ${value}` : ''} (deprecated by RFC 7208)`;
    case 'exists':
      return `Matches if A record exists for ${value || '(missing macro/domain)'}`;
    case 'all':
      return `Default catch-all policy: ${qDesc}`;
    case 'redirect':
      return `Redirects entire SPF evaluation to ${value || '(missing domain)'}`;
    case 'exp':
      return `Custom failure explanation TXT record at ${value || '(missing domain)'}`;
    default:
      return `Unrecognized SPF term (${mech})`;
  }
}

export function parseSpfRecord(rawInput: string): SpfAnalysis {
  const raw = normalizeTxtData(rawInput);
  const diagnostics: DiagnosticItem[] = [];
  const mechanisms: SpfMechanism[] = [];
  const tokens = raw.split(/\s+/).filter(Boolean);

  if (tokens.length === 0) {
    diagnostics.push({ severity: 'error', message: 'SPF record is empty.' });
    return {
      raw,
      valid: false,
      version: null,
      mechanisms: [],
      allQualifier: null,
      redirect: null,
      directDnsLookups: 0,
      totalDnsLookups: null,
      includedRecords: [],
      diagnostics,
      status: 'error',
    };
  }

  let version: string | null = null;
  if (tokens[0].toLowerCase() === 'v=spf1') {
    version = 'spf1';
  }
  else {
    diagnostics.push({ severity: 'error', message: 'SPF record must start with "v=spf1".' });
  }

  let allQualifier: '+' | '-' | '~' | '?' | null = null;
  let allCount = 0;
  let redirect: string | null = null;
  let directDnsLookups = 0;
  const lookupMechanisms = new Set(['include', 'a', 'mx', 'ptr', 'exists', 'redirect']);

  for (let i = version ? 1 : 0; i < tokens.length; i++) {
    const token = tokens[i];

    // Check modifiers (redirect=, exp=)
    const modMatch = token.match(/^([a-zA-Z][a-zA-Z0-9._-]*)=(.*)$/);
    if (modMatch) {
      const modName = modMatch[1].toLowerCase();
      const modVal = modMatch[2];
      const counts = modName === 'redirect';
      if (counts) {
        directDnsLookups++;
        if (redirect) {
          diagnostics.push({ severity: 'error', message: 'Multiple "redirect=" modifiers found (RFC 7208 allows at most one).' });
        }
        redirect = modVal;
        if (!modVal) {
          diagnostics.push({ severity: 'error', message: '"redirect=" modifier is missing a target domain.' });
        }
      }
      else if (modName !== 'exp') {
        diagnostics.push({ severity: 'warning', message: `Unknown SPF modifier "${modName}=${modVal}".` });
      }
      mechanisms.push({
        raw: token,
        qualifier: '+',
        qualifierLabel: 'Modifier',
        mechanism: modName,
        value: modVal,
        countsTowardLookupLimit: counts,
        description: describeSpfMechanism(modName, modVal, '+'),
      });
      continue;
    }

    // Parse qualifier + mechanism
    let qualifier: '+' | '-' | '~' | '?' = '+';
    let body = token;
    if (/^[+\-~?]/.test(token)) {
      qualifier = token[0] as '+' | '-' | '~' | '?';
      body = token.slice(1);
    }

    const mechMatch = body.match(/^([a-zA-Z0-9]+)(?:[:/](.*))?$/);
    if (!mechMatch) {
      diagnostics.push({ severity: 'error', message: `Invalid SPF token: "${token}".` });
      continue;
    }

    const mechanism = mechMatch[1].toLowerCase();
    const hasColon = body.includes(':');
    const value = hasColon ? body.slice(body.indexOf(':') + 1) : (body.includes('/') ? body.slice(body.indexOf('/')) : '');
    const counts = lookupMechanisms.has(mechanism);
    if (counts) {
      directDnsLookups++;
    }

    const knownMechanisms = new Set(['all', 'include', 'a', 'mx', 'ptr', 'ip4', 'ip6', 'exists']);
    if (!knownMechanisms.has(mechanism)) {
      diagnostics.push({ severity: 'error', message: `Unknown SPF mechanism "${mechanism}" in "${token}".` });
    }
    if (mechanism === 'include' && !value) {
      diagnostics.push({ severity: 'error', message: `"${token}" requires a domain after "include:".` });
    }
    if (mechanism === 'ip4' && (!value || !IPV4_CIDR_REGEX.test(value))) {
      diagnostics.push({ severity: 'error', message: `Invalid IPv4 address or CIDR in "${token}".` });
    }
    if (mechanism === 'ip6' && (!value || !IPV6_CIDR_REGEX.test(value) || !value.includes(':'))) {
      diagnostics.push({ severity: 'error', message: `Invalid IPv6 address or CIDR in "${token}".` });
    }
    if (mechanism === 'ptr') {
      diagnostics.push({ severity: 'warning', message: 'The "ptr" mechanism is deprecated by RFC 7208 and slow/unreliable.' });
    }
    if (mechanism === 'all') {
      allCount++;
      allQualifier = qualifier;
      if (i !== tokens.length - 1) {
        diagnostics.push({ severity: 'warning', message: `Mechanisms after "${token}" are ignored because "all" matches everything.` });
      }
    }

    mechanisms.push({
      raw: token,
      qualifier,
      qualifierLabel: getQualifierLabel(qualifier),
      mechanism,
      value,
      countsTowardLookupLimit: counts,
      description: describeSpfMechanism(mechanism, value, qualifier),
    });
  }

  if (allCount > 1) {
    diagnostics.push({ severity: 'error', message: 'Multiple "all" mechanisms found in SPF record.' });
  }
  if (allQualifier === '+') {
    diagnostics.push({ severity: 'error', message: '"+all" allows ANY server on the internet to send email as this domain.' });
  }
  else if (allQualifier === '?') {
    diagnostics.push({ severity: 'warning', message: '"?all" (neutral) provides no protection against spoofing. Prefer "~all" or "-all".' });
  }
  else if (allQualifier === '~') {
    diagnostics.push({ severity: 'info', message: '"~all" (soft fail) marks unauthorized mail as suspicious. Consider "-all" once all senders are verified.' });
  }
  else if (allQualifier === '-') {
    diagnostics.push({ severity: 'pass', message: '"-all" (hard fail) strictly rejects unauthorized senders.' });
  }
  else if (!redirect) {
    diagnostics.push({ severity: 'warning', message: 'No "all" mechanism or "redirect=" modifier found; defaults to neutral (?all).' });
  }

  if (redirect && allCount > 0) {
    diagnostics.push({ severity: 'warning', message: '"redirect=" is ignored when an "all" mechanism is present.' });
  }

  if (directDnsLookups > 10) {
    diagnostics.push({
      severity: 'error',
      message: `SPF record already requires ${directDnsLookups} direct DNS lookups, exceeding the RFC 7208 limit of 10 (causes PermError).`,
    });
  }
  else if (directDnsLookups >= 8) {
    diagnostics.push({
      severity: 'warning',
      message: `SPF record uses ${directDnsLookups}/10 direct DNS lookups — close to the RFC 7208 limit of 10 (includes may push it over).`,
    });
  }

  const hasError = diagnostics.some(d => d.severity === 'error');
  if (!hasError && diagnostics.length === 0) {
    diagnostics.push({ severity: 'pass', message: 'SPF syntax is valid.' });
  }

  return {
    raw,
    valid: !hasError,
    version,
    mechanisms,
    allQualifier,
    redirect,
    directDnsLookups,
    totalDnsLookups: null,
    includedRecords: [],
    diagnostics,
    status: worstStatus(diagnostics),
  };
}

const DMARC_TAG_META: Record<string, { label: string; describe: (val: string) => string }> = {
  v: { label: 'Version', describe: v => (v === 'DMARC1' ? 'DMARC version 1 (required)' : `Invalid version "${v}" (must be DMARC1)`) },
  p: {
    label: 'Domain Policy',
    describe: (v) => {
      if (v === 'reject') {
        return 'Reject emails failing DMARC checks (strongest protection)';
      }
      if (v === 'quarantine') {
        return 'Mark emails failing DMARC checks as spam/quarantine';
      }
      if (v === 'none') {
        return 'Monitor only — take no action on failing emails';
      }
      return `Invalid policy "${v}" (must be none, quarantine, or reject)`;
    },
  },
  sp: {
    label: 'Subdomain Policy',
    describe: v => `Policy applied to subdomains: ${v}`,
  },
  pct: {
    label: 'Percentage',
    describe: v => `Apply DMARC policy to ${v}% of failing messages`,
  },
  adkim: {
    label: 'DKIM Alignment',
    describe: v => (v === 's' ? 'Strict: exact domain match required' : v === 'r' ? 'Relaxed: organizational domain match allowed (default)' : `Invalid value "${v}"`),
  },
  aspf: {
    label: 'SPF Alignment',
    describe: v => (v === 's' ? 'Strict: exact domain match required' : v === 'r' ? 'Relaxed: organizational domain match allowed (default)' : `Invalid value "${v}"`),
  },
  rua: {
    label: 'Aggregate Reports (RUA)',
    describe: v => `Send daily XML aggregate reports to ${v}`,
  },
  ruf: {
    label: 'Forensic Reports (RUF)',
    describe: v => `Send failure/forensic reports to ${v}`,
  },
  fo: {
    label: 'Failure Reporting Options',
    describe: (v) => {
      const map: Record<string, string> = {
        0: 'Generate report if all mechanisms fail (default)',
        1: 'Generate report if either SPF or DKIM fails',
        d: 'Generate report if DKIM fails',
        s: 'Generate report if SPF fails',
      };
      return v.split(':').map(part => map[part] || `Unknown option "${part}"`).join('; ');
    },
  },
  rf: { label: 'Report Format', describe: v => `Failure report format: ${v}` },
  ri: { label: 'Reporting Interval', describe: v => `Aggregate report interval: ${v} seconds (${Math.round(Number(v) / 3600)}h)` },
};

export function parseDmarcRecord(rawInput: string): DmarcAnalysis {
  const raw = normalizeTxtData(rawInput);
  const diagnostics: DiagnosticItem[] = [];
  const tags: DmarcTag[] = [];

  if (!raw) {
    diagnostics.push({ severity: 'error', message: 'DMARC record is empty.' });
    return {
      raw,
      valid: false,
      version: null,
      policy: null,
      subdomainPolicy: null,
      percentage: null,
      adkim: 'r',
      aspf: 'r',
      rua: [],
      ruf: [],
      tags: [],
      diagnostics,
      status: 'error',
    };
  }

  const parts = raw.split(';').map(p => p.trim()).filter(Boolean);
  const tagMap = new Map<string, string>();

  parts.forEach((part, index) => {
    const eqIndex = part.indexOf('=');
    if (eqIndex <= 0) {
      diagnostics.push({ severity: 'error', message: `Malformed DMARC tag "${part}" (expected tag=value).` });
      return;
    }
    const tag = part.slice(0, eqIndex).trim().toLowerCase();
    const value = part.slice(eqIndex + 1).trim();

    if (index === 0 && tag !== 'v') {
      diagnostics.push({ severity: 'error', message: 'DMARC record must begin with "v=DMARC1".' });
    }
    if (tagMap.has(tag)) {
      diagnostics.push({ severity: 'warning', message: `Duplicate DMARC tag "${tag}" found.` });
    }
    tagMap.set(tag, value);

    const meta = DMARC_TAG_META[tag];
    if (!meta) {
      diagnostics.push({ severity: 'warning', message: `Unknown DMARC tag "${tag}=${value}".` });
    }
    tags.push({
      tag,
      value,
      label: meta?.label ?? `Tag "${tag}"`,
      description: meta ? meta.describe(value) : `Custom or unrecognized tag (${value})`,
    });
  });

  const version = tagMap.get('v') ?? null;
  if (version !== 'DMARC1') {
    diagnostics.push({ severity: 'error', message: `Invalid or missing version tag: expected "v=DMARC1", got "${version ?? '(missing)'}".` });
  }

  const policy = tagMap.get('p')?.toLowerCase() ?? null;
  if (!policy) {
    diagnostics.push({ severity: 'error', message: 'Missing required policy tag "p=" (none, quarantine, or reject).' });
  }
  else if (!['none', 'quarantine', 'reject'].includes(policy)) {
    diagnostics.push({ severity: 'error', message: `Invalid policy "p=${policy}". Must be "none", "quarantine", or "reject".` });
  }
  else if (policy === 'none') {
    diagnostics.push({ severity: 'warning', message: 'Policy is set to "p=none" (monitoring only). Upgrade to "quarantine" or "reject" to prevent spoofing.' });
  }
  else if (policy === 'quarantine') {
    diagnostics.push({ severity: 'pass', message: 'Policy "p=quarantine" enforces spam filtering on unauthorized mail.' });
  }
  else if (policy === 'reject') {
    diagnostics.push({ severity: 'pass', message: 'Policy "p=reject" provides maximum anti-spoofing enforcement.' });
  }

  const subdomainPolicy = tagMap.get('sp')?.toLowerCase() ?? null;
  if (subdomainPolicy && !['none', 'quarantine', 'reject'].includes(subdomainPolicy)) {
    diagnostics.push({ severity: 'error', message: `Invalid subdomain policy "sp=${subdomainPolicy}".` });
  }
  else if (subdomainPolicy === 'none' && (policy === 'quarantine' || policy === 'reject')) {
    diagnostics.push({ severity: 'warning', message: 'Subdomain policy "sp=none" weakens protection on subdomains.' });
  }

  let percentage: number | null = 100;
  if (tagMap.has('pct')) {
    const pctVal = Number(tagMap.get('pct'));
    if (!Number.isInteger(pctVal) || pctVal < 0 || pctVal > 100) {
      diagnostics.push({ severity: 'error', message: `Invalid percentage "pct=${tagMap.get('pct')}" (must be integer 0-100).` });
      percentage = null;
    }
    else {
      percentage = pctVal;
      if (pctVal < 100 && policy && policy !== 'none') {
        diagnostics.push({ severity: 'warning', message: `Policy only applies to ${pctVal}% of failing messages (pct=${pctVal}).` });
      }
    }
  }

  const rawAdkim = tagMap.get('adkim')?.toLowerCase();
  if (rawAdkim && rawAdkim !== 'r' && rawAdkim !== 's') {
    diagnostics.push({ severity: 'error', message: `Invalid DKIM alignment "adkim=${rawAdkim}" (must be "r" or "s").` });
  }
  const adkim: 'r' | 's' = rawAdkim === 's' ? 's' : 'r';

  const rawAspf = tagMap.get('aspf')?.toLowerCase();
  if (rawAspf && rawAspf !== 'r' && rawAspf !== 's') {
    diagnostics.push({ severity: 'error', message: `Invalid SPF alignment "aspf=${rawAspf}" (must be "r" or "s").` });
  }
  const aspf: 'r' | 's' = rawAspf === 's' ? 's' : 'r';

  const parseUriList = (val?: string) => (val ? val.split(',').map(u => u.trim()).filter(Boolean) : []);
  const rua = parseUriList(tagMap.get('rua'));
  const ruf = parseUriList(tagMap.get('ruf'));

  if (rua.length === 0) {
    diagnostics.push({ severity: 'warning', message: 'No aggregate reporting URI ("rua=") configured — you will not receive DMARC visibility reports.' });
  }
  else {
    for (const uri of rua) {
      if (!uri.toLowerCase().startsWith('mailto:')) {
        diagnostics.push({ severity: 'error', message: `RUA URI "${uri}" must start with "mailto:".` });
      }
    }
  }

  for (const uri of ruf) {
    if (!uri.toLowerCase().startsWith('mailto:')) {
      diagnostics.push({ severity: 'error', message: `RUF URI "${uri}" must start with "mailto:".` });
    }
  }

  const hasError = diagnostics.some(d => d.severity === 'error');
  return {
    raw,
    valid: !hasError,
    version,
    policy,
    subdomainPolicy,
    percentage,
    adkim,
    aspf,
    rua,
    ruf,
    tags,
    diagnostics,
    status: worstStatus(diagnostics),
  };
}

function decodeBase64ToBytes(b64: string): Uint8Array | null {
  const cleaned = b64.replace(/\s+/g, '');
  if (!cleaned || !/^[A-Za-z0-9+/]+={0,2}$/.test(cleaned)) {
    return null;
  }
  try {
    const binary = atob(cleaned);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }
  catch {
    return null;
  }
}

function readAsn1Length(bytes: Uint8Array, offset: number): { length: number; nextOffset: number } | null {
  if (offset >= bytes.length) {
    return null;
  }
  const first = bytes[offset];
  if ((first & 0x80) === 0) {
    return { length: first, nextOffset: offset + 1 };
  }
  const numBytes = first & 0x7F;
  if (numBytes === 0 || numBytes > 4 || offset + 1 + numBytes > bytes.length) {
    return null;
  }
  let length = 0;
  for (let i = 0; i < numBytes; i++) {
    length = (length << 8) | bytes[offset + 1 + i];
  }
  return { length, nextOffset: offset + 1 + numBytes };
}

/**
 * Extracts exact RSA modulus bit length from a DER-encoded SubjectPublicKeyInfo (SPKI)
 * or raw PKCS#1 RSAPublicKey, or 256 for Ed25519 keys.
 */
export function estimateDkimKeyBits(publicKeyBase64: string, keyType: string): number | null {
  const bytes = decodeBase64ToBytes(publicKeyBase64);
  if (!bytes || bytes.length === 0) {
    return null;
  }

  if (keyType.toLowerCase() === 'ed25519') {
    return bytes.length === 32 ? 256 : bytes.length * 8;
  }

  // Try parsing ASN.1 DER SubjectPublicKeyInfo:
  // SEQUENCE { SEQUENCE { AlgorithmIdentifier }, BIT STRING { 0x00, SEQUENCE { INTEGER modulus, INTEGER exponent } } }
  try {
    if (bytes[0] !== 0x30) {
      return null;
    }
    const outer = readAsn1Length(bytes, 1);
    if (!outer) {
      return null;
    }
    let cursor = outer.nextOffset;

    // Check if first element is AlgorithmIdentifier SEQUENCE (SPKI) or INTEGER (raw PKCS#1)
    if (bytes[cursor] === 0x30) {
      const algLen = readAsn1Length(bytes, cursor + 1);
      if (!algLen) {
        return null;
      }
      cursor = algLen.nextOffset + algLen.length;
      if (bytes[cursor] !== 0x03) {
        return null;
      }
      const bitStrLen = readAsn1Length(bytes, cursor + 1);
      if (!bitStrLen) {
        return null;
      }
      // Skip unused-bits byte (0x00)
      cursor = bitStrLen.nextOffset + 1;
      if (bytes[cursor] !== 0x30) {
        return null;
      }
      const rsaSeqLen = readAsn1Length(bytes, cursor + 1);
      if (!rsaSeqLen) {
        return null;
      }
      cursor = rsaSeqLen.nextOffset;
    }

    // Expect INTEGER (0x02) for RSA modulus
    if (bytes[cursor] !== 0x02) {
      return null;
    }
    const modLen = readAsn1Length(bytes, cursor + 1);
    if (!modLen || modLen.nextOffset + modLen.length > bytes.length) {
      return null;
    }

    let start = modLen.nextOffset;
    let len = modLen.length;
    while (len > 0 && bytes[start] === 0x00) {
      start++;
      len--;
    }
    if (len === 0) {
      return null;
    }
    const firstByte = bytes[start];
    const leadingBits = Math.floor(Math.log2(firstByte)) + 1;
    return (len - 1) * 8 + leadingBits;
  }
  catch {
    return null;
  }
}

const DKIM_TAG_META: Record<string, { label: string; describe: (val: string) => string }> = {
  v: { label: 'Version', describe: v => (v === 'DKIM1' ? 'DKIM version 1' : `Unexpected version "${v}"`) },
  k: { label: 'Key Type', describe: v => `Cryptographic algorithm: ${v.toUpperCase()}` },
  p: { label: 'Public Key', describe: v => (v ? `Base64-encoded public key (${v.length} chars)` : 'Empty — key has been revoked') },
  h: { label: 'Acceptable Hash Algorithms', describe: v => `Allowed hash algorithms: ${v}` },
  s: { label: 'Service Type', describe: v => (v === '*' ? 'All service types (default)' : `Restricted to service: ${v}`) },
  t: {
    label: 'Flags',
    describe: (v) => {
      const flags = v.split(':').map((flag) => {
        if (flag === 'y') {
          return 'Testing mode (y) — receivers should not treat failures strictly';
        }
        if (flag === 's') {
          return 'Strict domain alignment (s) — i= must match d= exactly';
        }
        return `Unknown flag "${flag}"`;
      });
      return flags.join('; ');
    },
  },
  n: { label: 'Notes', describe: v => v || '(empty)' },
  g: { label: 'Granularity (deprecated)', describe: v => `Key granularity: ${v} (deprecated in RFC 6376)` },
};

export function parseDkimRecord(rawInput: string, selector = 'default', domain?: string): DkimAnalysis {
  const raw = normalizeTxtData(rawInput);
  const diagnostics: DiagnosticItem[] = [];
  const tags: DkimTag[] = [];

  if (!raw) {
    diagnostics.push({ severity: 'error', message: 'DKIM record is empty.' });
    return {
      selector,
      domain,
      raw,
      valid: false,
      version: null,
      keyType: 'rsa',
      publicKey: null,
      keyBits: null,
      isRevoked: false,
      isTesting: false,
      tags: [],
      diagnostics,
      status: 'error',
    };
  }

  const parts = raw.split(';').map(p => p.trim()).filter(Boolean);
  const tagMap = new Map<string, string>();

  for (const part of parts) {
    const eqIndex = part.indexOf('=');
    if (eqIndex <= 0) {
      diagnostics.push({ severity: 'error', message: `Malformed DKIM tag "${part}" (expected tag=value).` });
      continue;
    }
    const tag = part.slice(0, eqIndex).trim().toLowerCase();
    const value = part.slice(eqIndex + 1).trim();
    if (tagMap.has(tag)) {
      diagnostics.push({ severity: 'warning', message: `Duplicate DKIM tag "${tag}" found.` });
    }
    tagMap.set(tag, value);

    const meta = DKIM_TAG_META[tag];
    tags.push({
      tag,
      value,
      label: meta?.label ?? `Tag "${tag}"`,
      description: meta ? meta.describe(value) : `Unrecognized DKIM tag (${value})`,
    });
  }

  const version = tagMap.get('v') ?? null;
  if (version && version !== 'DKIM1') {
    diagnostics.push({ severity: 'error', message: `Invalid DKIM version "v=${version}" (must be "DKIM1").` });
  }

  const keyType = (tagMap.get('k') ?? 'rsa').toLowerCase();
  if (!['rsa', 'ed25519'].includes(keyType)) {
    diagnostics.push({ severity: 'warning', message: `Uncommon DKIM key type "k=${keyType}".` });
  }

  const hasP = tagMap.has('p');
  const publicKey = hasP ? (tagMap.get('p') ?? '') : null;
  const isRevoked = hasP && publicKey === '';
  let keyBits: number | null = null;

  if (!hasP) {
    diagnostics.push({ severity: 'error', message: 'Missing required public key tag "p=".' });
  }
  else if (isRevoked) {
    diagnostics.push({ severity: 'warning', message: 'Public key ("p=") is empty — this DKIM selector has been explicitly revoked.' });
  }
  else if (publicKey) {
    const bytes = decodeBase64ToBytes(publicKey);
    if (!bytes) {
      diagnostics.push({ severity: 'error', message: 'Public key ("p=") is not valid Base64.' });
    }
    else {
      keyBits = estimateDkimKeyBits(publicKey, keyType);
      if (keyType === 'rsa' && keyBits !== null) {
        if (keyBits < 1024) {
          diagnostics.push({ severity: 'error', message: `RSA key length (${keyBits}-bit) is insecure and rejected by modern receivers (minimum 1024-bit, recommended 2048-bit).` });
        }
        else if (keyBits < 2048) {
          diagnostics.push({ severity: 'warning', message: `RSA key length is ${keyBits}-bit. Upgrading to a 2048-bit key is recommended.` });
        }
        else {
          diagnostics.push({ severity: 'pass', message: `Strong ${keyBits}-bit RSA public key detected.` });
        }
      }
      else if (keyType === 'ed25519') {
        if (bytes.length === 32) {
          diagnostics.push({ severity: 'pass', message: 'Valid 256-bit Ed25519 public key detected.' });
        }
        else {
          diagnostics.push({ severity: 'error', message: `Invalid Ed25519 public key length (${bytes.length} bytes, expected 32 bytes).` });
        }
      }
    }
  }

  const flags = (tagMap.get('t') ?? '').split(':').filter(Boolean);
  const isTesting = flags.includes('y');
  if (isTesting) {
    diagnostics.push({ severity: 'warning', message: 'Testing mode flag ("t=y") is enabled — receivers may ignore DKIM validation failures.' });
  }

  if (tagMap.has('g')) {
    diagnostics.push({ severity: 'info', message: 'The "g=" granularity tag is deprecated in RFC 6376.' });
  }

  const hasError = diagnostics.some(d => d.severity === 'error');
  return {
    selector,
    domain,
    raw,
    valid: !hasError,
    version,
    keyType,
    publicKey,
    keyBits,
    isRevoked,
    isTesting,
    tags,
    diagnostics,
    status: worstStatus(diagnostics),
  };
}

export function detectRecordType(rawInput: string): 'spf' | 'dmarc' | 'dkim' | 'unknown' {
  const cleaned = normalizeTxtData(rawInput).trim().toLowerCase();
  if (cleaned.startsWith('v=spf1')) {
    return 'spf';
  }
  if (cleaned.startsWith('v=dmarc1')) {
    return 'dmarc';
  }
  if (cleaned.startsWith('v=dkim1') || /(?:^|;\s*)p=[a-z0-9+/=]*($|;)/i.test(cleaned)) {
    return 'dkim';
  }
  return 'unknown';
}

export function buildSpfRecord(input: SpfBuilderInput): string {
  const parts: string[] = ['v=spf1'];
  if (input.includeA) {
    parts.push('a');
  }
  if (input.includeMx) {
    parts.push('mx');
  }
  for (const ip of input.ip4.map(s => s.trim()).filter(Boolean)) {
    parts.push(`ip4:${ip}`);
  }
  for (const ip of input.ip6.map(s => s.trim()).filter(Boolean)) {
    parts.push(`ip6:${ip}`);
  }
  for (const inc of input.includes.map(s => normalizeDomain(s)).filter(Boolean)) {
    parts.push(`include:${inc}`);
  }
  parts.push(input.allPolicy);
  return parts.join(' ');
}

export function buildDmarcRecord(input: DmarcBuilderInput): string {
  const parts: string[] = ['v=DMARC1', `p=${input.policy}`];
  if (input.subdomainPolicy) {
    parts.push(`sp=${input.subdomainPolicy}`);
  }
  if (input.percentage >= 0 && input.percentage < 100) {
    parts.push(`pct=${input.percentage}`);
  }
  if (input.adkim === 's') {
    parts.push('adkim=s');
  }
  if (input.aspf === 's') {
    parts.push('aspf=s');
  }

  const formatMailtoList = (raw: string) =>
    raw
      .split(',')
      .map(s => s.trim())
      .filter(Boolean)
      .map(s => (s.toLowerCase().startsWith('mailto:') ? s : `mailto:${s}`))
      .join(',');

  const rua = formatMailtoList(input.rua);
  if (rua) {
    parts.push(`rua=${rua}`);
  }
  const ruf = formatMailtoList(input.ruf);
  if (ruf) {
    parts.push(`ruf=${ruf}`);
  }
  if (input.fo && input.fo !== '0') {
    parts.push(`fo=${input.fo}`);
  }
  if (input.ri && input.ri !== 86400) {
    parts.push(`ri=${input.ri}`);
  }
  return parts.join('; ');
}

export async function queryTxtRecords(
  name: string,
  fetchFn: typeof fetch = fetch,
): Promise<string[]> {
  const url = `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=TXT`;
  const res = await fetchFn(url, {
    headers: { accept: 'application/dns-json' },
  });
  if (!res.ok) {
    throw new Error(`DNS query failed with status ${res.status}`);
  }
  const data = (await res.json()) as DnsJsonResponse;
  if (!data.Answer) {
    return [];
  }
  // Type 16 = TXT
  return data.Answer
    .filter(ans => ans.type === 16)
    .map(ans => normalizeTxtData(ans.data));
}

export async function resolveSpfTotalLookups(
  domain: string,
  initialAnalysis: SpfAnalysis,
  fetchFn: typeof fetch = fetch,
  maxDepth = 5,
): Promise<SpfAnalysis> {
  const visited = new Set<string>([normalizeDomain(domain)]);
  const includedRecords: SpfAnalysis['includedRecords'] = [];
  let totalLookups = initialAnalysis.directDnsLookups;

  async function walk(analysis: SpfAnalysis, depth: number) {
    if (depth >= maxDepth) {
      return;
    }
    const targets: string[] = [];
    for (const mech of analysis.mechanisms) {
      if ((mech.mechanism === 'include' || mech.mechanism === 'redirect') && mech.value) {
        targets.push(normalizeDomain(mech.value));
      }
    }

    await Promise.all(targets.map(async (target) => {
      if (!target || visited.has(target)) {
        return;
      }
      visited.add(target);
      try {
        const txts = await queryTxtRecords(target, fetchFn);
        const spfTxt = txts.find(t => t.toLowerCase().startsWith('v=spf1'));
        if (!spfTxt) {
          includedRecords.push({ domain: target, record: null, lookups: 0, error: 'No SPF record found' });
          return;
        }
        const child = parseSpfRecord(spfTxt);
        totalLookups += child.directDnsLookups;
        includedRecords.push({ domain: target, record: spfTxt, lookups: child.directDnsLookups });
        await walk(child, depth + 1);
      }
      catch (e: any) {
        includedRecords.push({ domain: target, record: null, lookups: 0, error: e?.message ?? 'Lookup failed' });
      }
    }));
  }

  await walk(initialAnalysis, 0);

  const diagnostics = [...initialAnalysis.diagnostics];
  if (totalLookups > 10 && initialAnalysis.directDnsLookups <= 10) {
    diagnostics.push({
      severity: 'error',
      message: `Total recursive DNS lookups (${totalLookups}) exceed the RFC 7208 limit of 10 (causes PermError).`,
    });
  }
  else if (totalLookups >= 8 && totalLookups <= 10 && initialAnalysis.directDnsLookups < 8) {
    diagnostics.push({
      severity: 'warning',
      message: `Total recursive DNS lookups (${totalLookups}/10) are close to the RFC 7208 limit of 10.`,
    });
  }
  else if (totalLookups <= 10 && includedRecords.length > 0) {
    diagnostics.push({
      severity: 'pass',
      message: `Total recursive DNS lookups: ${totalLookups}/10 (within RFC 7208 limit).`,
    });
  }

  return {
    ...initialAnalysis,
    totalDnsLookups: totalLookups,
    includedRecords,
    diagnostics,
    status: worstStatus(diagnostics),
  };
}

export async function lookupDomainEmailAuth(
  rawDomain: string,
  selectors: string[],
  fetchFn: typeof fetch = fetch,
): Promise<DomainEmailAuthReport> {
  const domain = normalizeDomain(rawDomain);
  const cleanSelectors = selectors.map(s => s.trim()).filter(Boolean);

  const [rootTxts, dmarcTxts, dkimResults] = await Promise.all([
    queryTxtRecords(domain, fetchFn),
    queryTxtRecords(`_dmarc.${domain}`, fetchFn),
    Promise.all(cleanSelectors.map(async (selector) => {
      try {
        const txts = await queryTxtRecords(`${selector}._domainkey.${domain}`, fetchFn);
        const dkimTxt = txts.find(t => detectRecordType(t) === 'dkim') ?? txts[0];
        if (!dkimTxt) {
          return { selector, found: false, analysis: null };
        }
        return {
          selector,
          found: true,
          analysis: parseDkimRecord(dkimTxt, selector, domain),
        };
      }
      catch (e: any) {
        return { selector, found: false, analysis: null, error: e?.message ?? 'Lookup failed' };
      }
    })),
  ]);

  const spfRecords = rootTxts.filter(t => t.toLowerCase().startsWith('v=spf1'));
  const spfDiagnostics: DiagnosticItem[] = [];
  let spf: SpfAnalysis | null = null;

  if (spfRecords.length === 0) {
    spfDiagnostics.push({ severity: 'error', message: `No SPF record found at "${domain}".` });
  }
  else {
    if (spfRecords.length > 1) {
      spfDiagnostics.push({
        severity: 'error',
        message: `Found ${spfRecords.length} SPF records at "${domain}". RFC 7208 strictly allows only one SPF record (multiple records cause PermError).`,
      });
    }
    const baseSpf = parseSpfRecord(spfRecords[0]);
    spf = await resolveSpfTotalLookups(domain, baseSpf, fetchFn);
  }

  const dmarcRecords = dmarcTxts.filter(t => t.toLowerCase().startsWith('v=dmarc1'));
  const dmarcDiagnostics: DiagnosticItem[] = [];
  let dmarc: DmarcAnalysis | null = null;

  if (dmarcRecords.length === 0) {
    dmarcDiagnostics.push({ severity: 'error', message: `No DMARC record found at "_dmarc.${domain}".` });
  }
  else {
    if (dmarcRecords.length > 1) {
      dmarcDiagnostics.push({
        severity: 'error',
        message: `Found ${dmarcRecords.length} DMARC records at "_dmarc.${domain}". RFC 7489 allows only one DMARC record.`,
      });
    }
    dmarc = parseDmarcRecord(dmarcRecords[0]);
  }

  return {
    domain,
    spfRecords,
    spf,
    spfDiagnostics,
    dmarcRecords,
    dmarc,
    dmarcDiagnostics,
    dkimResults,
  };
}
