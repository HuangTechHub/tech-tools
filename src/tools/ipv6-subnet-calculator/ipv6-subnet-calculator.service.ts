export interface Ipv6SubnetInfo {
  input: string
  prefixLength: number
  compressed: string
  expanded: string
  networkCompressed: string
  networkExpanded: string
  firstAddress: string
  lastAddress: string
  subnetMask: string
  totalAddresses: string
  totalAddressesPower: string
  addressType: string
  decimalValue: string
  reverseDns: string
  ipv4Mapped: string | null
}

const MAX_IPV6 = (1n << 128n) - 1n;

function parseIpv4ToUint32(ipv4: string): number | null {
  const parts = ipv4.split('.');
  if (parts.length !== 4) {
    return null;
  }
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) {
      return null;
    }
    const num = Number(part);
    if (num < 0 || num > 255) {
      return null;
    }
    value = (value << 8) | num;
  }
  return value >>> 0;
}

export function parseIpv6ToBigInt(rawAddr: string): bigint {
  let addr = rawAddr.trim().toLowerCase();
  // Strip zone index if present (e.g. fe80::1%eth0)
  const zoneIdx = addr.indexOf('%');
  if (zoneIdx !== -1) {
    addr = addr.slice(0, zoneIdx);
  }
  if (!addr) {
    throw new Error('IPv6 address is empty.');
  }

  // Handle embedded IPv4 suffix (e.g. ::ffff:192.0.2.128)
  if (addr.includes('.')) {
    const lastColon = addr.lastIndexOf(':');
    if (lastColon === -1) {
      throw new Error('Invalid IPv6 address.');
    }
    const ipv4Part = addr.slice(lastColon + 1);
    const v4 = parseIpv4ToUint32(ipv4Part);
    if (v4 === null) {
      throw new Error(`Invalid embedded IPv4 segment "${ipv4Part}".`);
    }
    const hi = ((v4 >>> 16) & 0xFFFF).toString(16);
    const lo = (v4 & 0xFFFF).toString(16);
    addr = `${addr.slice(0, lastColon + 1)}${hi}:${lo}`;
  }

  const doubleColonParts = addr.split('::');
  if (doubleColonParts.length > 2) {
    throw new Error('IPv6 address cannot contain more than one "::".');
  }

  let groups: string[];
  if (doubleColonParts.length === 2) {
    const left = doubleColonParts[0] ? doubleColonParts[0].split(':') : [];
    const right = doubleColonParts[1] ? doubleColonParts[1].split(':') : [];
    const missing = 8 - (left.length + right.length);
    if (missing < 1) {
      throw new Error('Too many groups in compressed IPv6 address.');
    }
    groups = [...left, ...Array.from({ length: missing }, () => '0'), ...right];
  }
  else {
    groups = addr.split(':');
    if (groups.length !== 8) {
      throw new Error('Uncompressed IPv6 address must have exactly 8 groups.');
    }
  }

  let result = 0n;
  for (const g of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) {
      throw new Error(`Invalid hexadecimal group "${g}".`);
    }
    result = (result << 16n) | BigInt(Number.parseInt(g, 16));
  }
  return result;
}

export function bigIntToExpandedIpv6(value: bigint): string {
  const groups: string[] = [];
  for (let i = 7; i >= 0; i--) {
    const group = Number((value >> BigInt(i * 16)) & 0xFFFFn);
    groups.push(group.toString(16).padStart(4, '0'));
  }
  return groups.join(':');
}

/**
 * Formats a 128-bit IPv6 integer in canonical RFC 5952 compressed notation.
 */
export function bigIntToCompressedIpv6(value: bigint): string {
  const groups: string[] = [];
  for (let i = 7; i >= 0; i--) {
    const group = Number((value >> BigInt(i * 16)) & 0xFFFFn);
    groups.push(group.toString(16));
  }

  // Find longest run of consecutive '0' groups (length >= 2)
  let bestStart = -1;
  let bestLen = 0;
  let curStart = -1;
  let curLen = 0;

  for (let i = 0; i < 8; i++) {
    if (groups[i] === '0') {
      if (curStart === -1) {
        curStart = i;
        curLen = 1;
      }
      else {
        curLen++;
      }
      if (curLen > bestLen) {
        bestStart = curStart;
        bestLen = curLen;
      }
    }
    else {
      curStart = -1;
      curLen = 0;
    }
  }

  if (bestLen < 2) {
    return groups.join(':');
  }

  const left = groups.slice(0, bestStart).join(':');
  const right = groups.slice(bestStart + bestLen).join(':');
  return `${left}::${right}`;
}

