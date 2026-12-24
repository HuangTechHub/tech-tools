import { describe, expect, it } from 'vitest';
import {
  SAMPLE_CURL_COMMAND,
  convertCurlCommand,
  parseCurlCommand,
} from './curl-converter.service';

describe('curl-converter', () => {
  it('parses method, URL, headers, JSON body, basic auth, and -k flag', () => {
    const parsed = parseCurlCommand(SAMPLE_CURL_COMMAND);
    expect(parsed.method).toBe('POST');
    expect(parsed.url).toBe('https://api.example.com/v1/deployments');
    expect(parsed.headers.Authorization).toBe('Bearer tok_live_123456');
    expect(parsed.isJsonBody).toBe(true);

    const authParsed = parseCurlCommand('curl -k -u admin:secret https://host.local/status');
    expect(authParsed.basicAuth).toEqual({ user: 'admin', pass: 'secret' });
    expect(authParsed.insecure).toBe(true);
    expect(authParsed.method).toBe('GET');
  });

  it('generates fetch, axios, python requests, and PowerShell Invoke-RestMethod snippets', () => {
    expect(convertCurlCommand(SAMPLE_CURL_COMMAND, 'fetch').code).toContain('await fetch("https://api.example.com/v1/deployments"');
    expect(convertCurlCommand(SAMPLE_CURL_COMMAND, 'axios').code).toContain('await axios({');
    expect(convertCurlCommand(SAMPLE_CURL_COMMAND, 'python').code).toContain('requests.post(');
    expect(convertCurlCommand(SAMPLE_CURL_COMMAND, 'powershell').code).toContain('Invoke-RestMethod @params');
  });
});
