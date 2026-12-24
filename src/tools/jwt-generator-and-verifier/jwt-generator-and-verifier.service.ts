import CryptoJS from 'crypto-js';
import forge from 'node-forge';

export type JwtAlgorithm = 'HS256' | 'HS384' | 'HS512' | 'RS256';

export interface VerifiedJwtResult {
  header: Record<string, unknown>
  payload: Record<string, unknown>
  algorithm: string
  signatureValid: boolean
  timingStatus: 'active' | 'expired' | 'not-yet-valid' | 'no-expiry'
  timingMessage: string
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function stringToBase64Url(str: string): string {
  return bytesToBase64Url(new TextEncoder().encode(str));
}

function base64UrlToBytes(input: string): Uint8Array {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function base64UrlToString(input: string): string {
  return new TextDecoder().decode(base64UrlToBytes(input));
}

function wordArrayToBytes(wordArray: CryptoJS.lib.WordArray): Uint8Array {
  const { words, sigBytes } = wordArray;
  const bytes = new Uint8Array(sigBytes);
  for (let i = 0; i < sigBytes; i++) {
    bytes[i] = (words[i >>> 2] >>> (24 - (i % 4) * 8)) & 0xFF;
  }
  return bytes;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function computeHmacBytes(alg: 'HS256' | 'HS384' | 'HS512', signingInput: string, secret: string): Promise<Uint8Array> {
  const hasSubtle = typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.subtle?.importKey === 'function';
  const hashName = alg === 'HS256' ? 'SHA-256' : alg === 'HS384' ? 'SHA-384' : 'SHA-512';

  if (hasSubtle) {
    const key = await globalThis.crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(secret),
      { name: 'HMAC', hash: hashName },
      false,
      ['sign'],
    );
    const sig = await globalThis.crypto.subtle.sign('HMAC', key, new TextEncoder().encode(signingInput));
    return new Uint8Array(sig);
  }

  const fn = alg === 'HS256' ? CryptoJS.HmacSHA256 : alg === 'HS384' ? CryptoJS.HmacSHA384 : CryptoJS.HmacSHA512;
  return wordArrayToBytes(fn(signingInput, secret));
}

function signRs256WithForge(signingInput: string, privateKeyPem: string): Uint8Array {
  const privateKey = forge.pki.privateKeyFromPem(privateKeyPem.trim());
  const md = forge.md.sha256.create();
  md.update(signingInput, 'utf8');
  const sigStr = privateKey.sign(md);
  const bytes = new Uint8Array(sigStr.length);
  for (let i = 0; i < sigStr.length; i++) {
    bytes[i] = sigStr.charCodeAt(i);
  }
  return bytes;
}

function verifyRs256WithForge(signingInput: string, signatureBytes: Uint8Array, publicKeyPem: string): boolean {
  const trimmed = publicKeyPem.trim();
  const publicKey = trimmed.includes('PRIVATE KEY')
    ? forge.pki.setRsaPublicKey((forge.pki.privateKeyFromPem(trimmed) as any).n, (forge.pki.privateKeyFromPem(trimmed) as any).e)
    : forge.pki.publicKeyFromPem(trimmed);

  const md = forge.md.sha256.create();
  md.update(signingInput, 'utf8');
  let sigStr = '';
  for (let i = 0; i < signatureBytes.length; i++) {
    sigStr += String.fromCharCode(signatureBytes[i]);
  }
  return publicKey.verify(md.digest().bytes(), sigStr);
}

export async function generateRsaPemPair(): Promise<{ publicKeyPem: string; privateKeyPem: string }> {
  const hasSubtle = typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.subtle?.generateKey === 'function';
  if (hasSubtle) {
    try {
      const kp = await globalThis.crypto.subtle.generateKey(
        {
          name: 'RSASSA-PKCS1-v1_5',
          modulusLength: 2048,
          publicExponent: new Uint8Array([1, 0, 1]),
          hash: 'SHA-256',
        },
        true,
        ['sign', 'verify'],
      );
      const [pkcs8, spki] = await Promise.all([
        globalThis.crypto.subtle.exportKey('pkcs8', kp.privateKey),
        globalThis.crypto.subtle.exportKey('spki', kp.publicKey),
      ]);
      const toBin = (buf: ArrayBuffer) => Array.from(new Uint8Array(buf), b => String.fromCharCode(b)).join('');
      const privKey = forge.pki.privateKeyFromAsn1(forge.pki.unwrapRsaPrivateKey(forge.asn1.fromDer(forge.util.createBuffer(toBin(pkcs8)))));
      const pubKey = forge.pki.publicKeyFromAsn1(forge.asn1.fromDer(forge.util.createBuffer(toBin(spki))));
      return {
        privateKeyPem: forge.pki.privateKeyToPem(privKey).trim(),
        publicKeyPem: forge.pki.publicKeyToPem(pubKey).trim(),
      };
    }
    catch {
      // Fall back to pure-JS node-forge
    }
  }

  return new Promise((resolve, reject) => {
    forge.pki.rsa.generateKeyPair({ bits: 2048, e: 0x10001 }, (err, kp) => {
      if (err) {
        reject(err);
      }
      else {
        resolve({
          privateKeyPem: forge.pki.privateKeyToPem(kp.privateKey).trim(),
          publicKeyPem: forge.pki.publicKeyToPem(kp.publicKey).trim(),
        });
      }
    });
  });
}

export async function signJwt(params: {
  algorithm: JwtAlgorithm
  header?: Record<string, unknown>
  payload: Record<string, unknown>
  secretOrPrivateKey: string
}): Promise<string> {
  const { algorithm, payload, secretOrPrivateKey } = params;
  if (!secretOrPrivateKey.trim()) {
    throw new Error(algorithm === 'RS256' ? 'RSA private key (PEM) is required.' : 'Signing secret is required.');
  }

  const header = {
    ...(params.header ?? {}),
    alg: algorithm,
    typ: 'JWT',
  };

  const encodedHeader = stringToBase64Url(JSON.stringify(header));
  const encodedPayload = stringToBase64Url(JSON.stringify(payload));
  const signingInput = `${encodedHeader}.${encodedPayload}`;

  let sigBytes: Uint8Array;
  if (algorithm === 'RS256') {
    sigBytes = signRs256WithForge(signingInput, secretOrPrivateKey);
  }
  else {
    sigBytes = await computeHmacBytes(algorithm, signingInput, secretOrPrivateKey);
  }

  return `${signingInput}.${bytesToBase64Url(sigBytes)}`;
}

export async function verifyJwt(params: {
  token: string
  secretOrPublicKey: string
  nowSeconds?: number
}): Promise<VerifiedJwtResult> {
  const parts = params.token.trim().split('.');
  if (parts.length !== 3) {
    throw new Error('JWT must consist of 3 dot-separated parts (header.payload.signature).');
  }

  const [rawHeader, rawPayload, rawSig] = parts;
  const header = JSON.parse(base64UrlToString(rawHeader)) as Record<string, unknown>;
  const payload = JSON.parse(base64UrlToString(rawPayload)) as Record<string, unknown>;
  const algorithm = String(header.alg ?? 'unknown');
  const signingInput = `${rawHeader}.${rawPayload}`;
  const sigBytes = base64UrlToBytes(rawSig);

  let signatureValid = false;
  if (params.secretOrPublicKey.trim()) {
    if (algorithm === 'HS256' || algorithm === 'HS384' || algorithm === 'HS512') {
      const expected = await computeHmacBytes(algorithm, signingInput, params.secretOrPublicKey);
      signatureValid = constantTimeEqual(sigBytes, expected);
    }
    else if (algorithm === 'RS256') {
      try {
        signatureValid = verifyRs256WithForge(signingInput, sigBytes, params.secretOrPublicKey);
      }
      catch {
        signatureValid = false;
      }
    }
    else {
      throw new Error(`Unsupported JWT algorithm "${algorithm}". Supported: HS256, HS384, HS512, RS256.`);
    }
  }

  const now = params.nowSeconds ?? Math.floor(Date.now() / 1000);
  let timingStatus: VerifiedJwtResult['timingStatus'] = 'no-expiry';
  let timingMessage = 'No exp/nbf claim present.';

  if (typeof payload.nbf === 'number' && now < payload.nbf) {
    timingStatus = 'not-yet-valid';
    timingMessage = `Token is not valid until ${new Date(payload.nbf * 1000).toISOString()}.`;
  }
  else if (typeof payload.exp === 'number') {
    if (now >= payload.exp) {
      timingStatus = 'expired';
      timingMessage = `Token expired at ${new Date(payload.exp * 1000).toISOString()}.`;
    }
    else {
      timingStatus = 'active';
      timingMessage = `Valid until ${new Date(payload.exp * 1000).toISOString()}.`;
    }
  }

  return {
    header,
    payload,
    algorithm,
    signatureValid,
    timingStatus,
    timingMessage,
  };
}
