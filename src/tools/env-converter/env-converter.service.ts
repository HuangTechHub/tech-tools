import JSON5 from 'json5';
import YAML from 'yaml';

export type EnvInputFormat = 'auto' | 'dotenv' | 'json' | 'yaml' | 'compose-list';
export type EnvOutputFormat = 'dotenv' | 'compose-list' | 'compose-map' | 'json' | 'yaml';

export interface EnvEntry {
  key: string
  value: string
  line?: number
}

export interface EnvParseWarning {
  severity: 'warning' | 'info'
  message: string
}

export interface EnvParseResult {
  detectedFormat: Exclude<EnvInputFormat, 'auto'>
  entries: EnvEntry[]
  warnings: EnvParseWarning[]
}

export interface EnvFormatOptions {
  sortKeys?: boolean
  maskSecrets?: boolean
  stripValues?: boolean
}

export const SAMPLE_DOTENV = `# Application settings
APP_ENV=production
PORT=8080
PUBLIC_URL="https://tech-tools.huangtechhub.dev"

# Secrets
DATABASE_URL=postgres://app:supersecret@db:5432/techtools
API_TOKEN=tok_live_9876543210abcdef
TZ=America/New_York`;

const SECRET_KEY_REGEX = /(?:SECRET|PASSWORD|PASSWD|PASS|TOKEN|API_?KEY|PRIVATE|AUTH|CREDENTIAL|DATABASE_URL|DSN|COOKIE|SESSION|JWT)/i;

export function isSensitiveKey(key: string): boolean {
  return SECRET_KEY_REGEX.test(key);
}

export function detectEnvFormat(raw: string): Exclude<EnvInputFormat, 'auto'> {
  const trimmed = raw.trim();
  if (!trimmed) {
    return 'dotenv';
  }
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    return 'json';
  }
  const nonCommentLines = trimmed
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(l => l && !l.startsWith('#'));

  if (nonCommentLines.length === 0) {
    return 'dotenv';
  }

  if (nonCommentLines.some(l => /^environment\s*:/i.test(l)) || nonCommentLines.every(l => /^-\s+/.test(l))) {
    const hasDashItems = nonCommentLines.some(l => /^-\s+/.test(l));
    return hasDashItems ? 'compose-list' : 'yaml';
  }

  const eqCount = nonCommentLines.filter(l => /^(?:export\s+)?[A-Za-z_][A-Za-z0-9_.-]*\s*=/.test(l)).length;
  const colonCount = nonCommentLines.filter(l => /^[A-Za-z_][A-Za-z0-9_.-]*\s*:(\s|$)/.test(l)).length;

  if (colonCount > eqCount) {
    return 'yaml';
  }
  return 'dotenv';
}

function unquoteDotenvValue(rawVal: string): string {
  const trimmed = rawVal.trim();
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed
      .slice(1, -1)
      .replace(/\\n/g, '\n')
      .replace(/\\r/g, '\r')
      .replace(/\\t/g, '\t')
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, '\\');
  }
  if (trimmed.length >= 2 && trimmed.startsWith('\'') && trimmed.endsWith('\'')) {
    return trimmed.slice(1, -1);
  }
  // Strip unquoted inline comment preceded by whitespace
  const inlineComment = trimmed.match(/^(.*?)\s+#.*$/);
  return (inlineComment ? inlineComment[1] : trimmed).trim();
}

function parseDotenv(raw: string): { entries: EnvEntry[]; warnings: EnvParseWarning[] } {
  const lines = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const entries: EnvEntry[] = [];
  const warnings: EnvParseWarning[] = [];

  lines.forEach((rawLine, idx) => {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      return;
    }
    const withoutExport = trimmed.replace(/^export\s+/, '');
    const eqIndex = withoutExport.indexOf('=');
    if (eqIndex <= 0) {
      warnings.push({ severity: 'warning', message: `Line ${idx + 1}: ignored malformed line "${trimmed}".` });
      return;
    }
    const key = withoutExport.slice(0, eqIndex).trim();
    const rawValue = withoutExport.slice(eqIndex + 1);
    const value = unquoteDotenvValue(rawValue);
    entries.push({ key, value, line: idx + 1 });
  });

  return { entries, warnings };
}

function parseKeyValueArray(items: unknown[]): EnvEntry[] {
  const entries: EnvEntry[] = [];
  for (const item of items) {
    const str = String(item ?? '').trim();
    if (!str) {
      continue;
    }
    const eqIdx = str.indexOf('=');
    if (eqIdx === -1) {
      entries.push({ key: str, value: '' });
    }
    else {
      entries.push({
        key: str.slice(0, eqIdx).trim(),
        value: unquoteDotenvValue(str.slice(eqIdx + 1)),
      });
    }
  }
  return entries;
}

