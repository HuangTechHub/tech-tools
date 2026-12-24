import { describe, expect, it } from 'vitest';
import {
  analyzeIpv6Subnet,
  bigIntToCompressedIpv6,
  bigIntToExpandedIpv6,
  parseIpv6ToBigInt,
  splitIpv6Subnet,
} from './ipv6-subnet-calculator.service';

describe('ipv6-subnet-calculator', () => {
  it('compresses and expands IPv6 addresses according to RFC 5952', () => {
    const val = parseIpv6ToBigInt('2001:0db8:0000:0000:0000:ff00:0042:8329');
    expect(bigIntToCompressedIpv6(val)).toBe('2001:db8::ff00:42:8329');
    expect(bigIntToExpandedIpv6(val)).toBe('2001:0db8:0000:0000:0000:ff00:0042:8329');
  });

  it('analyzes CIDR range, scope, reverse DNS, and embedded IPv4', () => {
    const info = analyzeIpv6Subnet('2001:db8:abcd:0012::1/64');
    expect(info.networkCompressed).toBe('2001:db8:abcd:12::/64');
    expect(info.firstAddress).toBe('2001:db8:abcd:12::');
    expect(info.lastAddress).toBe('2001:db8:abcd:12:ffff:ffff:ffff:ffff');
    expect(info.totalAddressesPower).toBe('2^64');
    expect(info.addressType).toContain('Documentation');
    expect(info.reverseDns.endsWith('.ip6.arpa')).toBe(true);

    const mapped = analyzeIpv6Subnet('::ffff:192.0.2.128/96');
    expect(mapped.ipv4Mapped).toBe('192.0.2.128');
    expect(mapped.addressType).toContain('IPv4-Mapped');
  });

  it('splits a subnet into child prefixes', () => {
    const split = splitIpv6Subnet('2001:db8::/48', 50, 16);
    expect(split.totalSubnets).toBe('4');
    expect(split.subnets.map(s => s.cidr)).toEqual([
      '2001:db8::/50',
      '2001:db8:0:4000::/50',
      '2001:db8:0:8000::/50',
      '2001:db8:0:c000::/50',
    ]);
  });

  it('rejects malformed IPv6 strings', () => {
    expect(() => analyzeIpv6Subnet('2001::db8::1/64')).toThrow();
    expect(() => analyzeIpv6Subnet('2001:db8::1/129')).toThrow();
  });
});
