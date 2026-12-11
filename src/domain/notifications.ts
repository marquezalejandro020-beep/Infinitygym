import type { AttendanceRecord, BodyMeasurement, Student } from './student';
import { addCalendarDays, isValidISODate, todayISO } from '../utils/dateFormatting';

export type NotificationKind = 'membership-expired' | 'attendance-gap' | 'measurement-due';
export type NotificationStatus = 'active' | 'resolved';

export interface NotificationCandidate {
  id: string;
  kind: NotificationKind;
  studentId: string;
  studentName: string;
  title: string;
  description: string;
  relatedDate: string;
}

export interface GymNotification extends NotificationCandidate {
  status: NotificationStatus;
  readAt: string | null;
  createdAt: string;
  resolvedAt: string | null;
}

const DAY_MS = 86_400_000;
const dateValue = (value: string) => {
  if (!isValidISODate(value)) return null;
  const [year, month, day] = value.split('-').map(Number);
  return Date.UTC(year, month - 1, day);
};
const elapsedDays = (from: string, to: string) => {
  const start = dateValue(from), end = dateValue(to);
  return start === null || end === null ? null : Math.floor((end - start) / DAY_MS);
};
const dayLabel = (days: number) => `${days} ${days === 1 ? 'día' : 'días'}`;

export function deriveNotificationCandidates(
  students: Student[],
  attendances: AttendanceRecord[],
  measurements: BodyMeasurement[],
  now = new Date(),
): NotificationCandidate[] {
  const today = todayISO('America/Guatemala', now);
  const candidates: NotificationCandidate[] = [];

  for (const student of students) {
    const overdueDays = elapsedDays(student.expiryDate, today);
    if (overdueDays !== null && overdueDays > 0) {
      candidates.push({
        id: `membership-expired:${student.id}:${student.expiryDate}`,
        kind: 'membership-expired', studentId: student.id, studentName: student.fullName,
        title: 'Membresía vencida',
        description: `La membresía venció el ${formatDateDDMMYYYY(student.expiryDate)} y lleva ${dayLabel(overdueDays)} vencida.`,
        relatedDate: student.expiryDate,
      });
    }

    const lastAttendance = attendances
      .filter(record => record.studentId === student.id && isValidISODate(record.date) && record.date <= today)
      .reduce<string | null>((latest, record) => latest === null || record.date > latest ? record.date : latest, null);
    if (lastAttendance) {
      const absentDays = elapsedDays(lastAttendance, today);
      if (absentDays !== null && absentDays > 5) {
        candidates.push({
          id: `attendance-gap:${student.id}:${lastAttendance}`,
          kind: 'attendance-gap', studentId: student.id, studentName: student.fullName,
          title: 'Inasistencia prolongada',
          description: `Su última asistencia fue el ${formatDateDDMMYYYY(lastAttendance)}; han transcurrido ${dayLabel(absentDays)} sin asistir.`,
          relatedDate: lastAttendance,
        });
      }
    }

    const lastMeasurement = measurements
      .filter(record => record.studentId === student.id && isValidISODate(record.date) && record.date <= today)
      .reduce<string | null>((latest, record) => latest === null || record.date > latest ? record.date : latest, null);
    if (lastMeasurement) {
      const elapsed = elapsedDays(lastMeasurement, today);
      if (elapsed !== null && elapsed >= 45) {
        const nextDue = addCalendarDays(lastMeasurement, 45);
        candidates.push({
          id: `measurement-due:${student.id}:${lastMeasurement}`,
          kind: 'measurement-due', studentId: student.id, studentName: student.fullName,
          title: 'Evaluación corporal pendiente',
          description: `La última evaluación fue el ${formatDateDDMMYYYY(lastMeasurement)}; corresponde realizar la siguiente desde el ${formatDateDDMMYYYY(nextDue)}.`,
          relatedDate: nextDue,
        });
      }
    }
  }
  return candidates;
}

export function reconcileNotifications(
  existing: GymNotification[],
  candidates: NotificationCandidate[],
  now = new Date(),
): GymNotification[] {
  const timestamp = now.toISOString();
  const byId = new Map(existing.map(notification => [notification.id, notification]));
  const candidateIds = new Set(candidates.map(candidate => candidate.id));
  const next = existing.map(notification => {
    if (notification.status === 'active' && !candidateIds.has(notification.id)) {
      return { ...notification, status: 'resolved' as const, resolvedAt: timestamp };
    }
    const candidate = candidates.find(row => row.id === notification.id);
    return candidate ? { ...notification, ...candidate, status: 'active' as const, resolvedAt: null } : notification;
  });
  for (const candidate of candidates) {
    if (!byId.has(candidate.id)) next.push({ ...candidate, status: 'active', readAt: null, createdAt: timestamp, resolvedAt: null });
  }
  return next.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
}
import { formatDateDDMMYYYY } from '../utils/dateFormatting';

