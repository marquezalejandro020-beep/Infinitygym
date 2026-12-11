import type { MembershipRenewalAudit, NewPayment, PaymentRecord } from '../domain/payment';
import { commitMembershipPayment, recoverPendingMembershipPayment } from './membershipPaymentTransaction';
import { periodClosureRepository } from './periodClosureRepository';
import { calendarDateOfDateTime, isValidISODate, parseDateTime } from '../utils/dateFormatting';

export interface PaymentRepository {
  listAll(): Promise<PaymentRecord[]>;
  listByStudent(studentId: string): Promise<PaymentRecord[]>;
  create(input: NewPayment): Promise<PaymentRecord>;
  createWithMembershipRenewal(input: NewPayment, renewal: MembershipRenewalAudit): Promise<PaymentRecord>;
}

const KEY = 'forma.payments.v1';
const COUNTER_KEY = 'forma.paymentReceiptCounter.v1';
const cents = (value: number) => Math.round((value + Number.EPSILON) * 100);
class LocalPaymentRepository implements PaymentRepository {
  private read(): PaymentRecord[] {
    recoverPendingMembershipPayment();
    const raw = localStorage.getItem(KEY);
    if (raw === null) return [];
    try {
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) throw new Error('El historial de pagos tiene un formato no reconocido. Los datos originales se conservaron.');
      return parsed as PaymentRecord[];
    } catch {
      // Keep malformed storage untouched so it can be recovered; never replace financial data.
      throw new Error('No se pudo leer el historial de pagos guardado. Los datos originales se conservaron.');
    }
  }
  private async all(): Promise<PaymentRecord[]> { return this.read(); }

  async listAll() { return [...await this.all()].sort((a,b)=>b.createdAt.localeCompare(a.createdAt)||b.id.localeCompare(a.id)); }
  async listByStudent(studentId: string) { return (await this.listAll()).filter(payment=>payment.studentId===studentId); }

  private makeRecord(input: NewPayment, membershipRenewal?: MembershipRenewalAudit): PaymentRecord {
    if (!parseDateTime(input.paidAt)) throw new Error('La fecha y hora del pago no son válidas.');
    for (const [label, value] of [['inicio del período', input.periodStart], ['fin del período', input.periodEnd]] as const) {
      if (value && !isValidISODate(value)) throw new Error(`La fecha de ${label} no es válida.`);
    }
    if (input.periodStart && input.periodEnd && input.periodEnd < input.periodStart) throw new Error('El fin del período no puede ser anterior al inicio.');
    if (membershipRenewal) {
      const dates = [membershipRenewal.previousStartDate, membershipRenewal.previousExpiryDate, membershipRenewal.newStartDate, membershipRenewal.newExpiryDate];
      if (dates.some(value => !isValidISODate(value))) throw new Error('Las fechas de renovación de membresía no son válidas.');
      if (membershipRenewal.newExpiryDate <= membershipRenewal.newStartDate) throw new Error('El vencimiento renovado debe ser posterior al inicio del período.');
    }
    // Use the actual receipt date; an old membership coverage period does not
    // move this cash movement into a previously closed month.
    periodClosureRepository.assertOpen(calendarDateOfDateTime(input.paidAt)!, 'El pago');
    // Keep validation, receipt allocation, and write synchronous so rapid duplicate submits
    // in this browser context cannot overwrite each other's localStorage snapshot.
    const rows=this.read();
    const duplicate=rows.find(payment=>payment.idempotencyKey===input.idempotencyKey);
    if(duplicate) return duplicate;
    const totalCents=cents(input.totalAmount);
    const receivedCents=cents(input.amountReceived);
    if(!Number.isFinite(totalCents)||totalCents<=0) throw new Error('El monto total debe ser mayor que Q0.00.');
    if(!Number.isFinite(receivedCents)||receivedCents<=0) throw new Error('El monto recibido debe ser mayor que Q0.00.');
    if(receivedCents!==totalCents) throw new Error('El pago debe cubrir el monto total del concepto. No se aceptan pagos parciales.');

    const counter=Number(localStorage.getItem(COUNTER_KEY)||0);
    const highestStored=rows.reduce((highest,payment)=>Math.max(highest,Number(payment.receiptNumber.match(/(\d+)$/)?.[1]||0)),0);
    const nextReceipt=Math.max(Number.isSafeInteger(counter)?counter:0,highestStored)+1;
    const record:PaymentRecord={
      ...input,amountReceived:input.totalAmount,id:crypto.randomUUID(),receiptNumber:`REC-${String(nextReceipt).padStart(7,'0')}`,
      createdAt:new Date().toISOString(),...(membershipRenewal?{membershipRenewal}:{}),
    };
    localStorage.setItem(COUNTER_KEY,String(nextReceipt));
    return record;
  }

  async create(input: NewPayment) {
    const record=this.makeRecord(input);
    const rows=this.read();
    if(rows.some(payment=>payment.idempotencyKey===input.idempotencyKey)) return rows.find(payment=>payment.idempotencyKey===input.idempotencyKey)!;
    localStorage.setItem(KEY,JSON.stringify([record,...rows]));
    return record;
  }

  async createWithMembershipRenewal(input: NewPayment, renewal: MembershipRenewalAudit) {
    const record=this.makeRecord(input,renewal);
    return commitMembershipPayment(record,input.studentId,renewal);
  }
}

export const paymentRepository: PaymentRepository=new LocalPaymentRepository();
