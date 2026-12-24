import { describe, expect, it } from 'vitest';
import { decodeCsr, generateCsr } from './csr-generator-and-decoder.service';

describe('csr-generator-and-decoder', () => {
  it('generates a valid 2048-bit RSA CSR with SANs and decodes it accurately', async () => {
    const generated = await generateCsr({
      commonName: 'app.example.com',
      organization: 'Example Corp',
      organizationalUnit: 'Platform',
      locality: 'Austin',
      state: 'Texas',
      country: 'US',
      sans: ['app.example.com', 'api.example.com', '192.0.2.55'],
      keyBits: 2048,
    });

    expect(generated.csrPem).toContain('-----BEGIN CERTIFICATE REQUEST-----');
    expect(generated.privateKeyPem).toContain('-----BEGIN RSA PRIVATE KEY-----');

    const decoded = decodeCsr(generated.csrPem);
    expect(decoded.signatureValid).toBe(true);
    expect(decoded.keyAlgorithm).toBe('RSA');
    expect(decoded.keyBits).toBe(2048);
    expect(decoded.subject).toContain('CN=app.example.com');
    expect(decoded.subject).toContain('O=Example Corp');
    expect(decoded.subject).toContain('C=US');
    expect(decoded.sans).toEqual(['DNS:app.example.com', 'DNS:api.example.com', 'IP:192.0.2.55']);
    expect(decoded.sha256Fingerprint.split(':')).toHaveLength(32);
  });

  it('rejects invalid country code and invalid PEM input', async () => {
    await expect(
      generateCsr({ commonName: 'example.com', country: 'USA', keyBits: 2048 }),
    ).rejects.toThrow(/2-letter/);

    expect(() => decodeCsr('not a valid pem')).toThrow();
  });
});
