import { describe, expect, it } from 'vitest';
import {
  calculateTransferSeconds,
  convertBytesToAllUnits,
  formatTransferDuration,
  toBytes,
} from './data-transfer-calculator.service';

describe('data-transfer-calculator', () => {
  it('converts between SI decimal and IEC binary storage units accurately', () => {
    const oneGiB = toBytes(1, 'GiB');
    expect(oneGiB).toBe(1073741824);

    const all = convertBytesToAllUnits(oneGiB);
    expect(all.binary.find(u => u.unit === 'MiB')?.value).toBe(1024);
    expect(all.decimal.find(u => u.unit === 'GB')?.value).toBeCloseTo(1.073741824, 6);
  });

  it('calculates transfer duration with and without protocol overhead', () => {
    // 1 GB (1e9 bytes) at 1 Gbps (1e9/8 = 125e6 B/s) with 0% overhead = 8 seconds
    const zeroOverhead = calculateTransferSeconds(1e9, 1, 'Gbps', 0);
    expect(zeroOverhead.seconds).toBeCloseTo(8, 5);

    const with10Overhead = calculateTransferSeconds(1e9, 1, 'Gbps', 10);
    expect(with10Overhead.seconds).toBeCloseTo(8 / 0.9, 5);
  });

  it('formats durations cleanly', () => {
    expect(formatTransferDuration(0.25)).toBe('250 ms');
    expect(formatTransferDuration(45)).toBe('45s');
    expect(formatTransferDuration(3665)).toBe('1h 1m 5s');
    expect(formatTransferDuration(90000)).toBe('1d 1h');
  });
});
