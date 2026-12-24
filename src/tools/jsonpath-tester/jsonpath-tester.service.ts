import JSON5 from 'json5';

export interface JsonPathMatch {
  path: string
  value: unknown
}

export interface JsonPathResult {
  matches: JsonPathMatch[]
  values: unknown[]
  paths: string[]
}

export const SAMPLE_JSONPATH_DATA = `{
  "store": {
    "book": [
      { "category": "reference", "author": "Nigel Rees", "title": "Sayings of the Century", "price": 8.95 },
      { "category": "fiction", "author": "Evelyn Waugh", "title": "Sword of Honour", "price": 12.99 },
      { "category": "fiction", "author": "Herman Melville", "title": "Moby Dick", "isbn": "0-553-21311-3", "price": 8.99 },
      { "category": "fiction", "author": "J. R. R. Tolkien", "title": "The Lord of the Rings", "isbn": "0-395-19395-8", "price": 22.99 }
    ],
    "bicycle": {
      "color": "red",
      "price": 19.95
    }
  }
}`;

export const SAMPLE_JSONPATH_QUERIES = [
  { label: 'All authors', query: '$.store.book[*].author' },
  { label: 'All prices (recursive)', query: '$..price' },
  { label: 'Books under $10', query: '$.store.book[?(@.price < 10)].title' },
  { label: 'Books with ISBN', query: '$.store.book[?(@.isbn)].title' },
  { label: 'First two books', query: '$.store.book[0:2]' },
  { label: 'Last book', query: '$.store.book[-1]' },
];

type Segment =
  | { type: 'prop'; key: string; recursive: boolean }
  | { type: 'wildcard'; recursive: boolean }
  | { type: 'index'; index: number; recursive: boolean }
  | { type: 'union'; items: Array<string | number>; recursive: boolean }
  | { type: 'slice'; start: number | null; end: number | null; step: number; recursive: boolean }
  | { type: 'filter'; expr: string; recursive: boolean };

function formatPathSegment(parent: string, key: string | number): string {
  if (typeof key === 'number') {
    return `${parent}[${key}]`;
  }
  if (/^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(key)) {
    return `${parent}.${key}`;
  }
  return `${parent}[${JSON.stringify(key)}]`;
}

