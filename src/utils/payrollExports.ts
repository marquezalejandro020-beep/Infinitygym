import * as XLSX from 'xlsx';
import { calculatePayrollTotals, payrollPeriodLabel, type Employee, type PayrollRecord } from '../domain/personnel.ts';
import { isoDateTimeToExcelSerial } from './dateFormatting';

export function buildGeneralPayrollRows(records: PayrollRecord[]) {
  return records.map(record => {
    const totals = calculatePayrollTotals(record);
    return {
      'Código interno': record.employeeCodeSnapshot,
      Colaborador: record.employeeNameSnapshot,
      Puesto: record.positionSnapshot,
      Período: payrollPeriodLabel(record.period),
      'Sueldo base (Q)': record.baseSalary,
      'Bonos e ingresos (Q)': totals.totalIncome - record.baseSalary,
      'Total ingresos (Q)': totals.totalIncome,
      'Total descuentos (Q)': totals.totalDeductions,
      'Neto del período (Q)': totals.netPay,
      Estado: record.status === 'paid' ? 'Pagado' : record.status === 'corrected' ? 'Sustituido' : 'Pendiente',
      'Fecha de pago': isoDateTimeToExcelSerial(record.paidAt),
      'Método de pago': record.paymentMethod || '',
      'Número de comprobante': record.receiptNumber || '',
      'Comprobante que lo sustituye': record.correctedBy || '',
      'Motivo de corrección': record.correctionReason || '',
    };
  });
}

export function buildPayrollConceptRows(records: PayrollRecord[]) {
  return records.flatMap(record => [
    ...record.bonuses.map(line => ({
      'Código interno': record.employeeCodeSnapshot, Colaborador: record.employeeNameSnapshot, Período: payrollPeriodLabel(record.period),
      Tipo: 'Ingreso adicional', Concepto: line.concept, 'Monto (Q)': line.amount, Observaciones: line.notes,
    })),
    ...record.deductions.map(line => ({
      'Código interno': record.employeeCodeSnapshot, Colaborador: record.employeeNameSnapshot, Período: payrollPeriodLabel(record.period),
      Tipo: 'Descuento', Concepto: line.concept, 'Monto (Q)': line.amount, Observaciones: line.notes,
    })),
  ]);
}

export function exportGeneralPayrollExcel(records: PayrollRecord[], period: string) {
  XLSX.writeFile(buildGeneralPayrollWorkbook(records), `nomina-${period}.xlsx`);
}

export function buildGeneralPayrollWorkbook(records: PayrollRecord[]) {
  const workbook = XLSX.utils.book_new();
  const payrollSheet = XLSX.utils.json_to_sheet(buildGeneralPayrollRows(records));
  applyDateFormat(payrollSheet,'Fecha de pago','dd/mm/yyyy hh:mm');
  XLSX.utils.book_append_sheet(workbook, payrollSheet, 'Nómina');
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(buildPayrollConceptRows(records)), 'Conceptos');
  return workbook;
}

export function exportEmployeePayrollExcel(records: PayrollRecord[], employee: Employee) {
  XLSX.writeFile(buildEmployeePayrollWorkbook(records, employee), `historial-nomina-${employee.code}.xlsx`);
}

export function buildEmployeePayrollWorkbook(records: PayrollRecord[], employee: Employee) {
  const employeeRecords = records.filter(record => record.employeeId === employee.id).sort((a, b) => a.period.localeCompare(b.period));
  const workbook = XLSX.utils.book_new();
  const historySheet = XLSX.utils.json_to_sheet(buildGeneralPayrollRows(employeeRecords));
  applyDateFormat(historySheet,'Fecha de pago','dd/mm/yyyy hh:mm');
  XLSX.utils.book_append_sheet(workbook, historySheet, 'Historial');
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(buildPayrollConceptRows(employeeRecords)), 'Conceptos');
  return workbook;
}

function applyDateFormat(sheet: XLSX.WorkSheet, headerName: string, format: string) {
  const range = XLSX.utils.decode_range(sheet['!ref'] || 'A1');
  for (let column = range.s.c; column <= range.e.c; column++) {
    const header = sheet[XLSX.utils.encode_cell({ r: range.s.r, c: column })];
    if (String(header?.v) !== headerName) continue;
    for (let row = range.s.r + 1; row <= range.e.r; row++) {
      const cell = sheet[XLSX.utils.encode_cell({ r: row, c: column })];
      if (cell && typeof cell.v === 'number') cell.z = format;
    }
  }
}
