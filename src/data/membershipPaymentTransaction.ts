import type { Student } from '../domain/student';
import type { PaymentRecord } from '../domain/payment';

const PAYMENT_KEY = 'forma.payments.v1';
const STUDENT_KEY = 'forma.students.v1';
const JOURNAL_KEY = 'forma.membershipPaymentTransaction.v1';

interface Journal {
  previousPayments: string | null;
  nextPayments: string;
  previousStudents: string | null;
  nextStudents: string;
}

/**
 * LocalStorage cannot atomically write two keys. This write-ahead journal makes an
 * interrupted renewal recover by completing both sides before either repository reads.
 */
export function recoverPendingMembershipPayment(): void {
  const raw = localStorage.getItem(JOURNAL_KEY);
  if (!raw) return;
  let journal: Journal;
  try {
    journal = JSON.parse(raw) as Journal;
    if (!journal || typeof journal.nextPayments !== 'string' || typeof journal.nextStudents !== 'string') throw new Error();
  } catch {
    throw new Error('Hay una renovación pendiente de recuperación y el registro de consistencia no se puede leer. No se modificaron los datos.');
  }
  localStorage.setItem(PAYMENT_KEY, journal.nextPayments);
  localStorage.setItem(STUDENT_KEY, journal.nextStudents);
  localStorage.removeItem(JOURNAL_KEY);
}

export function commitMembershipPayment(payment: PaymentRecord, studentId: string, renewal: NonNullable<PaymentRecord['membershipRenewal']>): PaymentRecord {
  recoverPendingMembershipPayment();
  const previousPayments = localStorage.getItem(PAYMENT_KEY);
  const previousStudents = localStorage.getItem(STUDENT_KEY);
  if (!previousStudents) throw new Error('No se encontró el almacenamiento actual de alumnos. El pago no se registró.');

  let payments: PaymentRecord[];
  let students: Student[];
  try {
    payments = previousPayments ? JSON.parse(previousPayments) as PaymentRecord[] : [];
    students = JSON.parse(previousStudents) as Student[];
    if (!Array.isArray(payments) || !Array.isArray(students)) throw new Error();
  } catch {
    throw new Error('No se pudieron leer los datos actuales para coordinar la renovación. No se modificaron los datos.');
  }
  const duplicate = payments.find(row => row.idempotencyKey === payment.idempotencyKey);
  if (duplicate) return duplicate;
  const current = students.find(row => row.id === studentId);
  if (!current) throw new Error('No se encontró al alumno para aplicar la renovación. El pago no se registró.');
  if (current.startDate !== renewal.previousStartDate || current.expiryDate !== renewal.previousExpiryDate || current.membershipType !== renewal.membershipType) {
    throw new Error('La membresía cambió desde que se inició el registro. Actualiza la vista e intenta de nuevo.');
  }

  const nextPayments = JSON.stringify([payment, ...payments]);
  const nextStudents = JSON.stringify(students.map(row => row.id === studentId
    ? { ...row, startDate: renewal.newStartDate, expiryDate: renewal.newExpiryDate }
    : row));
  const journal: Journal = { previousPayments, nextPayments, previousStudents, nextStudents };
  localStorage.setItem(JOURNAL_KEY, JSON.stringify(journal));
  try {
    localStorage.setItem(PAYMENT_KEY, nextPayments);
    localStorage.setItem(STUDENT_KEY, nextStudents);
    localStorage.removeItem(JOURNAL_KEY);
    return payment;
  } catch (cause) {
    // Roll back the transaction when possible. If rollback itself is interrupted, leave
    // the journal in place so the next repository read can finish the two-key commit.
    try {
      if (previousPayments === null) localStorage.removeItem(PAYMENT_KEY);
      else localStorage.setItem(PAYMENT_KEY, previousPayments);
      localStorage.setItem(STUDENT_KEY, previousStudents);
      localStorage.removeItem(JOURNAL_KEY);
    } catch {
      // The journal remains the source of truth for recovery.
    }
    throw cause instanceof Error ? cause : new Error('No se pudo completar la renovación.');
  }
}
