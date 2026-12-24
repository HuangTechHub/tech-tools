import JSON5 from 'json5';

export type SchemaOutputTarget = 'typescript' | 'zod' | 'json-schema';

export interface SchemaGenOptions {
  rootName?: string
  exportKeyword?: boolean
  detectFormats?: boolean
}

type InferredType =
  | { kind: 'string'; format?: 'email' | 'uri' | 'date-time' | 'uuid' }
  | { kind: 'number'; isInteger?: boolean }
  | { kind: 'boolean' }
  | { kind: 'null' }
  | { kind: 'unknown' }
  | { kind: 'array'; element: InferredType }
  | { kind: 'object'; properties: Record<string, { type: InferredType; optional: boolean }> }
  | { kind: 'union'; variants: InferredType[] };

export const SAMPLE_JSON_FOR_SCHEMA = `{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "name": "Tech Tools",
  "version": 2,
  "active": true,
  "homepage": "https://tech-tools.huangtechhub.dev",
  "maintainer": {
    "name": "Alex",
    "email": "alex@example.com",
    "nickname": null
  },
  "tags": ["devtools", "networking", "crypto"],
  "endpoints": [
    { "path": "/health", "status": 200 },
    { "path": "/metrics", "status": 200, "authRequired": true }
  ]
}`;

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ISO_DATETIME_REGEX = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const URL_REGEX = /^https?:\/\/[^\s/$.?#].[^\s]*$/i;

function detectStringFormat(val: string): 'email' | 'uri' | 'date-time' | 'uuid' | undefined {
  if (UUID_REGEX.test(val)) {
    return 'uuid';
  }
  if (ISO_DATETIME_REGEX.test(val)) {
    return 'date-time';
  }
  if (URL_REGEX.test(val)) {
    return 'uri';
  }
  if (EMAIL_REGEX.test(val)) {
    return 'email';
  }
  return undefined;
}

function toPascalCase(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9]+/g, ' ').trim();
  if (!cleaned) {
    return 'Root';
  }
  const result = cleaned
    .split(/\s+/)
    .map(w => w[0].toUpperCase() + w.slice(1))
    .join('');
  return /^[0-9]/.test(result) ? `T${result}` : result;
}

function isValidIdentifier(key: string): boolean {
  return /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(key);
}

function formatPropKey(key: string): string {
  return isValidIdentifier(key) ? key : JSON.stringify(key);
}

function inferType(value: unknown, detectFormats: boolean): InferredType {
  if (value === null) {
    return { kind: 'null' };
  }
  if (typeof value === 'string') {
    return { kind: 'string', format: detectFormats ? detectStringFormat(value) : undefined };
  }
  if (typeof value === 'number') {
    return { kind: 'number', isInteger: Number.isInteger(value) };
  }
  if (typeof value === 'boolean') {
    return { kind: 'boolean' };
  }
  if (Array.isArray(value)) {
    if (value.length === 0) {
      return { kind: 'array', element: { kind: 'unknown' } };
    }
    const merged = value
      .map(item => inferType(item, detectFormats))
      .reduce((acc, next) => mergeTypes(acc, next));
    return { kind: 'array', element: merged };
  }
  if (typeof value === 'object') {
    const properties: Record<string, { type: InferredType; optional: boolean }> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      properties[k] = { type: inferType(v, detectFormats), optional: false };
    }
    return { kind: 'object', properties };
  }
  return { kind: 'unknown' };
}

function mergeTypes(a: InferredType, b: InferredType): InferredType {
  if (a.kind === 'unknown') {
    return b;
  }
  if (b.kind === 'unknown') {
    return a;
  }
  if (a.kind === 'string' && b.kind === 'string') {
    return { kind: 'string', format: a.format === b.format ? a.format : undefined };
  }
  if (a.kind === 'number' && b.kind === 'number') {
    return { kind: 'number', isInteger: Boolean(a.isInteger && b.isInteger) };
  }
  if (a.kind === 'boolean' && b.kind === 'boolean') {
    return a;
  }
  if (a.kind === 'null' && b.kind === 'null') {
    return a;
  }
  if (a.kind === 'array' && b.kind === 'array') {
    return { kind: 'array', element: mergeTypes(a.element, b.element) };
  }
  if (a.kind === 'object' && b.kind === 'object') {
    const allKeys = new Set([...Object.keys(a.properties), ...Object.keys(b.properties)]);
    const properties: Record<string, { type: InferredType; optional: boolean }> = {};
    for (const key of allKeys) {
      const pa = a.properties[key];
      const pb = b.properties[key];
      if (pa && pb) {
        properties[key] = {
          type: mergeTypes(pa.type, pb.type),
          optional: pa.optional || pb.optional,
        };
      }
      else if (pa) {
        properties[key] = { type: pa.type, optional: true };
      }
      else if (pb) {
        properties[key] = { type: pb.type, optional: true };
      }
    }
    return { kind: 'object', properties };
  }

  const flat = [
    ...(a.kind === 'union' ? a.variants : [a]),
    ...(b.kind === 'union' ? b.variants : [b]),
  ];
  const deduped: InferredType[] = [];
  for (const variant of flat) {
    const existingIdx = deduped.findIndex(v => v.kind === variant.kind);
    if (existingIdx !== -1) {
      deduped[existingIdx] = mergeTypes(deduped[existingIdx], variant);
    }
    else {
      deduped.push(variant);
    }
  }
  return deduped.length === 1 ? deduped[0] : { kind: 'union', variants: deduped };
}

