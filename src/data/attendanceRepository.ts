import type { AttendanceRecord } from '../domain/student';
import { periodClosureRepository } from './periodClosureRepository';
import { addCalendarDays, isValidISODate, todayISO } from '../utils/dateFormatting';

export interface AttendanceRepository {
  list(): Promise<AttendanceRecord[]>;
  checkIn(record: Omit<AttendanceRecord, 'id'>): Promise<AttendanceRecord>;
}

const KEY = 'forma.attendance.v1';
const offsetDate = (offset: number) => addCalendarDays(todayISO(), offset);
const demoAttendance: AttendanceRecord[] = [
  {id:'att-demo-1',studentId:'demo-1',studentCode:'GYM-0001',studentName:'Valeria Méndez',date:offsetDate(0),checkIn:'07:08'},
  {id:'att-demo-2',studentId:'demo-2',studentCode:'GYM-0002',studentName:'Diego Alvarado',date:offsetDate(0),checkIn:'08:16'},
  {id:'att-demo-3',studentId:'demo-4',studentCode:'GYM-0004',studentName:'Andrés Castillo',date:offsetDate(-1),checkIn:'18:22'},
  {id:'att-demo-4',studentId:'demo-1',studentCode:'GYM-0001',studentName:'Valeria Méndez',date:offsetDate(-1),checkIn:'07:12'},
  {id:'att-demo-5',studentId:'demo-5',studentCode:'GYM-0005',studentName:'Sofía Herrera',date:offsetDate(-2),checkIn:'09:03'},
  {id:'att-demo-6',studentId:'demo-2',studentCode:'GYM-0002',studentName:'Diego Alvarado',date:offsetDate(-3),checkIn:'17:42'},
  {id:'att-demo-7',studentId:'demo-3',studentCode:'GYM-0003',studentName:'Camila Reyes',date:offsetDate(-4),checkIn:'06:55'},
];

class LocalAttendanceRepository implements AttendanceRepository {
  async list() {
    const saved = localStorage.getItem(KEY);
    if (!saved) { localStorage.setItem(KEY, JSON.stringify(demoAttendance)); return demoAttendance; }
    try { const records: unknown = JSON.parse(saved); return Array.isArray(records) ? records as AttendanceRecord[] : demoAttendance; }
    catch { return demoAttendance; }
  }
  async checkIn(input: Omit<AttendanceRecord, 'id'>) {
    if (!isValidISODate(input.date)) throw new Error('La fecha de asistencia no es válida.');
    periodClosureRepository.assertOpen(input.date, 'La asistencia');
    const record = { ...input, id: crypto.randomUUID() };
    const rows = await this.list();
    await this.write([record, ...rows]);
    return record;
  }
  private async write(records: AttendanceRecord[]) { localStorage.setItem(KEY, JSON.stringify(records)); }
}
export const attendanceRepository: AttendanceRepository = new LocalAttendanceRepository();
