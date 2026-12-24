export interface TimezoneConversionRow {
  timeZone: string
  dateLabel: string
  timeLabel: string
  utcOffsetLabel: string
  offsetMinutes: number
  relativeOffsetLabel: string
  hour24: number
  period: 'business' | 'shoulder' | 'night'
  periodLabel: string
}

export const DEFAULT_WORLD_TIMEZONES = [
  'UTC',
  'America/Los_Angeles',
  'America/New_York',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Australia/Sydney',
];

const FALLBACK_TIMEZONES = [
  'UTC',
  'Pacific/Honolulu',
  'America/Anchorage',
  'America/Los_Angeles',
  'America/Denver',
  'America/Chicago',
  'America/New_York',
  'America/Toronto',
  'America/Sao_Paulo',
  'Europe/London',
  'Europe/Dublin',
  'Europe/Paris',
  'Europe/Berlin',
  'Europe/Amsterdam',
  'Europe/Stockholm',
  'Europe/Athens',
  'Africa/Johannesburg',
  'Asia/Dubai',
  'Asia/Kolkata',
  'Asia/Bangkok',
  'Asia/Singapore',
  'Asia/Shanghai',
  'Asia/Hong_Kong',
  'Asia/Seoul',
  'Asia/Tokyo',
  'Australia/Melbourne',
  'Australia/Sydney',
  'Pacific/Auckland',
];

export function getSupportedTimeZones(): string[] {
  try {
    const fn = (Intl as any).supportedValuesOf;
    if (typeof fn === 'function') {
      const zones = fn('timeZone') as string[];
      return zones.includes('UTC') ? zones : ['UTC', ...zones];
    }
  }
  catch {
    // Fallback below
  }
  return FALLBACK_TIMEZONES;
}

export function getLocalTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  }
  catch {
    return 'UTC';
  }
}

/**
 * Computes the UTC offset in minutes for an instant in a given IANA timezone.
 * Positive values mean ahead of UTC (e.g. Asia/Tokyo = +540, America/New_York = -300).
 */
export function getTimeZoneOffsetMinutes(date: Date, timeZone: string): number {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });

  const parts = formatter.formatToParts(date);
  const get = (type: string) => Number(parts.find(p => p.type === type)?.value ?? 0);

  const asUtcMs = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  const truncatedDateMs = Math.floor(date.getTime() / 1000) * 1000;
  return Math.round((asUtcMs - truncatedDateMs) / 60_000);
}

export function formatUtcOffset(offsetMinutes: number): string {
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMinutes);
  const hours = String(Math.floor(abs / 60)).padStart(2, '0');
  const mins = String(abs % 60).padStart(2, '0');
  return `UTC${sign}${hours}:${mins}`;
}

export function formatRelativeHours(diffMinutes: number): string {
  if (diffMinutes === 0) {
    return 'Same';
  }
  const sign = diffMinutes > 0 ? '+' : '-';
  const abs = Math.abs(diffMinutes);
  const hours = Math.floor(abs / 60);
  const mins = abs % 60;
  return mins === 0 ? `${sign}${hours}h` : `${sign}${hours}h ${mins}m`;
}

/**
 * Converts a local wall-clock date/time string ("YYYY-MM-DDTHH:mm") interpreted
 * in `sourceTimeZone` into an exact UTC Date instant (handles DST transitions).
 */
export function wallClockToDate(dateTimeLocal: string, sourceTimeZone: string): Date {
  const match = dateTimeLocal.trim().match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!match) {
    throw new Error('Invalid date/time format (expected YYYY-MM-DDTHH:mm).');
  }
  const [, y, mo, d, h, mi, s] = match;
  const guessUtcMs = Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s ?? 0));

  // Two-pass fixed-point refinement handles DST boundaries cleanly
  let offset = getTimeZoneOffsetMinutes(new Date(guessUtcMs), sourceTimeZone);
  let candidate = new Date(guessUtcMs - offset * 60_000);
  const refinedOffset = getTimeZoneOffsetMinutes(candidate, sourceTimeZone);
  if (refinedOffset !== offset) {
    offset = refinedOffset;
    candidate = new Date(guessUtcMs - offset * 60_000);
  }
  return candidate;
}

export function dateToWallClockInput(date: Date, timeZone: string): string {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const parts = formatter.formatToParts(date);
  const get = (type: string) => parts.find(p => p.type === type)?.value ?? '00';
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`;
}

export function convertAcrossTimeZones(
  date: Date,
  sourceTimeZone: string,
  targetTimeZones: string[],
  use24Hour = true,
): TimezoneConversionRow[] {
  const sourceOffset = getTimeZoneOffsetMinutes(date, sourceTimeZone);

  return targetTimeZones.map((tz) => {
    const offsetMinutes = getTimeZoneOffsetMinutes(date, tz);
    const dateLabel = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      weekday: 'short',
      year: 'numeric',
      month: 'short',
      day: '2-digit',
    }).format(date);

    const timeLabel = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: !use24Hour,
    }).format(date);

    const hourParts = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hour: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(date);
    const hour24 = Number(hourParts.find(p => p.type === 'hour')?.value ?? 0);

    let period: TimezoneConversionRow['period'] = 'night';
    let periodLabel = 'Night';
    if (hour24 >= 9 && hour24 < 17) {
      period = 'business';
      periodLabel = 'Business hours';
    }
    else if ((hour24 >= 7 && hour24 < 9) || (hour24 >= 17 && hour24 < 21)) {
      period = 'shoulder';
      periodLabel = hour24 < 9 ? 'Early morning' : 'Evening';
    }

    return {
      timeZone: tz,
      dateLabel,
      timeLabel,
      utcOffsetLabel: formatUtcOffset(offsetMinutes),
      offsetMinutes,
      relativeOffsetLabel: formatRelativeHours(offsetMinutes - sourceOffset),
      hour24,
      period,
      periodLabel,
    };
  });
}
