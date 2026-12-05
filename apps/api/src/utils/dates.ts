import { Temporal } from '@js-temporal/polyfill';
import { BadRequestException } from '@nestjs/common';

export function localDate(date: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat('en', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
  return ['year', 'month', 'day'].map(type => parts.find(part => part.type === type)!.value).join('-');
}

export function offsetDate(day: string, days: number) {
  const date = new Date(day + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function startOfWeek(day: string) {
  const date = new Date(day + 'T00:00:00Z');
  const mondayOffset = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - mondayOffset);
  return date.toISOString().slice(0, 10);
}

export function nextDate(day: string, frequency: 'DAILY' | 'WEEKLY' | 'MONTHLY', anchorDay?: number) {
  if (frequency !== 'MONTHLY') return offsetDate(day, frequency === 'DAILY' ? 1 : 7);
  const date = new Date(day + 'T00:00:00Z');
  const next = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1));
  const last = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate();
  next.setUTCDate(Math.min(last, anchorDay ?? date.getUTCDate()));
  return next.toISOString().slice(0, 10);
}

export function timezoneIsValid(timezone: string) {
  try {
    new Intl.DateTimeFormat('en', { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}

export function reminderAt(wallTime: string, timezone: string) {
  try {
    const zoned = Temporal.PlainDateTime.from(wallTime).toZonedDateTime(timezone);
    return new Date(zoned.epochMilliseconds);
  } catch {
    throw new BadRequestException('Choose a valid reminder date and time.');
  }
}
