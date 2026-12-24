export type CurlTarget = 'fetch' | 'axios' | 'python' | 'powershell';

export interface ParsedCurlRequest {
  url: string
  method: string
  headers: Record<string, string>
  body: string | null
  isJsonBody: boolean
  basicAuth: { user: string; pass: string } | null
  insecure: boolean
}

export const SAMPLE_CURL_COMMAND = `curl -X POST 'https://api.example.com/v1/deployments' \\
  -H 'Authorization: Bearer tok_live_123456' \\
  -H 'Content-Type: application/json' \\
  -d '{"service":"tech-tools","tag":"latest","replicas":2}'`;

function tokenizeShell(raw: string): string[] {
  // Collapse backslash-newline and PowerShell backtick-newline continuations
  const input = raw.replace(/\\\r?\n/g, ' ').replace(/`\r?\n/g, ' ').trim();
  const tokens: string[] = [];
  let current = '';
  let quote: '\'' | '"' | null = null;
  let hasToken = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];

    if (quote) {
      if (quote === '"' && ch === '\\' && i + 1 < input.length) {
        const next = input[i + 1];
        if (next === '"' || next === '\\' || next === '$' || next === '`') {
          current += next;
          i++;
          continue;
        }
      }
      if (ch === quote) {
        quote = null;
      }
      else {
        current += ch;
      }
      continue;
    }

    if (ch === '$' && input[i + 1] === '\'') {
      // ANSI-C quoting $'...'
      hasToken = true;
      i += 2;
      while (i < input.length && input[i] !== '\'') {
        if (input[i] === '\\' && i + 1 < input.length) {
          i++;
          current += input[i] === 'n' ? '\n' : input[i] === 't' ? '\t' : input[i];
        }
        else {
          current += input[i];
        }
        i++;
      }
      continue;
    }

    if (ch === '\'' || ch === '"') {
      quote = ch;
      hasToken = true;
    }
    else if (ch === '\\' && i + 1 < input.length) {
      current += input[++i];
      hasToken = true;
    }
    else if (/\s/.test(ch)) {
      if (hasToken) {
        tokens.push(current);
        current = '';
        hasToken = false;
      }
    }
    else {
      current += ch;
      hasToken = true;
    }
  }

  if (hasToken) {
    tokens.push(current);
  }

  return tokens;
}

export function parseCurlCommand(raw: string): ParsedCurlRequest {
  const tokens = tokenizeShell(raw);
  if (tokens.length === 0) {
    throw new Error('Please paste a curl command.');
  }

  let startIdx = 0;
  if (tokens[0].toLowerCase() === 'curl' || tokens[0].toLowerCase() === 'curl.exe') {
    startIdx = 1;
  }

  let url = '';
  let explicitMethod: string | null = null;
  const headers: Record<string, string> = {};
  const dataParts: string[] = [];
  let basicAuth: { user: string; pass: string } | null = null;
  let insecure = false;
  let forceGet = false;

  const nextVal = (i: number, flag: string): { value: string; nextIndex: number } => {
    if (i + 1 >= tokens.length) {
      throw new Error(`Missing value after "${flag}".`);
    }
    return { value: tokens[i + 1], nextIndex: i + 1 };
  };

  for (let i = startIdx; i < tokens.length; i++) {
    const token = tokens[i];

    if (token === '-X' || token === '--request') {
      const res = nextVal(i, token);
      explicitMethod = res.value.toUpperCase();
      i = res.nextIndex;
    }
    else if (/^-X[A-Z]+$/i.test(token)) {
      explicitMethod = token.slice(2).toUpperCase();
    }
    else if (token === '-H' || token === '--header') {
      const res = nextVal(i, token);
      i = res.nextIndex;
      const colonIdx = res.value.indexOf(':');
      if (colonIdx > 0) {
        headers[res.value.slice(0, colonIdx).trim()] = res.value.slice(colonIdx + 1).trim();
      }
    }
    else if (
      token === '-d'
      || token === '--data'
      || token === '--data-raw'
      || token === '--data-binary'
      || token === '--data-ascii'
      || token === '--data-urlencode'
    ) {
      const res = nextVal(i, token);
      i = res.nextIndex;
      dataParts.push(res.value);
    }
    else if (token === '--json') {
      const res = nextVal(i, token);
      i = res.nextIndex;
      dataParts.push(res.value);
      headers['Content-Type'] = 'application/json';
      headers.Accept = 'application/json';
    }
    else if (token === '-u' || token === '--user') {
      const res = nextVal(i, token);
      i = res.nextIndex;
      const sep = res.value.indexOf(':');
      basicAuth = sep === -1
        ? { user: res.value, pass: '' }
        : { user: res.value.slice(0, sep), pass: res.value.slice(sep + 1) };
    }
    else if (token === '-A' || token === '--user-agent') {
      const res = nextVal(i, token);
      i = res.nextIndex;
      headers['User-Agent'] = res.value;
    }
    else if (token === '-b' || token === '--cookie') {
      const res = nextVal(i, token);
      i = res.nextIndex;
      headers.Cookie = res.value;
    }
    else if (token === '--url') {
      const res = nextVal(i, token);
      i = res.nextIndex;
      url = res.value;
    }
    else if (token === '-k' || token === '--insecure') {
      insecure = true;
    }
    else if (token === '-G' || token === '--get') {
      forceGet = true;
    }
    else if (token === '-I' || token === '--head') {
      explicitMethod = 'HEAD';
    }
    else if (token.startsWith('-')) {
      // Skip known flags that take a parameter
      if (['-o', '--output', '-m', '--max-time', '--connect-timeout', '-x', '--proxy', '-e', '--referer'].includes(token)) {
        i++;
      }
    }
    else if (!url) {
      url = token;
    }
  }

  if (!url) {
    throw new Error('Could not find a URL in the curl command.');
  }

  let body: string | null = dataParts.length > 0 ? dataParts.join('&') : null;
  if (forceGet && body) {
    const sep = url.includes('?') ? '&' : '?';
    url = `${url}${sep}${body}`;
    body = null;
  }

  const method = explicitMethod ?? (body !== null ? 'POST' : 'GET');
  const contentType = Object.entries(headers).find(([k]) => k.toLowerCase() === 'content-type')?.[1] ?? '';
  let isJsonBody = false;
  if (body !== null) {
    const trimmedBody = body.trim();
    if (contentType.toLowerCase().includes('json') || ((trimmedBody.startsWith('{') && trimmedBody.endsWith('}')) || (trimmedBody.startsWith('[') && trimmedBody.endsWith(']')))) {
      try {
        JSON.parse(trimmedBody);
        isJsonBody = true;
      }
      catch {
        isJsonBody = false;
      }
    }
  }

  return {
    url,
    method,
    headers,
    body,
    isJsonBody,
    basicAuth,
    insecure,
  };
}

