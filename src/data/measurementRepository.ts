import type { BodyMeasurement } from '../domain/student';
import { periodClosureRepository } from './periodClosureRepository';
import { addCalendarDays, isValidISODate, todayISO } from '../utils/dateFormatting';

export interface MeasurementRepository {
  listAll(): Promise<BodyMeasurement[]>;
  listByStudent(studentId: string): Promise<BodyMeasurement[]>;
  create(input: Omit<BodyMeasurement, 'id'>): Promise<BodyMeasurement>;
  update(id: string, input: Omit<BodyMeasurement, 'id'>): Promise<BodyMeasurement>;
}

const LEGACY_KEY = 'forma.measurements.v1';
const BACKUP_KEY = 'forma.measurements.v1.backup-inch-migration';
const CURRENT_KEY = 'forma.measurements.v2';
const dateOffset = (offset: number) => addCalendarDays(todayISO(), offset);
const demoMeasurements = [
  {id:'measure-demo-1',studentId:'demo-1',date:dateOffset(-35),weightKg:68.4,heightCm:164,neckCm:33,shoulderCm:101,leftArmCm:28,rightArmCm:28.5,chestCm:91,waistCm:78,abdomenCm:84,glutesCm:98,leftThighCm:55,rightThighCm:55,leftCalfCm:35,rightCalfCm:35,bodyFatPercent:27.1,bmi:25.4},
  {id:'measure-demo-2',studentId:'demo-1',date:dateOffset(0),weightKg:67.2,heightCm:164,neckCm:33,shoulderCm:102,leftArmCm:28.5,rightArmCm:29,chestCm:92,waistCm:76,abdomenCm:82,glutesCm:98,leftThighCm:55,rightThighCm:55.5,leftCalfCm:35,rightCalfCm:35,bodyFatPercent:25.8,bmi:25},
  {id:'measure-demo-3',studentId:'demo-2',date:dateOffset(-60),weightKg:83.5,heightCm:178,neckCm:39,shoulderCm:116,leftArmCm:34,rightArmCm:34,chestCm:105,waistCm:94,abdomenCm:99,glutesCm:103,leftThighCm:60,rightThighCm:60,leftCalfCm:39,rightCalfCm:39,bodyFatPercent:23.6,bmi:26.4},
  {id:'measure-demo-4',studentId:'demo-2',date:dateOffset(-12),weightKg:81.8,heightCm:178,neckCm:38.5,shoulderCm:116,leftArmCm:35,rightArmCm:35,chestCm:106,waistCm:91,abdomenCm:96,glutesCm:102,leftThighCm:60,rightThighCm:60,leftCalfCm:39,rightCalfCm:39,bodyFatPercent:22.4,bmi:25.8},
  {id:'measure-demo-5',studentId:'demo-4',date:dateOffset(-7),weightKg:75,heightCm:172,bodyFatPercent:20.5,bmi:25.4},
];

type LegacyMeasurement = Record<string, unknown> & { id: string; studentId: string; date: string };
const numberOrUndefined = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : undefined;
const toInches = (value: unknown) => { const number = numberOrUndefined(value); return number === undefined ? undefined : number / 2.54; };
function migrateLegacy(row: LegacyMeasurement): BodyMeasurement {
  const legacyMeasurements: Record<string, number> = {};
  const legacyFields = [
    ['shoulderCm','shoulderIn'],['leftArmCm','leftArmIn'],['rightArmCm','rightArmIn'],['abdomenCm','abdomenIn'],
    ['glutesCm','glutesIn'],['leftThighCm','leftThighIn'],['rightThighCm','rightThighIn'],
  ] as const;
  for (const [oldKey,newKey] of legacyFields) { const converted = toInches(row[oldKey]); if (converted !== undefined) legacyMeasurements[newKey] = converted; }
  const mapped: BodyMeasurement = {
    id: row.id, studentId: row.studentId, date: row.date,
    weightKg: numberOrUndefined(row.weightKg), heightIn: toInches(row.heightCm), neckIn: toInches(row.neckCm),
    chestIn: toInches(row.chestCm), waistIn: toInches(row.waistCm), calfLeftIn: toInches(row.leftCalfCm), calfRightIn: toInches(row.rightCalfCm),
    bmi: numberOrUndefined(row.bmi), fatPercent: numberOrUndefined(row.bodyFatPercent),
    legacyMeasurements: Object.keys(legacyMeasurements).length ? legacyMeasurements : undefined,
    notes: typeof row.notes === 'string' ? row.notes : undefined,
  };
  return Object.fromEntries(Object.entries(mapped).filter(([,value]) => value !== undefined)) as unknown as BodyMeasurement;
}

export function migrateCentimeterRecords(rows: LegacyMeasurement[]): BodyMeasurement[] { return rows.map(migrateLegacy); }

class LocalMeasurementRepository implements MeasurementRepository {
  private async all(): Promise<BodyMeasurement[]> {
    const current = localStorage.getItem(CURRENT_KEY);
    if (current !== null) {
      try { const parsed: unknown = JSON.parse(current); return Array.isArray(parsed) ? parsed as BodyMeasurement[] : []; }
      catch { return []; }
    }

    const legacy = localStorage.getItem(LEGACY_KEY);
    if (legacy === null) {
      const seeded = migrateCentimeterRecords(demoMeasurements as unknown as LegacyMeasurement[]);
      localStorage.setItem(CURRENT_KEY, JSON.stringify(seeded));
      return seeded;
    }
    try {
      const parsed: unknown = JSON.parse(legacy);
      if (!Array.isArray(parsed)) return [];
      if (localStorage.getItem(BACKUP_KEY) === null) localStorage.setItem(BACKUP_KEY, legacy);
      const migrated = migrateCentimeterRecords(parsed as LegacyMeasurement[]);
      localStorage.setItem(CURRENT_KEY, JSON.stringify(migrated));
      return migrated;
    } catch {
      // Preserve corrupt legacy content for recovery; never replace it with demo records.
      return [];
    }
  }

  async listAll() { return [...await this.all()].sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id)); }
  async listByStudent(studentId: string) { return (await this.all()).filter(row => row.studentId === studentId).sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id)); }
  async create(input: Omit<BodyMeasurement, 'id'>) {
    if (!isValidISODate(input.date)) throw new Error('La fecha de evaluación no es válida.');
    periodClosureRepository.assertOpen(input.date, 'La evaluación corporal');
    const record = { ...input, id: crypto.randomUUID() };
    localStorage.setItem(CURRENT_KEY, JSON.stringify([...await this.all(), record]));
    return record;
  }
  async update(id: string, input: Omit<BodyMeasurement, 'id'>) {
    if (!isValidISODate(input.date)) throw new Error('La fecha de evaluación no es válida.');
    const rows = await this.all();
    const existing = rows.find(row => row.id === id);
    if (!existing) throw new Error('No se encontró la evaluación que se desea editar.');
    periodClosureRepository.assertOpen(existing.date, 'La evaluación corporal');
    periodClosureRepository.assertOpen(input.date, 'La nueva fecha de evaluación');
    const record = { ...input, id };
    localStorage.setItem(CURRENT_KEY, JSON.stringify(rows.map(row => row.id === id ? record : row)));
    return record;
  }
}
export const measurementRepository: MeasurementRepository = new LocalMeasurementRepository();