function generateTypeScript(ast: InferredType, rootName: string, exportKeyword: boolean): string {
  const prefix = exportKeyword ? 'export ' : '';
  const declarations: string[] = [];
  const usedNames = new Set<string>();

  function uniqueName(hint: string): string {
    const base = toPascalCase(hint);
    if (!usedNames.has(base)) {
      usedNames.add(base);
      return base;
    }
    let idx = 2;
    while (usedNames.has(`${base}${idx}`)) {
      idx++;
    }
    const name = `${base}${idx}`;
    usedNames.add(name);
    return name;
  }

  function render(node: InferredType, nameHint: string): string {
    switch (node.kind) {
      case 'string': return 'string';
      case 'number': return 'number';
      case 'boolean': return 'boolean';
      case 'null': return 'null';
      case 'unknown': return 'unknown';
      case 'array': {
        const singular = nameHint.endsWith('s') && nameHint.length > 1 ? nameHint.slice(0, -1) : `${nameHint}Item`;
        const elType = render(node.element, singular);
        return elType.includes(' | ') ? `(${elType})[]` : `${elType}[]`;
      }
      case 'union':
        return node.variants.map(v => render(v, nameHint)).join(' | ');
      case 'object': {
        const ifaceName = uniqueName(nameHint);
        const entries = Object.entries(node.properties);
        if (entries.length === 0) {
          declarations.push(`${prefix}interface ${ifaceName} {\n  [key: string]: unknown;\n}`);
          return ifaceName;
        }
        const lines = entries.map(([k, prop]) => {
          const propType = render(prop.type, k);
          return `  ${formatPropKey(k)}${prop.optional ? '?' : ''}: ${propType};`;
        });
        declarations.push(`${prefix}interface ${ifaceName} {\n${lines.join('\n')}\n}`);
        return ifaceName;
      }
    }
  }

  const rootType = render(ast, rootName);
  if (ast.kind !== 'object') {
    declarations.push(`${prefix}type ${toPascalCase(rootName)} = ${rootType};`);
  }
  return declarations.reverse().join('\n\n');
}

function generateZod(ast: InferredType, rootName: string, exportKeyword: boolean): string {
  const prefix = exportKeyword ? 'export ' : '';
  const typeName = toPascalCase(rootName);

  function render(node: InferredType, indent: number): string {
    const pad = '  '.repeat(indent);
    const innerPad = '  '.repeat(indent + 1);

    switch (node.kind) {
      case 'string': {
        if (node.format === 'email') {
          return 'z.string().email()';
        }
        if (node.format === 'uri') {
          return 'z.string().url()';
        }
        if (node.format === 'uuid') {
          return 'z.string().uuid()';
        }
        if (node.format === 'date-time') {
          return 'z.string().datetime()';
        }
        return 'z.string()';
      }
      case 'number':
        return node.isInteger ? 'z.number().int()' : 'z.number()';
      case 'boolean':
        return 'z.boolean()';
      case 'null':
        return 'z.null()';
      case 'unknown':
        return 'z.unknown()';
      case 'array':
        return `z.array(${render(node.element, indent)})`;
      case 'union': {
        const nonNull = node.variants.filter(v => v.kind !== 'null');
        const hasNull = nonNull.length !== node.variants.length;
        if (hasNull && nonNull.length === 1) {
          return `${render(nonNull[0], indent)}.nullable()`;
        }
        return `z.union([${node.variants.map(v => render(v, indent)).join(', ')}])`;
      }
      case 'object': {
        const entries = Object.entries(node.properties);
        if (entries.length === 0) {
          return 'z.record(z.unknown())';
        }
        const lines = entries.map(([k, prop]) => {
          const val = render(prop.type, indent + 1);
          return `${innerPad}${formatPropKey(k)}: ${val}${prop.optional ? '.optional()' : ''},`;
        });
        return `z.object({\n${lines.join('\n')}\n${pad}})`;
      }
    }
  }

  return [
    'import { z } from \'zod\';',
    '',
    `${prefix}const ${typeName}Schema = ${render(ast, 0)};`,
    '',
    `${prefix}type ${typeName} = z.infer<typeof ${typeName}Schema>;`,
  ].join('\n');
}

function generateJsonSchema(ast: InferredType, rootName: string): string {
  function render(node: InferredType): Record<string, unknown> {
    switch (node.kind) {
      case 'string':
        return node.format ? { type: 'string', format: node.format } : { type: 'string' };
      case 'number':
        return { type: node.isInteger ? 'integer' : 'number' };
      case 'boolean':
        return { type: 'boolean' };
      case 'null':
        return { type: 'null' };
      case 'unknown':
        return {};
      case 'array':
        return { type: 'array', items: render(node.element) };
      case 'union':
        return { anyOf: node.variants.map(v => render(v)) };
      case 'object': {
        const properties: Record<string, unknown> = {};
        const required: string[] = [];
        for (const [k, prop] of Object.entries(node.properties)) {
          properties[k] = render(prop.type);
          if (!prop.optional) {
            required.push(k);
          }
        }
        const schema: Record<string, unknown> = {
          type: 'object',
          properties,
        };
        if (required.length > 0) {
          schema.required = required;
        }
        return schema;
      }
    }
  }

  const root = {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    title: toPascalCase(rootName),
    ...render(ast),
  };
  return JSON.stringify(root, null, 2);
}

export function convertJsonToSchema(
  rawJson: string,
  target: SchemaOutputTarget,
  options: SchemaGenOptions = {},
): string {
  const {
    rootName = 'Root',
    exportKeyword = true,
    detectFormats = true,
  } = options;

  if (!rawJson.trim()) {
    return '';
  }

  const parsed = JSON5.parse(rawJson);
  const ast = inferType(parsed, detectFormats);

  switch (target) {
    case 'typescript':
      return generateTypeScript(ast, rootName, exportKeyword);
    case 'zod':
      return generateZod(ast, rootName, exportKeyword);
    case 'json-schema':
      return generateJsonSchema(ast, rootName);
  }
}
