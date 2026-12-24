import { describe, expect, it } from 'vitest';
import {
  generateRsaPemPair,
  signJwt,
  verifyJwt,
} from './jwt-generator-and-verifier.service';

describe('jwt-generator-and-verifier', () => {
  it('signs and verifies HS256, HS384, and HS512 tokens', async () => {
    for (const algorithm of ['HS256', 'HS384', 'HS512'] as const) {
      const token = await signJwt({
        algorithm,
        payload: { sub: '42', role: 'admin', exp: 2_000_000_000 },
        secretOrPrivateKey: 'secret-key',
      });

      const ok = await verifyJwt({ token, secretOrPublicKey: 'secret-key', nowSeconds: 1_900_000_000 });
      expect(ok.signatureValid).toBe(true);
      expect(ok.algorithm).toBe(algorithm);
      expect(ok.timingStatus).toBe('active');
      expect(ok.payload.sub).toBe('42');

      const bad = await verifyJwt({ token, secretOrPublicKey: 'wrong-key', nowSeconds: 1_900_000_000 });
      expect(bad.signatureValid).toBe(false);
    }
  });

  it('signs and verifies RS256 tokens with generated RSA keys', async () => {
    const { privateKeyPem, publicKeyPem } = await generateRsaPemPair();
    const token = await signJwt({
      algorithm: 'RS256',
      payload: { sub: 'rsa-user', exp: 100 },
      secretOrPrivateKey: privateKeyPem,
    });

    const verified = await verifyJwt({ token, secretOrPublicKey: publicKeyPem, nowSeconds: 200 });
    expect(verified.signatureValid).toBe(true);
    expect(verified.timingStatus).toBe('expired');
  });
});
