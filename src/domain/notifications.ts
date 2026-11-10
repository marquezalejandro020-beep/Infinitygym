import type { AttendanceRecord, BodyMeasurement, Student } from './student';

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
  const [year, month, day] = value.split('-').map(Number);
  return Date.UTC(year, month - 1, day);
};
const calendarToday = (now: Date) => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
const elapsedDays = (from: string, to: string) => Math.floor((dateValue(to) - dateValue(from)) / DAY_MS);
const dayLabel = (days: number) => `${days} ${days === 1 ? 'día' : 'días'}`;

export function deriveNotificationCandidates(
  students: Student[],
  attendances: AttendanceRecord[],
  measurements: BodyMeasurement[],
  now = new Date(),
): NotificationCandidate[] {
  const today = calendarToday(now);
  const candidates: NotificationCandidate[] = [];

  for (const student of students) {
    const overdueDays = elapsedDays(student.expiryDate, today);
    if (overdueDays > 0) {
      candidates.push({
        id: `membership-expired:${student.id}:${student.expiryDate}`,
        kind: 'membership-expired', studentId: student.id, studentName: student.fullName,
        title: 'Membresía vencida',
        description: `La membresía venció el ${formatDateDDMMYYYY(student.expiryDate)} y lleva ${dayLabel(overdueDays)} vencida.`,
        relatedDate: student.expiryDate,
      });
    }

    const lastAttendance = attendances
      .filter(record => record.studentId === student.id && record.date <= today)
      .reduce<string | null>((latest, record) => latest === null || record.date > latest ? record.date : latest, null);
    if (lastAttendance) {
      const absentDays = elapsedDays(lastAttendance, today);
      if (absentDays > 5) {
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
      .filter(record => record.studentId === student.id && record.date <= today)
      .reduce<string | null>((latest, record) => latest === null || record.date > latest ? record.date : latest, null);
    if (lastMeasurement) {
      const elapsed = elapsedDays(lastMeasurement, today);
      if (elapsed >= 45) {
        const nextDue = new Date(dateValue(lastMeasurement) + 45 * DAY_MS).toISOString().slice(0, 10);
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

