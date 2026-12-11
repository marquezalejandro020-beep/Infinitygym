import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { BodyMeasurement, Student } from '../domain/student';
import { formatMeasurementNumber, legacyMeasurementLabels, measurementFields } from '../domain/measurementFields';
import { formatDateDDMMYYYY, todayISO } from './dateFormatting';

const BRAND = {
  navy: [1, 38, 67] as [number, number, number],
  gold: [177, 140, 63] as [number, number, number],
  warmGold: [210, 158, 74] as [number, number, number],
  pale: [247, 249, 251] as [number, number, number],
  muted: [91, 107, 121] as [number, number, number],
  line: [222, 229, 234] as [number, number, number],
};
const MARGIN = 15;
const valueText = (value: unknown, unit?: string) => value === undefined || value === null || value === '' ? '—' : `${typeof value === 'number' ? formatMeasurementNumber(value, unit) : value}${unit ? ` ${unit}` : ''}`;
const bmiText = (value: number | undefined) => value === undefined ? '—' : `${value.toFixed(1)} kg/m²`;
function filenamePart(value: string) { return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, ''); }

async function loadOfficialLogo(): Promise<Uint8Array> {
  const baseUrl = (import.meta as ImportMeta & { env: { BASE_URL: string } }).env.BASE_URL;
  const response = await fetch(`${baseUrl}brand/infinity%20logo-blanco.png`);
  if (!response.ok) throw new Error('No se pudo cargar el logotipo de Infinity Gym.');
  return new Uint8Array(await response.arrayBuffer());
}

/** Build a complete student-specific PDF with the official Infinity Gym brand. */
export function buildBodyHistoryPdf(student: Student, records: BodyMeasurement[], logo?: Uint8Array) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  doc.setProperties({ title: `Historial corporal - ${student.fullName}`, subject: `Progreso físico ${student.code}`, author: 'Infinity Gym' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const sorted = [...records].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  const latest = sorted[sorted.length - 1];

  if (logo) doc.addImage(logo, 'PNG', MARGIN - 1, 1, 58, 52);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...BRAND.muted);
  doc.text('Historial corporal y progreso físico', MARGIN + 62, 25);
  doc.setDrawColor(...BRAND.gold); doc.setLineWidth(.7); doc.line(MARGIN, 49, pageWidth - MARGIN, 49);

  let y = 60;
  doc.setTextColor(...BRAND.navy); doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.text('Reporte de progreso físico', MARGIN, y);
  y += 8; doc.setFontSize(10); doc.text(student.fullName, MARGIN, y);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...BRAND.muted);
  doc.text(`Código personal: ${student.code}`, MARGIN, y + 5);
  const generatedDate = formatDateDDMMYYYY(todayISO());
  doc.text(`Generado: ${generatedDate}`, pageWidth - MARGIN, y + 5, { align: 'right' });
  y += 14;
  doc.setTextColor(...BRAND.navy); doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.text('Resumen actual · evaluación más reciente', MARGIN, y); y += 2;
  autoTable(doc, {
    startY: y, margin: { left: MARGIN, right: MARGIN, top: MARGIN, bottom: 18 },
    head: [['Fecha', 'Peso', 'Estatura', '% grasa', 'IMC']],
    body: [[latest ? formatDateDDMMYYYY(latest.date) : 'Sin evaluaciones', valueText(latest?.weightKg, 'kg'), valueText(latest?.heightIn, 'in'), valueText(latest?.fatPercent, '%'), bmiText(latest?.bmi)]],
    theme: 'grid', headStyles: { fillColor: BRAND.navy, textColor: [255, 255, 255], fontSize: 7.5, fontStyle: 'bold', cellPadding: 2.5, lineColor: BRAND.gold, lineWidth: .5 },
    bodyStyles: { textColor: BRAND.navy, fontSize: 8, cellPadding: 3, fillColor: BRAND.pale },
    styles: { lineColor: BRAND.line, lineWidth: .2, overflow: 'linebreak' },
  });
  y = (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 9;
  doc.setFont('helvetica', 'bold'); doc.setTextColor(...BRAND.navy); doc.setFontSize(10); doc.text('Historial de evaluaciones · orden cronológico', MARGIN, y); y += 5;

  for (const [index, record] of sorted.entries()) {
    const values = measurementFields.map(field => ({ label: field.label, value: field.key === 'bmi' ? bmiText(record.bmi) : valueText(record[field.key], field.unit) }));
    for (const legacy of legacyMeasurementLabels) {
      const value = record.legacyMeasurements?.[legacy.key];
      if (value !== undefined) values.push({ label: legacy.label, value: valueText(value, 'in') });
    }
    const rows = Array.from({ length: Math.ceil(values.length / 2) }, (_, rowIndex) => {
      const left = values[rowIndex * 2]; const right = values[rowIndex * 2 + 1];
      return [left.label, left.value, right?.label ?? '', right?.value ?? ''];
    });
    const estimatedBlockHeight = 12 + rows.length * 6;
    if (y + estimatedBlockHeight > pageHeight - 19) {
      doc.addPage(); y = MARGIN + 7;
      doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(...BRAND.navy); doc.text('INFINITY GYM · HISTORIAL CORPORAL', MARGIN, MARGIN);
      doc.setDrawColor(...BRAND.gold); doc.setLineWidth(.4); doc.line(MARGIN, MARGIN + 3, pageWidth - MARGIN, MARGIN + 3);
    }
    doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.setTextColor(...BRAND.gold);
    doc.text(`Evaluación ${index + 1} · ${formatDateDDMMYYYY(record.date)}`, MARGIN, y);
    autoTable(doc, {
      startY: y + 2, margin: { left: MARGIN, right: MARGIN, top: MARGIN, bottom: 18 },
      head: [['Medida', 'Resultado', 'Medida', 'Resultado']], body: rows, theme: 'grid',
      headStyles: { fillColor: BRAND.navy, textColor: [255, 255, 255], fontSize: 7, fontStyle: 'bold', cellPadding: 2, lineColor: BRAND.gold, lineWidth: .45 },
      bodyStyles: { textColor: BRAND.navy, fontSize: 7.2, cellPadding: 1.9 }, alternateRowStyles: { fillColor: BRAND.pale },
      styles: { lineColor: BRAND.line, lineWidth: .18, overflow: 'linebreak' },
      columnStyles: { 0: { cellWidth: 47, fontStyle: 'bold', textColor: BRAND.muted }, 1: { cellWidth: 43 }, 2: { cellWidth: 47, fontStyle: 'bold', textColor: BRAND.muted }, 3: { cellWidth: 43 } },
      rowPageBreak: 'avoid',
    });
    y = (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 7;
  }
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page); doc.setDrawColor(...BRAND.gold); doc.setLineWidth(.35); doc.line(MARGIN, pageHeight - 12, pageWidth - MARGIN, pageHeight - 12);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(...BRAND.muted);
    doc.text('INFINITY GYM · Reporte individual de progreso', MARGIN, pageHeight - 7);
    doc.text(`Página ${page} de ${pages}`, pageWidth - MARGIN, pageHeight - 7, { align: 'right' });
  }
  return doc;
}

export async function downloadBodyHistoryPdf(student: Student, records: BodyMeasurement[]) {
  const safeName = filenamePart(student.fullName) || 'Alumno';
  const safeCode = student.code.replace(/[^A-Za-z0-9-]+/g, '') || 'GYM';
  const logo = await loadOfficialLogo();
  buildBodyHistoryPdf(student, records, logo).save(`Historial_Corporal_${safeCode}_${safeName}.pdf`);
}
