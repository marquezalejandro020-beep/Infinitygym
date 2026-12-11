import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, Plus, ReceiptText, Search, Wallet } from 'lucide-react';
import type { Student } from '../domain/student';
import { addMembershipDuration } from '../domain/student';
import { PAYMENT_CONCEPTS, PAYMENT_METHODS, currentYear, formatQuetzales, localDateTimeValue, type MembershipRenewalAudit, type NewPayment, type PaymentConcept, type PaymentMethod, type PaymentRecord } from '../domain/payment';
import { paymentRepository } from '../data/paymentRepository';
import { PaymentReceiptDialog } from './PaymentReceiptDialog';
import './payments.css';
import { formatDateDDMMYYYY } from '../utils/dateFormatting';
import { DateInput } from './DateInput';
import { calendarDateOfDateTime, formatDateTimeDDMMYYYY, isValidISODate, parseDateTime } from '../utils/dateFormatting';

const GYM_NAME_KEY='forma.payments.receiptGymName.v1';
const PAYMENT_DRAFT_KEY='forma.payments.pendingSubmission.v1';
type PaymentForm={studentId:string;paidAt:string;concept:PaymentConcept;description:string;periodStart:string;periodEnd:string;totalAmount:string;method:PaymentMethod;reference:string;observations:string};
const newForm=():PaymentForm=>({studentId:'',paidAt:localDateTimeValue(),concept:'Mensualidad',description:'',periodStart:'',periodEnd:'',totalAmount:'',method:'Efectivo',reference:'',observations:''});

