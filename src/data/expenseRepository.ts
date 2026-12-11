import { DEFAULT_EXPENSE_CATEGORIES, type ExpenseCategory, type ExpenseChange, type ExpenseRecord, type ExpenseValues } from '../domain/expense';
import { formatDateDDMMYYYY } from '../utils/dateFormatting';
import { calculatePayrollTotals, type PayrollRecord } from '../domain/personnel';
import { periodClosureRepository } from './periodClosureRepository';
import { calendarDateOfDateTime, isValidISODate, parseDateTime } from '../utils/dateFormatting';

const EXPENSE_KEY = 'forma.expenses.v1';
const CATEGORY_KEY = 'forma.expenseCategories.v1';
const TRANSACTION_KEY = 'forma.payrollExpenseTransaction.v1';
type ExpenseSnapshot = { expenses: string | null; payroll: string | null };
type PayrollExpenseJournal = { previous: ExpenseSnapshot; nextExpenses: string; nextPayroll: string };

function safeRead<T>(key: string, fallback: T): T {
  const raw = localStorage.getItem(key);
  if (raw === null) return fallback;
  try { return JSON.parse(raw) as T; } catch { throw new Error(`No se pudo leer ${key}; los datos originales se conservaron.`); }
}

export function recoverPayrollExpenseTransaction() {
  const raw = localStorage.getItem(TRANSACTION_KEY);
  if (!raw) return;
  const journal = JSON.parse(raw) as PayrollExpenseJournal;
  localStorage.setItem(EXPENSE_KEY, journal.nextExpenses);
  localStorage.setItem('forma.staffPayroll.v1', journal.nextPayroll);
  localStorage.removeItem(TRANSACTION_KEY);
}

function coordinatedPayrollWrite(expenses: ExpenseRecord[], payroll: PayrollRecord[]) {
  const previous = { expenses: localStorage.getItem(EXPENSE_KEY), payroll: localStorage.getItem('forma.staffPayroll.v1') };
  const journal: PayrollExpenseJournal = { previous, nextExpenses: JSON.stringify(expenses), nextPayroll: JSON.stringify(payroll) };
  localStorage.setItem(TRANSACTION_KEY, JSON.stringify(journal));
  try {
    localStorage.setItem(EXPENSE_KEY, journal.nextExpenses);
    localStorage.setItem('forma.staffPayroll.v1', journal.nextPayroll);
    localStorage.removeItem(TRANSACTION_KEY);
  } catch (error) {
    try {
      if (previous.expenses === null) localStorage.removeItem(EXPENSE_KEY); else localStorage.setItem(EXPENSE_KEY, previous.expenses);
      if (previous.payroll === null) localStorage.removeItem('forma.staffPayroll.v1'); else localStorage.setItem('forma.staffPayroll.v1', previous.payroll);
      localStorage.removeItem(TRANSACTION_KEY);
    } catch { /* Keep the journal so the next read can complete the coordinated write. */ }
    throw error;
  }
}

export interface ExpenseRepository {
  list(): ExpenseRecord[];
  listCategories(): ExpenseCategory[];
  addCategory(name: string): ExpenseCategory;
  deactivateCategory(id: string): void;
  create(values: ExpenseValues, operationId: string, reason?: string): ExpenseRecord;
  update(id: string, values: ExpenseValues, reason: string): ExpenseRecord;
  linkPayrollPayment(paid: PayrollRecord, allPayroll: PayrollRecord[]): PayrollRecord[];
}

