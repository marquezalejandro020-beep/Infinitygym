import { useEffect, useState } from 'react';
import { formatDateDDMMYYYY, formatDateTimeDDMMYYYY } from '../utils/dateFormatting';

function parseDate(value: string) {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value.trim());
  if (!match) return '';
  const [, day, month, year] = match;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  return date.getUTCFullYear() === Number(year) && date.getUTCMonth() === Number(month) - 1 && date.getUTCDate() === Number(day) ? `${year}-${month}-${day}` : '';
}

function parseDateTime(value: string) {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2})$/.exec(value.trim());
  if (!match) return '';
  const [, day, month, year, hour, minute] = match;
  const date = parseDate(`${day}/${month}/${year}`);
  if (!date || Number(hour) > 23 || Number(minute) > 59) return '';
  return `${date}T${hour}:${minute}`;
}

export function DateInput({ value, onChange, required, disabled, readOnly, min, ariaLabel, dateTime = false }: {
  value: string; onChange: (value: string) => void; required?: boolean; disabled?: boolean; readOnly?: boolean; min?: string; ariaLabel?: string; dateTime?: boolean;
}) {
  const display = dateTime ? formatDateTimeDDMMYYYY : formatDateDDMMYYYY;
  const parse = dateTime ? parseDateTime : parseDate;
  const [draft, setDraft] = useState(value ? display(value) : '');
  useEffect(() => setDraft(value ? display(value) : ''), [value, dateTime]);
  return <input type="text" inputMode="numeric" autoComplete="off" placeholder={dateTime ? 'DD/MM/AAAA HH:mm' : 'DD/MM/AAAA'}
    aria-label={ariaLabel} required={required} disabled={disabled} readOnly={readOnly} value={draft}
    onChange={event => {
      const next = event.target.value; setDraft(next);
      const parsed = parse(next);
      const beforeMinimum = Boolean(parsed && min && parsed.slice(0, 10) < min.slice(0, 10));
      event.currentTarget.setCustomValidity(next && !parsed ? (dateTime ? 'Usa el formato DD/MM/AAAA HH:mm.' : 'Usa el formato DD/MM/AAAA.') : beforeMinimum ? 'La fecha no puede ser anterior a la fecha mínima.' : '');
      if ((parsed && !beforeMinimum) || !next) onChange(parsed);
    }}
    onBlur={event => { const parsed = parse(draft); if (draft && (!parsed || (min && parsed.slice(0, 10) < min.slice(0, 10)))) { setDraft(value ? display(value) : ''); event.currentTarget.setCustomValidity(''); } }}
  />;
}