function toFetchCode(req: ParsedCurlRequest): string {
  const headers: Record<string, string> = { ...req.headers };
  if (req.basicAuth) {
    headers.Authorization = `Basic ${btoa(`${req.basicAuth.user}:${req.basicAuth.pass}`)}`;
  }

  const options: string[] = [];
  if (req.method !== 'GET') {
    options.push(`  method: ${JSON.stringify(req.method)},`);
  }
  if (Object.keys(headers).length > 0) {
    const hLines = Object.entries(headers)
      .map(([k, v]) => `    ${JSON.stringify(k)}: ${JSON.stringify(v)},`)
      .join('\n');
    options.push(`  headers: {\n${hLines}\n  },`);
  }
  if (req.body !== null) {
    if (req.isJsonBody) {
      const pretty = JSON.stringify(JSON.parse(req.body), null, 2).replace(/\n/g, '\n  ');
      options.push(`  body: JSON.stringify(${pretty}),`);
    }
    else {
      options.push(`  body: ${JSON.stringify(req.body)},`);
    }
  }

  if (options.length === 0) {
    return `const response = await fetch(${JSON.stringify(req.url)});\nconst data = await response.json();\nconsole.log(data);`;
  }

  return [
    `const response = await fetch(${JSON.stringify(req.url)}, {`,
    ...options,
    '});',
    'const data = await response.json();',
    'console.log(data);',
  ].join('\n');
}

function toAxiosCode(req: ParsedCurlRequest): string {
  const lines: string[] = [
    'import axios from \'axios\';',
    '',
    'const response = await axios({',
    `  method: ${JSON.stringify(req.method.toLowerCase())},`,
    `  url: ${JSON.stringify(req.url)},`,
  ];

  if (Object.keys(req.headers).length > 0) {
    const hLines = Object.entries(req.headers)
      .map(([k, v]) => `    ${JSON.stringify(k)}: ${JSON.stringify(v)},`)
      .join('\n');
    lines.push(`  headers: {\n${hLines}\n  },`);
  }
  if (req.basicAuth) {
    lines.push(`  auth: {\n    username: ${JSON.stringify(req.basicAuth.user)},\n    password: ${JSON.stringify(req.basicAuth.pass)},\n  },`);
  }
  if (req.body !== null) {
    if (req.isJsonBody) {
      const pretty = JSON.stringify(JSON.parse(req.body), null, 2).replace(/\n/g, '\n  ');
      lines.push(`  data: ${pretty},`);
    }
    else {
      lines.push(`  data: ${JSON.stringify(req.body)},`);
    }
  }

  lines.push('});', 'console.log(response.data);');
  return lines.join('\n');
}

