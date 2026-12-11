import { useEffect, useMemo, useState } from 'react';
import { Activity, ArrowDownToLine, CalendarCheck, CalendarDays, Check, CircleAlert, ClipboardList, Clock3, LockKeyhole, RotateCcw, ShieldCheck, Wallet, X } from 'lucide-react';
import * as XLSX from 'xlsx';
import { attendanceRepository } from '../data/attendanceRepository';
import { expenseRepository } from '../data/expenseRepository';
import { measurementRepository } from '../data/measurementRepository';
import { paymentRepository } from '../data/paymentRepository';
import { payrollRepository } from '../data/payrollRepository';
import { periodClosureRepository } from '../data/periodClosureRepository';
import { studentRepository } from '../data/studentRepository';
import type { CloseAuditEvent, CloseKind, PeriodClosure, PeriodReport } from '../domain/periodClosure';
import { periodLabel } from '../domain/periodClosure';
import { calculatePayrollTotals, formatQuetzales } from '../domain/personnel';
import type { AttendanceRecord, BodyMeasurement, Student } from '../domain/student';
import type { PaymentRecord } from '../domain/payment';
import type { PayrollRecord } from '../domain/personnel';
import type { ExpenseRecord } from '../domain/expense';
import { calendarDateOfDateTime, formatDateDDMMYYYY, formatDateTimeDDMMYYYY, isoDateToExcelSerial, isoDateTimeToExcelSerial, todayISO } from '../utils/dateFormatting';
import './closures.css';
import './closure-versions.css';

interface SourceRecords { students: Student[]; payments: PaymentRecord[]; expenses: ExpenseRecord[]; payroll: PayrollRecord[]; attendance: AttendanceRecord[]; measurements: BodyMeasurement[]; }
const nowDate = () => todayISO();
const yearNow = () => todayISO().slice(0, 4);
const monthNow = () => nowDate().slice(0, 7);
const money = (value: number) => formatQuetzales(value);
const numDate = (value?: string) => isoDateToExcelSerial(value);
const numDateTime = (value?: string) => isoDateTimeToExcelSerial(value);
const countMap = { studentsRegistered: 'Alumnos registrados', membershipsStarted: 'Membresías iniciadas', studentPaymentsCount: 'Pagos de alumnos (cantidad)', studentPaymentsTotal: 'Pagos de alumnos (Q)', expensesDueCount: 'Egresos por vencimiento (cantidad)', expensesDueTotal: 'Egresos por vencimiento (Q)', expensesDuePaidTotal: 'De esos egresos, pagados (Q)', expensesDuePendingTotal: 'De esos egresos, pendientes (Q)', expensesPaidCount: 'Egresos por pago efectivo (cantidad)', expensesPaidTotal: 'Egresos pagados por fecha efectiva (Q)', payrollPeriodCount: 'Registros de nómina del período (cantidad)', payrollPeriodTotal: 'Nómina del período (Q)', payrollPaidCount: 'Pagos de nómina por fecha efectiva (cantidad)', payrollPaidTotal: 'Nómina pagada por fecha efectiva (Q)', attendanceCount: 'Asistencias (visitas)', uniqueAttendanceStudents: 'Alumnos con asistencia (únicos)', evaluationsCount: 'Evaluaciones corporales', movementsCount: 'Movimientos registrados (únicos)' } as const;
type MetricKey = keyof typeof countMap;
const metricKeys = Object.keys(countMap) as MetricKey[];

function emptyReport(period: string, kind: CloseKind): PeriodReport {
  return { period, label: periodLabel(period, kind), studentsRegistered: 0, membershipsStarted: 0, studentPaymentsCount: 0, studentPaymentsTotal: 0, expensesDueCount: 0, expensesDueTotal: 0, expensesDuePaidTotal: 0, expensesDuePendingTotal: 0, expensesPaidCount: 0, expensesPaidTotal: 0, payrollPeriodCount: 0, payrollPeriodTotal: 0, payrollPaidCount: 0, payrollPaidTotal: 0, attendanceCount: 0, uniqueAttendanceStudents: 0, evaluationsCount: 0, movementsCount: 0 };
}

