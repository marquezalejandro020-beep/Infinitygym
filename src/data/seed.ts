import type { Student } from '../domain/student';

const date = (offset: number) => {
  const value = new Date();
  value.setDate(value.getDate() + offset);
  return [value.getFullYear(), String(value.getMonth() + 1).padStart(2, '0'), String(value.getDate()).padStart(2, '0')].join('-');
};

// Entirely fictional records for prototype demonstration. Never use real personal data here.
export const seedStudents: Student[] = [
  { id: 'demo-1', code: 'GYM-0001', fullName: 'Valeria Méndez', dpi: '0000 00000 0000', birthDate: '1997-03-12', phone: '5550-0101', email: 'valeria.demo@example.com', startDate: date(-62), membershipType: 'Trimestral', expiryDate: date(24), trainingGoal: 'Fuerza y tonificación', emergencyContact: 'Lucía Méndez', emergencyPhone: '5550-0191', notes: 'Prefiere entrenar por la mañana.', createdAt: date(-62) },
  { id: 'demo-2', code: 'GYM-0002', fullName: 'Diego Alvarado', dpi: '0000 00000 0001', birthDate: '1992-08-25', phone: '5550-0102', email: 'diego.demo@example.com', startDate: date(-27), membershipType: 'Mensual', expiryDate: date(4), trainingGoal: 'Mejorar resistencia', emergencyContact: 'Pablo Alvarado', emergencyPhone: '5550-0192', notes: '', createdAt: date(-27) },
  { id: 'demo-3', code: 'GYM-0003', fullName: 'Camila Reyes', dpi: '0000 00000 0002', birthDate: '2001-11-07', phone: '5550-0103', email: 'camila.demo@example.com', startDate: date(-95), membershipType: 'Trimestral', expiryDate: date(-3), trainingGoal: 'Bienestar general', emergencyContact: 'Sofía Reyes', emergencyPhone: '5550-0193', notes: 'Registro de demostración.', createdAt: date(-95) },
  { id: 'demo-4', code: 'GYM-0004', fullName: 'Andrés Castillo', dpi: '0000 00000 0003', birthDate: '1988-01-19', phone: '5550-0104', email: 'andres.demo@example.com', startDate: date(-8), membershipType: 'Anual', expiryDate: date(357), trainingGoal: 'Acondicionamiento físico', emergencyContact: 'Elena Castillo', emergencyPhone: '5550-0194', notes: '', createdAt: date(-8) },
  { id: 'demo-5', code: 'GYM-0005', fullName: 'Sofía Herrera', dpi: '0000 00000 0004', birthDate: '1995-06-30', phone: '5550-0105', email: 'sofia.demo@example.com', startDate: date(-31), membershipType: 'Mensual', expiryDate: date(7), trainingGoal: 'Aumentar masa muscular', emergencyContact: 'Mario Herrera', emergencyPhone: '5550-0195', notes: 'Ejemplo ficticio para el prototipo.', createdAt: date(-2) },
];