export function PaymentsView({students,onStudentsChanged}:{students:Student[];onStudentsChanged:()=>Promise<void>}){
  const [payments,setPayments]=useState<PaymentRecord[]>([]);
  const [form,setForm]=useState<PaymentForm>(newForm);
  const [gymName,setGymName]=useState('');
  const [selectedReceipt,setSelectedReceipt]=useState<PaymentRecord|null>(null);
  const [lastSaved,setLastSaved]=useState<PaymentRecord|null>(null);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState('');
  const [ready,setReady]=useState(false);
  const submitLock=useRef(false);
  const [query,setQuery]=useState('');
  const [year,setYear]=useState(String(currentYear()));
  const [fromDate,setFromDate]=useState('');
  const [toDate,setToDate]=useState('');
  const [conceptFilter,setConceptFilter]=useState('');
  const [methodFilter,setMethodFilter]=useState('');
  const refresh=async()=>{setPayments(await paymentRepository.listAll());};
  useEffect(()=>{void refresh().catch(e=>setError(e instanceof Error?e.message:'No se pudo cargar el historial de pagos.')).finally(()=>setReady(true));setGymName(localStorage.getItem(GYM_NAME_KEY)||'');},[]);
  const selectedStudent=students.find(student=>student.id===form.studentId);
  const renewsMembership=form.concept==='Mensualidad'||form.concept==='Renovación de membresía';
  const customRenewal=renewsMembership&&selectedStudent?.membershipType==='Personalizada';
  const years=useMemo(()=>[...new Set([String(currentYear()),...payments.map(payment=>calendarDateOfDateTime(payment.paidAt)?.slice(0,4)||'')].filter(Boolean))].sort((a,b)=>Number(b)-Number(a)),[payments]);
  const lookup=new Map(students.map(student=>[student.id,student]));
  const filtered=payments.filter(payment=>{
    const student=lookup.get(payment.studentId);
    const haystack=`${student?.fullName||payment.studentNameSnapshot} ${payment.studentNameSnapshot} ${student?.code||payment.studentCodeSnapshot} ${payment.studentCodeSnapshot}`.toLocaleLowerCase('es');
    const date=calendarDateOfDateTime(payment.paidAt)||'';
    return haystack.includes(query.toLocaleLowerCase('es'))&&(!year||date.slice(0,4)===year)&&(!fromDate||date>=fromDate)&&(!toDate||date<=toDate)&&(!conceptFilter||payment.concept===conceptFilter)&&(!methodFilter||payment.method===methodFilter);
  });
  const today=localDateTimeValue().slice(0,10);
  const month=today.slice(0,7);
  const totalToday=payments.filter(payment=>calendarDateOfDateTime(payment.paidAt)===today).reduce((sum,payment)=>sum+payment.amountReceived,0);
  const totalMonth=payments.filter(payment=>calendarDateOfDateTime(payment.paidAt)?.slice(0,7)===month).reduce((sum,payment)=>sum+payment.amountReceived,0);
  const totalYear=payments.filter(payment=>calendarDateOfDateTime(payment.paidAt)?.slice(0,4)===year).reduce((sum,payment)=>sum+payment.amountReceived,0);
  const updateForm=<K extends keyof PaymentForm>(key:K,value:PaymentForm[K])=>setForm(prev=>({...prev,[key]:value}));
  const changeStudent=(studentId:string)=>setForm(prev=>({...prev,studentId}));
  const savePayment=async(event:React.FormEvent)=>{
    event.preventDefault();if(submitLock.current)return;submitLock.current=true;setSaving(true);setError('');
    try{
      if(!selectedStudent)throw new Error('Selecciona un alumno existente.');
      if(!parseDateTime(form.paidAt))throw new Error('La fecha y hora del pago no son válidas.');
      if((form.periodStart&&!isValidISODate(form.periodStart))||(form.periodEnd&&!isValidISODate(form.periodEnd)))throw new Error('Revisa las fechas del período cubierto.');
      const total=Number(form.totalAmount);
      const received=total;
      if(total===undefined||!Number.isFinite(total)||total<=0)throw new Error('El monto total debe ser mayor que Q0.00.');
      if(form.periodStart&&form.periodEnd&&form.periodEnd<form.periodStart)throw new Error('La fecha final del período debe ser igual o posterior a la fecha inicial.');
      const renewalInput:MembershipRenewalAudit|undefined=renewsMembership?(()=>{
        if(!isValidISODate(selectedStudent.expiryDate)||!isValidISODate(selectedStudent.startDate))throw new Error('El alumno no tiene fechas de membresía válidas para renovar.');
        const paymentDate=calendarDateOfDateTime(form.paidAt);
        if(!paymentDate)throw new Error('La fecha y hora del pago no son válidas.');
        const anchorDate=selectedStudent.expiryDate>=paymentDate?selectedStudent.expiryDate:paymentDate;
        let newExpiryDate:string;
        if(selectedStudent.membershipType==='Personalizada'){
          newExpiryDate=form.periodEnd;
          if(!newExpiryDate)throw new Error('Indica la nueva fecha de vencimiento para el plan personalizado.');
          if(newExpiryDate<=anchorDate)throw new Error('El nuevo vencimiento debe ser posterior al inicio del período renovado.');
        }else{
          newExpiryDate=addMembershipDuration(anchorDate,selectedStudent.membershipType);
          if(!newExpiryDate)throw new Error(`No se reconoce la duración del plan ${selectedStudent.membershipType}. No se registró el pago.`);
        }
        return {membershipType:selectedStudent.membershipType,previousStartDate:selectedStudent.startDate,previousExpiryDate:selectedStudent.expiryDate,newStartDate:anchorDate,newExpiryDate};
      })():undefined;
      const periodStart=renewalInput?.newStartDate||form.periodStart;
      const periodEnd=renewalInput?.newExpiryDate||form.periodEnd;
      const baseInput={
        studentId:selectedStudent.id,studentNameSnapshot:selectedStudent.fullName,studentCodeSnapshot:selectedStudent.code,
        paidAt:form.paidAt,concept:form.concept,description:form.description.trim(),
        ...(periodStart?{periodStart}:{}),...(periodEnd?{periodEnd}:{}),
        totalAmount:total,amountReceived:received,
        method:form.method,...(form.reference.trim()?{reference:form.reference.trim()}:{}),...(form.observations.trim()?{observations:form.observations.trim()}:{}),
      };
      const fingerprint=JSON.stringify({...baseInput,...(renewalInput?{membershipRenewal:renewalInput}:{})});
      const pending=localStorage.getItem(PAYMENT_DRAFT_KEY);
      let idempotencyKey:string;
      try{
        const parsed=pending?JSON.parse(pending) as {fingerprint:string;key:string}:undefined;
        idempotencyKey=parsed?.fingerprint===fingerprint?parsed.key:crypto.randomUUID();
      }catch{idempotencyKey=crypto.randomUUID();}
      localStorage.setItem(PAYMENT_DRAFT_KEY,JSON.stringify({fingerprint,key:idempotencyKey}));
      const input:NewPayment={
        ...baseInput,idempotencyKey,
      };
      const saved=renewalInput?await paymentRepository.createWithMembershipRenewal(input,renewalInput):await paymentRepository.create(input);
      if(renewalInput)await onStudentsChanged();
      await refresh();
      const currentDraft=localStorage.getItem(PAYMENT_DRAFT_KEY);
      if(currentDraft&&JSON.parse(currentDraft).key===idempotencyKey)localStorage.removeItem(PAYMENT_DRAFT_KEY);
      setLastSaved(saved);setForm(newForm());
    }catch(cause){setError(cause instanceof Error?cause.message:'No se pudo registrar el pago. Intenta de nuevo.');}
    finally{submitLock.current=false;setSaving(false);}
  };
  const saveGymName=(value:string)=>{setGymName(value);localStorage.setItem(GYM_NAME_KEY,value);};

  return <>
    <section className="welcome-row payment-welcome"><div><div className="eyebrow"><Wallet size={14}/> CAJA Y MOVIMIENTOS</div><h1>Pagos<span className="heading-period">.</span></h1><p>Registra transacciones y consulta los ingresos efectivamente recibidos.</p></div></section>
    <section className="payment-summary-grid">
      <PaymentStat label="Recaudado hoy" value={formatQuetzales(totalToday)} note={`${payments.filter(payment=>calendarDateOfDateTime(payment.paidAt)===today).length} transacciones`} tone="green"/>
      <PaymentStat label="Recaudado este mes" value={formatQuetzales(totalMonth)} note={new Intl.DateTimeFormat('es-GT',{month:'long',timeZone:'UTC'}).format(new Date(`${month}-01T00:00:00Z`))} tone="blue"/>
      <PaymentStat label={`Recaudado en ${year}`} value={formatQuetzales(totalYear)} note={`${payments.filter(payment=>calendarDateOfDateTime(payment.paidAt)?.slice(0,4)===year).length} transacciones · solo recibido`} tone="violet"/>
    </section>
    <section className="payment-config-card"><label className="field"><span>Nombre del gimnasio para comprobantes</span><input value={gymName} onChange={event=>saveGymName(event.target.value)} placeholder="Opcional; aparece como ‘Nombre del gimnasio’ si queda vacío"/></label><span>Una mensualidad o renovación completa actualiza el período de membresía según el plan.</span></section>
    {lastSaved&&<div className="payment-success"><span>Pago guardado · Recibo {lastSaved.receiptNumber}</span><button type="button" onClick={()=>setSelectedReceipt(lastSaved)}><ReceiptText size={15}/> Ver comprobante</button><button type="button" onClick={()=>setLastSaved(null)} aria-label="Cerrar mensaje">×</button></div>}
    <section className="payment-layout">
      <form className="payment-form-card" onSubmit={savePayment}>
        <div className="payment-section-heading"><div className="payment-icon"><Plus size={18}/></div><div><h2>Registrar pago</h2><p>Los pagos guardados son transacciones inmutables.</p></div></div>
        <label className="field"><span>Alumno <i>*</i></span><select required value={form.studentId} onChange={event=>changeStudent(event.target.value)}><option value="">Selecciona nombre y código</option>{students.map(student=><option key={student.id} value={student.id}>{student.fullName} · {student.code}</option>)}</select></label>
        <div className="payment-form-grid">
          <label className="field"><span>Número de recibo</span><input readOnly value="Se asigna al guardar" className="readonly-field"/></label>
          <label className="field"><span>Fecha y hora <i>*</i></span><DateInput required dateTime value={form.paidAt} onChange={value=>updateForm('paidAt',value)} ariaLabel="Fecha y hora del pago"/></label>
          <label className="field"><span>Concepto <i>*</i></span><select required value={form.concept} onChange={event=>updateForm('concept',event.target.value as PaymentConcept)}>{PAYMENT_CONCEPTS.map(concept=><option key={concept}>{concept}</option>)}</select></label>
          <label className="field"><span>Método de pago <i>*</i></span><select required value={form.method} onChange={event=>updateForm('method',event.target.value as PaymentMethod)}>{PAYMENT_METHODS.map(method=><option key={method}>{method}</option>)}</select></label>
          <label className="field full"><span>Descripción del concepto <i>*</i></span><input required value={form.description} onChange={event=>updateForm('description',event.target.value)} placeholder="Ej. Mensualidad de octubre"/></label>
          <label className="field"><span>{renewsMembership?'Inicio del período renovado':'Período desde'}</span><DateInput disabled={renewsMembership} value={form.periodStart} onChange={value=>updateForm('periodStart',value)} ariaLabel="Inicio del período cubierto"/>{renewsMembership&&<small>{customRenewal?'Se toma del vencimiento actual o de la fecha del pago.':'Se calcula automáticamente según el plan.'}</small>}</label>
          <label className="field"><span>{customRenewal?'Nuevo vencimiento manual *':renewsMembership?'Vencimiento renovado':'Período hasta'}</span><DateInput required={Boolean(customRenewal)} disabled={renewsMembership&&!customRenewal} value={form.periodEnd} onChange={value=>updateForm('periodEnd',value)} ariaLabel="Vencimiento o fecha final del período"/>{renewsMembership&&!customRenewal&&<small>Se calcula automáticamente según el plan.</small>}</label>
          <label className="field full"><span>Monto total cobrado (Q) <i>*</i></span><input required type="number" step="0.01" min="0.01" value={form.totalAmount} onChange={event=>updateForm('totalAmount',event.target.value)} placeholder="0.00"/></label>
          <label className="field"><span>Referencia</span><input value={form.reference} onChange={event=>updateForm('reference',event.target.value)} placeholder="Número de transacción (opcional)"/></label>
          <label className="field full"><span>Observaciones</span><textarea rows={2} value={form.observations} onChange={event=>updateForm('observations',event.target.value)} placeholder="Notas adicionales (opcional)"/></label>
        </div>
        {error&&<div role="alert" className="payment-error">{error}</div>}
        <button className="primary-button payment-submit" type="submit" disabled={saving||students.length===0}>{saving?'Guardando…':'Registrar pago'}</button>
        <small className="payment-immutable-note">El pago se registra cuando se recibe el monto total del concepto. Los registros guardados son inmutables.</small>
      </form>
      <section className="payment-history-card">
        <div className="payment-section-heading"><div className="payment-icon"><ReceiptText size={18}/></div><div><h2>Historial de pagos</h2><p>Descarga o imprime un recibo sin duplicar la transacción.</p></div></div>
        <div className="payment-filters">
          <label className="search-box"><Search size={15}/><input aria-label="Buscar pagos" placeholder="Alumno o código personal" value={query} onChange={event=>setQuery(event.target.value)}/></label>
          <label className="payment-filter"><CalendarDays size={14}/><select aria-label="Año de pagos" value={year} onChange={event=>setYear(event.target.value)}>{years.map(value=><option key={value}>{value}</option>)}</select></label>
          <label className="payment-filter"><span>Desde</span><DateInput value={fromDate} onChange={setFromDate} ariaLabel="Filtrar pagos desde"/></label>
          <label className="payment-filter"><span>Hasta</span><DateInput value={toDate} onChange={setToDate} ariaLabel="Filtrar pagos hasta"/></label>
          <label className="payment-filter"><select aria-label="Filtrar concepto" value={conceptFilter} onChange={event=>setConceptFilter(event.target.value)}><option value="">Todos los conceptos</option>{PAYMENT_CONCEPTS.map(value=><option key={value}>{value}</option>)}</select></label>
          <label className="payment-filter"><select aria-label="Filtrar método" value={methodFilter} onChange={event=>setMethodFilter(event.target.value)}><option value="">Todos los métodos</option>{PAYMENT_METHODS.map(value=><option key={value}>{value}</option>)}</select></label>
        </div>
        <div className="payment-table-wrap"><table className="payment-table"><thead><tr><th>FECHA</th><th>RECIBO</th><th>ALUMNO</th><th>CONCEPTO / PERÍODO</th><th>MONTO RECIBIDO</th><th>MÉTODO</th><th>COMPROBANTE</th></tr></thead><tbody>{filtered.map(payment=>{const student=lookup.get(payment.studentId);const dateText=formatDateTimeDDMMYYYY(payment.paidAt);return <tr key={payment.id}><td>{dateText.split(' ')[0]}<small>{dateText.split(' ')[1]||''}</small></td><td><b>{payment.receiptNumber}</b></td><td>{student?.fullName||payment.studentNameSnapshot}<small>{student?.code||payment.studentCodeSnapshot}</small></td><td>{payment.concept}<small>{payment.description}{(payment.periodStart||payment.periodEnd)&&` · ${formatDateDDMMYYYY(payment.periodStart)} a ${formatDateDDMMYYYY(payment.periodEnd)}`}{payment.membershipRenewal&&` · Vencimiento: ${formatDateDDMMYYYY(payment.membershipRenewal.previousExpiryDate)} → ${formatDateDDMMYYYY(payment.membershipRenewal.newExpiryDate)}`}</small></td><td className="payment-amount">{formatQuetzales(payment.amountReceived)}</td><td>{payment.method}</td><td><button type="button" className="receipt-view-button" onClick={()=>setSelectedReceipt(payment)}><ReceiptText size={14}/> Ver</button></td></tr>;})}{ready&&filtered.length===0&&<tr><td colSpan={7}><div className="payment-empty">{payments.length?'No hay transacciones con esos filtros.':'Aún no hay pagos registrados.'}</div></td></tr>}</tbody></table></div>
        <footer className="payment-table-footer"><span><b>{filtered.length}</b> transacciones visibles · total recibido: <b>{formatQuetzales(filtered.reduce((sum,payment)=>sum+payment.amountReceived,0))}</b></span><span>El historial conserva todas las transacciones</span></footer>
      </section>
    </section>
    {selectedReceipt&&<PaymentReceiptDialog payment={selectedReceipt} gymName={gymName} onClose={()=>setSelectedReceipt(null)}/>}
  </>;
}

function PaymentStat({label,value,note,tone}:{label:string;value:string;note:string;tone:string}){return <article className={`payment-stat ${tone}`}><div>{label}</div><b>{value}</b><span>{note}</span></article>;}