function reportForMonth(period: string, data: SourceRecords): PeriodReport {
  const report = emptyReport(period, 'month');
  const payments = data.payments.filter(row => calendarDateOfDateTime(row.paidAt)?.slice(0, 7) === period);
  const dueExpenses = data.expenses.filter(row => row.dueDate.slice(0, 7) === period);
  const paidExpenses = data.expenses.filter(row => row.paidDate?.slice(0, 7) === period && row.status === 'paid');
  const payrollForPeriod = data.payroll.filter(row => row.period === period && row.status !== 'corrected');
  const payrollPaid = data.payroll.filter(row => row.status === 'paid' && row.paidAt && calendarDateOfDateTime(row.paidAt)?.slice(0, 7) === period);
  const attendance = data.attendance.filter(row => row.date.slice(0, 7) === period);
  const students = data.students.filter(row => row.createdAt.slice(0, 7) === period);
  const memberships = data.payments.filter(row => row.membershipRenewal?.newStartDate.slice(0, 7) === period);
  const evaluations = data.measurements.filter(row => row.date.slice(0, 7) === period);
  report.studentsRegistered = students.length;
  report.membershipsStarted = memberships.length;
  report.studentPaymentsCount = payments.length;
  report.studentPaymentsTotal = payments.reduce((sum, row) => sum + row.amountReceived, 0);
  report.expensesDueCount = dueExpenses.length;
  report.expensesDueTotal = dueExpenses.reduce((sum, row) => sum + row.amount, 0);
  report.expensesDuePaidTotal = dueExpenses.filter(row => row.status === 'paid').reduce((sum, row) => sum + row.amount, 0);
  report.expensesDuePendingTotal = dueExpenses.filter(row => row.status === 'pending').reduce((sum, row) => sum + row.amount, 0);
  report.expensesPaidCount = paidExpenses.length;
  report.expensesPaidTotal = paidExpenses.reduce((sum, row) => sum + row.amount, 0);
  report.payrollPeriodCount = payrollForPeriod.length;
  report.payrollPeriodTotal = payrollForPeriod.reduce((sum, row) => sum + calculatePayrollTotals(row).netPay, 0);
  report.payrollPaidCount = payrollPaid.length;
  report.payrollPaidTotal = payrollPaid.reduce((sum, row) => sum + calculatePayrollTotals(row).netPay, 0);
  report.attendanceCount = attendance.length;
  report.uniqueAttendanceStudents = new Set(attendance.map(row => row.studentId)).size;
  report.evaluationsCount = evaluations.length;
  const movements = new Set<string>();
  for (const row of payments) movements.add(`payment:${row.id}`);
  for (const row of dueExpenses) movements.add(row.payrollRecordId ? `payroll:${row.payrollRecordId}` : `expense:${row.id}`);
  for (const row of paidExpenses) movements.add(row.payrollRecordId ? `payroll:${row.payrollRecordId}` : `expense:${row.id}`);
  for (const row of payrollForPeriod) movements.add(`payroll:${row.id}`);
  for (const row of payrollPaid) movements.add(`payroll:${row.id}`);
  for (const row of attendance) movements.add(`attendance:${row.id}`);
  for (const row of students) movements.add(`student:${row.id}`);
  for (const row of memberships) movements.add(`membership:${row.id}`);
  for (const row of evaluations) movements.add(`evaluation:${row.id}`);
  report.movementsCount = movements.size;
  return report;
}

function reportForYear(year: string, data: SourceRecords, closures: PeriodClosure[]): PeriodReport {
  const annual = emptyReport(year, 'year');
  annual.months = Array.from({ length: 12 }, (_, index) => `${year}-${String(index + 1).padStart(2, '0')}`).map(month => {
    const saved = closures.find(row => row.kind === 'month' && row.period === month && row.status === 'closed');
    return saved?.report || reportForMonth(month, data);
  });
  for (const key of metricKeys) annual[key] = annual.months.reduce((sum, month) => sum + month[key], 0);
  return annual;
}