export function classifyIpv6Address(value: bigint): string {
  if (value === 0n) {
    return 'Unspecified (::/128)';
  }
  if (value === 1n) {
    return 'Loopback (::1/128)';
  }
  if ((value >> 32n) === 0xFFFFn) {
    return 'IPv4-Mapped (::ffff:0:0/96)';
  }
  if ((value >> 96n) === 0x20010DB8n) {
    return 'Documentation (2001:db8::/32)';
  }
  if ((value >> 120n) === 0xFFn) {
    return 'Multicast (ff00::/8)';
  }
  if ((value >> 118n) === 0x3FAn) {
    return 'Link-Local Unicast (fe80::/10)';
  }
  if ((value >> 121n) === 0x7En) {
    return 'Unique Local Address / ULA (fc00::/7)';
  }
  if ((value >> 125n) === 0x1n) {
    return 'Global Unicast (2000::/3)';
  }
  return 'Reserved / Special-Purpose';
}

export function extractIpv4Mapped(value: bigint): string | null {
  if ((value >> 32n) !== 0xFFFFn) {
    return null;
  }
  const v4 = Number(value & 0xFFFFFFFFn);
  return `${(v4 >>> 24) & 255}.${(v4 >>> 16) & 255}.${(v4 >>> 8) & 255}.${v4 & 255}`;
}

export function toReverseDns(value: bigint): string {
  const hex = value.toString(16).padStart(32, '0');
  return `${hex.split('').reverse().join('.')}.ip6.arpa`;
}

function formatBigIntWithCommas(n: bigint): string {
  return n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export function analyzeIpv6Subnet(input: string, fallbackPrefix = 64): Ipv6SubnetInfo {
  const trimmed = input.trim();
  if (!trimmed) {
    throw new Error('Please enter an IPv6 address or CIDR block.');
  }

  let addrPart = trimmed;
  let prefixLength = fallbackPrefix;

  if (trimmed.includes('/')) {
    const parts = trimmed.split('/');
    if (parts.length !== 2) {
      throw new Error('Invalid CIDR notation.');
    }
    addrPart = parts[0];
    if (!/^\d{1,3}$/.test(parts[1].trim())) {
      throw new Error('Prefix length must be an integer between 0 and 128.');
    }
    prefixLength = Number(parts[1].trim());
  }

  if (!Number.isInteger(prefixLength) || prefixLength < 0 || prefixLength > 128) {
    throw new Error('Prefix length must be between 0 and 128.');
  }

  const addrBigInt = parseIpv6ToBigInt(addrPart);
  const hostBits = 128 - prefixLength;
  const mask = prefixLength === 0 ? 0n : (MAX_IPV6 << BigInt(hostBits)) & MAX_IPV6;
  const network = addrBigInt & mask;
  const hostMask = hostBits === 128 ? MAX_IPV6 : (1n << BigInt(hostBits)) - 1n;
  const last = network | hostMask;
  const totalCount = 1n << BigInt(hostBits);

  return {
    input: `${bigIntToCompressedIpv6(addrBigInt)}/${prefixLength}`,
    prefixLength,
    compressed: bigIntToCompressedIpv6(addrBigInt),
    expanded: bigIntToExpandedIpv6(addrBigInt),
    networkCompressed: `${bigIntToCompressedIpv6(network)}/${prefixLength}`,
    networkExpanded: bigIntToExpandedIpv6(network),
    firstAddress: bigIntToCompressedIpv6(network),
    lastAddress: bigIntToCompressedIpv6(last),
    subnetMask: bigIntToExpandedIpv6(mask),
    totalAddresses: formatBigIntWithCommas(totalCount),
    totalAddressesPower: `2^${hostBits}`,
    addressType: classifyIpv6Address(addrBigInt),
    decimalValue: addrBigInt.toString(),
    reverseDns: toReverseDns(addrBigInt),
    ipv4Mapped: extractIpv4Mapped(addrBigInt),
  };
}

export function splitIpv6Subnet(
  cidr: string,
  targetPrefix: number,
  limit = 16,
): { totalSubnets: string; subnets: Array<{ index: number; cidr: string; range: string }> } {
  const info = analyzeIpv6Subnet(cidr);
  if (targetPrefix <= info.prefixLength || targetPrefix > 128) {
    throw new Error(`Target prefix must be between /${info.prefixLength + 1} and /128.`);
  }

  const baseNetwork = parseIpv6ToBigInt(info.networkExpanded);
  const diffBits = targetPrefix - info.prefixLength;
  const totalSubnets = 1n << BigInt(diffBits);
  const childSize = 1n << BigInt(128 - targetPrefix);
  const count = totalSubnets < BigInt(limit) ? Number(totalSubnets) : limit;

  const subnets: Array<{ index: number; cidr: string; range: string }> = [];
  for (let i = 0; i < count; i++) {
    const start = baseNetwork + BigInt(i) * childSize;
    const end = start + childSize - 1n;
    subnets.push({
      index: i + 1,
      cidr: `${bigIntToCompressedIpv6(start)}/${targetPrefix}`,
      range: `${bigIntToCompressedIpv6(start)} – ${bigIntToCompressedIpv6(end)}`,
    });
  }

  return {
    totalSubnets: formatBigIntWithCommas(totalSubnets),
    subnets,
  };
}
