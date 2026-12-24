import CryptoJS from 'crypto-js';

export type HashAlgorithm = 'MD5' | 'SHA-1' | 'SHA-256' | 'SHA-512';

export interface FileHashes {
  'MD5': string
  'SHA-1': string
  'SHA-256': string
  'SHA-512': string
}

export interface ChecksumVerification {
  status: 'empty' | 'match' | 'mismatch'
  matchedAlgorithm: HashAlgorithm | null
  normalizedExpected: string
}

const CHUNK_SIZE = 4 * 1024 * 1024; // 4 MiB chunks for CryptoJS streaming

function uint8ArrayToWordArray(u8: Uint8Array): CryptoJS.lib.WordArray {
  const words: number[] = [];
  for (let i = 0; i < u8.length; i += 4) {
    words.push(
      ((u8[i] ?? 0) << 24)
      | ((u8[i + 1] ?? 0) << 16)
      | ((u8[i + 2] ?? 0) << 8)
      | (u8[i + 3] ?? 0),
    );
  }
  return CryptoJS.lib.WordArray.create(words, u8.length);
}

function bufferToHex(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

function computeCryptoJsHash(data: Uint8Array, algo: 'MD5' | 'SHA1' | 'SHA256' | 'SHA512'): string {
  const hasher = CryptoJS.algo[algo].create();
  for (let offset = 0; offset < data.length; offset += CHUNK_SIZE) {
    const slice = data.subarray(offset, Math.min(offset + CHUNK_SIZE, data.length));
    hasher.update(uint8ArrayToWordArray(slice));
  }
  return hasher.finalize().toString(CryptoJS.enc.Hex);
}

export async function computeHashesFromBuffer(buffer: ArrayBuffer): Promise<FileHashes> {
  const bytes = new Uint8Array(buffer);
  const md5 = computeCryptoJsHash(bytes, 'MD5');

  const hasSubtle = typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.subtle?.digest === 'function';
  if (hasSubtle) {
    const [sha1Buf, sha256Buf, sha512Buf] = await Promise.all([
      globalThis.crypto.subtle.digest('SHA-1', buffer),
      globalThis.crypto.subtle.digest('SHA-256', buffer),
      globalThis.crypto.subtle.digest('SHA-512', buffer),
    ]);
    return {
      'MD5': md5,
      'SHA-1': bufferToHex(sha1Buf),
      'SHA-256': bufferToHex(sha256Buf),
      'SHA-512': bufferToHex(sha512Buf),
    };
  }

  return {
    'MD5': md5,
    'SHA-1': computeCryptoJsHash(bytes, 'SHA1'),
    'SHA-256': computeCryptoJsHash(bytes, 'SHA256'),
    'SHA-512': computeCryptoJsHash(bytes, 'SHA512'),
  };
}

/**
 * Extracts a hex checksum from raw input (supports plain hash or `sha256sum` lines like `<hash>  filename`).
 */
export function extractExpectedChecksum(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    return '';
  }
  // If user pasted a `sha256sum` line, take the hex token
  const tokens = trimmed.split(/\s+/);
  const hexToken = tokens.find(t => /^[a-fA-F0-9]{32,128}$/.test(t));
  return (hexToken ?? trimmed).replace(/[^a-fA-F0-9]/g, '').toLowerCase();
}

export function verifyChecksum(hashes: FileHashes | null, rawExpected: string): ChecksumVerification {
  const normalizedExpected = extractExpectedChecksum(rawExpected);
  if (!normalizedExpected) {
    return { status: 'empty', matchedAlgorithm: null, normalizedExpected: '' };
  }
  if (!hashes) {
    return { status: 'mismatch', matchedAlgorithm: null, normalizedExpected };
  }

  const algos: HashAlgorithm[] = ['MD5', 'SHA-1', 'SHA-256', 'SHA-512'];
  for (const algo of algos) {
    if (hashes[algo].toLowerCase() === normalizedExpected) {
      return { status: 'match', matchedAlgorithm: algo, normalizedExpected };
    }
  }
  return { status: 'mismatch', matchedAlgorithm: null, normalizedExpected };
}

export function formatFileSize(bytes: number): string {
  if (bytes === 0) {
    return '0 B';
  }
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / (1024 ** i);
  return `${i === 0 ? value : value.toFixed(2)} ${units[i]}`;
}
