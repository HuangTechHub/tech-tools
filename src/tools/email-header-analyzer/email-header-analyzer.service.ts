export interface ParsedHeader {
  name: string
  value: string
}

export interface EmailHop {
  hop: number
  from: string
  by: string
  withProtocol: string
  ip: string | null
  timestampRaw: string | null
  timestampMs: number | null
  delayMs: number | null
  raw: string
}

export type AuthVerdict = 'pass' | 'fail' | 'softfail' | 'neutral' | 'none' | 'temperror' | 'permerror' | 'unknown';

export interface AuthResultItem {
  mechanism: 'SPF' | 'DKIM' | 'DMARC' | 'ARC'
  verdict: AuthVerdict
  details: string
  sourceHeader: string
}

export interface EmailHeaderWarning {
  severity: 'info' | 'warning' | 'error'
  message: string
}

export interface EmailHeaderAnalysis {
  summary: {
    from: string | null
    to: string | null
    subject: string | null
    date: string | null
    messageId: string | null
    returnPath: string | null
    replyTo: string | null
    originatingIp: string | null
  }
  hops: EmailHop[]
  totalDelayMs: number | null
  authResults: AuthResultItem[]
  warnings: EmailHeaderWarning[]
  headers: ParsedHeader[]
}

export const SAMPLE_EMAIL_HEADERS = `Delivered-To: recipient@example.com
Received: by 2002:a05:620a:1234:0:0:0:0 with SMTP id x12csp123456qkb;
        Tue, 22 Dec 2026 14:05:18 -0800 (PST)
X-Received: by 2002:a17:906:5678:: with SMTP id a9mr987654ejb.12.1797977118000;
        Tue, 22 Dec 2026 14:05:17 -0800 (PST)
ARC-Seal: i=1; a=rsa-sha256; t=1797977117; cv=none; d=google.com; s=arc-20240605;
Authentication-Results: mx.google.com;
       dkim=pass header.i=@sender.example.org header.s=selector1 header.b=AbCdEf12;
       spf=pass (google.com: domain of bounce@sender.example.org designates 203.0.113.45 as permitted sender) smtp.mailfrom=bounce@sender.example.org;
       dmarc=pass (p=REJECT sp=REJECT dis=NONE) header.from=sender.example.org
Received-SPF: pass (google.com: domain of bounce@sender.example.org designates 203.0.113.45 as permitted sender) client-ip=203.0.113.45;
Received: from mail-out1.sender.example.org (mail-out1.sender.example.org. [203.0.113.45])
        by mx.google.com with ESMTPS id k19-20020a05600c4713.123.2026.12.22.14.05.16
        for <recipient@example.com>
        (version=TLS1_3 cipher=TLS_AES_256_GCM_SHA384 bits=256/256);
        Tue, 22 Dec 2026 14:05:16 -0800 (PST)
Received: from app-worker-02.internal ([10.20.30.40])
        by mail-out1.sender.example.org with ESMTPSA id 4XyZ91234
        for <recipient@example.com>;
        Tue, 22 Dec 2026 14:05:12 -0800 (PST)
Return-Path: <bounce@sender.example.org>
From: Security Alerts <alerts@sender.example.org>
To: Alex <recipient@example.com>
Subject: Weekly Security Digest
Date: Tue, 22 Dec 2026 14:05:11 -0800
Message-ID: <20261222220511.12345@sender.example.org>`;

/**
 * Unfolds RFC 5322 headers (continuation lines starting with space/tab)
 * and stops at the blank line separating headers from body.
 */
export function unfoldHeaders(raw: string): ParsedHeader[] {
  const normalized = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = normalized.split('\n');
  const headers: ParsedHeader[] = [];

  for (const line of lines) {
    if (line.trim() === '') {
      if (headers.length > 0) {
        break;
      }
      continue;
    }

    if (/^[ \t]+/.test(line) && headers.length > 0) {
      headers[headers.length - 1].value += ` ${line.trim()}`;
      continue;
    }

    const colonIndex = line.indexOf(':');
    if (colonIndex > 0) {
      const name = line.slice(0, colonIndex).trim();
      const value = line.slice(colonIndex + 1).trim();
      if (/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(name)) {
        headers.push({ name, value });
      }
    }
  }

  return headers;
}

