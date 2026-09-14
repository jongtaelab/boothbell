const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;
const SEOUL_OFFSET = "+09:00";
const END_BUFFER_HOURS = 6;

function parseSeoulDate(value: string): Date | null {
  const match = DATE_ONLY.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(`${value}T00:00:00${SEOUL_OFFSET}`);
  if (Number.isNaN(parsed.getTime())) return null;

  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(parsed);
  const actual = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return Number(actual.year) === year && Number(actual.month) === month && Number(actual.day) === day
    ? parsed
    : null;
}

export function festivalPeriod(startDate: string, days: number): { start: Date; end: Date } | null {
  const start = parseSeoulDate(startDate);
  if (!start || !Number.isInteger(days) || days < 1 || days > 31) return null;
  return {
    start,
    end: new Date(start.getTime() + (days * 24 + END_BUFFER_HOURS) * 60 * 60 * 1000),
  };
}

const PERIOD_FORMAT = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  month: "long",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function festivalPeriodLabel(startDate: string, days: number): string | null {
  const period = festivalPeriod(startDate, days);
  if (!period) return null;
  return `${PERIOD_FORMAT.format(period.start)} ~ ${PERIOD_FORMAT.format(period.end)}`;
}

export function todayInSeoul(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}