function tokenizeJsonPath(rawQuery: string): Segment[] {
  const query = rawQuery.trim();
  if (!query) {
    return [];
  }
  if (!query.startsWith('$')) {
    throw new Error('JSONPath expression must start with "$".');
  }

  const segments: Segment[] = [];
  let i = 1;

  while (i < query.length) {
    let recursive = false;
    if (query.slice(i, i + 2) === '..') {
      recursive = true;
      i += 2;
    }
    else if (query[i] === '.') {
      i++;
    }

    if (i >= query.length) {
      throw new Error('Unexpected end of JSONPath expression.');
    }

    if (query[i] === '*') {
      segments.push({ type: 'wildcard', recursive });
      i++;
      continue;
    }

    if (query[i] === '[') {
      // Find matching closing bracket respecting quotes and nested parens
      let depth = 0;
      let quote: string | null = null;
      let j = i;
      for (; j < query.length; j++) {
        const ch = query[j];
        if (quote) {
          if (ch === '\\') {
            j++;
          }
          else if (ch === quote) {
            quote = null;
          }
        }
        else if (ch === '\'' || ch === '"') {
          quote = ch;
        }
        else if (ch === '[') {
          depth++;
        }
        else if (ch === ']') {
          depth--;
          if (depth === 0) {
            break;
          }
        }
      }
      if (depth !== 0) {
        throw new Error('Unclosed "[" in JSONPath expression.');
      }
      const inside = query.slice(i + 1, j).trim();
      i = j + 1;

      if (inside === '*') {
        segments.push({ type: 'wildcard', recursive });
      }
      else if (inside.startsWith('?(') && inside.endsWith(')')) {
        segments.push({ type: 'filter', expr: inside.slice(2, -1).trim(), recursive });
      }
      else if (inside.startsWith('?')) {
        segments.push({ type: 'filter', expr: inside.slice(1).trim(), recursive });
      }
      else if (/^-?\d*:-?\d*(?::-?\d*)?$/.test(inside)) {
        const parts = inside.split(':');
        const start = parts[0] !== '' ? Number(parts[0]) : null;
        const end = parts[1] !== '' ? Number(parts[1]) : null;
        const step = parts[2] !== undefined && parts[2] !== '' ? Number(parts[2]) : 1;
        if (step === 0) {
          throw new Error('Slice step cannot be 0.');
        }
        segments.push({ type: 'slice', start, end, step, recursive });
      }
      else if (/^-?\d+$/.test(inside)) {
        segments.push({ type: 'index', index: Number(inside), recursive });
      }
      else if ((inside.startsWith('\'') && inside.endsWith('\'')) || (inside.startsWith('"') && inside.endsWith('"'))) {
        const unquoted = inside.slice(1, -1).replace(/\\(['"\\])/g, '$1');
        segments.push({ type: 'prop', key: unquoted, recursive });
      }
      else if (inside.includes(',')) {
        const items = inside.split(',').map((rawItem) => {
          const item = rawItem.trim();
          if (/^-?\d+$/.test(item)) {
            return Number(item);
          }
          if ((item.startsWith('\'') && item.endsWith('\'')) || (item.startsWith('"') && item.endsWith('"'))) {
            return item.slice(1, -1);
          }
          return item;
        });
        segments.push({ type: 'union', items, recursive });
      }
      else {
        throw new Error(`Unsupported bracket selector "[${inside}]".`);
      }
      continue;
    }

    // Bare property name
    const start = i;
    while (i < query.length && query[i] !== '.' && query[i] !== '[') {
      i++;
    }
    const key = query.slice(start, i).trim();
    if (!key) {
      throw new Error(`Unexpected token at position ${start}.`);
    }
    segments.push({ type: 'prop', key, recursive });
  }

  return segments;
}

function collectDescendants(node: JsonPathMatch): JsonPathMatch[] {
  const out: JsonPathMatch[] = [node];
  const val = node.value;
  if (Array.isArray(val)) {
    val.forEach((item, idx) => {
      out.push(...collectDescendants({ path: formatPathSegment(node.path, idx), value: item }));
    });
  }
  else if (val && typeof val === 'object') {
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      out.push(...collectDescendants({ path: formatPathSegment(node.path, k), value: v }));
    }
  }
  return out;
}

function resolveFilterOperand(token: string, item: unknown): unknown {
  const t = token.trim();
  if (t === '@') {
    return item;
  }
  if (t.startsWith('@.')) {
    const keys = t.slice(2).split('.');
    let cur: any = item;
    for (const k of keys) {
      if (cur === null || cur === undefined || typeof cur !== 'object') {
        return undefined;
      }
      cur = cur[k];
    }
    return cur;
  }
  if ((t.startsWith('\'') && t.endsWith('\'')) || (t.startsWith('"') && t.endsWith('"'))) {
    return t.slice(1, -1);
  }
  if (t === 'true') {
    return true;
  }
  if (t === 'false') {
    return false;
  }
  if (t === 'null') {
    return null;
  }
  if (/^-?\d+(?:\.\d+)?$/.test(t)) {
    return Number(t);
  }
  return t;
}

function evaluateSingleCondition(cond: string, item: unknown): boolean {
  const trimmed = cond.trim().replace(/^\((.*)\)$/, '$1').trim();
  if (!trimmed) {
    return false;
  }
  if (trimmed.startsWith('!')) {
    return !evaluateSingleCondition(trimmed.slice(1), item);
  }

  const opMatch = trimmed.match(/^(.+?)\s*(===|!==|==|!=|<=|>=|<|>)\s*(.+)$/);
  if (!opMatch) {
    // Existence check (e.g. @.isbn)
    const val = resolveFilterOperand(trimmed, item);
    return val !== undefined && val !== false && val !== null;
  }

  const left = resolveFilterOperand(opMatch[1], item);
  const op = opMatch[2];
  const right = resolveFilterOperand(opMatch[3], item);

  switch (op) {
    case '==':
    case '===':
      return left === right;
    case '!=':
    case '!==':
      return left !== right;
    case '<':
      return typeof left === 'number' && typeof right === 'number' && left < right;
    case '<=':
      return typeof left === 'number' && typeof right === 'number' && left <= right;
    case '>':
      return typeof left === 'number' && typeof right === 'number' && left > right;
    case '>=':
      return typeof left === 'number' && typeof right === 'number' && left >= right;
    default:
      return false;
  }
}

function evaluateFilterExpression(expr: string, item: unknown): boolean {
  const orBranches = expr.split('||');
  return orBranches.some((branch) => {
    const andClauses = branch.split('&&');
    return andClauses.every(clause => evaluateSingleCondition(clause, item));
  });
}

function applySegment(node: JsonPathMatch, segment: Segment): JsonPathMatch[] {
  const candidates = segment.recursive ? collectDescendants(node) : [node];
  const next: JsonPathMatch[] = [];

  for (const cand of candidates) {
    const val = cand.value;

    if (segment.type === 'prop') {
      if (val && typeof val === 'object' && !Array.isArray(val) && Object.prototype.hasOwnProperty.call(val, segment.key)) {
        next.push({
          path: formatPathSegment(cand.path, segment.key),
          value: (val as Record<string, unknown>)[segment.key],
        });
      }
    }
    else if (segment.type === 'wildcard') {
      if (Array.isArray(val)) {
        val.forEach((v, idx) => next.push({ path: formatPathSegment(cand.path, idx), value: v }));
      }
      else if (val && typeof val === 'object') {
        for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
          next.push({ path: formatPathSegment(cand.path, k), value: v });
        }
      }
    }
    else if (segment.type === 'index') {
      if (Array.isArray(val)) {
        const idx = segment.index < 0 ? val.length + segment.index : segment.index;
        if (idx >= 0 && idx < val.length) {
          next.push({ path: formatPathSegment(cand.path, idx), value: val[idx] });
        }
      }
    }
    else if (segment.type === 'union') {
      for (const item of segment.items) {
        if (typeof item === 'number' && Array.isArray(val)) {
          const idx = item < 0 ? val.length + item : item;
          if (idx >= 0 && idx < val.length) {
            next.push({ path: formatPathSegment(cand.path, idx), value: val[idx] });
          }
        }
        else if (typeof item === 'string' && val && typeof val === 'object' && !Array.isArray(val) && Object.prototype.hasOwnProperty.call(val, item)) {
          next.push({ path: formatPathSegment(cand.path, item), value: (val as Record<string, unknown>)[item] });
        }
      }
    }
    else if (segment.type === 'slice') {
      if (Array.isArray(val)) {
        const len = val.length;
        const step = segment.step;
        let start = segment.start ?? (step > 0 ? 0 : len - 1);
        let end = segment.end ?? (step > 0 ? len : -len - 1);
        if (start < 0) {
          start = Math.max(0, len + start);
        }
        if (end < 0) {
          end = Math.max(-1, len + end);
        }
        if (step > 0) {
          for (let idx = Math.min(start, len); idx < Math.min(end, len); idx += step) {
            next.push({ path: formatPathSegment(cand.path, idx), value: val[idx] });
          }
        }
        else {
          for (let idx = Math.min(start, len - 1); idx > Math.max(end, -1); idx += step) {
            next.push({ path: formatPathSegment(cand.path, idx), value: val[idx] });
          }
        }
      }
    }
    else if (segment.type === 'filter') {
      if (Array.isArray(val)) {
        val.forEach((el, idx) => {
          if (evaluateFilterExpression(segment.expr, el)) {
            next.push({ path: formatPathSegment(cand.path, idx), value: el });
          }
        });
      }
    }
  }

  return next;
}

export function evaluateJsonPath(rawJson: string, query: string): JsonPathResult {
  const data = JSON5.parse(rawJson);
  const segments = tokenizeJsonPath(query);

  let current: JsonPathMatch[] = [{ path: '$', value: data }];
  for (const seg of segments) {
    const next: JsonPathMatch[] = [];
    for (const node of current) {
      next.push(...applySegment(node, seg));
    }
    current = next;
  }

  return {
    matches: current,
    values: current.map(m => m.value),
    paths: current.map(m => m.path),
  };
}
