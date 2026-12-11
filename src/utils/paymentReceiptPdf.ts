import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { PaymentRecord } from '../domain/payment';
import { formatQuetzales } from '../domain/payment';
import { formatDateDDMMYYYY, formatDateTimeDDMMYYYY } from './dateFormatting';

const BRAND = {
  navy: [1, 38, 67] as [number, number, number],
  gold: [177, 140, 63] as [number, number, number],
  warmGold: [210, 158, 74] as [number, number, number],
  muted: [91, 107, 121] as [number, number, number],
  line: [222, 229, 234] as [number, number, number],
  pale: [247, 249, 251] as [number, number, number],
};
const dateTimeText = formatDateTimeDDMMYYYY;

async function loadOfficialLogo(): Promise<Uint8Array> {
  const baseUrl = (import.meta as ImportMeta & { env: { BASE_URL: string } }).env.BASE_URL;
  const response = await fetch(`${baseUrl}brand/infinity%20logo-blanco.png`);
  if (!response.ok) throw new Error('No se pudo cargar el logotipo de Infinity Gym.');
  return new Uint8Array(await response.arrayBuffer());
}

function addBrandHeader(doc: jsPDF, logo: Uint8Array, gymName: string, receiptNumber: string, paidAt: string) {
  const width = doc.internal.pageSize.getWidth();
  const margin = 18;
  doc.addImage(logo, 'PNG', margin + 2, 2, 54, 48);
  doc.setTextColor(...BRAND.navy); doc.setFont('helvetica', 'bold'); doc.setFontSize(13);
  doc.text(gymName.trim() || 'INFINITY GYM', margin + 62, 21, { maxWidth: width - margin * 2 - 64 });
  doc.setFontSize(15); doc.text('COMPROBANTE DE PAGO', margin + 62, 35);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...BRAND.muted);
  doc.text(`Recibo: ${receiptNumber}`, margin + 62, 46);
  doc.text(`Fecha y hora: ${dateTimeText(paidAt)}`, margin + 62, 53);
  doc.setDrawColor(...BRAND.gold); doc.setLineWidth(.7); doc.line(margin, 62, width - margin, 62);
}

export function buildPaymentReceiptPdf(payment: PaymentRecord, gymName = '', logo?: Uint8Array) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });
  const width = doc.internal.pageSize.getWidth();
  const margin = 18;
  doc.setProperties({ title: `Comprobante ${payment.receiptNumber}`, subject: `Pago de ${payment.studentNameSnapshot}`, author: gymName || 'Infinity Gym' });
  if (logo) addBrandHeader(doc, logo, gymName, payment.receiptNumber, payment.paidAt);
  else {
    doc.setTextColor(...BRAND.navy); doc.setFont('helvetica', 'bold'); doc.setFontSize(16); doc.text(gymName.trim() || 'INFINITY GYM', margin + 8, 29);
    doc.setFontSize(18); doc.text('COMPROBANTE DE PAGO', margin + 8, 47);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(...BRAND.muted);
    doc.text(`Recibo: ${payment.receiptNumber}`, margin + 8, 57); doc.text(`Fecha y hora: ${dateTimeText(payment.paidAt)}`, margin + 8, 64);
    doc.setDrawColor(...BRAND.gold); doc.setLineWidth(.7); doc.line(margin + 8, 71, width - margin - 8, 71);
  }

  const details: Array<[string, string]> = [
    ['Alumno', payment.studentNameSnapshot], ['Código personal', payment.studentCodeSnapshot], ['Concepto', payment.concept], ['Descripción', payment.description],
    ...(payment.periodStart || payment.periodEnd ? [['Período cubierto', `${formatDateDDMMYYYY(payment.periodStart)} a ${formatDateDDMMYYYY(payment.periodEnd)}`] as [string, string]] : []),
    ...(payment.membershipRenewal ? [['Vencimiento anterior', formatDateDDMMYYYY(payment.membershipRenewal.previousExpiryDate)] as [string, string], ['Nuevo vencimiento aplicado', formatDateDDMMYYYY(payment.membershipRenewal.newExpiryDate)] as [string, string]] : []),
    ['Monto total cobrado', formatQuetzales(payment.totalAmount)], ['Monto recibido', formatQuetzales(payment.amountReceived)], ['Método de pago', payment.method],
    ...(payment.reference ? [['Referencia', payment.reference] as [string, string]] : []), ...(payment.observations ? [['Observaciones', payment.observations] as [string, string]] : []),
  ];
  autoTable(doc, {
    startY: logo ? 68 : 76, margin: { left: margin + 8, right: margin + 8, top: 18, bottom: 18 }, body: details,
    theme: 'plain', styles: { font: 'helvetica', fontSize: 9, textColor: BRAND.navy, cellPadding: { top: 2.6, right: 3, bottom: 2.6, left: 3 }, overflow: 'linebreak' },
    columnStyles: { 0: { cellWidth: 61, fontStyle: 'normal', textColor: BRAND.muted }, 1: { cellWidth: 'auto', fontStyle: 'bold' } },
    didParseCell: data => { if (data.section === 'body' && data.row.index % 2 === 1) data.cell.styles.fillColor = BRAND.pale; },
    didDrawCell: data => { if (data.section === 'body') { doc.setDrawColor(...BRAND.line); doc.setLineWidth(.18); doc.line(data.cell.x, data.cell.y + data.cell.height, data.cell.x + data.cell.width, data.cell.y + data.cell.height); } },
  });
  let y = (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 9;
  const complete = payment.totalAmount === payment.amountReceived;
  const note = complete ? 'PAGO COMPLETO' : 'REGISTRO HISTÓRICO';
  if (y + 17 > doc.internal.pageSize.getHeight() - 15) { doc.addPage(); y = 22; }
  doc.setFillColor(250, 247, 239); doc.roundedRect(margin + 8, y, width - margin * 2 - 16, 17, 1.5, 1.5, 'F');
  doc.setDrawColor(...BRAND.warmGold); doc.setLineWidth(.45); doc.roundedRect(margin + 8, y, width - margin * 2 - 16, 17, 1.5, 1.5, 'S');
  doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(...BRAND.navy);
  doc.text(`${note} · ${complete ? 'EL MONTO TOTAL DEL CONCEPTO FUE RECIBIDO EN SU TOTALIDAD.' : 'SE CONSERVAN LOS IMPORTES TAL COMO FUERON REGISTRADOS ANTERIORMENTE.'}`, margin + 12, y + 10, { maxWidth: width - margin * 2 - 24 });
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page); const pageHeight = doc.internal.pageSize.getHeight();
    doc.setDrawColor(...BRAND.gold); doc.setLineWidth(.35); doc.line(margin, pageHeight - 14, width - margin, pageHeight - 14);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...BRAND.muted);
    doc.text(`INFINITY GYM · Recibo ${payment.receiptNumber}`, margin, pageHeight - 9);
    doc.text(`Página ${page} de ${pages}`, width - margin, pageHeight - 9, { align: 'right' });
  }
  return doc;
}

export async function downloadPaymentReceiptPdf(payment: PaymentRecord, gymName = '') {
  const logo = await loadOfficialLogo();
  buildPaymentReceiptPdf(payment, gymName, logo).save(`Comprobante_${payment.receiptNumber}.pdf`);
}
