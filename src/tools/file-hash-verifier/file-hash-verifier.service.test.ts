import { describe, expect, it } from 'vitest';
import {
  computeHashesFromBuffer,
  extractExpectedChecksum,
  formatFileSize,
  verifyChecksum,
} from './file-hash-verifier.service';

describe('file-hash-verifier', () => {
  it('computes accurate MD5, SHA-1, SHA-256, and SHA-512 digests for known bytes', async () => {
    const encoder = new TextEncoder();
    const buf = encoder.encode('hello world').buffer;
    const hashes = await computeHashesFromBuffer(buf);

    expect(hashes.MD5).toBe('5eb63bbbe01eeed093cb22bb8f5acdc3');
    expect(hashes['SHA-1']).toBe('2aae6c35c94fcfb415dbe95f408b9ce91ee846ed');
    expect(hashes['SHA-256']).toBe('b94d27b9934d3e08a52e52d7da7dabfac484efe37a5380ee9088f7ace2efcde9');
    expect(hashes['SHA-512']).toBe(
      '309ecc489c12d6eb4cc40f50c902f2b4d0ed77ee511a7c7a9bcd3ca86d4cd86f989dd35bc5ff499670da34255b45b0cfd830e81f605dcf7dc5542e93ae9cd76f',
    );
  });

  it('verifies plain and sha256sum-formatted checksums case-insensitively', async () => {
    const buf = new TextEncoder().encode('hello world').buffer;
    const hashes = await computeHashesFromBuffer(buf);

    const match = verifyChecksum(hashes, 'B94D27B9934D3E08A52E52D7DA7DABFAC484EFE37A5380EE9088F7ACE2EFCDE9  test.bin');
    expect(match.status).toBe('match');
    expect(match.matchedAlgorithm).toBe('SHA-256');

    const mismatch = verifyChecksum(hashes, '00000000000000000000000000000000');
    expect(mismatch.status).toBe('mismatch');

    const empty = verifyChecksum(hashes, '   ');
    expect(empty.status).toBe('empty');
  });

  it('extracts expected checksum and formats byte sizes', () => {
    expect(extractExpectedChecksum('5eb63bbbe01eeed093cb22bb8f5acdc3  file.tar.gz')).toBe('5eb63bbbe01eeed093cb22bb8f5acdc3');
    expect(formatFileSize(0)).toBe('0 B');
    expect(formatFileSize(512)).toBe('512 B');
    expect(formatFileSize(1536)).toBe('1.50 KB');
  });
});
