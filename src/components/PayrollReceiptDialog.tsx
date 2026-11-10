import type { PayrollRecord } from '../domain/personnel';
import { calculatePayrollTotals, formatQuetzales, payrollPeriodLabel } from '../domain/personnel';
import './personnel.css';
import { formatDateTimeDDMMYYYY } from '../utils/dateFormatting';

export function PayrollReceiptDialog({ record, gymName, onClose }: { record: PayrollRecord; gymName: string; onClose: () => void }) {
  const totals = calculatePayrollTotals(record);
  const download = () => {
    void import('../utils/payrollReceiptPdf').then(({ downloadPayrollReceiptPdf }) => downloadPayrollReceiptPdf(record, gymName))
      .catch(() => window.alert('No se pudo generar el comprobante PDF. Intenta nuevamente.'));
  };
  return <div className="receipt-overlay personnel-overlay" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="personnel-dialog receipt-dialog" role="dialog" aria-modal="true" aria-labelledby="payroll-receipt-title">
      <div className="personnel-modal-heading no-print"><div><span>COMPROBANTE GUARDADO</span><h2>Pago de nómina</h2></div><button type="button" className="icon-button" onClick={onClose} aria-label="Cerrar comprobante">×</button></div>
      <article className="payroll-receipt-paper">
        <header className="payroll-receipt-brand"><h2>{gymName.trim() || 'Nombre del gimnasio'}</h2><p>COMPROBANTE DE PAGO DE NÓMINA</p></header>
        <div className="payroll-receipt-id"><b id="payroll-receipt-title">{record.receiptNumber}</b><span>{formatDateTimeDDMMYYYY(record.paidAt)}</span></div>
        <dl className="payroll-receipt-details">
          <ReceiptRow label="Colaborador" value={record.employeeNameSnapshot}/><ReceiptRow label="Código interno" value={record.employeeCodeSnapshot}/>
          <ReceiptRow label="Puesto" value={record.positionSnapshot}/><ReceiptRow label="Período pagado" value={payrollPeriodLabel(record.period)}/>
          <ReceiptRow label="Sueldo base" value={formatQuetzales(record.baseSalary)}/>
          {record.bonuses.map(line => <ReceiptRow key={line.id} label={`Ingreso · ${line.concept}`} value={formatQuetzales(line.amount)}/>)}
          {record.deductions.map(line => <ReceiptRow key={line.id} label={`Descuento · ${line.concept}`} value={formatQuetzales(line.amount)}/>)}
          <ReceiptRow label="Total de ingresos" value={formatQuetzales(totals.totalIncome)}/>
          <ReceiptRow label="Total de descuentos" value={formatQuetzales(totals.totalDeductions)}/>
          <ReceiptRow label="Monto neto pagado" value={formatQuetzales(totals.netPay)} strong/>
          <ReceiptRow label="Método de pago" value={record.paymentMethod || '—'}/>
          {record.correctionOf && <><ReceiptRow label="Corrige comprobante" value={record.correctionOf}/><ReceiptRow label="Motivo de corrección" value={record.correctionReason || '—'}/></>}
          {record.reference && <ReceiptRow label="Referencia" value={record.reference}/>}
          {record.observations && <ReceiptRow label="Observaciones" value={record.observations}/>}
        </dl>
        {[...record.bonuses, ...record.deductions].some(line => line.notes) && <section className="receipt-line-notes"><b>Observaciones por concepto</b>{[...record.bonuses, ...record.deductions].filter(line => line.notes).map(line => <p key={line.id}>{line.concept}: {line.notes}</p>)}</section>}
      </article>
      <footer className="personnel-modal-actions no-print"><button type="button" className="cancel-button" onClick={() => window.print()}>Imprimir</button><button type="button" className="primary-button" onClick={download}>Descargar PDF</button></footer>
    </section>
  </div>;
}

function ReceiptRow({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return <div className={strong ? 'payroll-receipt-total' : ''}><dt>{label}</dt><dd>{value}</dd></div>;
}
