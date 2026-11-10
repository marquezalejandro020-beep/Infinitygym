/** Formats date-only ISO values without converting them through the user's timezone. */
export function formatDateDDMMYYYY(value?: string): string {
  if (!value) return '—';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value;
}

/** Formats stored local date-time values while preserving the effective calendar date. */
export function formatDateTimeDDMMYYYY(value?: string): string {
  if (!value) return '—';
  const match = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(value);
  if (!match) return formatDateDDMMYYYY(value);
  return `${match[3]}/${match[2]}/${match[1]} ${match[4]}:${match[5]}`;
}

/** Converts a date-only ISO value to an Excel serial date (Excel's 1900 date system). */
export function isoDateToExcelSerial(value?: string): number | '' {
  if (!value) return '';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return '';
  const [, year, month, day] = match;
  return Date.UTC(Number(year), Number(month) - 1, Number(day)) / 86_400_000 + 25_569;
}

export function isoDateTimeToExcelSerial(value?: string): number | '' {
  if (!value) return '';
  const match = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(value);
  if (!match) return isoDateToExcelSerial(value.slice(0, 10));
  const [, year, month, day, hour, minute] = match;
  return Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute)) / 86_400_000 + 25_569;
}
