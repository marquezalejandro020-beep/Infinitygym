import { useEffect, useMemo, useState } from 'react';
import { ArrowDownToLine, BriefcaseBusiness, CalendarDays, Check, ChevronLeft, CircleUserRound, FileSpreadsheet, Plus, Search, UserRound, Users, Wallet, X } from 'lucide-react';
import type { Employee, EmployeeInput, PayrollLine, PayrollMethod, PayrollPaymentDetails, PayrollRecord } from '../domain/personnel';
import { calculateAnnualPayrollSummary, calculatePayrollTotals, CONTRACT_TYPES, DEFAULT_POSITIONS, formatQuetzales, localDateTimeValue, newPayrollLine, payrollPeriodLabel } from '../domain/personnel';
import { personnelRepository } from '../data/personnelRepository';
import { payrollRepository } from '../data/payrollRepository';
import { PayrollReceiptDialog } from './PayrollReceiptDialog';
import { exportEmployeePayrollExcel, exportGeneralPayrollExcel } from '../utils/payrollExports';
import './personnel.css';
import { formatDateDDMMYYYY, formatDateTimeDDMMYYYY } from '../utils/dateFormatting';
import { DateInput } from './DateInput';

const GYM_NAME_KEY = 'forma.personnel.receiptGymName.v1';
const monthNow = () => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`; };
const today = () => monthNow() + `-${String(new Date().getDate()).padStart(2, '0')}`;
const money = (value: string) => value === '' ? 0 : Number(value);
const emptyEmployee = (): EmployeeInput => ({
  fullName: '', dpi: '', birthDate: '', phone: '', email: '', department: '', municipality: '', address: '', personalNotes: '',
  emergencyName: '', emergencyRelationship: '', emergencyPhone: '', emergencyAltPhone: '', emergencyNotes: '',
  position: '', responsibilities: '', hireDate: '', contractType: '', monthlySalary: 0, recurringBonus: 0, status: 'active', endDate: '', workNotes: '',
});
const display = (value?: string) => value?.trim() || 'No registrado';

export function PersonnelView() {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [payroll, setPayroll] = useState<PayrollRecord[]>([]);
  const [tab, setTab] = useState<'directory' | 'payroll'>('directory');
  const [profile, setProfile] = useState<Employee | null>(null);
  const [editing, setEditing] = useState<Employee | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [query, setQuery] = useState('');
  const [positionFilter, setPositionFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('active');
  const [period, setPeriod] = useState(monthNow());
  const [historyYear, setHistoryYear] = useState(String(new Date().getFullYear()));
  const [detailRecord, setDetailRecord] = useState<PayrollRecord | null>(null);
  const [receiptRecord, setReceiptRecord] = useState<PayrollRecord | null>(null);
  const [gymName, setGymName] = useState('');
  const [selectedExportEmployee, setSelectedExportEmployee] = useState('');
  const [error, setError] = useState('');

  const refresh = () => { setEmployees(personnelRepository.list()); setPayroll(payrollRepository.listAll()); };
  useEffect(() => { refresh(); setGymName(localStorage.getItem(GYM_NAME_KEY) || ''); }, []);
  const saveGymName = (value: string) => { setGymName(value); localStorage.setItem(GYM_NAME_KEY, value); };

  const positions = [...new Set([...DEFAULT_POSITIONS, ...employees.map(employee => employee.position).filter(Boolean)])].sort((a, b) => a.localeCompare(b, 'es'));
  const filteredEmployees = useMemo(() => employees.filter(employee =>
    (!statusFilter || employee.status === statusFilter) && (!positionFilter || employee.position === positionFilter) &&
    `${employee.code} ${employee.fullName} ${employee.dpi} ${employee.phone}`.toLocaleLowerCase('es').includes(query.toLocaleLowerCase('es')),
  ), [employees, query, positionFilter, statusFilter]);
  const periodPayroll = payroll.filter(record => record.period === period).sort((a, b) => a.employeeNameSnapshot.localeCompare(b.employeeNameSnapshot, 'es'));
  const activeCount = employees.filter(employee => employee.status === 'active').length;
  const summary = periodPayroll.reduce((result, record) => {
    if (record.status === 'corrected') return result;
    const totals = calculatePayrollTotals(record);
    result.base += record.baseSalary;
    result.bonuses += totals.totalIncome - record.baseSalary;
    result.deductions += totals.totalDeductions;
    result.net += totals.netPay;
    if (record.status === 'paid') result.paid += totals.netPay; else result.pending += totals.netPay;
    return result;
  }, { base: 0, bonuses: 0, deductions: 0, net: 0, paid: 0, pending: 0 });

  const submitEmployee = (input: EmployeeInput) => {
    try {
      if (editing) setProfile(personnelRepository.update(editing.id, input));
      else setProfile(personnelRepository.create(input));
      refresh(); setShowForm(false); setEditing(null); setError('');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo guardar el expediente.'); }
  };
  const startEdit = (employee: Employee) => { setEditing(employee); setShowForm(true); setError(''); };
  const toggleStatus = (employee: Employee) => {
    try {
      const { id, code, createdAt, updatedAt, ...input } = employee;
      const nextStatus = employee.status === 'active' ? 'inactive' : 'active';
      setProfile(personnelRepository.update(employee.id, { ...input, status: nextStatus, endDate: nextStatus === 'inactive' ? today() : '' }));
      refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo actualizar el estado.'); }
  };
  const preparePeriod = () => {
    try { payrollRepository.preparePeriod(employees, period); refresh(); setError(''); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo preparar la nómina.'); }
  };
  const updatePayrollDraft = (id: string, values: Pick<PayrollRecord, 'baseSalary' | 'bonuses' | 'deductions' | 'observations'>) => {
    const updated = payrollRepository.updateDraft(id, values); refresh(); setDetailRecord(updated); return updated;
  };
  const confirmPayrollPayment = (id: string, values: Pick<PayrollRecord, 'baseSalary' | 'bonuses' | 'deductions' | 'observations'>, details: PayrollPaymentDetails) => {
    const savedDraft = payrollRepository.updateDraft(id, values);
    const paid = payrollRepository.confirmPayment(savedDraft.id, details);
    refresh(); setDetailRecord(null); setReceiptRecord(paid); return paid;
  };
  const correctPayrollPayment = (id: string, values: Pick<PayrollRecord, 'baseSalary' | 'bonuses' | 'deductions' | 'observations'>, details: PayrollPaymentDetails, reason: string) => {
    const replacement = payrollRepository.correctPayment(id, values, details, reason);
    refresh(); setDetailRecord(null); setReceiptRecord(replacement); return replacement;
  };

  if (showForm) return <EmployeeForm employee={editing} error={error} onCancel={() => { setShowForm(false); setEditing(null); setError(''); }} onSubmit={submitEmployee}/>;
  if (profile) {
    const employeePayroll = payroll.filter(record => record.employeeId === profile.id).sort((a, b) => b.period.localeCompare(a.period));
    const annual = calculateAnnualPayrollSummary(employeePayroll, historyYear);
    const years = [...new Set([String(new Date().getFullYear()), ...employeePayroll.map(record => record.period.slice(0, 4))])].sort((a, b) => Number(b) - Number(a));
    return <>
      <section className="personnel-back-row"><button className="back-button" onClick={() => setProfile(null)}><ChevronLeft size={16}/> Volver a Personal</button><div><button className="secondary-button" onClick={() => startEdit(profile)}>Editar expediente</button><button className={`secondary-button ${profile.status === 'active' ? 'danger-text' : ''}`} onClick={() => toggleStatus(profile)}>{profile.status === 'active' ? 'Desactivar colaborador' : 'Reactivar colaborador'}</button></div></section>
      {error && <div className="personnel-error">{error}</div>}
      <section className="personnel-profile-hero"><div className="personnel-avatar"><CircleUserRound size={25}/></div><div><span>{profile.code} · {profile.status === 'active' ? 'Activo' : 'Inactivo'}</span><h1>{profile.fullName}</h1><p>{profile.position}</p></div></section>
      <div className="personnel-profile-grid">
        <InfoCard title="Información personal" icon={<UserRound size={16}/>} rows={[
          ['DPI', profile.dpi], ['Fecha de nacimiento', formatDateDDMMYYYY(profile.birthDate)], ['Teléfono', profile.phone], ['Correo', profile.email],
          ['Departamento', profile.department], ['Municipio', profile.municipality], ['Dirección / referencia', profile.address], ['Observaciones personales', profile.personalNotes],
        ]}/>
        <InfoCard title="Contacto de emergencia" icon={<CircleUserRound size={16}/>} rows={[
          ['Nombre completo', profile.emergencyName], ['Relación', profile.emergencyRelationship], ['Teléfono principal', profile.emergencyPhone],
          ['Teléfono alternativo', profile.emergencyAltPhone], ['Observaciones', profile.emergencyNotes],
        ]}/>
        <InfoCard title="Información laboral" icon={<BriefcaseBusiness size={16}/>} rows={[
          ['Puesto', profile.position], ['Funciones y responsabilidades', profile.responsibilities], ['Fecha de ingreso', formatDateDDMMYYYY(profile.hireDate)],
          ['Tipo de contratación', profile.contractType], ['Sueldo mensual base', formatQuetzales(profile.monthlySalary)], ['Bonos recurrentes', formatQuetzales(profile.recurringBonus)],
          ['Estado laboral', profile.status === 'active' ? 'Activo' : 'Inactivo'], ['Fecha de finalización', formatDateDDMMYYYY(profile.endDate)], ['Observaciones laborales', profile.workNotes],
        ]}/>
      </div>
      <section className="personnel-card personnel-payroll-history"><div className="personnel-section-heading"><div><span>EXPEDIENTE</span><h2>Historial de nómina</h2><p>Los períodos conservan los importes y datos usados al prepararlos.</p></div><select aria-label="Año del historial de nómina" value={historyYear} onChange={event => setHistoryYear(event.target.value)}>{years.map(year => <option key={year}>{year}</option>)}</select></div>
        <div className="personnel-annual-summary"><SummaryValue label="Ingresos del año" value={annual.income}/><SummaryValue label="Descuentos del año" value={annual.deductions}/><SummaryValue label="Neto efectivamente pagado" value={annual.paid}/></div>
        <PayrollTable records={employeePayroll.filter(record => record.period.startsWith(historyYear))} onSelect={setDetailRecord} empty="No hay períodos de nómina para este año."/>
        <button className="secondary-button" onClick={() => exportEmployeePayrollExcel(payroll, profile)}>Exportar historial a Excel</button>
      </section>
      {detailRecord && <PayrollEditor record={detailRecord} onClose={() => setDetailRecord(null)} onSave={updatePayrollDraft} onConfirm={confirmPayrollPayment} onCorrect={correctPayrollPayment} onViewReceipt={record => { setDetailRecord(null); setReceiptRecord(record); }}/ >}
      {receiptRecord && <PayrollReceiptDialog record={receiptRecord} gymName={gymName} onClose={() => setReceiptRecord(null)}/>}
    </>;
  }

  return <>
    <section className="welcome-row personnel-welcome"><div><div className="eyebrow"><Users size={14}/> EQUIPO DEL GIMNASIO</div><h1>Personal<span className="heading-period">.</span></h1><p>Expedientes laborales y control de nómina mensual.</p></div>{tab === 'directory' && <button className="primary-button" onClick={() => { setEditing(null); setShowForm(true); }}><Plus size={17}/> Agregar colaborador</button>}</section>
    <div className="personnel-tabs"><button className={tab === 'directory' ? 'selected' : ''} onClick={() => { setTab('directory'); setError(''); }}><Users size={15}/> Colaboradores</button><button className={tab === 'payroll' ? 'selected' : ''} onClick={() => { setTab('payroll'); setError(''); }}><Wallet size={15}/> Nómina</button></div>
    {error && <div className="personnel-error">{error}</div>}
    {tab === 'directory' ? <section className="personnel-card"><div className="personnel-directory-toolbar"><div><h2>Colaboradores</h2><p>{employees.length} expedientes · los inactivos conservan su historial</p></div><div className="personnel-filters"><label className="search-box"><Search size={16}/><input aria-label="Buscar colaborador" placeholder="Nombre, código, DPI o teléfono" value={query} onChange={event => setQuery(event.target.value)}/>{query && <button type="button" onClick={() => setQuery('')} aria-label="Limpiar"><X size={14}/></button>}</label><select aria-label="Filtrar por puesto" value={positionFilter} onChange={event => setPositionFilter(event.target.value)}><option value="">Todos los puestos</option>{positions.map(position => <option key={position}>{position}</option>)}</select><select aria-label="Filtrar por estado laboral" value={statusFilter} onChange={event => setStatusFilter(event.target.value)}><option value="active">Activos</option><option value="inactive">Inactivos</option><option value="">Todos los estados</option></select></div></div>
      <div className="personnel-table-wrap"><table className="personnel-table"><thead><tr><th>CÓDIGO / COLABORADOR</th><th>PUESTO</th><th>FECHA DE INGRESO</th><th>SUELDO BASE</th><th>ESTADO</th><th>EXPEDIENTE</th></tr></thead><tbody>{filteredEmployees.map(employee => <tr key={employee.id}><td><b>{employee.code}</b><span>{employee.fullName}</span></td><td>{employee.position}</td><td>{formatDateDDMMYYYY(employee.hireDate)}</td><td>{formatQuetzales(employee.monthlySalary)}</td><td><span className={`employment-pill ${employee.status}`}>{employee.status === 'active' ? 'Activo' : 'Inactivo'}</span></td><td><button className="text-action" onClick={() => setProfile(employee)}>Consultar</button></td></tr>)}{filteredEmployees.length === 0 && <tr><td colSpan={6}><div className="personnel-empty"><Users size={22}/><b>No hay colaboradores para mostrar</b><span>Agrega un expediente o ajusta los filtros.</span></div></td></tr>}</tbody></table></div>
      <footer className="personnel-table-footer">Búsqueda local · datos guardados en este navegador</footer>
    </section> : <>
      <section className="personnel-payroll-config"><label className="field"><span>Nombre del gimnasio para comprobantes</span><input value={gymName} onChange={event => saveGymName(event.target.value)} placeholder="Opcional; si queda vacío se indicará ‘Nombre del gimnasio’"/></label><span>Este nombre solo se guarda para comprobantes de nómina.</span></section>
      <section className="personnel-card personnel-payroll-toolbar"><div><div className="personnel-section-heading"><div><span>PREPARACIÓN Y CONTROL</span><h2>Nómina mensual</h2><p>Preparar crea períodos pendientes para colaboradores activos sin duplicar registros existentes.</p></div></div></div><div className="personnel-period-actions"><label><CalendarDays size={16}/><input type="month" value={period} onChange={event => setPeriod(event.target.value)}/></label><button className="primary-button" onClick={preparePeriod}><Plus size={15}/> Preparar mes para activos</button><button className="secondary-button" onClick={() => exportGeneralPayrollExcel(periodPayroll, period)} disabled={periodPayroll.length === 0}><FileSpreadsheet size={15}/> Exportar mes a Excel</button></div></section>
      <section className="personnel-summary-grid"><SummaryCard label="Colaboradores activos" value={String(activeCount)} note="Personal vigente"/><SummaryCard label="Sueldos base" value={formatQuetzales(summary.base)} note={payrollPeriodLabel(period)}/><SummaryCard label="Bonos e ingresos" value={formatQuetzales(summary.bonuses)} note="Períodos preparados"/><SummaryCard label="Descuentos" value={formatQuetzales(summary.deductions)} note="Conceptos registrados"/><SummaryCard label="Neto de nómina" value={formatQuetzales(summary.net)} note="Por pagar en el período"/><SummaryCard label="Efectivamente pagado" value={formatQuetzales(summary.paid)} note={`${formatQuetzales(summary.pending)} pendiente`} paid/></section>
      <section className="personnel-card"><div className="personnel-directory-toolbar"><div><h2>Períodos de {payrollPeriodLabel(period)}</h2><p>{periodPayroll.length} registros · solo los confirmados cuentan como pagados</p></div><div className="personnel-filters"><select aria-label="Colaborador para exportar historial" value={selectedExportEmployee} onChange={event => setSelectedExportEmployee(event.target.value)}><option value="">Seleccionar colaborador</option>{employees.map(employee => <option key={employee.id} value={employee.id}>{employee.fullName} · {employee.code}</option>)}</select><button className="secondary-button" disabled={!selectedExportEmployee} onClick={() => { const employee = employees.find(row => row.id === selectedExportEmployee); if (employee) exportEmployeePayrollExcel(payroll, employee); }}><ArrowDownToLine size={15}/> Exportar historial</button></div></div><PayrollTable records={periodPayroll} onSelect={setDetailRecord} empty="No se ha preparado nómina para este mes."/></section>
    </>}
    {detailRecord && <PayrollEditor record={detailRecord} onClose={() => setDetailRecord(null)} onSave={updatePayrollDraft} onConfirm={confirmPayrollPayment} onCorrect={correctPayrollPayment} onViewReceipt={record => { setDetailRecord(null); setReceiptRecord(record); }}/ >}
    {receiptRecord && <PayrollReceiptDialog record={receiptRecord} gymName={gymName} onClose={() => setReceiptRecord(null)}/>}
  </>;
}

function EmployeeForm({ employee, error, onCancel, onSubmit }: { employee: Employee | null; error: string; onCancel: () => void; onSubmit: (input: EmployeeInput) => void }) {
  const [form, setForm] = useState<EmployeeInput>(() => {
    if (!employee) return emptyEmployee();
    const { id, code, createdAt, updatedAt, ...input } = employee;
    return input;
  });
  const [localError, setLocalError] = useState('');
  const update = <K extends keyof EmployeeInput>(key: K, value: EmployeeInput[K]) => setForm(previous => ({ ...previous, [key]: value }));
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!form.fullName.trim() || !form.dpi.trim() || !form.phone.trim() || !form.position.trim() || !form.hireDate || !form.contractType.trim() || !form.emergencyName.trim() || !form.emergencyRelationship.trim() || !form.emergencyPhone.trim()) {
      setLocalError('Completa los campos obligatorios, incluido el contacto de emergencia.'); return;
    }
    if (!Number.isFinite(form.monthlySalary) || form.monthlySalary < 0 || !Number.isFinite(form.recurringBonus) || form.recurringBonus < 0) { setLocalError('El sueldo y los bonos deben ser montos válidos iguales o mayores que Q0.00.'); return; }
    if (form.status === 'inactive' && !form.endDate) { setLocalError('Indica la fecha de finalización para un colaborador inactivo.'); return; }
    setLocalError(''); onSubmit(form);
  };
  const text = (key: keyof EmployeeInput, label: string, options: { required?: boolean; type?: string; full?: boolean; placeholder?: string; list?: string } = {}) => <label className={`field ${options.full ? 'full' : ''}`} key={key}><span>{label}{options.required && <i> *</i>}</span>{options.type==='date'?<DateInput required={options.required} value={String(form[key]??'')} onChange={value=>update(key,value as EmployeeInput[typeof key])} ariaLabel={label}/>:<input required={options.required} type={options.type || 'text'} list={options.list} value={String(form[key] ?? '')} placeholder={options.placeholder} onChange={event => update(key, event.target.value as EmployeeInput[typeof key])}/>}</label>;
  const amount = (key: 'monthlySalary' | 'recurringBonus', label: string, required = false) => <label className="field"><span>{label}{required && <i> *</i>}</span><div className="money-input"><span>Q</span><input required={required} type="number" min="0" step="0.01" value={form[key]} onChange={event => update(key, money(event.target.value))}/></div></label>;
  return <section className="personnel-form-page"><button className="back-button" onClick={onCancel}><ChevronLeft size={16}/> Volver a Personal</button><div className="personnel-card personnel-form-card"><div className="personnel-section-heading"><div><span>EXPEDIENTE LABORAL</span><h2>{employee ? 'Editar colaborador' : 'Agregar colaborador'}</h2><p>El código interno se asigna automáticamente al guardar.</p></div></div><form onSubmit={submit}>
    <FormSection title="Información personal"/><div className="personnel-form-grid">{text('fullName','Nombres y apellidos',{required:true,full:true,placeholder:'Nombre completo'})}{employee&&<label className="field"><span>Código interno</span><input readOnly className="readonly-field" value={employee.code}/></label>}{text('dpi','DPI',{required:true})}{text('birthDate','Fecha de nacimiento',{type:'date'})}{text('phone','Teléfono personal',{required:true,type:'tel'})}{text('email','Correo electrónico',{type:'email'})}{text('department','Departamento')}{text('municipality','Municipio')}{text('address','Dirección o referencia',{full:true})}{text('personalNotes','Observaciones personales',{full:true})}</div>
    <FormSection title="Contacto de emergencia"/><div className="personnel-form-grid">{text('emergencyName','Nombre completo',{required:true})}{text('emergencyRelationship','Parentesco o relación',{required:true})}{text('emergencyPhone','Teléfono principal',{required:true,type:'tel'})}{text('emergencyAltPhone','Teléfono alternativo',{type:'tel'})}{text('emergencyNotes','Observaciones',{full:true})}</div>
    <FormSection title="Información laboral"/><div className="personnel-form-grid">{text('position','Puesto o cargo',{required:true,placeholder:'Escribe un cargo o elige una sugerencia',list:'personnel-positions'})}<datalist id="personnel-positions">{DEFAULT_POSITIONS.map(position=><option key={position} value={position}/>)}</datalist><label className="field"><span>Funciones y responsabilidades</span><textarea rows={2} value={form.responsibilities} onChange={event=>update('responsibilities',event.target.value)}/></label>{text('hireDate','Fecha de ingreso',{required:true,type:'date'})}<label className="field"><span>Tipo de contratación <i>*</i></span><input required list="personnel-contract-types" value={form.contractType} onChange={event=>update('contractType',event.target.value)} placeholder="Configurable"/><datalist id="personnel-contract-types">{CONTRACT_TYPES.map(type=><option key={type} value={type}/>)}</datalist></label>{amount('monthlySalary','Sueldo mensual base',true)}{amount('recurringBonus','Bono recurrente mensual')}<label className="field"><span>Estado laboral</span><select value={form.status} onChange={event=>update('status',event.target.value as EmployeeInput['status'])}><option value="active">Activo</option><option value="inactive">Inactivo</option></select></label>{text('endDate','Fecha de finalización',{type:'date'})}{text('workNotes','Observaciones laborales',{full:true})}</div>
    {(localError||error)&&<div className="personnel-error">{localError||error}</div>}<div className="personnel-modal-actions"><span>Los campos con * son obligatorios.</span><div><button type="button" className="cancel-button" onClick={onCancel}>Cancelar</button><button className="primary-button" type="submit">{employee?'Guardar expediente':'Crear colaborador'}</button></div></div>
  </form></div></section>;
}

function PayrollTable({ records, onSelect, empty }: { records: PayrollRecord[]; onSelect: (record: PayrollRecord) => void; empty: string }) {
  return <div className="personnel-table-wrap"><table className="personnel-table"><thead><tr><th>PERÍODO</th><th>COLABORADOR</th><th>SUELDO BASE</th><th>INGRESOS</th><th>DESCUENTOS</th><th>NETO</th><th>ESTADO</th><th></th></tr></thead><tbody>{records.map(record => { const totals = calculatePayrollTotals(record); return <tr key={record.id}><td>{payrollPeriodLabel(record.period)}</td><td><b>{record.employeeCodeSnapshot}</b><span>{record.employeeNameSnapshot}</span></td><td>{formatQuetzales(record.baseSalary)}</td><td>{formatQuetzales(totals.totalIncome)}</td><td>{formatQuetzales(totals.totalDeductions)}</td><td><strong>{formatQuetzales(totals.netPay)}</strong></td><td><span className={`payroll-pill ${record.status}`}>{record.status==='paid'?`Pagado · ${record.receiptNumber}`:record.status==='corrected'?`Sustituido · ${record.correctedBy}`:'Pendiente'}</span></td><td><button className="text-action" onClick={() => onSelect(record)}>Detalle</button></td></tr>; })}{records.length===0&&<tr><td colSpan={8}><div className="personnel-empty"><Wallet size={22}/><b>{empty}</b></div></td></tr>}</tbody></table></div>;
}

function PayrollEditor({ record, onClose, onSave, onConfirm, onCorrect, onViewReceipt }: { record: PayrollRecord; onClose: () => void; onSave: (id: string, values: Pick<PayrollRecord,'baseSalary'|'bonuses'|'deductions'|'observations'>) => PayrollRecord; onConfirm: (id: string, values: Pick<PayrollRecord,'baseSalary'|'bonuses'|'deductions'|'observations'>, details: PayrollPaymentDetails) => PayrollRecord; onCorrect: (id: string, values: Pick<PayrollRecord,'baseSalary'|'bonuses'|'deductions'|'observations'>, details: PayrollPaymentDetails, reason: string) => PayrollRecord; onViewReceipt: (record: PayrollRecord) => void }) {
  const [draft, setDraft] = useState(record);
  const [confirming, setConfirming] = useState(false);
  const [correcting, setCorrecting] = useState(false);
  const [correctionReason, setCorrectionReason] = useState('');
  const [paidAt, setPaidAt] = useState(localDateTimeValue());
  const [method, setMethod] = useState<PayrollMethod>('Efectivo');
  const [reference, setReference] = useState('');
  const [error, setError] = useState('');
  const totals = calculatePayrollTotals(draft);
  const editable = draft.status === 'pending' || correcting;
  const patchLine = (kind: 'bonuses'|'deductions', id: string, patch: Partial<PayrollLine>) => setDraft(previous => ({ ...previous, [kind]: previous[kind].map(line => line.id === id ? { ...line, ...patch } : line) }));
  const removeLine = (kind: 'bonuses'|'deductions', id: string) => setDraft(previous => ({ ...previous, [kind]: previous[kind].filter(line => line.id !== id) }));
  const addLine = (kind: 'bonuses'|'deductions') => setDraft(previous => ({ ...previous, [kind]: [...previous[kind], newPayrollLine()] }));
  const values = () => ({ baseSalary: draft.baseSalary, bonuses: draft.bonuses, deductions: draft.deductions, observations: draft.observations });
  const save = () => { try { const saved = onSave(record.id, values()); setDraft(saved); setError(''); return true; } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo guardar el período.'); return false; } };
  const confirm = () => { try { const details = { paidAt, paymentMethod: method, reference: reference.trim(), observations: draft.observations }; const paid = correcting ? onCorrect(record.id, values(), details, correctionReason) : onConfirm(record.id, values(), details); onViewReceipt(paid); } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo confirmar el pago.'); } };
  const lineEditor = (kind: 'bonuses'|'deductions', label: string) => <section className="payroll-lines"><div className="payroll-lines-heading"><b>{label}</b>{editable&&<button className="text-action" onClick={()=>addLine(kind)}><Plus size={13}/> Agregar concepto</button>}</div>{draft[kind].map(line=><div className="payroll-line" key={line.id}><input aria-label={`Concepto de ${label.toLowerCase()}`} readOnly={!editable} required={editable} value={line.concept} placeholder="Concepto" onChange={event=>patchLine(kind,line.id,{concept:event.target.value})}/><div className="money-input"><span>Q</span><input aria-label={`Monto de ${label.toLowerCase()}`} readOnly={!editable} type="number" min="0" step="0.01" value={line.amount} onChange={event=>patchLine(kind,line.id,{amount:money(event.target.value)})}/></div><input aria-label="Observación del concepto" readOnly={!editable} value={line.notes} placeholder="Observación" onChange={event=>patchLine(kind,line.id,{notes:event.target.value})}/>{editable&&<button type="button" className="remove-payroll-line" aria-label="Quitar concepto" onClick={()=>removeLine(kind,line.id)}><X size={15}/></button>}</div>)}{draft[kind].length===0&&<span className="no-payroll-lines">Sin conceptos adicionales.</span>}</section>;
  return <div className="receipt-overlay personnel-overlay" onMouseDown={event=>{if(event.target===event.currentTarget)onClose();}}><section className="personnel-dialog payroll-editor" role="dialog" aria-modal="true" aria-labelledby="payroll-detail-title"><div className="personnel-modal-heading"><div><span>{correcting?'CORRECCIÓN AUDITABLE':draft.status==='paid'?'PAGO CONFIRMADO':draft.status==='corrected'?'PAGO SUSTITUIDO':'PERÍODO PREPARADO'}</span><h2 id="payroll-detail-title">{draft.employeeNameSnapshot} · {payrollPeriodLabel(draft.period)}</h2><p>{draft.employeeCodeSnapshot} · {draft.positionSnapshot}</p></div><button type="button" className="icon-button" onClick={onClose} aria-label="Cerrar detalle"><X size={18}/></button></div><div className="payroll-editor-body">
    <label className="field"><span>Sueldo base del período (Q)</span><input type="number" min="0" step="0.01" readOnly={!editable} value={draft.baseSalary} onChange={event=>setDraft(previous=>({...previous,baseSalary:money(event.target.value)}))}/></label>
    {lineEditor('bonuses','Bonos y otros ingresos')}{lineEditor('deductions','Descuentos y deducciones')}
    <label className="field"><span>Observaciones</span><textarea rows={2} readOnly={!editable} value={draft.observations} onChange={event=>setDraft(previous=>({...previous,observations:event.target.value}))}/></label>
    <div className="payroll-totals"><SummaryValue label="Total de ingresos" value={totals.totalIncome}/><SummaryValue label="Total de descuentos" value={totals.totalDeductions}/><SummaryValue label="Neto por pagar" value={totals.netPay}/></div>
    {draft.status==='paid'&&<div className="payroll-paid-meta"><span>Comprobante <b>{draft.receiptNumber}</b></span><span>Pagado el <b>{draft.paidAt ? formatDateTimeDDMMYYYY(draft.paidAt) : '—'}</b></span><span>Método <b>{draft.paymentMethod}</b></span>{draft.reference&&<span>Referencia <b>{draft.reference}</b></span>}{draft.correctionOf&&<span>Corrige comprobante <b>{draft.correctionOf}</b></span>}{draft.correctionReason&&<span>Motivo <b>{draft.correctionReason}</b></span>}<p>{correcting?'El pago original se conserva como sustituido y esta corrección generará un nuevo comprobante auditable.':'Los pagos confirmados no se editan. Para corregirlos se conserva el comprobante original y se emite uno nuevo.'}</p></div>}
    {draft.status==='corrected'&&<div className="payroll-paid-meta"><span>Comprobante sustituido <b>{draft.receiptNumber}</b></span><span>Nuevo comprobante <b>{draft.correctedBy}</b></span><span>Motivo <b>{draft.correctionReason}</b></span><p>Este registro se conserva para auditoría y queda excluido de los totales vigentes.</p></div>}
    {confirming&&editable&&<section className="payroll-confirm-panel"><div><b>{correcting?'Confirmar corrección del pago':'Confirmar pago realizado'}</b><span>{correcting?'Se conservará el recibo original, se marcará como sustituido y se emitirá un nuevo número.':'Al confirmar se asignará un comprobante y el período quedará inmutable.'}</span></div>{correcting&&<label className="field"><span>Motivo de la corrección <i>*</i></span><textarea required rows={2} value={correctionReason} onChange={event=>setCorrectionReason(event.target.value)} placeholder="Explica qué debe corregirse y por qué"/></label>}<label className="field"><span>Fecha efectiva de pago <i>*</i></span><DateInput required dateTime value={paidAt} onChange={setPaidAt} ariaLabel="Fecha efectiva de pago"/></label><label className="field"><span>Método de pago <i>*</i></span><select value={method} onChange={event=>setMethod(event.target.value as PayrollMethod)}><option>Efectivo</option><option>Transferencia bancaria</option><option>Cheque</option><option>Otro</option></select></label><label className="field"><span>Referencia de transacción</span><input value={reference} onChange={event=>setReference(event.target.value)} placeholder="Opcional"/></label><p>{correcting?'Verifica los importes del nuevo comprobante.':'Confirma únicamente después de realizar el pago de'} <b>{formatQuetzales(totals.netPay)}</b>.</p></section>}
    {error&&<div className="personnel-error">{error}</div>}
  </div><footer className="personnel-modal-actions">{editable?<><button type="button" className="cancel-button" onClick={onClose}>Cerrar</button><div>{confirming&&<button type="button" className="cancel-button" onClick={()=>{setConfirming(false);setCorrecting(false);setCorrectionReason('');}}>Cancelar corrección</button>}{!confirming&&!correcting?<><button type="button" className="secondary-button" onClick={save}>Guardar pendiente</button><button type="button" className="primary-button" onClick={()=>{if(save())setConfirming(true);}}>Registrar pago completo</button></>:confirming?<button type="button" className="primary-button" disabled={!paidAt||totals.netPay<0||(correcting&&!correctionReason.trim())} onClick={confirm}><Check size={15}/>{correcting?'Confirmar corrección':'Confirmar que ya fue pagado'}</button>:null}</div></>:<><button type="button" className="cancel-button" onClick={onClose}>Cerrar</button>{draft.status==='paid'&&<><button type="button" className="secondary-button" onClick={()=>onViewReceipt(draft)}>Ver comprobante</button><button type="button" className="primary-button" onClick={()=>{setCorrecting(true);setConfirming(true);setError('');}}>Corregir pago</button></>}</>}</footer></section></div>;
}

function InfoCard({ title, icon, rows }: { title: string; icon: React.ReactNode; rows: [string,string][] }) { return <section className="personnel-card"><div className="personnel-card-heading">{icon}<h2>{title}</h2></div>{rows.map(([label,value])=><div className="personnel-detail" key={label}><span>{label}</span><b>{display(value)}</b></div>)}</section>; }
function FormSection({ title }: { title: string }) { return <div className="personnel-form-section"><span>{title}</span></div>; }
function SummaryCard({ label, value, note, paid = false }: { label: string; value: string; note: string; paid?: boolean }) { return <article className={`personnel-summary-card ${paid?'paid':''}`}><span>{label}</span><b>{value}</b><small>{note}</small></article>; }
function SummaryValue({ label, value }: { label: string; value: number }) { return <div><span>{label}</span><b>{formatQuetzales(value)}</b></div>; }
