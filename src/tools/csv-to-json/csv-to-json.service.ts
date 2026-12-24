export type CsvDelimiter = 'auto' | ',' | ';' | '\t' | '|';

export interface CsvToJsonOptions {
  delimiter?: CsvDelimiter
  hasHeader?: boolean
  parseTypes?: boolean
  trimValues?: boolean
}

export interface CsvParseResult {
  detectedDelimiter: ',' | ';' | '\t' | '|'
  headers: string[]
  rows: string[][]
  records: Array<Record<string, unknown>> | unknown[][]
}

export const SAMPLE_CSV = `id,name,email,role,active
1,"Ada Lovelace",ada@example.com,admin,true
2,"Grace Hopper",grace@example.com,engineer,true
3,"Linus Torvalds",linus@example.com,"kernel, maintainer",false`;

export function detectDelimiter(raw: string): ',' | ';' | '\t' | '|' {
  const candidates: Array<',' | ';' | '\t' | '|'> = [',', ';', '\t', '|'];
  const sampleLines = raw
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .filter(line => line.trim().length > 0)
    .slice(0, 10);

  if (sampleLines.length === 0) {
    return ',';
  }

  let best: ',' | ';' | '\t' | '|' = ',';
  let bestScore = -1;

  for (const delim of candidates) {
    const counts = sampleLines.map((line) => {
      let inQuotes = false;
      let count = 0;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          if (inQuotes && line[i + 1] === '"') {
            i++;
          }
          else {
            inQuotes = !inQuotes;
          }
        }
        else if (!inQuotes && ch === delim) {
          count++;
        }
      }
      return count;
    });

    const total = counts.reduce((sum, n) => sum + n, 0);
    if (total === 0) {
      continue;
    }
    const first = counts[0];
    const consistent = counts.every(c => c === first);
    const score = total + (consistent ? 1000 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = delim;
    }
  }

  return best;
}

/**
 * RFC 4180 compliant CSV parser supporting quoted fields, escaped quotes (""),
 * and embedded newlines inside quoted values.
 */
export function parseCsvMatrix(raw: string, delimiter: string): string[][] {
  const input = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (!input.trim()) {
    return [];
  }

  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];

    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i++;
        }
        else {
          inQuotes = false;
        }
      }
      else {
        field += ch;
      }
      continue;
    }

    if (ch === '"' && field.trim() === '') {
      inQuotes = true;
      field = '';
    }
    else if (ch === delimiter) {
      row.push(field);
      field = '';
    }
    else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    }
    else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  // Drop trailing completely empty lines
  while (rows.length > 0 && rows[rows.length - 1].every(cell => cell === '')) {
    rows.pop();
  }

  return rows;
}

function coerceValue(value: string): unknown {
  const trimmed = value.trim();
  if (trimmed === '') {
    return '';
  }
  if (trimmed === 'true') {
    return true;
  }
  if (trimmed === 'false') {
    return false;
  }
  if (trimmed === 'null') {
    return null;
  }
  if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(trimmed)) {
    const num = Number(trimmed);
    if (Number.isFinite(num)) {
      return num;
    }
  }
  return value;
}

export function convertCsvToJson(raw: string, options: CsvToJsonOptions = {}): CsvParseResult {
  const {
    delimiter = 'auto',
    hasHeader = true,
    parseTypes = true,
    trimValues = true,
  } = options;

  const detectedDelimiter = delimiter === 'auto' ? detectDelimiter(raw) : delimiter;
  const matrix = parseCsvMatrix(raw, detectedDelimiter);

  if (matrix.length === 0) {
    return {
      detectedDelimiter,
      headers: [],
      rows: [],
      records: [],
    };
  }

  const normalizedMatrix = trimValues
    ? matrix.map(r => r.map(c => c.trim()))
    : matrix;

  if (!hasHeader) {
    const maxCols = Math.max(...normalizedMatrix.map(r => r.length));
    const headers = Array.from({ length: maxCols }, (_, i) => `column_${i + 1}`);
    const records = normalizedMatrix.map(r =>
      r.map(cell => (parseTypes ? coerceValue(cell) : cell)),
    );
    return {
      detectedDelimiter,
      headers,
      rows: normalizedMatrix,
      records,
    };
  }

  const rawHeaders = normalizedMatrix[0];
  const seenCounts = new Map<string, number>();
  const headers = rawHeaders.map((h, i) => {
    const base = h || `column_${i + 1}`;
    const count = seenCounts.get(base) ?? 0;
    seenCounts.set(base, count + 1);
    return count === 0 ? base : `${base}_${count + 1}`;
  });

  const dataRows = normalizedMatrix.slice(1);
  const records = dataRows.map((row) => {
    const obj: Record<string, unknown> = {};
    headers.forEach((header, idx) => {
      const cell = row[idx] ?? '';
      obj[header] = parseTypes ? coerceValue(cell) : cell;
    });
    return obj;
  });

  return {
    detectedDelimiter,
    headers,
    rows: dataRows,
    records,
  };
}
