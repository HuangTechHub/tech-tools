import { describe, expect, it } from 'vitest';
import {
  SAMPLE_CSV,
  convertCsvToJson,
  detectDelimiter,
  parseCsvMatrix,
} from './csv-to-json.service';

describe('csv-to-json', () => {
  it('auto-detects comma, semicolon, tab, and pipe delimiters', () => {
    expect(detectDelimiter('a,b,c\n1,2,3')).toBe(',');
    expect(detectDelimiter('a;b;c\n1;2;3')).toBe(';');
    expect(detectDelimiter('a\tb\tc\n1\t2\t3')).toBe('\t');
    expect(detectDelimiter('a|b|c\n1|2|3')).toBe('|');
  });

  it('handles quoted commas, escaped quotes, and multiline cells', () => {
    const csv = 'name,note\n"Doe, Jane","Said ""hello""\nworld"';
    const matrix = parseCsvMatrix(csv, ',');
    expect(matrix).toEqual([
      ['name', 'note'],
      ['Doe, Jane', 'Said "hello"\nworld'],
    ]);
  });

  it('converts CSV to typed JSON objects with headers', () => {
    const res = convertCsvToJson(SAMPLE_CSV);
    expect(res.detectedDelimiter).toBe(',');
    expect(res.headers).toEqual(['id', 'name', 'email', 'role', 'active']);
    expect(res.records).toEqual([
      { id: 1, name: 'Ada Lovelace', email: 'ada@example.com', role: 'admin', active: true },
      { id: 2, name: 'Grace Hopper', email: 'grace@example.com', role: 'engineer', active: true },
      { id: 3, name: 'Linus Torvalds', email: 'linus@example.com', role: 'kernel, maintainer', active: false },
    ]);
  });

  it('supports headerless mode and string-only mode', () => {
    const res = convertCsvToJson('1,true\n2,false', { hasHeader: false, parseTypes: false });
    expect(res.records).toEqual([
      ['1', 'true'],
      ['2', 'false'],
    ]);
  });
});
