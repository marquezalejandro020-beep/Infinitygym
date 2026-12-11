import { calculatePayrollTotals, type Employee, type PayrollLine, type PayrollPaymentDetails, type PayrollRecord } from '../domain/personnel.ts';
import { expenseRepository, recoverPayrollExpenseTransaction } from './expenseRepository';
import { periodClosureRepository } from './periodClosureRepository';
import { calendarDateOfDateTime, parseDateTime } from '../utils/dateFormatting';

export interface PayrollRepository {
  listAll(): PayrollRecord[];
  preparePeriod(employees: Employee[], period: string): PayrollRecord[];
  updateDraft(id: string, values: Pick<PayrollRecord, 'baseSalary' | 'bonuses' | 'deductions' | 'observations'>): PayrollRecord;
  confirmPayment(id: string, details: PayrollPaymentDetails): PayrollRecord;
  correctPayment(id: string, values: Pick<PayrollRecord, 'baseSalary' | 'bonuses' | 'deductions' | 'observations'>, details: PayrollPaymentDetails, reason: string): PayrollRecord;
}

const KEY = 'forma.staffPayroll.v1';
const COUNTER_KEY = 'forma.staffPayroll.receiptCounter.v1';
const validLines = (lines: PayrollLine[]) => lines.every(line => line.concept.trim() && Number.isFinite(line.amount) && line.amount >= 0);

