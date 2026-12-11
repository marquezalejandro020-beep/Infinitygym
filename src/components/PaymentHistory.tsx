import { useEffect, useMemo, useState } from 'react';
import { Download, ReceiptText } from 'lucide-react';
import type { Student } from '../domain/student';
import { currentYear, formatQuetzales, type PaymentRecord } from '../domain/payment';
import { paymentRepository } from '../data/paymentRepository';
import { PaymentReceiptDialog } from './PaymentReceiptDialog';
import { formatDateDDMMYYYY } from '../utils/dateFormatting';
import { calendarDateOfDateTime, formatDateTimeDDMMYYYY } from '../utils/dateFormatting';

export function PaymentHistory({student}:{student:Student}){
  const [payments,setPayments]=useState<PaymentRecord[]>([]);
  const [year,setYear]=useState(String(currentYear()));
  const [receipt,setReceipt]=useState<PaymentRecord|null>(null);
  const [gymName,setGymName]=useState('');
  useEffect(()=>{void paymentRepository.listByStudent(student.id).then(setPayments);setGymName(localStorage.getItem('forma.payments.receiptGymName.v1')||'');},[student.id]);
  const years=useMemo(()=>[...new Set([String(currentYear()),...payments.map(payment=>calendarDateOfDateTime(payment.paidAt)?.slice(0,4)||'')].filter(Boolean))].sort((a,b)=>Number(b)-Number(a)),[payments]);
  const rows=payments.filter(payment=>calendarDateOfDateTime(payment.paidAt)?.slice(0,4)===year);
  const total=rows.reduce((sum,payment)=>sum+payment.amountReceived,0);
  return <section className="payment-history-profile">
    <div className="payment-history-profile-heading"><div><h2><ReceiptText size={16}/> Historial de pagos</h2><p>{rows.length} transacciones registradas en {year}</p></div><label className="payment-year-select"><span>Año</span><select value={year} onChange={event=>setYear(event.target.value)}>{years.map(value=><option key={value}>{value}</option>)}</select></label></div>
    <div className="payment-profile-totals"><div><span>Total pagado en su totalidad en {year}</span><b>{formatQuetzales(total)}</b></div></div>
    <div className="payment-table-wrap"><table className="payment-table payment-profile-table"><thead><tr><th>FECHA</th><th>RECIBO</th><th>CONCEPTO / PERÍODO</th><th>MONTO RECIBIDO</th><th>MÉTODO</th><th>COMPROBANTE</th></tr></thead><tbody>{rows.map(payment=>{const dateText=formatDateTimeDDMMYYYY(payment.paidAt);return <tr key={payment.id}><td>{dateText.split(' ')[0]}<small>{dateText.split(' ')[1]||''}</small></td><td><b>{payment.receiptNumber}</b></td><td>{payment.concept}<small>{payment.description}{(payment.periodStart||payment.periodEnd)&&` · ${formatDateDDMMYYYY(payment.periodStart)} a ${formatDateDDMMYYYY(payment.periodEnd)}`}{payment.membershipRenewal&&` · Vencimiento: ${formatDateDDMMYYYY(payment.membershipRenewal.previousExpiryDate)} → ${formatDateDDMMYYYY(payment.membershipRenewal.newExpiryDate)}`}</small></td><td className="payment-amount">{formatQuetzales(payment.amountReceived)}</td><td>{payment.method}</td><td><button className="receipt-view-button" onClick={()=>setReceipt(payment)}><ReceiptText size={14}/> Ver</button></td></tr>})}{rows.length===0&&<tr><td colSpan={6}><div className="payment-empty">No hay pagos registrados para este año.</div></td></tr>}</tbody></table></div>
    <small className="payment-history-note"><Download size={13}/> Puedes volver a abrir un comprobante para descargarlo o imprimirlo. Estas acciones no generan pagos.</small>
    {receipt&&<PaymentReceiptDialog payment={receipt} gymName={gymName} onClose={()=>setReceipt(null)}/>}
  </section>;
}
