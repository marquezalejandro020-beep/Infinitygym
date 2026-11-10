import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { calculatePayrollTotals, formatQuetzales, payrollPeriodLabel, type PayrollRecord } from '../domain/personnel.ts';
import { formatDateTimeDDMMYYYY } from './dateFormatting';

export function buildPayrollReceiptPdf(record: PayrollRecord, gymName = '') {
  if (record.status !== 'paid' || !record.receiptNumber || !record.paidAt || !record.paymentMethod) throw new Error('Solo se puede generar el comprobante de un pago confirmado.');
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });
  const width = doc.internal.pageSize.getWidth();
  const margin = 17;
  const totals = calculatePayrollTotals(record);
  const ink: [number, number, number] = [38, 49, 42];
  const muted: [number, number, number] = [105, 115, 108];
  doc.setProperties({ title: `Comprobante ${record.receiptNumber}`, subject: `Nómina de ${record.employeeNameSnapshot}`, author: gymName.trim() || 'Comprobante de nómina' });
  doc.setTextColor(...ink); doc.setFont('helvetica', 'bold'); doc.setFontSize(16); doc.text(gymName.trim() || 'Nombre del gimnasio', margin + 8, 29);
  doc.setFontSize(14); doc.text('COMPROBANTE DE PAGO DE NÓMINA', margin + 8, 42);
  doc.setFontSize(9); doc.setTextColor(...muted); doc.text(`Comprobante: ${record.receiptNumber}`, margin + 8, 51);
  doc.text(`Fecha efectiva: ${formatDateTimeDDMMYYYY(record.paidAt)}`, margin + 8, 57);
  doc.setDrawColor(220, 226, 220); doc.line(margin + 8, 63, width - margin - 8, 63);
  const details: Array<[string, string]> = [
    ['Colaborador', record.employeeNameSnapshot], ['Código interno', record.employeeCodeSnapshot], ['Puesto', record.positionSnapshot],
    ['Período pagado', payrollPeriodLabel(record.period)], ['Sueldo base', formatQuetzales(record.baseSalary)],
    ...record.bonuses.map(line => [`Ingreso: ${line.concept}${line.notes ? ` · ${line.notes}` : ''}`, formatQuetzales(line.amount)] as [string, string]),
    ...record.deductions.map(line => [`Descuento: ${line.concept}${line.notes ? ` · ${line.notes}` : ''}`, formatQuetzales(line.amount)] as [string, string]),
    ['Total de ingresos', formatQuetzales(totals.totalIncome)], ['Total de descuentos', formatQuetzales(totals.totalDeductions)],
    ['Monto neto pagado', formatQuetzales(totals.netPay)], ['Método de pago', record.paymentMethod],
    ...(record.correctionOf ? [['Corrige comprobante', record.correctionOf] as [string, string], ['Motivo de corrección', record.correctionReason || '—'] as [string, string]] : []),
    ...(record.reference ? [['Referencia', record.reference] as [string, string]] : []),
    ...(record.observations ? [['Observaciones', record.observations] as [string, string]] : []),
  ];
  autoTable(doc, {
    startY: 68, margin: { left: margin + 8, right: margin + 8, top: 23, bottom: 18 }, head: [['Concepto', 'Monto']], body: details,
    theme: 'plain', styles: { font: 'helvetica', fontSize: 9, textColor: ink, cellPadding: { top: 2.1, right: 3, bottom: 2.1, left: 3 }, overflow: 'linebreak' },
    headStyles: { fillColor: [242, 246, 242], textColor: ink, fontStyle: 'bold' },
    columnStyles: { 0: { cellWidth: 76, textColor: muted }, 1: { cellWidth: 'auto', fontStyle: 'bold' } },
    didDrawPage: data => { if (data.pageNumber > 1) { doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(...ink); doc.text(`${gymName.trim() || 'Nombre del gimnasio'} · ${record.receiptNumber}`, margin + 8, 15); doc.setDrawColor(220, 226, 220); doc.line(margin + 8, 19, width - margin - 8, 19); } },
    didDrawCell: data => { if (data.section === 'body') { doc.setDrawColor(226, 230, 226); doc.setLineWidth(.15); doc.line(data.cell.x, data.cell.y + data.cell.height, data.cell.x + data.cell.width, data.cell.y + data.cell.height); } },
  });
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) { doc.setPage(page); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...muted); doc.text(`${record.receiptNumber} · Página ${page} de ${pages}`, width - margin, doc.internal.pageSize.getHeight() - 10, { align: 'right' }); }
  return doc;
}

export function downloadPayrollReceiptPdf(record: PayrollRecord, gymName = '') {
  buildPayrollReceiptPdf(record, gymName).save(`Comprobante_Nomina_${record.receiptNumber}.pdf`);
}
