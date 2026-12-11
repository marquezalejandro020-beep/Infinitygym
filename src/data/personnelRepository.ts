import type { Employee, EmployeeInput } from '../domain/personnel';
import { isValidISODate } from '../utils/dateFormatting';

export interface PersonnelRepository {
  list(): Employee[];
  create(input: EmployeeInput): Employee;
  update(id: string, input: EmployeeInput): Employee;
}

const KEY = 'forma.personnel.v1';
const COUNTER_KEY = 'forma.personnel.codeCounter.v1';

function validateDates(input: EmployeeInput) {
  if (input.birthDate && !isValidISODate(input.birthDate)) throw new Error('La fecha de nacimiento del colaborador no es válida.');
  if (!isValidISODate(input.hireDate)) throw new Error('La fecha de ingreso debe ser válida.');
  if (input.endDate && !isValidISODate(input.endDate)) throw new Error('La fecha de finalización no es válida.');
  if (input.endDate && input.endDate < input.hireDate) throw new Error('La fecha de finalización no puede ser anterior al ingreso.');
}

class LocalPersonnelRepository implements PersonnelRepository {
  list() {
    const raw = localStorage.getItem(KEY);
    if (raw === null) return [];
    try {
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) throw new Error();
      return parsed as Employee[];
    } catch { throw new Error('No se pudieron leer los expedientes de personal. Los datos originales se conservaron.'); }
  }
  private write(rows: Employee[]) { localStorage.setItem(KEY, JSON.stringify(rows)); }
  create(input: EmployeeInput) {
    validateDates(input);
    const rows = this.list();
    const counter = Math.max(Number(localStorage.getItem(COUNTER_KEY) || 0), ...rows.map(row => Number(row.code.match(/^PER-(\d+)$/)?.[1] || 0))) + 1;
    const now = new Date().toISOString();
    const employee: Employee = { ...input, id: crypto.randomUUID(), code: `PER-${String(counter).padStart(4, '0')}`, createdAt: now, updatedAt: now };
    localStorage.setItem(COUNTER_KEY, String(counter));
    this.write([employee, ...rows]);
    return employee;
  }
  update(id: string, input: EmployeeInput) {
    validateDates(input);
    const rows = this.list();
    const existing = rows.find(row => row.id === id);
    if (!existing) throw new Error('No se encontró el colaborador.');
    const updated = { ...existing, ...input, id: existing.id, code: existing.code, createdAt: existing.createdAt, updatedAt: new Date().toISOString() };
    this.write(rows.map(row => row.id === id ? updated : row));
    return updated;
  }
}

export const personnelRepository: PersonnelRepository = new LocalPersonnelRepository();