class LocalPayrollRepository implements PayrollRepository {
  listAll() { return this.list(); }
  private list() {
    recoverPayrollExpenseTransaction();
    const raw = localStorage.getItem(KEY);
    if (raw === null) return [];
    try {
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) throw new Error();
      return parsed as PayrollRecord[];
    } catch { throw new Error('No se pudo leer el historial de nómina. Los datos originales se conservaron.'); }
  }
  private write(rows: PayrollRecord[]) { localStorage.setItem(KEY, JSON.stringify(rows)); }
  preparePeriod(employees: Employee[], period: string) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) throw new Error('Selecciona un período mensual válido.');
    periodClosureRepository.assertOpen(period, 'El período de nómina');
    const rows = this.list();
    const existingKeys = new Set(rows.map(row => `${row.employeeId}:${row.period}`));
    const now = new Date().toISOString();
    const additions = employees.filter(employee => employee.status === 'active' && !existingKeys.has(`${employee.id}:${period}`)).map(employee => ({
      id: crypto.randomUUID(), employeeId: employee.id, employeeNameSnapshot: employee.fullName, employeeCodeSnapshot: employee.code,
      positionSnapshot: employee.position, period, baseSalary: employee.monthlySalary,
      bonuses: employee.recurringBonus > 0 ? [{ id: crypto.randomUUID(), concept: 'Bono recurrente', amount: employee.recurringBonus, notes: '' }] : [],
      deductions: [], status: 'pending' as const, createdAt: now, updatedAt: now, observations: '',
    }));
    this.write([...additions, ...rows]);
    return [...additions, ...rows].filter(row => row.period === period);
  }
  updateDraft(id: string, values: Pick<PayrollRecord, 'baseSalary' | 'bonuses' | 'deductions' | 'observations'>) {
    const rows = this.list();
    const record = rows.find(row => row.id === id);
    if (!record) throw new Error('No se encontró el período de nómina.');
    if (record.status !== 'pending') throw new Error('Un pago confirmado es inmutable. No se puede editar su historial.');
    periodClosureRepository.assertOpen(record.period, 'El período de nómina');
    if (!Number.isFinite(values.baseSalary) || values.baseSalary < 0 || !validLines(values.bonuses) || !validLines(values.deductions)) throw new Error('Revisa los montos y conceptos de ingresos y descuentos.');
    const updated = { ...record, ...values, updatedAt: new Date().toISOString() };
    if (calculatePayrollTotals(updated).netPay < 0) throw new Error('Los descuentos superan los ingresos. Ajusta los conceptos antes de guardar.');
    this.write(rows.map(row => row.id === id ? updated : row));
    return updated;
  }
  confirmPayment(id: string, details: PayrollPaymentDetails) {
    const rows = this.list();
    const record = rows.find(row => row.id === id);
    if (!record) throw new Error('No se encontró el período de nómina.');
    if (record.status !== 'pending') throw new Error('Este período ya fue pagado; no se registró una segunda transacción.');
    periodClosureRepository.assertOpen(record.period, 'El período de nómina');
    if (!details.paidAt || !details.paymentMethod) throw new Error('Registra la fecha efectiva y el método de pago para confirmar.');
    if (!parseDateTime(details.paidAt)) throw new Error('La fecha y hora efectiva de pago de nómina no son válidas.');
    periodClosureRepository.assertOpen(calendarDateOfDateTime(details.paidAt)!, 'La fecha efectiva del pago de nómina');
    if (calculatePayrollTotals(record).netPay < 0) throw new Error('El pago neto no puede ser negativo.');
    const counter = Math.max(Number(localStorage.getItem(COUNTER_KEY) || 0), ...rows.map(row => Number(row.receiptNumber?.match(/(\d+)$/)?.[1] || 0))) + 1;
    const paid: PayrollRecord = { ...record, ...details, status: 'paid', receiptNumber: `NOM-${String(counter).padStart(7, '0')}`, updatedAt: new Date().toISOString() };
    localStorage.setItem(COUNTER_KEY, String(counter));
    expenseRepository.linkPayrollPayment(paid, rows);
    return paid;
  }
  correctPayment(id: string, values: Pick<PayrollRecord, 'baseSalary' | 'bonuses' | 'deductions' | 'observations'>, details: PayrollPaymentDetails, reason: string) {
    const rows = this.list();
    const previous = rows.find(row => row.id === id);
    if (!previous) throw new Error('No se encontró el pago que se desea corregir.');
    if (previous.status !== 'paid') throw new Error('Solo se puede corregir un pago actualmente confirmado.');
    periodClosureRepository.assertOpen(previous.period, 'El período de nómina');
    if (!reason.trim()) throw new Error('Describe el motivo de la corrección para conservar la auditoría.');
    if (!details.paidAt || !details.paymentMethod) throw new Error('Registra la fecha efectiva y el método del pago corregido.');
    if (!parseDateTime(details.paidAt)) throw new Error('La fecha y hora efectiva de la corrección no son válidas.');
    periodClosureRepository.assertOpen(calendarDateOfDateTime(details.paidAt)!, 'La fecha efectiva de la corrección de nómina');
    if (!Number.isFinite(values.baseSalary) || values.baseSalary < 0 || !validLines(values.bonuses) || !validLines(values.deductions)) throw new Error('Revisa los montos y conceptos del pago corregido.');
    if (calculatePayrollTotals(values).netPay < 0) throw new Error('El pago neto corregido no puede ser negativo.');
    const counter = Math.max(Number(localStorage.getItem(COUNTER_KEY) || 0), ...rows.map(row => Number(row.receiptNumber?.match(/(\d+)$/)?.[1] || 0))) + 1;
    const now = new Date().toISOString();
    const replacement: PayrollRecord = {
      ...previous, ...values, ...details, id: crypto.randomUUID(), status: 'paid',
      receiptNumber: `NOM-${String(counter).padStart(7, '0')}`, createdAt: now, updatedAt: now,
      correctionOf: previous.id, correctionReason: reason.trim(), correctedBy: undefined, correctedAt: undefined,
    };
    const corrected: PayrollRecord = { ...previous, status: 'corrected', correctedBy: replacement.receiptNumber, correctedAt: now, correctionReason: reason.trim(), updatedAt: now };
    localStorage.setItem(COUNTER_KEY, String(counter));
    expenseRepository.linkPayrollPayment(replacement, [replacement, ...rows.map(row => row.id === id ? corrected : row)]);
    return replacement;
  }
}

export const payrollRepository: PayrollRepository = new LocalPayrollRepository();
