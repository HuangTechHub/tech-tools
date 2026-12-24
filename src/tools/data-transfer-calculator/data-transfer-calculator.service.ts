export type StorageUnit =
  | 'B'
  | 'KB'
  | 'MB'
  | 'GB'
  | 'TB'
  | 'PB'
  | 'KiB'
  | 'MiB'
  | 'GiB'
  | 'TiB'
  | 'PiB';

export type BandwidthUnit = 'Kbps' | 'Mbps' | 'Gbps' | 'KB/s' | 'MB/s' | 'GB/s';

export const STORAGE_UNIT_BYTES: Record<StorageUnit, number> = {
  B: 1,
  KB: 1e3,
  MB: 1e6,
  GB: 1e9,
  TB: 1e12,
  PB: 1e15,
  KiB: 1024,
  MiB: 1024 ** 2,
  GiB: 1024 ** 3,
  TiB: 1024 ** 4,
  PiB: 1024 ** 5,
};

export const BANDWIDTH_UNIT_BYTES_PER_SEC: Record<BandwidthUnit, number> = {
  'Kbps': 1e3 / 8,
  'Mbps': 1e6 / 8,
  'Gbps': 1e9 / 8,
  'KB/s': 1e3,
  'MB/s': 1e6,
  'GB/s': 1e9,
};

export const COMMON_BANDWIDTH_PRESETS: Array<{ label: string; speed: number; unit: BandwidthUnit }> = [
  { label: '50 Mbps (Broadband)', speed: 50, unit: 'Mbps' },
  { label: '100 Mbps (Fast Ethernet)', speed: 100, unit: 'Mbps' },
  { label: '300 Mbps (Fiber)', speed: 300, unit: 'Mbps' },
  { label: '1 Gbps (Gigabit LAN / Fiber)', speed: 1, unit: 'Gbps' },
  { label: '2.5 Gbps (2.5GbE LAN)', speed: 2.5, unit: 'Gbps' },
  { label: '10 Gbps (10GbE LAN)', speed: 10, unit: 'Gbps' },
  { label: '550 MB/s (SATA SSD)', speed: 550, unit: 'MB/s' },
  { label: '3.5 GB/s (NVMe Gen3)', speed: 3.5, unit: 'GB/s' },
];

export function toBytes(size: number, unit: StorageUnit): number {
  if (!Number.isFinite(size) || size < 0) {
    return 0;
  }
  return size * STORAGE_UNIT_BYTES[unit];
}

export function convertBytesToAllUnits(bytes: number): {
  decimal: Array<{ unit: StorageUnit; value: number; formatted: string }>
  binary: Array<{ unit: StorageUnit; value: number; formatted: string }>
} {
  const formatVal = (val: number): string => {
    if (val === 0) {
      return '0';
    }
    if (val >= 1000) {
      return val.toLocaleString('en-US', { maximumFractionDigits: 2 });
    }
    if (val >= 1) {
      return val.toLocaleString('en-US', { maximumFractionDigits: 4 });
    }
    if (val >= 0.0001) {
      return val.toFixed(6).replace(/0+$/, '').replace(/\.$/, '');
    }
    return val.toExponential(3);
  };

  const decimalUnits: StorageUnit[] = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  const binaryUnits: StorageUnit[] = ['B', 'KiB', 'MiB', 'GiB', 'TiB', 'PiB'];

  return {
    decimal: decimalUnits.map((unit) => {
      const value = bytes / STORAGE_UNIT_BYTES[unit];
      return { unit, value, formatted: formatVal(value) };
    }),
    binary: binaryUnits.map((unit) => {
      const value = bytes / STORAGE_UNIT_BYTES[unit];
      return { unit, value, formatted: formatVal(value) };
    }),
  };
}

export function calculateTransferSeconds(
  bytes: number,
  speed: number,
  unit: BandwidthUnit,
  overheadPercent = 0,
): { seconds: number; effectiveBytesPerSec: number } {
  if (!Number.isFinite(bytes) || bytes <= 0 || !Number.isFinite(speed) || speed <= 0) {
    return { seconds: 0, effectiveBytesPerSec: 0 };
  }
  const clampedOverhead = Math.max(0, Math.min(90, overheadPercent));
  const rawBytesPerSec = speed * BANDWIDTH_UNIT_BYTES_PER_SEC[unit];
  const effectiveBytesPerSec = rawBytesPerSec * (1 - clampedOverhead / 100);
  return {
    seconds: bytes / effectiveBytesPerSec,
    effectiveBytesPerSec,
  };
}

export function formatTransferDuration(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) {
    return '0s';
  }
  if (totalSeconds < 1) {
    return `${Math.round(totalSeconds * 1000)} ms`;
  }
  if (totalSeconds < 60) {
    return `${totalSeconds.toFixed(1).replace(/\.0$/, '')}s`;
  }
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = Math.round(totalSeconds % 60);

  const parts: string[] = [];
  if (days > 0) {
    parts.push(`${days}d`);
  }
  if (hours > 0) {
    parts.push(`${hours}h`);
  }
  if (minutes > 0) {
    parts.push(`${minutes}m`);
  }
  if (seconds > 0 && days === 0) {
    parts.push(`${seconds}s`);
  }
  return parts.join(' ') || '0s';
}