function toPythonLiteral(value: unknown, indent = 0): string {
  const pad = '    '.repeat(indent);
  const innerPad = '    '.repeat(indent + 1);
  if (value === null) {
    return 'None';
  }
  if (typeof value === 'boolean') {
    return value ? 'True' : 'False';
  }
  if (typeof value === 'number') {
    return String(value);
  }
  if (typeof value === 'string') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    if (value.length === 0) {
      return '[]';
    }
    return `[\n${value.map(v => `${innerPad}${toPythonLiteral(v, indent + 1)},`).join('\n')}\n${pad}]`;
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>);
    if (entries.length === 0) {
      return '{}';
    }
    return `{\n${entries.map(([k, v]) => `${innerPad}${JSON.stringify(k)}: ${toPythonLiteral(v, indent + 1)},`).join('\n')}\n${pad}}`;
  }
  return 'None';
}

function toPythonCode(req: ParsedCurlRequest): string {
  const lines: string[] = ['import requests', ''];
  const args: string[] = [`    ${JSON.stringify(req.url)},`];

  if (Object.keys(req.headers).length > 0) {
    lines.push(`headers = ${toPythonLiteral(req.headers)}`, '');
    args.push('    headers=headers,');
  }
  if (req.basicAuth) {
    args.push(`    auth=(${JSON.stringify(req.basicAuth.user)}, ${JSON.stringify(req.basicAuth.pass)}),`);
  }
  if (req.body !== null) {
    if (req.isJsonBody) {
      lines.push(`payload = ${toPythonLiteral(JSON.parse(req.body))}`, '');
      args.push('    json=payload,');
    }
    else {
      lines.push(`data = ${JSON.stringify(req.body)}`, '');
      args.push('    data=data,');
    }
  }
  if (req.insecure) {
    args.push('    verify=False,');
  }

  const pyMethod = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options'].includes(req.method.toLowerCase())
    ? `requests.${req.method.toLowerCase()}`
    : `requests.request(${JSON.stringify(req.method)}, `;

  if (pyMethod.startsWith('requests.request')) {
    lines.push(`response = requests.request(\n    ${JSON.stringify(req.method)},\n${args.join('\n')}\n)`);
  }
  else {
    lines.push(`response = ${pyMethod}(\n${args.join('\n')}\n)`);
  }
  lines.push('print(response.status_code, response.text)');
  return lines.join('\n');
}

function psSingleQuote(value: string): string {
  return `'${value.replace(/'/g, '\'\'')}'`;
}

function toPowerShellCode(req: ParsedCurlRequest): string {
  const headers: Record<string, string> = { ...req.headers };
  if (req.basicAuth) {
    headers.Authorization = `Basic ${btoa(`${req.basicAuth.user}:${req.basicAuth.pass}`)}`;
  }

  const lines: string[] = [];
  const params: string[] = [
    `  Uri    = ${psSingleQuote(req.url)}`,
    `  Method = ${psSingleQuote(req.method)}`,
  ];

  if (Object.keys(headers).length > 0) {
    lines.push('$headers = @{');
    for (const [k, v] of Object.entries(headers)) {
      lines.push(`  ${psSingleQuote(k)} = ${psSingleQuote(v)}`);
    }
    lines.push('}', '');
    params.push('  Headers = $headers');
  }

  if (req.body !== null) {
    if (req.isJsonBody) {
      lines.push(`$body = @'\n${JSON.stringify(JSON.parse(req.body), null, 2)}\n'@`, '');
      params.push('  Body   = $body');
    }
    else {
      params.push(`  Body   = ${psSingleQuote(req.body)}`);
    }
  }

  if (req.insecure) {
    params.push('  SkipCertificateCheck = $true');
  }

  lines.push('$params = @{', ...params, '}', '', '$response = Invoke-RestMethod @params', '$response');
  return lines.join('\n');
}

export function convertCurlCommand(raw: string, target: CurlTarget): { parsed: ParsedCurlRequest; code: string } {
  const parsed = parseCurlCommand(raw);
  let code: string;
  switch (target) {
    case 'fetch':
      code = toFetchCode(parsed);
      break;
    case 'axios':
      code = toAxiosCode(parsed);
      break;
    case 'python':
      code = toPythonCode(parsed);
      break;
    case 'powershell':
      code = toPowerShellCode(parsed);
      break;
  }
  return { parsed, code };
}
