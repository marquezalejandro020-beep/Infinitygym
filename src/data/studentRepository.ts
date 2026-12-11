import type { Student, StudentInput } from '../domain/student';
import { seedStudents } from './seed';
import { recoverPendingMembershipPayment } from './membershipPaymentTransaction';
import { periodClosureRepository } from './periodClosureRepository';
import { isValidISODate, todayISO } from '../utils/dateFormatting';

/** Persistence boundary: replace this adapter with a cloud API without changing the UI. */
export interface StudentRepository {
  list(): Promise<Student[]>;
  create(input: StudentInput): Promise<Student>;
  update(id: string, input: StudentInput): Promise<Student>;
  remove(id: string): Promise<void>;
}

const STORAGE_KEY = 'forma.students.v1';
const CODE_COUNTER_KEY = 'forma.studentCodeCounter.v1';

function validateDates(input: StudentInput) {
  if (input.birthDate && !isValidISODate(input.birthDate)) throw new Error('La fecha de nacimiento no es válida.');
  if (!isValidISODate(input.startDate)) throw new Error('La fecha de inicio debe ser una fecha válida.');
  if (!isValidISODate(input.expiryDate)) throw new Error('La fecha de vencimiento debe ser una fecha válida.');
  if (input.expiryDate < input.startDate) throw new Error('La fecha de vencimiento no puede ser anterior a la fecha de inicio.');
}

class LocalStorageStudentRepository implements StudentRepository {
  private async read(): Promise<Student[]> {
    recoverPendingMembershipPayment();
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(seedStudents));
      return seedStudents;
    }
    try {
      const parsed: unknown = JSON.parse(saved);
      if (!Array.isArray(parsed)) return seedStudents;
      const students = parsed as Student[];
      // Backfill codes for records created by the earlier prototype version.
      let nextCode = Math.max(0, ...students.map(s => Number(s.code?.match(/^GYM-(\d+)$/)?.[1] || 0))) + 1;
      const migrated = students.map(student => student.code ? student : { ...student, code: `GYM-${String(nextCode++).padStart(4, '0')}` });
      if (migrated.some((student, index) => student.code !== students[index].code)) localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
      const highestAssigned = Math.max(0, ...migrated.map(s => Number(s.code.match(/^GYM-(\d+)$/)?.[1] || 0)));
      if (Number(localStorage.getItem(CODE_COUNTER_KEY) || 0) < highestAssigned) localStorage.setItem(CODE_COUNTER_KEY, String(highestAssigned));
      return migrated;
    } catch {
      return seedStudents;
    }
  }

  private async write(students: Student[]) { recoverPendingMembershipPayment(); localStorage.setItem(STORAGE_KEY, JSON.stringify(students)); }
  async list() { return this.read(); }
  async create(input: StudentInput) {
    validateDates(input);
    const createdAt = todayISO();
    periodClosureRepository.assertOpen(createdAt, 'La inscripción del alumno');
    const current = await this.read();
    const highestAssigned = Math.max(0, ...current.map(s => Number(s.code.match(/^GYM-(\d+)$/)?.[1] || 0)));
    const nextCode = Math.max(highestAssigned, Number(localStorage.getItem(CODE_COUNTER_KEY) || 0)) + 1;
    // Keep a separate high-water mark so removing the latest student never reuses its code.
    localStorage.setItem(CODE_COUNTER_KEY, String(nextCode));
    const student: Student = { ...input, id: crypto.randomUUID(), code: `GYM-${String(nextCode).padStart(4, '0')}`, createdAt };
    await this.write([student, ...current]);
    return student;
  }
  async update(id: string, input: StudentInput) {
    validateDates(input);
    const next = (await this.read()).map(student => student.id === id ? { ...student, ...input } : student);
    await this.write(next);
    const updated = next.find(student => student.id === id);
    if (!updated) throw new Error('No se encontró el alumno.');
    return updated;
  }
  async remove(id: string) {
    const rows = await this.read();
    const existing = rows.find(student => student.id === id);
    if (existing) periodClosureRepository.assertOpen(existing.createdAt, 'El registro del alumno');
    await this.write(rows.filter(student => student.id !== id));
  }
}

export const studentRepository: StudentRepository = new LocalStorageStudentRepository();
