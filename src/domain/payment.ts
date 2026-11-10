export const PAYMENT_CONCEPTS = ['Mensualidad', 'Inscripción', 'Renovación de membresía', 'Producto', 'Servicio adicional', 'Otro'] as const;
export const PAYMENT_METHODS = ['Efectivo', 'Transferencia bancaria', 'Tarjeta', 'Otro'] as const;
export type PaymentConcept = typeof PAYMENT_CONCEPTS[number];
export type PaymentMethod = typeof PAYMENT_METHODS[number];

export interface MembershipRenewalAudit {
  membershipType: string;
  previousStartDate: string;
  previousExpiryDate: string;
  newStartDate: string;
  newExpiryDate: string;
}

export interface PaymentRecord {
  id: string;
  receiptNumber: string;
  studentId: string;
  studentNameSnapshot: string;
  studentCodeSnapshot: string;
  paidAt: string;
  createdAt: string;
  concept: PaymentConcept;
  description: string;
  periodStart?: string;
  periodEnd?: string;
  totalAmount: number;
  amountReceived: number;
  method: PaymentMethod;
  membershipRenewal?: MembershipRenewalAudit;
  reference?: string;
  observations?: string;
  idempotencyKey: string;
}

export type NewPayment = Omit<PaymentRecord, 'id' | 'receiptNumber' | 'createdAt'>;

export function formatQuetzales(amount: number): string {
  return new Intl.NumberFormat('es-GT', { style: 'currency', currency: 'GTQ', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount);
}

export function localDateTimeValue(date = new Date()): string {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

export function currentYear(): number { return new Date().getFullYear(); }
