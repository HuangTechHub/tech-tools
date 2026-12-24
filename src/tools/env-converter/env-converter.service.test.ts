import { describe, expect, it } from 'vitest';
import {
  SAMPLE_DOTENV,
  detectEnvFormat,
  formatEnvOutput,
  isSensitiveKey,
  parseEnvInput,
} from './env-converter.service';

describe('env-converter', () => {
  it('auto-detects dotenv, json, yaml, and docker-compose list formats', () => {
    expect(detectEnvFormat('FOO=bar\nBAZ=1')).toBe('dotenv');
    expect(detectEnvFormat('{"FOO": "bar"}')).toBe('json');
    expect(detectEnvFormat('FOO: bar\nBAZ: 1')).toBe('yaml');
    expect(detectEnvFormat('environment:\n  - FOO=bar\n  - BAZ=1')).toBe('compose-list');
  });

  it('parses dotenv with comments, quotes, export prefix, and warns on duplicates', () => {
    const raw = [
      '# comment',
      'export APP_NAME="Tech Tools"',
      'HOST=localhost # inline comment',
      'HOST=0.0.0.0',
      'EMPTY_VAR=',
    ].join('\n');

    const res = parseEnvInput(raw);
    expect(res.detectedFormat).toBe('dotenv');
    expect(res.entries).toEqual([
      { key: 'APP_NAME', value: 'Tech Tools', line: 2 },
      { key: 'HOST', value: '0.0.0.0', line: 4 },
      { key: 'EMPTY_VAR', value: '', line: 5 },
    ]);
    expect(res.warnings.some(w => w.message.includes('Duplicate key "HOST"'))).toBe(true);
    expect(res.warnings.some(w => w.message.includes('EMPTY_VAR'))).toBe(true);
  });

  it('converts between dotenv, JSON, YAML, and Docker Compose formats', () => {
    const parsed = parseEnvInput(SAMPLE_DOTENV);
    const asJson = formatEnvOutput(parsed.entries, 'json');
    expect(JSON.parse(asJson)).toMatchObject({
      APP_ENV: 'production',
      PORT: '8080',
      PUBLIC_URL: 'https://tech-tools.huangtechhub.dev',
    });

    const asComposeList = formatEnvOutput(parsed.entries, 'compose-list');
    expect(asComposeList).toContain('environment:');
    expect(asComposeList).toContain('- APP_ENV=production');

    // Round-trip compose-list back to dotenv
    const roundTripped = parseEnvInput(asComposeList);
    expect(roundTripped.detectedFormat).toBe('compose-list');
    expect(roundTripped.entries).toHaveLength(parsed.entries.length);
  });

  it('masks sensitive keys and strips values for .env.example', () => {
    expect(isSensitiveKey('API_TOKEN')).toBe(true);
    expect(isSensitiveKey('DATABASE_URL')).toBe(true);
    expect(isSensitiveKey('PORT')).toBe(false);

    const parsed = parseEnvInput('PORT=8080\nAPI_TOKEN=secret123');
    expect(formatEnvOutput(parsed.entries, 'dotenv', { maskSecrets: true })).toBe('PORT=8080\nAPI_TOKEN=********');
    expect(formatEnvOutput(parsed.entries, 'dotenv', { stripValues: true })).toBe('PORT=\nAPI_TOKEN=');
  });
});
