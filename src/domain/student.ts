import { formatDateDDMMYYYY, isValidISODate, parseISODate, todayISO } from '../utils/dateFormatting';

export type MembershipStatus = 'active' | 'expiring' | 'expired' | 'invalid';

export interface Student {
  id: string;
  code: string;
  fullName: string;
  dpi: string;
  birthDate: string;
  phone: string;
  email: string;
  startDate: string;
  membershipType: string;
  expiryDate: string;
  trainingGoal: string;
  emergencyContact: string;
  emergencyPhone: string;
  notes: string;
  createdAt: string;
}

export type StudentInput = Omit<Student, 'id' | 'createdAt'>;

export interface AttendanceRecord {
  id: string;
  studentId: string;
  studentCode: string;
  studentName: string;
  date: string;
  checkIn: string;
}

export interface BodyMeasurement {
  id: string;
  studentId: string;
  date: string;
  weightKg?: number;
  heightIn?: number;
  neckIn?: number;
  backIn?: number;
  chestIn?: number;
  bicepsRightIn?: number;
  bicepsLeftIn?: number;
  absAIn?: number;
  absMIn?: number;
  waistIn?: number;
  hipIn?: number;
  quadricepsRightIn?: number;
  quadricepsLeftIn?: number;
  calfRightIn?: number;
  calfLeftIn?: number;
  bmi?: number;
  fatPercent?: number;
  muscle?: number;
  bodyWaterPercent?: number;
  visceralFat?: number;
  bonePercent?: number;
  proteinPercent?: number;
  metabolicAge?: number;
  leanMass?: number;
  /** Centimeter measurements with no semantically exact field in the new form. */
  legacyMeasurements?: Record<string, number>;
  notes?: string;
}

export interface MembershipInfo {
  status: MembershipStatus;
  daysRemaining: number | null;
}

// Use calendar dates rather than elapsed hours to avoid timezone/DST drift.
export function getMembershipInfo(expiryDate: string, today = new Date()): MembershipInfo {
  const expiryParts = parseISODate(expiryDate);
  if (!expiryParts) return { status: 'invalid', daysRemaining: null };
  const todayParts = parseISODate(todayISO('America/Guatemala', today));
  if (!todayParts) return { status: 'invalid', daysRemaining: null };
  const expiry = Date.UTC(expiryParts.year, expiryParts.month - 1, expiryParts.day);
  const current = Date.UTC(todayParts.year, todayParts.month - 1, todayParts.day);
  const daysRemaining = Math.round((expiry - current) / 86_400_000);
  if (daysRemaining < 0) return { status: 'expired', daysRemaining };
  if (daysRemaining <= 7) return { status: 'expiring', daysRemaining };
  return { status: 'active', daysRemaining };
}

export function formatDate(value: string): string {
  return formatDateDDMMYYYY(value);
}

/** Adds calendar months and clamps end-of-month dates (e.g. Jan 31 + 1 month = Feb 28). */
export function addMembershipDuration(startDate: string, membershipType: string): string {
  if (!isValidISODate(startDate)) return '';
  const months: Record<string, number> = { Mensual: 1, Trimestral: 3, Semestral: 6, Anual: 12 };
  const duration = months[membershipType];
  if (!duration) return '';
  const { year, month, day } = parseISODate(startDate)!;
  const destination = new Date(0);
  destination.setUTCHours(0, 0, 0, 0);
  destination.setUTCFullYear(year, month - 1 + duration, 1);
  const lastDate = new Date(0);
  lastDate.setUTCHours(0, 0, 0, 0);
  lastDate.setUTCFullYear(destination.getUTCFullYear(), destination.getUTCMonth() + 1, 0);
  const lastDay = lastDate.getUTCDate();
  destination.setUTCDate(Math.min(day, lastDay));
  return `${destination.getUTCFullYear()}-${String(destination.getUTCMonth() + 1).padStart(2, '0')}-${String(destination.getUTCDate()).padStart(2, '0')}`;
}

export function calculateBmi(weightKg?: number, heightIn?: number): number | undefined {
  if (!Number.isFinite(weightKg) || !Number.isFinite(heightIn) || !weightKg || !heightIn || weightKg <= 0 || heightIn <= 0) return undefined;
  const heightMeters = heightIn * 0.0254;
  return Math.round((weightKg / (heightMeters ** 2)) * 10) / 10;
}
