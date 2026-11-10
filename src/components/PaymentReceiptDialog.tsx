import type { PaymentRecord } from '../domain/payment';
import { formatQuetzales } from '../domain/payment';
import { formatDateDDMMYYYY, formatDateTimeDDMMYYYY } from '../utils/dateFormatting';

export function PaymentReceiptDialog({payment,gymName,onClose}:{payment:PaymentRecord;gymName:string;onClose:()=>void}) {
  const isComplete=payment.totalAmount===payment.amountReceived;
  const dateText=formatDateTimeDDMMYYYY(payment.paidAt);
  const download=()=>{void import('../utils/paymentReceiptPdf').then(({downloadPaymentReceiptPdf})=>downloadPaymentReceiptPdf(payment,gymName)).catch(()=>window.alert('No se pudo generar el PDF del comprobante. Intenta nuevamente.'));};
  return <div className="receipt-overlay" onMouseDown={event=>{if(event.target===event.currentTarget)onClose();}}>
    <section className="receipt-dialog" role="dialog" aria-modal="true" aria-labelledby="receipt-title">
      <div className="receipt-actions no-print"><span>Comprobante guardado</span><button type="button" className="icon-button" onClick={onClose} aria-label="Cerrar comprobante">×</button></div>
      <article className="receipt-paper">
        <header className="receipt-brand"><h2>{gymName.trim()||'Nombre del gimnasio'}</h2><p>COMPROBANTE DE PAGO</p></header>
        <div className="receipt-number"><b id="receipt-title">{payment.receiptNumber}</b><span>{dateText}</span></div>
        <dl className="receipt-details">
          <div><dt>Alumno</dt><dd>{payment.studentNameSnapshot}</dd></div>
          <div><dt>Código personal</dt><dd>{payment.studentCodeSnapshot}</dd></div>
          <div><dt>Concepto</dt><dd>{payment.concept}</dd></div>
          <div><dt>Descripción</dt><dd>{payment.description}</dd></div>
          {(payment.periodStart||payment.periodEnd)&&<div><dt>Período cubierto</dt><dd>{formatDateDDMMYYYY(payment.periodStart)} a {formatDateDDMMYYYY(payment.periodEnd)}</dd></div>}
          {payment.membershipRenewal&&<><div><dt>Vencimiento anterior</dt><dd>{formatDateDDMMYYYY(payment.membershipRenewal.previousExpiryDate)}</dd></div><div><dt>Nuevo vencimiento aplicado</dt><dd>{formatDateDDMMYYYY(payment.membershipRenewal.newExpiryDate)}</dd></div></>}
          <div><dt>Monto total cobrado</dt><dd>{formatQuetzales(payment.totalAmount)}</dd></div>
          <div className="receipt-received"><dt>Monto recibido</dt><dd>{formatQuetzales(payment.amountReceived)}</dd></div>
          <div><dt>Método de pago</dt><dd>{payment.method}</dd></div>
          {payment.reference&&<div><dt>Referencia</dt><dd>{payment.reference}</dd></div>}
          {payment.observations&&<div><dt>Observaciones</dt><dd>{payment.observations}</dd></div>}
        </dl>
        <p className="receipt-disclaimer"><b>{isComplete?'PAGO COMPLETO':'REGISTRO HISTÓRICO'}</b><br/>{isComplete?'El monto total del concepto fue recibido en su totalidad.':'Se conservan los importes tal como fueron registrados anteriormente.'}</p>
      </article>
      <footer className="receipt-modal-actions no-print"><button type="button" className="cancel-button" onClick={()=>window.print()}>Imprimir</button><button type="button" className="primary-button" onClick={download}>Descargar PDF</button></footer>
    </section>
  </div>;
}