class LocalExpenseRepository implements ExpenseRepository {
  private readExpenses() { recoverPayrollExpenseTransaction(); return safeRead<ExpenseRecord[]>(EXPENSE_KEY, []); }
  list() { return [...this.readExpenses()].sort((a, b) => (b.paidDate || b.dueDate).localeCompare(a.paidDate || a.dueDate) || b.createdAt.localeCompare(a.createdAt)); }
  listCategories() {
    let rows = safeRead<ExpenseCategory[] | null>(CATEGORY_KEY, null);
    if (!rows) {
      rows = DEFAULT_EXPENSE_CATEGORIES.map(name => ({ id: crypto.randomUUID(), name, active: true, createdAt: new Date().toISOString() }));
      localStorage.setItem(CATEGORY_KEY, JSON.stringify(rows));
    }
    return rows;
  }
  addCategory(name: string) {
    const clean = name.trim();
    if (!clean) throw new Error('Escribe el nombre de la categoría.');
    const rows = this.listCategories();
    if (rows.some(row => row.name.toLocaleLowerCase('es') === clean.toLocaleLowerCase('es'))) throw new Error('Ya existe una categoría con ese nombre.');
    const category = { id: crypto.randomUUID(), name: clean, active: true, createdAt: new Date().toISOString() };
    localStorage.setItem(CATEGORY_KEY, JSON.stringify([...rows, category])); return category;
  }
  deactivateCategory(id: string) {
    localStorage.setItem(CATEGORY_KEY, JSON.stringify(this.listCategories().map(row => row.id === id ? { ...row, active: false } : row)));
  }
  create(values: ExpenseValues, operationId: string, reason = '') {
    const cleanOperationId = operationId.trim();
    if (!cleanOperationId) throw new Error('La operación de registro requiere un identificador único.');
    const existing = this.readExpenses().find(row => row.operationId === cleanOperationId);
    if (existing) return existing;
    this.validate(values);
    periodClosureRepository.assertOpen(values.dueDate, 'El egreso por fecha de vencimiento');
    if (values.paidDate) periodClosureRepository.assertOpen(values.paidDate, 'El egreso por fecha efectiva de pago');
    const categories = this.listCategories();
    const category = categories.find(row => row.id === values.categoryId);
    if (!category) throw new Error('Selecciona una categoría válida.');
    const now = new Date().toISOString();
    const record: ExpenseRecord = { ...values, id: crypto.randomUUID(), operationId: cleanOperationId, categoryNameSnapshot: category.name, createdAt: now, updatedAt: now, history: [{ changedAt: now, reason: reason.trim(), changes: Object.fromEntries(Object.entries(values).map(([key, value]) => [key, { before: null, after: value }])) }] };
    localStorage.setItem(EXPENSE_KEY, JSON.stringify([record, ...this.readExpenses()])); return record;
  }
  update(id: string, values: ExpenseValues, reason: string) {
    const rows = this.readExpenses(); const current = rows.find(row => row.id === id);
    if (!current) throw new Error('No se encontró el egreso.');
    this.validate(values);
    if (current.payrollRecordId) throw new Error('Los egresos vinculados a nómina son inmutables para conservar la auditoría.');
    periodClosureRepository.assertOpen(current.dueDate, 'El egreso por fecha de vencimiento');
    if (current.paidDate) periodClosureRepository.assertOpen(current.paidDate, 'El egreso por fecha efectiva de pago');
    periodClosureRepository.assertOpen(values.dueDate, 'La nueva fecha de vencimiento del egreso');
    if (values.paidDate) periodClosureRepository.assertOpen(values.paidDate, 'La nueva fecha efectiva de pago del egreso');
    if (!reason.trim()) throw new Error('Indica el motivo de la modificación para el historial.');
    const category = this.listCategories().find(row => row.id === values.categoryId);
    if (!category) throw new Error('La categoría seleccionada ya no está disponible.');
    const changes: ExpenseChange['changes'] = {};
    for (const key of Object.keys(values) as (keyof ExpenseValues)[]) if (current[key] !== values[key]) changes[key] = { before: current[key], after: values[key] };
    if (Object.keys(changes).length === 0) return current;
    const updated: ExpenseRecord = { ...current, ...values, categoryNameSnapshot: category.name, updatedAt: new Date().toISOString(), history: [...(current.history || []), { changedAt: new Date().toISOString(), reason: reason.trim(), changes }] };
    localStorage.setItem(EXPENSE_KEY, JSON.stringify(rows.map(row => row.id === id ? updated : row))); return updated;
  }
  linkPayrollPayment(paid: PayrollRecord, allPayroll: PayrollRecord[]) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(paid.period) || !parseDateTime(paid.paidAt || '')) throw new Error('El período o la fecha efectiva de nómina no son válidos.');
    recoverPayrollExpenseTransaction();
    const expenses = safeRead<ExpenseRecord[]>(EXPENSE_KEY, []);
    const category = this.listCategories().find(row => row.name === 'Nómina') || this.addCategory('Nómina');
    const nextPayroll = allPayroll.map(row => row.id === paid.id ? paid : row);
    if (expenses.some(row => row.payrollRecordId === paid.id)) return nextPayroll;
    const totals = calculatePayrollTotals(paid); const now = new Date().toISOString();
    const expense: ExpenseRecord = {
      id: crypto.randomUUID(), categoryId: category.id, categoryNameSnapshot: category.name,
      description: `Nómina ${paid.period} · ${paid.employeeNameSnapshot}`, amount: totals.netPay,
      beneficiary: paid.employeeNameSnapshot, dueDate: paid.period + '-01', paidDate: calendarDateOfDateTime(paid.paidAt!)!,
      status: 'paid', paymentMethod: paid.paymentMethod === 'Transferencia bancaria' ? 'Transferencia' : paid.paymentMethod === 'Efectivo' ? 'Efectivo' : 'Otro',
      reference: paid.reference || paid.receiptNumber || '', observations: paid.observations || '',
      createdAt: now, updatedAt: now, history: [], payrollRecordId: paid.id, payrollReceiptNumber: paid.receiptNumber,
    };
    coordinatedPayrollWrite([expense, ...expenses], nextPayroll);
    return nextPayroll;
  }
  private validate(values: ExpenseValues) {
    if (!values.description.trim()) throw new Error('Escribe una descripción para el egreso.');
    if (!Number.isFinite(values.amount) || values.amount <= 0) throw new Error('El monto debe ser mayor que Q0.00.');
    if (!values.beneficiary.trim()) throw new Error('Indica el proveedor o beneficiario.');
    if (!isValidISODate(values.dueDate)) throw new Error('Indica una fecha de vencimiento válida.');
    if (values.status === 'paid' && (!isValidISODate(values.paidDate) || !values.paymentMethod)) throw new Error('Para marcarlo pagado, indica una fecha real válida y el método de pago.');
    if (values.status === 'pending' && (values.paidDate || values.paymentMethod)) throw new Error('Un egreso pendiente no debe tener datos de pago recibido.');
  }
}

export const expenseRepository: ExpenseRepository = new LocalExpenseRepository();
export const expenseDate = (record: ExpenseRecord, criterion: 'due' | 'paid') => criterion === 'due' ? record.dueDate : record.paidDate;
export const formatExpenseDate = (value: string) => formatDateDDMMYYYY(value);
