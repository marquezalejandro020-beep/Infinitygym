import type { BodyMeasurement } from './student';

export type MeasurementValueKey = Exclude<keyof BodyMeasurement, 'id' | 'studentId' | 'date' | 'legacyMeasurements' | 'notes'>;
export const measurementFields: ReadonlyArray<{ key: MeasurementValueKey; label: string; unit?: string }> = [
  { key: 'weightKg', label: 'Peso', unit: 'kg' },
  { key: 'heightIn', label: 'Estatura', unit: 'in' },
  { key: 'neckIn', label: 'Cuello', unit: 'in' },
  { key: 'backIn', label: 'Espalda', unit: 'in' },
  { key: 'chestIn', label: 'Pecho', unit: 'in' },
  { key: 'bicepsRightIn', label: 'Bíceps D', unit: 'in' },
  { key: 'bicepsLeftIn', label: 'Bíceps I', unit: 'in' },
  { key: 'absAIn', label: 'ABS A', unit: 'in' },
  { key: 'absMIn', label: 'ABS M', unit: 'in' },
  { key: 'waistIn', label: 'Cintura', unit: 'in' },
  { key: 'hipIn', label: 'Cadera', unit: 'in' },
  { key: 'quadricepsRightIn', label: 'Cuádriceps D', unit: 'in' },
  { key: 'quadricepsLeftIn', label: 'Cuádriceps I', unit: 'in' },
  { key: 'calfRightIn', label: 'Pantorrilla D', unit: 'in' },
  { key: 'calfLeftIn', label: 'Pantorrilla I', unit: 'in' },
  { key: 'bmi', label: 'IMC', unit: 'kg/m²' },
  { key: 'fatPercent', label: '% grasa', unit: '%' },
  { key: 'muscle', label: 'Músculo' },
  { key: 'bodyWaterPercent', label: '% agua corporal', unit: '%' },
  { key: 'visceralFat', label: 'Grasa visceral' },
  { key: 'bonePercent', label: '% óseo', unit: '%' },
  { key: 'proteinPercent', label: '% proteína', unit: '%' },
  { key: 'metabolicAge', label: 'Edad metabólica' },
  { key: 'leanMass', label: 'Masa magra' },
];

export const legacyMeasurementLabels: ReadonlyArray<{ key: string; label: string }> = [
  { key: 'shoulderIn', label: 'Hombro (histórico)' },
  { key: 'leftArmIn', label: 'Brazo izquierdo (histórico)' },
  { key: 'rightArmIn', label: 'Brazo derecho (histórico)' },
  { key: 'abdomenIn', label: 'Abdomen (histórico)' },
  { key: 'glutesIn', label: 'Glúteos (histórico)' },
  { key: 'leftThighIn', label: 'Muslo izquierdo (histórico)' },
  { key: 'rightThighIn', label: 'Muslo derecho (histórico)' },
];

export const measurementInputFields = measurementFields.filter(field => field.key !== 'bmi');

export function formatMeasurementNumber(value: number, unit?: string): string {
  if (unit === 'in') return String(Number(value.toFixed(2)));
  return String(value);
}
