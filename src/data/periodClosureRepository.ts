import type { CloseAuditEvent, CloseKind, PeriodClosure, PeriodClosureVersion, PeriodReport } from '../domain/periodClosure';

const KEY = 'forma.periodClosures.v1';
const validPeriod = (period: string, kind: CloseKind) => kind === 'year' ? /^\d{4}$/.test(period) : /^\d{4}-(0[1-9]|1[0-2])$/.test(period);

function read(): PeriodClosure[] {
  const raw = localStorage.getItem(KEY);
  if (raw === null) return [];
  try { const rows: unknown = JSON.parse(raw); if (!Array.isArray(rows)) throw new Error(); return rows as PeriodClosure[]; }
  catch { throw new Error('No se pudo leer el historial de cierres. Los datos guardados se conservaron.'); }
}
function write(rows: PeriodClosure[]) { localStorage.setItem(KEY, JSON.stringify(rows)); }

export interface PeriodClosureRepository {
  list(): PeriodClosure[];
  isClosed(period: string): boolean;
  assertOpen(period: string, context?: string): void;
  close(kind: CloseKind, period: string, actor: string, report: PeriodReport): PeriodClosure;
  reopen(kind: CloseKind, period: string, actor: string, reason: string): PeriodClosure;
  audit(): CloseAuditEvent[];
}

class LocalPeriodClosureRepository implements PeriodClosureRepository {
  list() { return read().sort((a, b) => b.period.localeCompare(a.period) || a.kind.localeCompare(b.kind)); }
  isClosed(period: string) {
    const value = period.slice(0, 10);
    const month = value.slice(0, 7);
    const year = value.slice(0, 4);
    return read().some(row => row.status === 'closed' && (row.kind === 'year' ? row.period === year : row.period === month));
  }
  assertOpen(period: string, context = 'Este registro') {
    if (this.isClosed(period)) throw new Error(`${context} pertenece a un período cerrado. Reabre el período con autorización del propietario para modificarlo.`);
  }
  close(kind: CloseKind, period: string, actor: string, report: PeriodReport) {
    if (!validPeriod(period, kind)) throw new Error('El período seleccionado no es válido.');
    const cleanActor = actor.trim();
    if (!cleanActor) throw new Error('Registra quién realiza el cierre.');
    if (kind === 'month' && read().some(row => row.kind === 'year' && row.status === 'closed' && row.period === period.slice(0, 4))) throw new Error('El año está cerrado. Reabre primero el cierre anual.');
    const rows = read();
    const index = rows.findIndex(row => row.kind === kind && row.period === period);
    if (index >= 0 && rows[index].status === 'closed') throw new Error('Este período ya está cerrado.');
    const now = new Date().toISOString();
    const event: CloseAuditEvent = { id: crypto.randomUUID(), action: 'closed', period, kind, at: now, actor: cleanActor };
    const previous = index >= 0 ? rows[index] : undefined;
    const versions: PeriodClosureVersion[] = previous
      ? [...(previous.versions || (previous.closedAt ? [{ id: `${previous.id}-v1`, version: 1, closedAt: previous.closedAt, closedBy: previous.closedBy, report: previous.report }] : []))]
      : [];
    const version: PeriodClosureVersion = {
      id: crypto.randomUUID(), version: versions.length + 1, closedAt: now, closedBy: cleanActor,
      report: JSON.parse(JSON.stringify(report)) as PeriodReport,
    };
    versions.push(version);
    const closure: PeriodClosure = previous
      ? { ...previous, status: 'closed', closedAt: now, closedBy: cleanActor, report: version.report, versions, audit: [...previous.audit, event] }
      : { id: crypto.randomUUID(), kind, period, status: 'closed', closedAt: now, closedBy: cleanActor, report: version.report, versions: [version], audit: [event] };
    const next = index >= 0 ? rows.map((row, i) => i === index ? closure : row) : [closure, ...rows];
    write(next);
    return closure;
  }
  reopen(kind: CloseKind, period: string, actor: string, reason: string) {
    const cleanActor = actor.trim(), cleanReason = reason.trim();
    if (!cleanActor) throw new Error('Registra quién solicita la reapertura.');
    if (!cleanReason) throw new Error('Indica el motivo de la reapertura.');
    const rows = read();
    if (kind === 'month' && rows.some(row => row.kind === 'year' && row.status === 'closed' && row.period === period.slice(0, 4))) throw new Error('El año sigue cerrado. Reabre primero el cierre anual.');
    const index = rows.findIndex(row => row.kind === kind && row.period === period);
    if (index < 0 || rows[index].status !== 'closed') throw new Error('No hay un cierre activo para ese período.');
    const now = new Date().toISOString();
    const event: CloseAuditEvent = { id: crypto.randomUUID(), action: 'reopened', period, kind, at: now, actor: cleanActor, reason: cleanReason };
    const updated = { ...rows[index], status: 'open' as const, audit: [...rows[index].audit, event] };
    write(rows.map((row, i) => i === index ? updated : row));
    return updated;
  }
  audit() { return read().flatMap(row => row.audit || []).sort((a, b) => b.at.localeCompare(a.at)); }
}

export const periodClosureRepository: PeriodClosureRepository = new LocalPeriodClosureRepository();