function numberCell(sheet: XLSX.WorkSheet, header: string) {
  const range = XLSX.utils.decode_range(sheet['!ref'] || 'A1:A1');
  const col = Array.from({ length: range.e.c + 1 }, (_, i) => i).find(i => sheet[XLSX.utils.encode_cell({ r: 0, c: i })]?.v === header);
  if (col === undefined) return;
  for (let r = 1; r <= range.e.r; r++) { const cell = sheet[XLSX.utils.encode_cell({ r, c: col })]; if (cell) cell.z = 'dd/mm/yyyy'; }
}
export function formatClosureSheetDates(sheet: XLSX.WorkSheet) {
  for (const dateHeading of ['Fecha', 'Fecha efectiva', 'Fecha de cierre', 'Fecha de vencimiento', 'Fecha de inicio', 'Fecha de inscripción', 'Fecha de evaluación', 'Fecha y hora']) numberCell(sheet, dateHeading);
}
function appendSheet(book: XLSX.WorkBook, name: string, rows: Record<string, unknown>[]) {
  const sheet = XLSX.utils.json_to_sheet(rows);
  XLSX.utils.book_append_sheet(book, sheet, name.slice(0, 31));
  formatClosureSheetDates(sheet);
}
function safeFilename(value: string) { return value.replace(/[^\w-]+/g, '_'); }

