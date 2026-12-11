export type CloseKind = 'month' | 'year';
export type CloseStatus = 'closed' | 'open';
export type CloseAction = 'closed' | 'reopened' | 'adjustment';

export interface PeriodReport {
  period: string;
  label: string;
  studentsRegistered: number;
  membershipsStarted: number;
  studentPaymentsCount: number;
  studentPaymentsTotal: number;
  expensesDueCount: number;
  expensesDueTotal: number;
  expensesDuePaidTotal: number;
  expensesDuePendingTotal: number;
  expensesPaidCount: number;
  expensesPaidTotal: number;
  payrollPeriodCount: number;
  payrollPeriodTotal: number;
  payrollPaidCount: number;
  payrollPaidTotal: number;
  attendanceCount: number;
  uniqueAttendanceStudents: number;
  evaluationsCount: number;
  movementsCount: number;
  months?: PeriodReport[];
}

export interface CloseAuditEvent {
  id: string;
  action: CloseAction;
  period: string;
  kind: CloseKind;
  at: string;
  actor: string;
  reason?: string;
}

export interface PeriodClosureVersion {
  id: string;
  version: number;
  closedAt: string;
  closedBy: string;
  report: PeriodReport;
}

export interface PeriodClosure {
  id: string;
  kind: CloseKind;
  period: string;
  status: CloseStatus;
  closedAt: string;
  closedBy: string;
  report: PeriodReport;
  /** Snapshots available from the time versioning was introduced onward. */
  versions?: PeriodClosureVersion[];
  audit: CloseAuditEvent[];
}

export const periodLabel = (period: string, kind: CloseKind) => {
  if (kind === 'year') return period;
  const [year, month] = period.split('-').map(Number);
  return new Intl.DateTimeFormat('es-GT', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(year, month - 1, 1)));
};
