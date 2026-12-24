import { describe, expect, it } from 'vitest';
import {
  SAMPLE_EMAIL_HEADERS,
  analyzeEmailHeaders,
  formatDurationMs,
  unfoldHeaders,
} from './email-header-analyzer.service';

describe('email-header-analyzer', () => {
  it('unfolds multi-line RFC 5322 headers and ignores body', () => {
    const raw = 'From: a@example.com\r\nSubject: Hello\r\n  World\r\n\r\nBody: ignored';
    const headers = unfoldHeaders(raw);
    expect(headers).toEqual([
      { name: 'From', value: 'a@example.com' },
      { name: 'Subject', value: 'Hello World' },
    ]);
  });

  it('parses sample headers with hops, delays, IP, and auth verdicts', () => {
    const result = analyzeEmailHeaders(SAMPLE_EMAIL_HEADERS);
    expect(result.summary.from).toContain('alerts@sender.example.org');
    expect(result.summary.subject).toBe('Weekly Security Digest');
    expect(result.summary.originatingIp).toBe('10.20.30.40');
    expect(result.hops).toHaveLength(3);
    expect(result.hops[0].delayMs).toBeNull();
    expect(result.hops[1].delayMs).toBe(4000);
    expect(result.hops[2].delayMs).toBe(2000);
    expect(result.totalDelayMs).toBe(6000);

    const verdicts = Object.fromEntries(result.authResults.map(a => [a.mechanism, a.verdict]));
    expect(verdicts).toEqual({ DKIM: 'pass', SPF: 'pass', DMARC: 'pass' });
  });

  it('flags auth failures and Reply-To domain mismatch', () => {
    const raw = [
      'From: CEO <ceo@company.com>',
      'Reply-To: attacker@evil.example',
      'Authentication-Results: mx.company.com; spf=fail; dmarc=fail',
    ].join('\n');

    const result = analyzeEmailHeaders(raw);
    expect(result.warnings.some(w => w.severity === 'error' && w.message.includes('SPF'))).toBe(true);
    expect(result.warnings.some(w => w.severity === 'error' && w.message.includes('DMARC'))).toBe(true);
    expect(result.warnings.some(w => w.severity === 'warning' && w.message.includes('Reply-To'))).toBe(true);
  });

  it('formats durations including negative clock skew', () => {
    expect(formatDurationMs(null)).toBe('—');
    expect(formatDurationMs(500)).toBe('500 ms');
    expect(formatDurationMs(5000)).toBe('5s');
    expect(formatDurationMs(125000)).toBe('2m 5s');
    expect(formatDurationMs(-3000)).toBe('-3s (clock skew)');
  });
});
