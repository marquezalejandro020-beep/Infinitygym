export const GYM_TIME_ZONE = 'America/Guatemala';
const DAY_MS = 86_400_000;

export interface CalendarDateParts { year: number; month: number; day: number; }
export interface CalendarDateTimeParts extends CalendarDateParts { hour: number; minute: number; }

function daysInMonth(year: number, month: number): number {
  if (month < 1 || month > 12) return 0;
  if (month === 2) return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

export function parseISODate(value: string): CalendarDateParts | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const [, yearText, monthText, dayText] = match;
  const year = Number(yearText), month = Number(monthText), day = Number(dayText);
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return null;
  return { year, month, day };
}

export function isValidISODate(value: string): boolean { return parseISODate(value) !== null; }

export function parseDisplayDate(value: string): string | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value.trim());
  if (!match) return null;
  const [, day, month, year] = match;
  const canonical = `${year}-${month}-${day}`;
  return isValidISODate(canonical) ? canonical : null;
}

export function formatDateDDMMYYYY(value?: string): string {
  if (!value) return '—';
  const parts = parseISODate(value) || (() => {
    const canonical = parseDisplayDate(value);
    return canonical ? parseISODate(canonical) : null;
  })();
  return parts ? `${String(parts.day).padStart(2, '0')}/${String(parts.month).padStart(2, '0')}/${parts.year}` : 'Fecha inválida';
}

function isValidClock(hour: number, minute: number, second = 0): boolean {
  return hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59 && second >= 0 && second <= 59;
}

function localDateTimeParts(value: string): CalendarDateTimeParts | null {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?$/.exec(value);
  if (!match) return null;
  const date = parseISODate(match[1]);
  const hour = Number(match[2]), minute = Number(match[3]), second = Number(match[4] || 0);
  return date && isValidClock(hour, minute, second) ? { ...date, hour, minute } : null;
}

function zonedInstantParts(value: string): CalendarDateTimeParts | null {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(Z|([+-])(\d{2}):(\d{2}))$/.exec(value);
  if (!match || !parseISODate(match[1])) return null;
  const hour = Number(match[2]), minute = Number(match[3]), second = Number(match[4]);
  if (!isValidClock(hour, minute, second)) return null;
  if (match[6]) {
    const offsetHour = Number(match[7]), offsetMinute = Number(match[8]);
    if (offsetHour > 14 || offsetMinute > 59 || (offsetHour === 14 && offsetMinute !== 0)) return null;
  }
  const instant = new Date(value);
  if (!Number.isFinite(instant.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: GYM_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(instant);
  const get = (type: string) => Number(parts.find(part => part.type === type)?.value);
  return { year: get('year'), month: get('month'), day: get('day'), hour: get('hour'), minute: get('minute') };
}

export function parseDateTime(value: string): CalendarDateTimeParts | null {
  return localDateTimeParts(value) || zonedInstantParts(value);
}

export function formatDateTimeDDMMYYYY(value?: string): string {
  if (!value) return '—';
  const parts = parseDateTime(value);
  return parts
    ? `${String(parts.day).padStart(2, '0')}/${String(parts.month).padStart(2, '0')}/${parts.year} ${String(parts.hour).padStart(2, '0')}:${String(parts.minute).padStart(2, '0')}`
    : 'Fecha/hora inválida';
}

export function parseDisplayDateTime(value: string): string | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const [, day, month, year, hourText, minuteText] = match;
  const date = parseDisplayDate(`${day}/${month}/${year}`);
  const hour = Number(hourText), minute = Number(minuteText);
  if (!date || !isValidClock(hour, minute)) return null;
  return `${date}T${hourText}:${minuteText}`;
}

function excelSerial(parts: CalendarDateTimeParts): number {
  const date = new Date(0);
  date.setUTCHours(parts.hour, parts.minute, 0, 0);
  date.setUTCFullYear(parts.year, parts.month - 1, parts.day);
  return date.getTime() / DAY_MS + 25_569;
}

/** Date-only values remain calendar dates; they are never parsed as local instants. */
export function isoDateToExcelSerial(value?: string): number | '' {
  if (!value) return '';
  const parts = parseISODate(value);
  if (!parts) throw new Error(`Fecha inválida para exportar: ${value}`);
  return excelSerial({ ...parts, hour: 0, minute: 0 });
}

/** Naive local date-times retain their wall clock; offset timestamps are rendered in Guatemala time. */
export function isoDateTimeToExcelSerial(value?: string): number | '' {
  if (!value) return '';
  const parts = parseDateTime(value);
  if (!parts) throw new Error(`Fecha y hora inválida para exportar: ${value}`);
  return excelSerial(parts);
}

export function calendarDateOfDateTime(value: string): string | null {
  const parts = parseDateTime(value);
  return parts ? `${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}` : null;
}

function dateTimePartsAt(date: Date, timeZone: string): CalendarDateTimeParts & { second: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find(part => part.type === type)?.value);
  return { year: get('year'), month: get('month'), day: get('day'), hour: get('hour'), minute: get('minute'), second: get('second') };
}

export function todayISO(timeZone = GYM_TIME_ZONE, now = new Date()): string {
  const { year, month, day } = dateTimePartsAt(now, timeZone);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function dateTimeISOInZone(now = new Date(), timeZone = GYM_TIME_ZONE): string {
  const { year, month, day, hour, minute } = dateTimePartsAt(now, timeZone);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export function timeInZone(now = new Date(), timeZone = GYM_TIME_ZONE): string {
  const { hour, minute } = dateTimePartsAt(now, timeZone);
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export function addCalendarDays(value: string, days: number): string {
  const parts = parseISODate(value);
  if (!parts || !Number.isInteger(days)) throw new Error(`No se puede calcular desde una fecha inválida: ${value}`);
  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(parts.year, parts.month - 1, parts.day + days);
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
}
