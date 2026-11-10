import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { PaymentRecord } from '../domain/payment';
import { formatQuetzales } from '../domain/payment';
import { formatDateDDMMYYYY, formatDateTimeDDMMYYYY } from './dateFormatting';

const ink=[39,49,43] as [number,number,number];
const muted=[105,115,108] as [number,number,number];
const line=[221,226,221] as [number,number,number];
const dateTimeText=formatDateTimeDDMMYYYY;

export function buildPaymentReceiptPdf(payment:PaymentRecord,gymName='') {
  const doc=new jsPDF({orientation:'portrait',unit:'mm',format:'letter'});
  const width=doc.internal.pageSize.getWidth();
  const margin=18;
  doc.setProperties({title:`Comprobante ${payment.receiptNumber}`,subject:`Pago de ${payment.studentNameSnapshot}`,author:gymName||'Comprobante de pago'});
  doc.setDrawColor(...line);doc.setLineWidth(.4);doc.roundedRect(margin,18,width-margin*2,224,2,2,'S');
  doc.setTextColor(...ink);doc.setFont('helvetica','bold');doc.setFontSize(16);doc.text(gymName.trim()||'Nombre del gimnasio',margin+8,31);
  doc.setFontSize(18);doc.text('COMPROBANTE DE PAGO',margin+8,47);
  doc.setFontSize(10);doc.setTextColor(...muted);doc.text(`Recibo: ${payment.receiptNumber}`,margin+8,57);doc.text(`Fecha y hora: ${dateTimeText(payment.paidAt)}`,margin+8,64);
  doc.setDrawColor(...line);doc.line(margin+8,71,width-margin-8,71);
  const details:Array<[string,string]>=[
    ['Alumno',payment.studentNameSnapshot],['Código personal',payment.studentCodeSnapshot],['Concepto',payment.concept],['Descripción',payment.description],
    ...(payment.periodStart||payment.periodEnd?[['Período cubierto',`${formatDateDDMMYYYY(payment.periodStart)} a ${formatDateDDMMYYYY(payment.periodEnd)}`] as [string,string]]:[]),
    ...(payment.membershipRenewal?[['Vencimiento anterior',formatDateDDMMYYYY(payment.membershipRenewal.previousExpiryDate)] as [string,string],['Nuevo vencimiento aplicado',formatDateDDMMYYYY(payment.membershipRenewal.newExpiryDate)] as [string,string]]:[]),
    ['Monto total cobrado',formatQuetzales(payment.totalAmount)],['Monto recibido',formatQuetzales(payment.amountReceived)],['Método de pago',payment.method],
    ...(payment.reference?[['Referencia',payment.reference] as [string,string]]:[]),...(payment.observations?[['Observaciones',payment.observations] as [string,string]]:[]),
  ];
  autoTable(doc,{startY:76,margin:{left:margin+8,right:margin+8,top:15,bottom:18},body:details,
    theme:'plain',styles:{font:'helvetica',fontSize:9,textColor:ink,cellPadding:{top:2.6,right:3,bottom:2.6,left:3},overflow:'linebreak'},
    columnStyles:{0:{cellWidth:61,fontStyle:'normal',textColor:muted},1:{cellWidth:'auto',fontStyle:'bold'}},
    didDrawCell:(data)=>{if(data.section==='body'){doc.setDrawColor(...line);doc.setLineWidth(.15);doc.line(data.cell.x,data.cell.y+data.cell.height,data.cell.x+data.cell.width,data.cell.y+data.cell.height);}},
  });
  let y=(doc as jsPDF & {lastAutoTable:{finalY:number}}).lastAutoTable.finalY+9;
  const complete=payment.totalAmount===payment.amountReceived;
  const note=complete?'PAGO COMPLETO':'REGISTRO HISTÓRICO';
  if(y+17>doc.internal.pageSize.getHeight()-15){doc.addPage();y=22;}
  doc.setFillColor(242,246,242);doc.roundedRect(margin+8,y,width-margin*2-16,17,1.5,1.5,'F');
  doc.setFont('helvetica','bold');doc.setFontSize(9);doc.setTextColor(...ink);doc.text(`${note} · ${complete?'EL MONTO TOTAL DEL CONCEPTO FUE RECIBIDO EN SU TOTALIDAD.':'SE CONSERVAN LOS IMPORTES TAL COMO FUERON REGISTRADOS ANTERIORMENTE.'}`,margin+12,y+10,{maxWidth:width-margin*2-24});
  const pages=doc.getNumberOfPages();for(let page=1;page<=pages;page++){doc.setPage(page);doc.setFont('helvetica','normal');doc.setFontSize(8);doc.setTextColor(...muted);doc.text(`Recibo ${payment.receiptNumber} · Página ${page} de ${pages}`,width-margin,doc.internal.pageSize.getHeight()-10,{align:'right'});}
  return doc;
}

export function downloadPaymentReceiptPdf(payment:PaymentRecord,gymName='') {
  buildPaymentReceiptPdf(payment,gymName).save(`Comprobante_${payment.receiptNumber}.pdf`);
}
