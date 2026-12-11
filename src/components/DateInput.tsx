import { useEffect, useRef, useState } from 'react';
import {
  formatDateDDMMYYYY, formatDateTimeDDMMYYYY, isValidISODate,
  parseDisplayDate, parseDisplayDateTime,
} from '../utils/dateFormatting';

export function DateInput({ value, onChange, required, disabled, readOnly, min, ariaLabel, dateTime = false }: {
  value: string; onChange: (value: string) => void; required?: boolean; disabled?: boolean; readOnly?: boolean; min?: string; ariaLabel?: string; dateTime?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const display = dateTime ? formatDateTimeDDMMYYYY : formatDateDDMMYYYY;
  const parse = dateTime ? parseDisplayDateTime : parseDisplayDate;
  const [draft, setDraft] = useState(value ? display(value) : '');

  useEffect(() => {
    setDraft(value ? display(value) : '');
    inputRef.current?.setCustomValidity('');
  }, [value, dateTime]);

  const validateDraft = (next: string) => {
    if (!next) return { parsed: '', error: '' };
    const parsed = parse(next);
    if (!parsed) return { parsed: '', error: dateTime ? 'Usa una fecha y hora válida: DD/MM/AAAA HH:mm.' : 'Usa una fecha válida: DD/MM/AAAA.' };
    const isoDate = parsed.slice(0, 10);
    if (min && isValidISODate(min) && isoDate < min) return { parsed: '', error: 'La fecha no puede ser anterior a la fecha mínima.' };
    return { parsed, error: '' };
  };

  return <input ref={inputRef} type="text" inputMode="numeric" autoComplete="off"
    placeholder={dateTime ? 'DD/MM/AAAA HH:mm' : 'DD/MM/AAAA'}
    aria-label={ariaLabel} required={required} disabled={disabled} readOnly={readOnly} value={draft}
    onChange={event => {
      const next = event.target.value;
      const { parsed, error } = validateDraft(next);
      setDraft(next);
      event.currentTarget.setCustomValidity(error);
      if (!error) onChange(parsed);
    }}
    onBlur={event => {
      const { error } = validateDraft(draft);
      event.currentTarget.setCustomValidity(error);
    }}
  />;
}
