export type ExpenseStatus = 'pending' | 'paid';
export type ExpensePaymentMethod = 'Efectivo' | 'Transferencia' | 'Otro';
export type ExpenseRecurrence = 'monthly' | 'quarterly' | 'yearly';

export interface ExpenseValues {
  categoryId: string;
  description: string;
  amount: number;
  beneficiary: string;
  dueDate: string;
  paidDate: string;
  status: ExpenseStatus;
  paymentMethod: ExpensePaymentMethod | '';
  reference: string;
  observations: string;
  recurrence?: ExpenseRecurrence;
}

export interface ExpenseChange {
  changedAt: string;
  reason: string;
  changes: Record<string, { before: unknown; after: unknown }>;
}

export interface ExpenseRecord extends ExpenseValues {
  id: string;
  /** Unique submission identity used to make create retries idempotent. */
  operationId?: string;
  categoryNameSnapshot: string;
  createdAt: string;
  updatedAt: string;
  history: ExpenseChange[];
  payrollRecordId?: string;
  payrollReceiptNumber?: string;
}

export interface ExpenseCategory { id: string; name: string; active: boolean; createdAt: string; }

export const DEFAULT_EXPENSE_CATEGORIES = ['Alquiler', 'Servicios básicos', 'Mantenimiento', 'Suministros', 'Nómina', 'Impuestos y tasas', 'Limpieza', 'Otros'];

export const EXPENSE_FIELD_LABELS: Record<keyof ExpenseValues, string> = {
  categoryId: 'Categoría', description: 'Descripción', amount: 'Monto', beneficiary: 'Proveedor o beneficiario',
  dueDate: 'Fecha de vencimiento', paidDate: 'Fecha real de pago', status: 'Estado', paymentMethod: 'Método de pago',
  reference: 'Referencia', observations: 'Observaciones', recurrence: 'Recurrencia',
};

export const formatExpenseAmount = (amount: number) => new Intl.NumberFormat('es-GT', { style: 'currency', currency: 'GTQ', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount);