export function ClosuresView() {
  const [data, setData] = useState<SourceRecords>({ students: [], payments: [], expenses: [], payroll: [], attendance: [], measurements: [] });
  const [closures, setClosures] = useState<PeriodClosure[]>(() => periodClosureRepository.list());
  const [tab, setTab] = useState<CloseKind>('month');
  const [month, setMonth] = useState(monthNow());
  const [year, setYear] = useState(yearNow());
  const [ready, setReady] = useState(false);
  const [actor, setActor] = useState('');
  const [reason, setReason] = useState('');
  const [ownerConfirmed, setOwnerConfirmed] = useState(false);
  const [dialog, setDialog] = useState<{ action: 'close' | 'reopen'; kind: CloseKind; period: string } | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(null);

  const refresh = async () => {
    const [students, payments, attendance, measurements] = await Promise.all([studentRepository.list(), paymentRepository.listAll(), attendanceRepository.list(), measurementRepository.listAll()]);
    setData({ students, payments, attendance, measurements, expenses: expenseRepository.list(), payroll: payrollRepository.listAll() });
    setClosures(periodClosureRepository.list());
    setReady(true);
  };
  useEffect(() => { void refresh().catch(cause => setError(cause instanceof Error ? cause.message : 'No se pudieron cargar los informes.')); }, []);

  const currentClosure = closures.find(row => row.kind === tab && row.period === (tab === 'month' ? month : year));
  const liveReport = useMemo(() => tab === 'month' ? reportForMonth(month, data) : reportForYear(year, data, closures), [tab, month, year, data, closures]);
  const availableVersions = currentClosure ? (currentClosure.versions?.length ? currentClosure.versions : currentClosure.closedAt ? [{ id: `legacy-${currentClosure.id}`, version: 1, closedAt: currentClosure.closedAt, closedBy: currentClosure.closedBy, report: currentClosure.report }] : []) : [];
  const selectedVersion = availableVersions.find(version => version.id === selectedVersionId);
  const shownReport = selectedVersion?.report || (currentClosure?.status === 'closed' ? currentClosure.report : liveReport);
  const audit = useMemo(() => periodClosureRepository.audit(), [closures]);
  const monthRows = shownReport.months || [];
  const setCloseDialog = (kind: CloseKind, period: string) => { setDialog({ action: 'close', kind, period }); setActor(''); setReason(''); setOwnerConfirmed(false); setError(''); };
  const setReopenDialog = (kind: CloseKind, period: string) => { setDialog({ action: 'reopen', kind, period }); setActor(''); setReason(''); setOwnerConfirmed(false); setError(''); };

  const closeSelected = () => {
    if (!dialog || dialog.action !== 'close') return;
    try {
      const report = dialog.kind === 'month' ? reportForMonth(dialog.period, data) : reportForYear(dialog.period, data, closures);
      periodClosureRepository.close(dialog.kind, dialog.period, actor, report);
      setSuccess(`Cierre de ${periodLabel(dialog.period, dialog.kind)} registrado.`); setDialog(null); void refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo registrar el cierre.'); }
  };
  const reopenSelected = () => {
    if (!dialog || dialog.action !== 'reopen') return;
    if (!ownerConfirmed) { setError('Confirma que eres el propietario para autorizar la reapertura.'); return; }
    try {
      periodClosureRepository.reopen(dialog.kind, dialog.period, actor, reason);
      setSuccess(`Se reabrió ${periodLabel(dialog.period, dialog.kind)}. La operación quedó auditada.`); setDialog(null); void refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo reabrir el período.'); }
  };

  const exportMonthly = () => {
    const book = XLSX.utils.book_new(); const period = month;
    appendSheet(book, 'Resumen del mes', [{ Período: periodLabel(period, 'month'), Estado: currentClosure?.status === 'closed' ? 'Cerrado' : 'Abierto', 'Fecha de cierre': currentClosure?.status === 'closed' ? numDateTime(currentClosure.closedAt) : '', ...Object.fromEntries(metricKeys.map(key => [countMap[key], shownReport[key]])) }]);
    appendSheet(book, 'Pagos alumnos', data.payments.filter(row => calendarDateOfDateTime(row.paidAt)?.slice(0, 7) === period).map(row => ({ Fecha: numDateTime(row.paidAt), Recibo: row.receiptNumber, 'Código alumno': row.studentCodeSnapshot, Concepto: row.concept, 'Período cubierto': row.periodStart && row.periodEnd ? `${formatDateDDMMYYYY(row.periodStart)} – ${formatDateDDMMYYYY(row.periodEnd)}` : '', Monto: row.amountReceived, Método: row.method })));
    appendSheet(book, 'Egresos vencimiento', data.expenses.filter(row => row.dueDate.slice(0, 7) === period).map(row => ({ Categoría: row.categoryNameSnapshot, Descripción: row.description, Beneficiario: row.beneficiary, 'Fecha de vencimiento': numDate(row.dueDate), 'Fecha efectiva': numDate(row.paidDate), Estado: row.status === 'paid' ? 'Pagado' : 'Pendiente', Monto: row.amount, Referencia: row.reference })));
    appendSheet(book, 'Egresos pago efectivo', data.expenses.filter(row => row.status === 'paid' && row.paidDate?.slice(0, 7) === period).map(row => ({ Categoría: row.categoryNameSnapshot, Descripción: row.description, Beneficiario: row.beneficiary, 'Fecha de vencimiento': numDate(row.dueDate), 'Fecha efectiva': numDate(row.paidDate), Monto: row.amount, Método: row.paymentMethod, Referencia: row.reference })));
    appendSheet(book, 'Nómina pagada', data.payroll.filter(row => row.status === 'paid' && row.paidAt && calendarDateOfDateTime(row.paidAt)?.slice(0, 7) === period).map(row => ({ Fecha: numDateTime(row.paidAt), Período: row.period, Recibo: row.receiptNumber, Código: row.employeeCodeSnapshot, Colaborador: row.employeeNameSnapshot, Monto: calculatePayrollTotals(row).netPay, Método: row.paymentMethod })));
    appendSheet(book, 'Asistencia', data.attendance.filter(row => row.date.slice(0, 7) === period).map(row => ({ Fecha: numDate(row.date), Código: row.studentCode, Hora: row.checkIn })));
    appendSheet(book, 'Inscripciones', data.students.filter(row => row.createdAt.slice(0, 7) === period).map(row => ({ Fecha: numDate(row.createdAt), Código: row.code })));
    appendSheet(book, 'Evaluaciones', data.measurements.filter(row => row.date.slice(0, 7) === period).map(row => ({ 'Fecha de evaluación': numDate(row.date), Código: data.students.find(student => student.id === row.studentId)?.code || '' })));
    XLSX.writeFile(book, `cierre-mensual-${safeFilename(period)}.xlsx`);
  };

  const exportYearly = () => {
    const book = XLSX.utils.book_new(); const yearPayments = data.payments.filter(row => calendarDateOfDateTime(row.paidAt)?.slice(0, 4) === year);
    const yearDueExpenses = data.expenses.filter(row => row.dueDate.slice(0, 4) === year);
    const yearPaidExpenses = data.expenses.filter(row => row.status === 'paid' && row.paidDate?.slice(0, 4) === year);
    const yearPayroll = data.payroll.filter(row => row.status === 'paid' && row.paidAt && calendarDateOfDateTime(row.paidAt)?.slice(0, 4) === year);
    appendSheet(book, 'Resumen anual', (shownReport.months || []).map(row => ({ Mes: row.label, Alumnos: row.studentsRegistered, 'Membresías iniciadas': row.membershipsStarted, 'Pagos alumnos (Q)': row.studentPaymentsTotal, 'Egresos por vencimiento (Q)': row.expensesDueTotal, 'Vencidos pagados (Q)': row.expensesDuePaidTotal, 'Vencidos pendientes (Q)': row.expensesDuePendingTotal, 'Egresos pago efectivo (Q)': row.expensesPaidTotal, 'Nómina pagada (Q)': row.payrollPaidTotal, Asistencias: row.attendanceCount, Evaluaciones: row.evaluationsCount, Movimientos: row.movementsCount })));
    appendSheet(book, 'Resumen anual total', [{ Año: year, Estado: currentClosure?.status === 'closed' ? 'Cerrado' : 'Abierto', 'Fecha de cierre': currentClosure?.status === 'closed' ? numDateTime(currentClosure.closedAt) : '', ...Object.fromEntries(metricKeys.map(key => [countMap[key], shownReport[key]])) }]);
    appendSheet(book, 'Pagos alumnos', yearPayments.map(row => ({ Fecha: numDateTime(row.paidAt), Recibo: row.receiptNumber, 'Código alumno': row.studentCodeSnapshot, Concepto: row.concept, 'Período cubierto': row.periodStart && row.periodEnd ? `${formatDateDDMMYYYY(row.periodStart)} – ${formatDateDDMMYYYY(row.periodEnd)}` : '', Monto: row.amountReceived, Método: row.method })));
    appendSheet(book, 'Egresos vencimiento', yearDueExpenses.map(row => ({ Categoría: row.categoryNameSnapshot, Descripción: row.description, Beneficiario: row.beneficiary, 'Fecha de vencimiento': numDate(row.dueDate), 'Fecha efectiva': numDate(row.paidDate), Estado: row.status === 'paid' ? 'Pagado' : 'Pendiente', Monto: row.amount, Referencia: row.reference })));
    appendSheet(book, 'Egresos pago efectivo', yearPaidExpenses.map(row => ({ Categoría: row.categoryNameSnapshot, Descripción: row.description, Beneficiario: row.beneficiary, 'Fecha de vencimiento': numDate(row.dueDate), 'Fecha efectiva': numDate(row.paidDate), Monto: row.amount, Método: row.paymentMethod, Referencia: row.reference })));
    appendSheet(book, 'Nómina pagada', yearPayroll.map(row => ({ Fecha: numDateTime(row.paidAt), Período: row.period, Recibo: row.receiptNumber, Código: row.employeeCodeSnapshot, Colaborador: row.employeeNameSnapshot, Monto: calculatePayrollTotals(row).netPay, Método: row.paymentMethod })));
    appendSheet(book, 'Asistencia', data.attendance.filter(row => row.date.slice(0, 4) === year).map(row => ({ Fecha: numDate(row.date), Código: row.studentCode, Hora: row.checkIn })));
    appendSheet(book, 'Inscripciones', data.students.filter(row => row.createdAt.slice(0, 4) === year).map(row => ({ Fecha: numDate(row.createdAt), Código: row.code })));
    appendSheet(book, 'Evaluaciones', data.measurements.filter(row => row.date.slice(0, 4) === year).map(row => ({ 'Fecha de evaluación': numDate(row.date), Código: data.students.find(student => student.id === row.studentId)?.code || '' })));
    XLSX.writeFile(book, `informe-anual-${safeFilename(year)}.xlsx`);
  };

  return <div className="closures-page">
    <section className="welcome-row"><div><div className="eyebrow"><ClipboardList size={14}/> INFORMES HISTÓRICOS</div><h1>Cierres e informes<span className="heading-period">.</span></h1><p>Consulta los movimientos reales y conserva el estado revisado de cada período.</p></div></section>
    {error && !dialog && <div className="closure-alert error"><CircleAlert size={16}/>{error}<button onClick={() => setError('')} aria-label="Cerrar aviso"><X size={15}/></button></div>}{success && <div className="closure-alert success"><Check size={16}/>{success}<button onClick={() => setSuccess('')} aria-label="Cerrar aviso"><X size={15}/></button></div>}
    <div className="closure-tabs"><button className={tab === 'month' ? 'selected' : ''} onClick={() => { setTab('month'); setError(''); }}><CalendarDays size={16}/> Cierres mensuales</button><button className={tab === 'year' ? 'selected' : ''} onClick={() => { setTab('year'); setError(''); }}><CalendarCheck size={16}/> Cierres anuales</button></div>
    <section className="closure-report-card"><div className="closure-report-heading"><div><span className="closure-kicker">{tab === 'month' ? 'INFORME MENSUAL' : 'INFORME ANUAL'}</span><h2>{tab === 'month' ? periodLabel(month, 'month') : `Año ${year}`}</h2><p>Calculado desde los registros actuales{currentClosure?.status === 'closed' ? ` · Totales cerrados el ${formatDateTimeDDMMYYYY(currentClosure.closedAt)}` : ''}.</p></div><div className="closure-heading-actions">{tab === 'month' ? <input aria-label="Seleccionar mes y año" type="month" value={month} onChange={event => { setMonth(event.target.value); setError(''); }} /> : <select aria-label="Seleccionar año" value={year} onChange={event => { setYear(event.target.value); setError(''); }}>{Array.from(new Set([yearNow(), ...closures.map(row => row.kind === 'year' ? row.period : row.period.slice(0, 4)), ...data.payments.map(row => calendarDateOfDateTime(row.paidAt)?.slice(0, 4) || ''), ...data.expenses.flatMap(row => [row.dueDate.slice(0, 4), row.paidDate?.slice(0, 4) || '']), ...data.payroll.map(row => row.period.slice(0, 4)), ...data.attendance.map(row => row.date.slice(0, 4)), ...data.measurements.map(row => row.date.slice(0, 4)), ...data.students.map(row => row.createdAt.slice(0, 4))].filter(Boolean))).sort((a, b) => b.localeCompare(a)).map(value => <option key={value}>{value}</option>)}</select>}
      <button className="export-button" onClick={tab === 'month' ? exportMonthly : exportYearly} disabled={!ready}><ArrowDownToLine size={16}/><span>Exportar Excel</span></button>
      {currentClosure?.status === 'closed' ? <button className="closure-reopen-button" onClick={() => setReopenDialog(tab, tab === 'month' ? month : year)}><RotateCcw size={15}/> Reabrir período</button> : <button className="primary-button" disabled={!ready} onClick={() => setCloseDialog(tab, tab === 'month' ? month : year)}><LockKeyhole size={16}/> Cerrar {tab === 'month' ? 'mes' : 'año'}</button>}</div></div>
      <div className={`closure-status ${currentClosure?.status === 'closed' ? 'closed' : 'open'}`}>{currentClosure?.status === 'closed' ? <><LockKeyhole size={15}/><span><b>Período cerrado</b> · {formatDateTimeDDMMYYYY(currentClosure.closedAt)} · Por {currentClosure.closedBy}</span></> : <><Activity size={15}/><span><b>Período abierto</b> · Los indicadores reflejan los registros actuales.</span></>}</div>
      {availableVersions.length > 0 && <div className="closure-versions" aria-label="Versiones históricas del cierre"><b>Versiones del cierre</b>{availableVersions.map(version => <button key={version.id} type="button" className={selectedVersionId === version.id || (!selectedVersionId && version.version === availableVersions.length) ? 'selected' : ''} onClick={() => setSelectedVersionId(version.id)}><span>Versión {version.version}</span><small>{formatDateTimeDDMMYYYY(version.closedAt)} · {version.closedBy}</small></button>)}{selectedVersionId && <button type="button" className="closure-version-current" onClick={() => setSelectedVersionId(null)}>Ver informe vigente</button>}</div>}
      {tab === 'month' ? <><div className="closure-metric-grid"><Metric label="Pagos recibidos de alumnos" value={money(shownReport.studentPaymentsTotal)} note={`${shownReport.studentPaymentsCount} transacciones`} icon={<Wallet size={17}/>} /><Metric label="Egresos por vencimiento" value={money(shownReport.expensesDueTotal)} note={`Pagado ${money(shownReport.expensesDuePaidTotal)} · Pendiente ${money(shownReport.expensesDuePendingTotal)}`} icon={<Clock3 size={17}/>} /><Metric label="Egresos pagados" value={money(shownReport.expensesPaidTotal)} note={`${shownReport.expensesPaidCount} salidas · fecha efectiva`} icon={<ArrowDownToLine size={17}/>} /><Metric label="Nómina pagada" value={money(shownReport.payrollPaidTotal)} note={`${shownReport.payrollPaidCount} pagos por fecha efectiva`} icon={<Wallet size={17}/>} /><Metric label="Asistencia" value={String(shownReport.attendanceCount)} note={`${shownReport.uniqueAttendanceStudents} alumnos con visita`} icon={<CalendarCheck size={17}/>} /><Metric label="Movimientos del período" value={String(shownReport.movementsCount)} note={`${shownReport.studentsRegistered} inscripciones · ${shownReport.evaluationsCount} evaluaciones`} icon={<Activity size={17}/>} /></div><div className="closure-split-summary"><div><h3>Obligaciones por fecha de vencimiento</h3><span>Incluye pagadas y pendientes según la información del cierre.</span><b>{money(shownReport.expensesDueTotal)}</b><small>Pagado {money(shownReport.expensesDuePaidTotal)} · Pendiente {money(shownReport.expensesDuePendingTotal)}</small></div><div><h3>Salidas por fecha efectiva de pago</h3><span>Dinero que salió durante el período seleccionado.</span><b>{money(shownReport.expensesPaidTotal)}</b><small>{shownReport.expensesPaidCount} egresos pagados</small></div><div><h3>Período de nómina</h3><span>Obligaciones asociadas al mes de nómina.</span><b>{money(shownReport.payrollPeriodTotal)}</b><small>{shownReport.payrollPeriodCount} registros · pagos efectivos {money(shownReport.payrollPaidTotal)}</small></div></div></> : <><div className="closure-annual-total"><Metric label="Pagos de alumnos" value={money(shownReport.studentPaymentsTotal)} note={`${shownReport.studentPaymentsCount} transacciones`} icon={<Wallet size={17}/>} /><Metric label="Egresos por vencimiento" value={money(shownReport.expensesDueTotal)} note={`Pagado ${money(shownReport.expensesDuePaidTotal)} · Pendiente ${money(shownReport.expensesDuePendingTotal)}`} icon={<Clock3 size={17}/>} /><Metric label="Egresos por pago efectivo" value={money(shownReport.expensesPaidTotal)} note={`${shownReport.expensesPaidCount} salidas`} icon={<ArrowDownToLine size={17}/>} /><Metric label="Nómina pagada" value={money(shownReport.payrollPaidTotal)} note={`${shownReport.payrollPaidCount} pagos efectivos`} icon={<Wallet size={17}/>} /><Metric label="Asistencias" value={String(shownReport.attendanceCount)} note={`${shownReport.uniqueAttendanceStudents} alumnos con visita`} icon={<CalendarCheck size={17}/>} /><Metric label="Movimientos" value={String(shownReport.movementsCount)} note={`${shownReport.evaluationsCount} evaluaciones · sin cálculo de utilidad`} icon={<Activity size={17}/>} /></div><div className="closure-month-table-wrap"><table className="closure-month-table"><thead><tr><th>MES</th><th>ALUMNOS</th><th>PAGOS ALUMNOS</th><th>EGRESOS POR VENCIMIENTO</th><th>PAGADO / PENDIENTE POR VENCIMIENTO</th><th>EGRESOS PAGO EFECTIVO</th><th>NÓMINA PAGADA</th><th>ASISTENCIA</th><th>ESTADO</th></tr></thead><tbody>{monthRows.map(row => { const close = closures.find(item => item.kind === 'month' && item.period === row.period); return <tr key={row.period}><td>{row.label}</td><td>{row.studentsRegistered}</td><td>{money(row.studentPaymentsTotal)}</td><td>{money(row.expensesDueTotal)}</td><td>{money(row.expensesDuePaidTotal)} / {money(row.expensesDuePendingTotal)}</td><td>{money(row.expensesPaidTotal)}</td><td>{money(row.payrollPaidTotal)}</td><td>{row.attendanceCount}</td><td><span className={`closure-pill ${close?.status === 'closed' ? 'closed' : 'open'}`}>{close?.status === 'closed' ? 'Cerrado' : 'Abierto'}</span></td></tr>; })}</tbody></table></div></>}
      <div className="closure-footnote"><ShieldCheck size={15}/><span>No se calculan utilidades. Los cierres guardan totales y auditoría; los movimientos originales permanecen en sus repositorios.</span></div>
    </section>
    <section className="closure-audit-card"><div className="closure-audit-heading"><div><h2>Historial de cierres y reaperturas</h2><p>Auditoría de acciones ejecutadas para los períodos.</p></div></div><div className="closure-audit-wrap"><table className="closure-audit-table"><thead><tr><th>ACCIÓN</th><th>PERÍODO</th><th>FECHA Y HORA</th><th>REALIZÓ</th><th>MOTIVO</th></tr></thead><tbody>{audit.map(event => <AuditRow event={event} key={event.id}/>)}</tbody></table>{audit.length === 0 && <div className="closure-empty">Aún no se han registrado cierres.</div>}</div></section>
    <footer className="closure-data-note"><span>Información leída desde los repositorios locales existentes.</span><span>Sin sincronización entre dispositivos · Supabase no conectado</span></footer>

    {dialog && <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setDialog(null); }}><section className="modal closure-dialog" role="dialog" aria-modal="true" aria-labelledby="closure-dialog-title"><div className="modal-header"><div><span className="modal-eyebrow">{dialog.action === 'close' ? 'CONSERVAR INFORME DEL PERÍODO' : 'ACCIÓN EXPLÍCITA DEL PROPIETARIO'}</span><h2 id="closure-dialog-title">{dialog.action === 'close' ? 'Confirmar cierre' : 'Reabrir período'}</h2><p>{periodLabel(dialog.period, dialog.kind)}</p></div><button className="icon-button" onClick={() => setDialog(null)} aria-label="Cerrar"><X size={18}/></button></div><div className="closure-dialog-body"><div className="closure-warning"><LockKeyhole size={16}/><span>{dialog.action === 'close' ? 'Se guardarán los indicadores revisados y se bloquearán los cambios de registros asignados a este período.' : 'La reapertura dejará el período editable. La fotografía original del cierre y este motivo quedarán en auditoría.'}</span></div><label className="field"><span>{dialog.action === 'close' ? 'Nombre de quien realiza el cierre' : 'Nombre del propietario'} <i>*</i></span><input autoComplete="name" value={actor} onChange={event => setActor(event.target.value)} placeholder="Nombre completo"/></label>{dialog.action === 'reopen' && <><label className="field"><span>Motivo de la reapertura <i>*</i></span><textarea rows={3} value={reason} onChange={event => setReason(event.target.value)} placeholder="Explica por qué es necesario reabrir el período"/></label><label className="closure-owner-check"><input type="checkbox" checked={ownerConfirmed} onChange={event => setOwnerConfirmed(event.target.checked)}/><span>Confirmo que soy el propietario y autorizo esta reapertura.</span></label><p className="closure-prototype-note">En esta versión local se registra la declaración y el nombre proporcionado. La verificación técnica del rol propietario requiere autenticación, prevista para la etapa de Supabase.</p></>}{error && <div className="personnel-error">{error}</div>}</div><div className="modal-actions"><span><i>*</i> Campos obligatorios</span><div><button className="cancel-button" onClick={() => setDialog(null)}>Cancelar</button><button className="primary-button" disabled={!actor.trim() || (dialog.action === 'reopen' && (!reason.trim() || !ownerConfirmed))} onClick={dialog.action === 'close' ? closeSelected : reopenSelected}>{dialog.action === 'close' ? 'Cerrar período' : 'Autorizar reapertura'}</button></div></div></section></div>}
  </div>;
}

function Metric({ label, value, note, icon }: { label: string; value: string; note: string; icon: React.ReactNode }) { return <article className="closure-metric"><div>{icon}<span>{label}</span></div><b>{value}</b><small>{note}</small></article>; }
function AuditRow({ event }: { event: CloseAuditEvent }) { const action = event.action === 'closed' ? 'Cerró' : event.action === 'reopened' ? 'Reabrió' : 'Ajustó'; return <tr><td><span className={`audit-action ${event.action}`}>{event.action === 'closed' ? <LockKeyhole size={13}/> : event.action === 'reopened' ? <RotateCcw size={13}/> : <Activity size={13}/>} {action}</span></td><td>{periodLabel(event.period, event.kind)}</td><td>{formatDateTimeDDMMYYYY(event.at)}</td><td>{event.actor}</td><td>{event.reason || '—'}</td></tr>; }