function parseRecordObject(obj: Record<string, unknown>): EnvEntry[] {
  // Unwrap top-level `environment:` block if pasted straight from docker-compose.yml
  if (Object.keys(obj).length === 1 && 'environment' in obj) {
    const inner = obj.environment;
    if (Array.isArray(inner)) {
      return parseKeyValueArray(inner);
    }
    if (inner && typeof inner === 'object') {
      return parseRecordObject(inner as Record<string, unknown>);
    }
  }

  return Object.entries(obj).map(([key, val]) => ({
    key: key.trim(),
    value: val === null || val === undefined ? '' : (typeof val === 'object' ? JSON.stringify(val) : String(val)),
  }));
}

export function parseEnvInput(raw: string, format: EnvInputFormat = 'auto'): EnvParseResult {
  const detectedFormat = format === 'auto' ? detectEnvFormat(raw) : format;
  if (!raw.trim()) {
    return { detectedFormat, entries: [], warnings: [] };
  }

  let entries: EnvEntry[] = [];
  const warnings: EnvParseWarning[] = [];

  if (detectedFormat === 'dotenv') {
    const parsed = parseDotenv(raw);
    entries = parsed.entries;
    warnings.push(...parsed.warnings);
  }
  else if (detectedFormat === 'json') {
    const parsed = JSON5.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('JSON input must be a key-value object (e.g. {"KEY": "value"}).');
    }
    entries = parseRecordObject(parsed as Record<string, unknown>);
  }
  else {
    const parsed = YAML.parse(raw);
    if (Array.isArray(parsed)) {
      entries = parseKeyValueArray(parsed);
    }
    else if (parsed && typeof parsed === 'object') {
      entries = parseRecordObject(parsed as Record<string, unknown>);
    }
    else {
      throw new Error('YAML / Docker Compose input must be a mapping or list of KEY=VALUE strings.');
    }
  }

  // Deduplicate keeping last value while reporting duplicate warnings
  const seen = new Map<string, number>();
  const deduped: EnvEntry[] = [];
  for (const entry of entries) {
    if (seen.has(entry.key)) {
      const existingIdx = seen.get(entry.key) as number;
      warnings.push({
        severity: 'warning',
        message: `Duplicate key "${entry.key}" found — keeping the last value.`,
      });
      deduped[existingIdx] = entry;
    }
    else {
      seen.set(entry.key, deduped.length);
      deduped.push(entry);
    }
  }

  const emptyKeys = deduped.filter(e => e.value === '').map(e => e.key);
  if (emptyKeys.length > 0) {
    warnings.push({
      severity: 'info',
      message: `${emptyKeys.length} key(s) have empty values: ${emptyKeys.join(', ')}.`,
    });
  }

  return {
    detectedFormat,
    entries: deduped,
    warnings,
  };
}

function formatDotenvValue(value: string): string {
  if (value === '') {
    return '';
  }
  if (/[\s#"'`\\$]/.test(value) || value.includes('\n')) {
    const escaped = value
      .replace(/\\/g, '\\\\')
      .replace(/"/g, '\\"')
      .replace(/\n/g, '\\n');
    return `"${escaped}"`;
  }
  return value;
}

export function formatEnvOutput(
  entries: EnvEntry[],
  outputFormat: EnvOutputFormat,
  options: EnvFormatOptions = {},
): string {
  if (entries.length === 0) {
    return '';
  }

  const { sortKeys = false, maskSecrets = false, stripValues = false } = options;
  let processed = entries.map((e) => {
    let value = e.value;
    if (stripValues) {
      value = '';
    }
    else if (maskSecrets && isSensitiveKey(e.key) && value !== '') {
      value = '********';
    }
    return { key: e.key, value };
  });

  if (sortKeys) {
    processed = [...processed].sort((a, b) => a.key.localeCompare(b.key));
  }

  switch (outputFormat) {
    case 'dotenv':
      return processed.map(e => `${e.key}=${formatDotenvValue(e.value)}`).join('\n');

    case 'json': {
      const obj = Object.fromEntries(processed.map(e => [e.key, e.value]));
      return JSON.stringify(obj, null, 2);
    }

    case 'yaml': {
      const obj = Object.fromEntries(processed.map(e => [e.key, e.value]));
      return YAML.stringify(obj).trimEnd();
    }

    case 'compose-map': {
      const obj = { environment: Object.fromEntries(processed.map(e => [e.key, e.value])) };
      return YAML.stringify(obj).trimEnd();
    }

    case 'compose-list': {
      const list = processed.map(e => `${e.key}=${e.value}`);
      return YAML.stringify({ environment: list }).trimEnd();
    }
  }
}