function extractIp(text: string): string | null {
  const bracketIpv4 = text.match(/\[(\d{1,3}(?:\.\d{1,3}){3})\]/);
  if (bracketIpv4) {
    return bracketIpv4[1];
  }
  const bracketIpv6 = text.match(/\[(?:IPv6:)?([0-9a-fA-F:]{2,39})\]/i);
  if (bracketIpv6 && bracketIpv6[1].includes(':')) {
    return bracketIpv6[1];
  }
  const bareIpv4 = text.match(/\b((?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3})\b/);
  return bareIpv4 ? bareIpv4[1] : null;
}

function extractEmailDomain(value: string | null): string | null {
  if (!value) {
    return null;
  }
  const match = value.match(/@([a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/);
  return match ? match[1].toLowerCase() : null;
}

function parseReceivedDate(rawValue: string): { raw: string | null; ms: number | null } {
  const lastSemi = rawValue.lastIndexOf(';');
  if (lastSemi === -1) {
    return { raw: null, ms: null };
  }
  const datePart = rawValue.slice(lastSemi + 1).trim();
  if (!datePart) {
    return { raw: null, ms: null };
  }
  // Strip trailing parenthetical timezone comment like "(PST)" for consistent Date.parse
  const cleaned = datePart.replace(/\s*\([^)]*\)\s*$/, '').trim();
  const parsed = Date.parse(cleaned);
  return {
    raw: datePart,
    ms: Number.isNaN(parsed) ? null : parsed,
  };
}

function parseSingleReceived(raw: string): Omit<EmailHop, 'hop' | 'delayMs'> {
  const beforeDate = raw.lastIndexOf(';') !== -1 ? raw.slice(0, raw.lastIndexOf(';')) : raw;

  const fromMatch = beforeDate.match(/\bfrom\s+(.+?)(?=\s+\b(?:by|via|with|id|for)\b|$)/i);
  const byMatch = beforeDate.match(/\bby\s+(.+?)(?=\s+\b(?:via|with|id|for|\()\b|$)/i);
  const withMatch = beforeDate.match(/\bwith\s+([A-Za-z0-9/_-]+(?:\s*\([^)]*\))?)/i);
  const { raw: timestampRaw, ms: timestampMs } = parseReceivedDate(raw);

  const from = fromMatch ? fromMatch[1].trim() : '(local / unknown)';
  const by = byMatch ? byMatch[1].trim() : '(unknown)';
  const withProtocol = withMatch ? withMatch[1].trim() : '—';
  const ip = extractIp(from) ?? extractIp(beforeDate);

  return {
    from,
    by,
    withProtocol,
    ip,
    timestampRaw,
    timestampMs,
    raw,
  };
}

function normalizeVerdict(raw: string): AuthVerdict {
  const lower = raw.toLowerCase();
  if (lower === 'pass' || lower === 'fail' || lower === 'softfail' || lower === 'neutral' || lower === 'none' || lower === 'temperror' || lower === 'permerror') {
    return lower;
  }
  if (lower === 'hardfail') {
    return 'fail';
  }
  return 'unknown';
}

function parseAuthHeaders(headers: ParsedHeader[]): AuthResultItem[] {
  const results: AuthResultItem[] = [];
  const seen = new Set<string>();

  for (const header of headers) {
    const lowerName = header.name.toLowerCase();
    if (lowerName === 'authentication-results' || lowerName === 'arc-authentication-results') {
      const segments = header.value.split(';').map(s => s.trim()).filter(Boolean);
      for (const seg of segments) {
        const match = seg.match(/^(spf|dkim|dmarc|arc)=([a-zA-Z]+)(.*)$/i);
        if (match) {
          const mechanism = match[1].toUpperCase() as AuthResultItem['mechanism'];
          const verdict = normalizeVerdict(match[2]);
          const details = match[3].trim();
          const key = `${mechanism}:${verdict}:${details}`;
          if (!seen.has(key)) {
            seen.add(key);
            results.push({
              mechanism,
              verdict,
              details,
              sourceHeader: header.name,
            });
          }
        }
      }
    }
    else if (lowerName === 'received-spf') {
      const match = header.value.match(/^([a-zA-Z]+)(.*)$/);
      if (match && !results.some(r => r.mechanism === 'SPF')) {
        results.push({
          mechanism: 'SPF',
          verdict: normalizeVerdict(match[1]),
          details: match[2].trim(),
          sourceHeader: header.name,
        });
      }
    }
  }

  return results;
}

export function formatDurationMs(ms: number | null): string {
  if (ms === null) {
    return '—';
  }
  if (ms < 0) {
    return `-${formatDurationMs(Math.abs(ms))} (clock skew)`;
  }
  if (ms < 1000) {
    return `${ms} ms`;
  }
  const totalSec = Math.floor(ms / 1000);
  if (totalSec < 60) {
    return `${totalSec}s`;
  }
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (mins < 60) {
    return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
  }
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `${hours}h ${remMins}m` : `${hours}h`;
}

export function analyzeEmailHeaders(raw: string): EmailHeaderAnalysis {
  const headers = unfoldHeaders(raw);
  const findFirst = (name: string): string | null => {
    const lower = name.toLowerCase();
    return headers.find(h => h.name.toLowerCase() === lower)?.value ?? null;
  };

  // Received headers appear newest-first; reverse for chronological hop order
  const receivedHeaders = headers
    .filter(h => h.name.toLowerCase() === 'received')
    .reverse();

  const parsedHops = receivedHeaders.map(h => parseSingleReceived(h.value));
  const hops: EmailHop[] = parsedHops.map((hop, idx) => {
    let delayMs: number | null = null;
    if (idx > 0 && hop.timestampMs !== null && parsedHops[idx - 1].timestampMs !== null) {
      delayMs = hop.timestampMs - (parsedHops[idx - 1].timestampMs as number);
    }
    return {
      hop: idx + 1,
      ...hop,
      delayMs,
    };
  });

  const timedHops = hops.filter(h => h.timestampMs !== null);
  const totalDelayMs = timedHops.length >= 2
    ? (timedHops[timedHops.length - 1].timestampMs as number) - (timedHops[0].timestampMs as number)
    : null;

  const xOrigIp = findFirst('X-Originating-IP') ?? findFirst('X-Sender-IP');
  const originatingIp = (xOrigIp ? extractIp(xOrigIp) : null) ?? hops.find(h => h.ip)?.ip ?? null;

  const summary = {
    from: findFirst('From'),
    to: findFirst('To'),
    subject: findFirst('Subject'),
    date: findFirst('Date'),
    messageId: findFirst('Message-ID'),
    returnPath: findFirst('Return-Path'),
    replyTo: findFirst('Reply-To'),
    originatingIp,
  };

  const authResults = parseAuthHeaders(headers);
  const warnings: EmailHeaderWarning[] = [];

  for (const auth of authResults) {
    if (auth.verdict === 'fail' || auth.verdict === 'permerror') {
      warnings.push({
        severity: 'error',
        message: `${auth.mechanism} authentication failed (${auth.verdict}).`,
      });
    }
    else if (auth.verdict === 'softfail' || auth.verdict === 'temperror') {
      warnings.push({
        severity: 'warning',
        message: `${auth.mechanism} returned "${auth.verdict}".`,
      });
    }
  }

  const fromDomain = extractEmailDomain(summary.from);
  const replyToDomain = extractEmailDomain(summary.replyTo);
  const returnPathDomain = extractEmailDomain(summary.returnPath);

  if (fromDomain && replyToDomain && fromDomain !== replyToDomain) {
    warnings.push({
      severity: 'warning',
      message: `Reply-To domain (${replyToDomain}) differs from From domain (${fromDomain}) — common phishing indicator.`,
    });
  }
  if (fromDomain && returnPathDomain && fromDomain !== returnPathDomain) {
    warnings.push({
      severity: 'info',
      message: `Return-Path domain (${returnPathDomain}) differs from From domain (${fromDomain}) (common with mailing lists / ESPs, but check DMARC alignment).`,
    });
  }

  for (const hop of hops) {
    if (hop.delayMs !== null && hop.delayMs > 60_000) {
      warnings.push({
        severity: 'warning',
        message: `Hop #${hop.hop} (${hop.by}) introduced a ${formatDurationMs(hop.delayMs)} delivery delay.`,
      });
    }
    if (hop.delayMs !== null && hop.delayMs < -5_000) {
      warnings.push({
        severity: 'info',
        message: `Hop #${hop.hop} shows negative delay (${formatDurationMs(hop.delayMs)}), indicating clock skew between mail servers.`,
      });
    }
  }

  return {
    summary,
    hops,
    totalDelayMs,
    authResults,
    warnings,
    headers,
  };
}
