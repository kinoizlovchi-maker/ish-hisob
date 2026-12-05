export const WORK_TIME_ZONE = 'Asia/Tashkent';

const dateFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: WORK_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
});
const clock = new Intl.DateTimeFormat('en-GB', {
  timeZone: WORK_TIME_ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

export function workDate(value: Date | number = new Date()): string {
  const parts = dateFormat.formatToParts(value);
  const part = (type: string) => parts.find((entry) => entry.type === type)?.value;
  return [part('year'), part('month'), part('day')].join('-');
}

export function workTime(value: Date | number): string {
  return clock.format(value);
}

export function workDateLabel(value: Date | number, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat('uz-UZ', { ...options, timeZone: WORK_TIME_ZONE }).format(value);
}

// UTC dates here represent calendar labels independent of the device time zone.
export function calendarDate(year: number, month: number, day: number): string {
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  return date.toISOString().slice(0, 10);
}

export function calendarParts(date: string) {
  const [year, month, day] = date.split('-').map(Number);
  return { year, month, day };
}

export function isCalendarDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const { year, month, day } = calendarParts(date);
  return year > 0 && calendarDate(year, month, day) === date;
}

export function daysInMonth(year: number, month: number): number {
  return calendarParts(calendarDate(year, month + 1, 0)).day;
}

export function addCalendarDays(date: string, count: number): string {
  const { year, month, day } = calendarParts(date);
  return calendarDate(year, month, day + count);
}

export function workInstant(date: string, time: string): Date {
  if (!isCalendarDate(date) || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    throw new Error('Sana yoki vaqt noto‘g‘ri.');
  }
  const wall = Date.parse(date + 'T' + time + ':00Z');
  const displayed = Date.parse(workDate(wall) + 'T' + workTime(wall) + ':00Z');
  const instant = new Date(wall - (displayed - wall));
  if (workDate(instant) !== date || workTime(instant) !== time) {
    throw new Error('Tanlangan mahalliy vaqt mavjud emas.');
  }
  return instant;
}

export function roundToHalfHour(value: Date): Date {
  return new Date(Math.round(value.getTime() / 1_800_000) * 1_800_000);
}
