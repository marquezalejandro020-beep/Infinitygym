import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { BodyMeasurement, Student } from '../domain/student';
import { formatMeasurementNumber, legacyMeasurementLabels, measurementFields } from '../domain/measurementFields';
import { formatDateDDMMYYYY } from './dateFormatting';

const BRAND = { ink: [31, 52, 41] as [number, number, number], green: [40, 119, 77] as [number, number, number], pale: [239, 246, 239] as [number, number, number], muted: [103, 119, 108] as [number, number, number] };
const MARGIN = 15;
const valueText = (value: unknown, unit?: string) => value === undefined || value === null || value === '' ? '—' : `${typeof value === 'number' ? formatMeasurementNumber(value,unit) : value}${unit ? ` ${unit}` : ''}`;
const bmiText = (value: number | undefined) => value === undefined ? '—' : `${value.toFixed(1)} kg/m²`;
function filenamePart(value: string) { return value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^A-Za-z0-9]+/g,'_').replace(/^_+|_+$/g,''); }

/** Build a complete student-specific PDF and reserve a reusable brand area for later customization. */
export function buildBodyHistoryPdf(student: Student, records: BodyMeasurement[]) {
  const doc = new jsPDF({orientation:'portrait',unit:'mm',format:'a4'});
  doc.setProperties({title:`Historial corporal - ${student.fullName}`,subject:`Progreso físico ${student.code}`,author:'Forma Gym'});
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const sorted = [...records].sort((a,b)=>a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  const latest = sorted[sorted.length-1];
  doc.setFillColor(...BRAND.ink); doc.rect(0,0,pageWidth,42,'F');
  doc.setDrawColor(177,207,184); doc.setLineWidth(.35); doc.roundedRect(MARGIN,9,24,24,2,2,'S');
  doc.setTextColor(220,237,222); doc.setFont('helvetica','bold'); doc.setFontSize(7); doc.text('LOGO',MARGIN+12,22,{align:'center'});
  doc.setFontSize(17); doc.setTextColor(255,255,255); doc.text('Forma Gym',MARGIN+31,18);
  doc.setFont('helvetica','normal'); doc.setFontSize(9); doc.setTextColor(214,226,216); doc.text('Historial corporal y progreso físico',MARGIN+31,25);
  doc.setFontSize(7); doc.text('Espacio reservado para colores e información de contacto del gimnasio',MARGIN+31,32);
  let y = 53;
  doc.setTextColor(...BRAND.ink); doc.setFont('helvetica','bold'); doc.setFontSize(15); doc.text('Reporte de progreso físico',MARGIN,y);
  y += 8; doc.setFontSize(10); doc.text(student.fullName,MARGIN,y);
  doc.setFont('helvetica','normal'); doc.setFontSize(8); doc.setTextColor(...BRAND.muted);
  doc.text(`Código personal: ${student.code}`,MARGIN,y+5);
  const now=new Date(); const generatedDate=`${String(now.getDate()).padStart(2,'0')}/${String(now.getMonth()+1).padStart(2,'0')}/${now.getFullYear()}`;
  doc.text(`Generado: ${generatedDate}`,pageWidth-MARGIN,y+5,{align:'right'});
  y += 14;
  doc.setTextColor(...BRAND.ink); doc.setFont('helvetica','bold'); doc.setFontSize(10); doc.text('Resumen actual · evaluación más reciente',MARGIN,y); y += 2;
  autoTable(doc, {
    startY:y, margin:{left:MARGIN,right:MARGIN,top:MARGIN,bottom:18},
    head:[['Fecha','Peso','Estatura','% grasa','IMC']],
    body:[[latest?formatDateDDMMYYYY(latest.date):'Sin evaluaciones',valueText(latest?.weightKg,'kg'),valueText(latest?.heightIn,'in'),valueText(latest?.fatPercent,'%'),bmiText(latest?.bmi)]],
    theme:'grid', headStyles:{fillColor:BRAND.green,textColor:255,fontSize:7.5,fontStyle:'bold',cellPadding:2.5},
    bodyStyles:{textColor:BRAND.ink,fontSize:8,cellPadding:3,fillColor:BRAND.pale},
    styles:{lineColor:[218,228,219],lineWidth:.2,overflow:'linebreak'},
  });
  y=(doc as jsPDF & {lastAutoTable:{finalY:number}}).lastAutoTable.finalY+9;
  doc.setFont('helvetica','bold'); doc.setTextColor(...BRAND.ink); doc.setFontSize(10); doc.text('Historial de evaluaciones · orden cronológico',MARGIN,y); y += 5;

  for (const [index,record] of sorted.entries()) {
    const values = measurementFields.map(field => ({ label:field.label, value:field.key === 'bmi' ? bmiText(record.bmi) : valueText(record[field.key],field.unit) }));
    for (const legacy of legacyMeasurementLabels) {
      const value=record.legacyMeasurements?.[legacy.key];
      if(value!==undefined) values.push({label:legacy.label,value:valueText(value,'in')});
    }
    const rows = Array.from({length:Math.ceil(values.length/2)},(_,rowIndex)=>{
      const left=values[rowIndex*2]; const right=values[rowIndex*2+1];
      return [left.label,left.value,right?.label??'',right?.value??''];
    });
    const estimatedBlockHeight = 12 + rows.length * 6;
    if(y+estimatedBlockHeight>pageHeight-19){doc.addPage();y=MARGIN;}
    doc.setFont('helvetica','bold'); doc.setFontSize(8.5); doc.setTextColor(...BRAND.green);
    doc.text(`Evaluación ${index+1} · ${formatDateDDMMYYYY(record.date)}`,MARGIN,y);
    autoTable(doc,{
      startY:y+2,margin:{left:MARGIN,right:MARGIN,top:MARGIN,bottom:18},
      head:[['Medida','Resultado','Medida','Resultado']],body:rows,theme:'grid',
      headStyles:{fillColor:BRAND.ink,textColor:255,fontSize:7,fontStyle:'bold',cellPadding:2},
      bodyStyles:{textColor:BRAND.ink,fontSize:7.2,cellPadding:1.9},alternateRowStyles:{fillColor:[247,250,247]},
      styles:{lineColor:[220,228,221],lineWidth:.18,overflow:'linebreak'},
      columnStyles:{0:{cellWidth:47,fontStyle:'bold',textColor:BRAND.muted},1:{cellWidth:43},2:{cellWidth:47,fontStyle:'bold',textColor:BRAND.muted},3:{cellWidth:43}},rowPageBreak:'avoid',
    });
    y=(doc as jsPDF & {lastAutoTable:{finalY:number}}).lastAutoTable.finalY+7;
  }
  const pages=doc.getNumberOfPages();
  for(let page=1;page<=pages;page++){
    doc.setPage(page); doc.setDrawColor(224,231,225); doc.setLineWidth(.25); doc.line(MARGIN,pageHeight-12,pageWidth-MARGIN,pageHeight-12);
    doc.setFont('helvetica','normal'); doc.setFontSize(7); doc.setTextColor(...BRAND.muted);
    doc.text('Forma Gym · Reporte individual de progreso',MARGIN,pageHeight-7); doc.text(`Página ${page} de ${pages}`,pageWidth-MARGIN,pageHeight-7,{align:'right'});
  }
  return doc;
}

export function downloadBodyHistoryPdf(student: Student, records: BodyMeasurement[]) {
  const safeName=filenamePart(student.fullName)||'Alumno';
  const safeCode=student.code.replace(/[^A-Za-z0-9-]+/g,'')||'GYM';
  buildBodyHistoryPdf(student,records).save(`Historial_Corporal_${safeCode}_${safeName}.pdf`);
}
