import { describe, expect, it } from 'vitest';
import {
  convertAcrossTimeZones,
  formatRelativeHours,
  formatUtcOffset,
  getTimeZoneOffsetMinutes,
  wallClockToDate,
} from './timezone-converter.service';

describe('timezone-converter', () => {
  it('converts wall-clock time in America/New_York to exact UTC instant and world zones', () => {
    // 2026-12-23 12:00 EST (UTC-5) => 2026-12-23T17:00:00.000Z
    const instant = wallClockToDate('2026-12-23T12:00', 'America/New_York');
    expect(instant.toISOString()).toBe('2026-12-23T17:00:00.000Z');

    const rows = convertAcrossTimeZones(instant, 'America/New_York', ['America/New_York', 'UTC', 'Asia/Tokyo'], true);
    expect(rows[0].utcOffsetLabel).toBe('UTC-05:00');
    expect(rows[0].period).toBe('business');
    expect(rows[1].timeLabel).toBe('17:00:00');
    expect(rows[1].relativeOffsetLabel).toBe('+5h');
    expect(rows[2].utcOffsetLabel).toBe('UTC+09:00');
    expect(rows[2].relativeOffsetLabel).toBe('+14h');
    expect(rows[2].period).toBe('night');
  });

  it('handles DST offset differences and formatting helpers', () => {
    const winterOffset = getTimeZoneOffsetMinutes(new Date('2026-01-15T12:00:00Z'), 'America/New_York');
    const summerOffset = getTimeZoneOffsetMinutes(new Date('2026-07-15T12:00:00Z'), 'America/New_York');
    expect(winterOffset).toBe(-300);
    expect(summerOffset).toBe(-240);

    expect(formatUtcOffset(330)).toBe('UTC+05:30');
    expect(formatRelativeHours(-180)).toBe('-3h');
    expect(formatRelativeHours(0)).toBe('Same');
  });
});
