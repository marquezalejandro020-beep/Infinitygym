export type EmploymentStatus = 'active' | 'inactive';
export type PayrollStatus = 'pending' | 'paid' | 'corrected';
export type PayrollMethod = 'Efectivo' | 'Transferencia bancaria' | 'Cheque' | 'Otro';

export interface Employee {
  id: string;
  code: string;
  fullName: string;
  dpi: string;
  birthDate: string;
  phone: string;
  email: string;
  department: string;
  municipality: string;
  address: string;
  personalNotes: string;
  emergencyName: string;
  emergencyRelationship: string;
  emergencyPhone: string;
  emergencyAltPhone: string;
  emergencyNotes: string;
  position: string;
  responsibilities: string;
  hireDate: string;
  contractType: string;
  monthlySalary: number;
  recurringBonus: number;
  status: EmploymentStatus;
  endDate: string;
  workNotes: string;
  createdAt: string;
  updatedAt: string;
}

export type EmployeeInput = Omit<Employee, 'id' | 'code' | 'createdAt' | 'updatedAt'>;

export interface PayrollLine {
  id: string;
  concept: string;
  amount: number;
  notes: string;
}

export interface PayrollRecord {
  id: string;
  employeeId: string;
  employeeNameSnapshot: string;
  employeeCodeSnapshot: string;
  positionSnapshot: string;
  period: string;
  baseSalary: number;
  bonuses: PayrollLine[];
  deductions: PayrollLine[];
  status: PayrollStatus;
  createdAt: string;
  updatedAt: string;
  receiptNumber?: string;
  paidAt?: string;
  paymentMethod?: PayrollMethod;
  reference?: string;
  observations: string;
  correctedBy?: string;
  correctedAt?: string;
  correctionOf?: string;
  correctionReason?: string;
}

export interface PayrollPaymentDetails {
  paidAt: string;
  paymentMethod: PayrollMethod;
  reference: string;
  observations: string;
}

export const DEFAULT_POSITIONS = ['Entrenador/a', 'Recepción', 'Limpieza', 'Administración', 'Mantenimiento'];
export const CONTRACT_TYPES = ['Indefinido', 'Temporal', 'Por servicios', 'Medio tiempo', 'Otro'];

export const cents = (amount: number) => Math.round((amount + Number.EPSILON) * 100);
export const fromCents = (amount: number) => amount / 100;
export const formatQuetzales = (amount: number) => new Intl.NumberFormat('es-GT', { style: 'currency', currency: 'GTQ', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount);

export function calculatePayrollTotals(record: Pick<PayrollRecord, 'baseSalary' | 'bonuses' | 'deductions'>) {
  const incomeCents = cents(record.baseSalary) + record.bonuses.reduce((sum, line) => sum + cents(line.amount), 0);
  const deductionCents = record.deductions.reduce((sum, line) => sum + cents(line.amount), 0);
  return { totalIncome: fromCents(incomeCents), totalDeductions: fromCents(deductionCents), netPay: fromCents(incomeCents - deductionCents) };
}

export function calculateAnnualPayrollSummary(records: PayrollRecord[], year: string) {
  return records.filter(record => record.period.startsWith(year) && record.status !== 'corrected').reduce((result, record) => {
    const totals = calculatePayrollTotals(record);
    result.income = fromCents(cents(result.income) + cents(totals.totalIncome));
    result.deductions = fromCents(cents(result.deductions) + cents(totals.totalDeductions));
    if (record.status === 'paid') result.paid = fromCents(cents(result.paid) + cents(totals.netPay));
    return result;
  }, { income: 0, deductions: 0, paid: 0 });
}

export const payrollPeriodLabel = (period: string) => {
  const [year, month] = period.split('-').map(Number);
  if (!year || !month) return period;
  return new Intl.DateTimeFormat('es-GT', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(year, month - 1, 1)));
};

export const localDateTimeValue = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}T${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
};

export const newPayrollLine = (): PayrollLine => ({ id: crypto.randomUUID(), concept: '', amount: 0, notes: '' });
