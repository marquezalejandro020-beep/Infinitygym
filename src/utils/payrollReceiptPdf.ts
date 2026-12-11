import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { calculatePayrollTotals, formatQuetzales, payrollPeriodLabel, type PayrollRecord } from '../domain/personnel.ts';
import { formatDateTimeDDMMYYYY } from './dateFormatting';

const BRAND = {
  navy: [1, 38, 67] as [number, number, number],
  gold: [177, 140, 63] as [number, number, number],
  warmGold: [210, 158, 74] as [number, number, number],
  muted: [91, 107, 121] as [number, number, number],
  line: [222, 229, 234] as [number, number, number],
  pale: [247, 249, 251] as [number, number, number],
};

async function loadOfficialLogo(): Promise<Uint8Array> {
  const baseUrl = (import.meta as ImportMeta & { env: { BASE_URL: string } }).env.BASE_URL;
  const response = await fetch(`${baseUrl}brand/infinity%20logo-blanco.png`);
  if (!response.ok) throw new Error('No se pudo cargar el logotipo de Infinity Gym.');
  return new Uint8Array(await response.arrayBuffer());
}

function addBrandHeader(doc: jsPDF, logo: Uint8Array, gymName: string, record: PayrollRecord) {
  const width = doc.internal.pageSize.getWidth();
  const margin = 17;
  doc.addImage(logo, 'PNG', margin + 1, 2, 54, 48);
  doc.setTextColor(...BRAND.navy); doc.setFont('helvetica', 'bold'); doc.setFontSize(13);
  doc.text(gymName.trim() || 'INFINITY GYM', margin + 62, 21, { maxWidth: width - margin * 2 - 64 });
  doc.setFontSize(14); doc.text('COMPROBANTE DE PAGO DE NÓMINA', margin + 62, 35);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...BRAND.muted);
  doc.text(`Comprobante: ${record.receiptNumber}`, margin + 62, 46);
  doc.text(`Fecha efectiva: ${formatDateTimeDDMMYYYY(record.paidAt || '')}`, margin + 62, 53);
  doc.setDrawColor(...BRAND.gold); doc.setLineWidth(.7); doc.line(margin, 62, width - margin, 62);
}

export function buildPayrollReceiptPdf(record: PayrollRecord, gymName = '', logo?: Uint8Array) {
  if (record.status !== 'paid' || !record.receiptNumber || !record.paidAt || !record.paymentMethod) throw new Error('Solo se puede generar el comprobante de un pago confirmado.');
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });
  const width = doc.internal.pageSize.getWidth();
  const margin = 17;
  const totals = calculatePayrollTotals(record);
  doc.setProperties({ title: `Comprobante ${record.receiptNumber}`, subject: `Nómina de ${record.employeeNameSnapshot}`, author: gymName.trim() || 'Infinity Gym' });
  if (logo) addBrandHeader(doc, logo, gymName, record);
  else {
    doc.setTextColor(...BRAND.navy); doc.setFont('helvetica', 'bold'); doc.setFontSize(16); doc.text(gymName.trim() || 'INFINITY GYM', margin + 8, 25);
    doc.setFontSize(14); doc.text('COMPROBANTE DE PAGO DE NÓMINA', margin + 8, 42);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...BRAND.muted);
    doc.text(`Comprobante: ${record.receiptNumber}`, margin + 8, 51); doc.text(`Fecha efectiva: ${formatDateTimeDDMMYYYY(record.paidAt)}`, margin + 8, 57);
    doc.setDrawColor(...BRAND.gold); doc.setLineWidth(.7); doc.line(margin, 63, width - margin, 63);
  }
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
    startY: logo ? 68 : 68, margin: { left: margin + 8, right: margin + 8, top: 22, bottom: 19 }, head: [['Concepto', 'Monto']], body: details,
    theme: 'grid', styles: { font: 'helvetica', fontSize: 9, textColor: BRAND.navy, lineColor: BRAND.line, lineWidth: .2, cellPadding: { top: 2.1, right: 3, bottom: 2.1, left: 3 }, overflow: 'linebreak' },
    headStyles: { fillColor: BRAND.navy, textColor: [255, 255, 255], fontStyle: 'bold', lineColor: BRAND.gold, lineWidth: .5 },
    alternateRowStyles: { fillColor: BRAND.pale },
    columnStyles: { 0: { cellWidth: 76, textColor: BRAND.muted }, 1: { cellWidth: 'auto', fontStyle: 'bold', textColor: BRAND.navy } },
    didParseCell: data => { if (data.section === 'body' && data.cell.raw && Array.isArray(data.row.raw) && data.row.raw[0] === 'Monto neto pagado') { data.cell.styles.fontStyle = 'bold'; data.cell.styles.textColor = BRAND.navy; } },
    didDrawPage: data => {
      if (data.pageNumber > 1) {
        doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(...BRAND.navy);
        doc.text(`${gymName.trim() || 'INFINITY GYM'} · ${record.receiptNumber}`, margin + 8, 13);
        doc.setDrawColor(...BRAND.gold); doc.setLineWidth(.45); doc.line(margin + 8, 17, width - margin - 8, 17);
      }
    },
  });
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page); const pageHeight = doc.internal.pageSize.getHeight();
    doc.setDrawColor(...BRAND.gold); doc.setLineWidth(.35); doc.line(margin, pageHeight - 14, width - margin, pageHeight - 14);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...BRAND.muted);
    doc.text(`INFINITY GYM · ${record.receiptNumber}`, margin, pageHeight - 9);
    doc.text(`Página ${page} de ${pages}`, width - margin, pageHeight - 9, { align: 'right' });
  }
  return doc;
}

export async function downloadPayrollReceiptPdf(record: PayrollRecord, gymName = '') {
  const logo = await loadOfficialLogo();
  buildPayrollReceiptPdf(record, gymName, logo).save(`Comprobante_Nomina_${record.receiptNumber}.pdf`);
}
