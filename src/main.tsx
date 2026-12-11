import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowDownToLine, Bell, CalendarDays, Check, ChevronDown, CircleAlert, Clock3, Dumbbell, Ellipsis, LayoutDashboard, Plus, Search, SlidersHorizontal, Sparkles, Users, X, ClipboardCheck, ChevronLeft, Ruler, UserRound, CalendarCheck, TrendingUp, ArrowLeft, Wallet, Receipt, ClipboardList } from 'lucide-react';
import * as XLSX from 'xlsx';
import { isoDateToExcelSerial, todayISO, timeInZone } from './utils/dateFormatting';
import { DateInput } from './components/DateInput';
import { addMembershipDuration, calculateBmi, formatDate, getMembershipInfo, type AttendanceRecord, type BodyMeasurement, type Student, type StudentInput } from './domain/student';
import { studentRepository } from './data/studentRepository';
import { attendanceRepository } from './data/attendanceRepository';
import { measurementRepository } from './data/measurementRepository';
import { notificationRepository } from './data/notificationRepository';
import type { GymNotification } from './domain/notifications';
import { formatMeasurementNumber, legacyMeasurementLabels, measurementFields, measurementInputFields } from './domain/measurementFields';
import { PaymentsView } from './components/PaymentsView';
import { PaymentHistory } from './components/PaymentHistory';
import { PersonnelView } from './components/PersonnelView';
import { ExpensesView } from './components/ExpensesView';
import { ClosuresView } from './components/ClosuresView';
import './styles.css';
import './components/notifications.css';

const today = () => todayISO();
const clockNow = () => timeInZone();
const emptyForm: StudentInput = { code: '', fullName: '', dpi: '', birthDate: '', phone: '', email: '', startDate: '', membershipType: 'Mensual', expiryDate: '', trainingGoal: '', emergencyContact: '', emergencyPhone: '', notes: '' };
type View = 'dashboard' | 'students' | 'attendance' | 'payments' | 'personnel' | 'expenses' | 'closures' | 'profile';

function App() {
  const [students, setStudents] = useState<Student[]>([]);
  const [attendances, setAttendances] = useState<AttendanceRecord[]>([]);
  const [notifications, setNotifications] = useState<GymNotification[]>([]);
  const [notificationPanelOpen, setNotificationPanelOpen] = useState(false);
  const [showAllNotifications, setShowAllNotifications] = useState(false);
  const [view, setView] = useState<View>('dashboard');
  const [profile, setProfile] = useState<Student | null>(null);
  const [profileMeasures, setProfileMeasures] = useState<BodyMeasurement[]>([]);
  const [query, setQuery] = useState('');
  const [attendanceQuery, setAttendanceQuery] = useState('');
  const [attendanceStudent, setAttendanceStudent] = useState<Student | null>(null);
  const [attendanceDate, setAttendanceDate] = useState(today());
  const [modal, setModal] = useState<'create' | 'edit' | null>(null);
  const [selected, setSelected] = useState<Student | null>(null);
  const [form, setForm] = useState<StudentInput>(emptyForm);
  const [measureForm, setMeasureForm] = useState<Record<string,string>>({ date: today() });
  const [editingMeasurementId, setEditingMeasurementId] = useState<string | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const refresh = async () => {
    const [studentRows, attendanceRows, measurementRows] = await Promise.all([studentRepository.list(), attendanceRepository.list(), measurementRepository.listAll()]);
    setStudents(studentRows); setAttendances(attendanceRows);
    setNotifications(notificationRepository.refresh(studentRows, attendanceRows, measurementRows));
  };
  useEffect(() => { refresh().finally(() => setReady(true)); }, []);
  useEffect(() => {
    if (!ready) return;
    const timer = window.setInterval(() => {
      void measurementRepository.listAll().then(rows => setNotifications(notificationRepository.refresh(students, attendances, rows))).catch(error => console.error('No se pudieron actualizar las notificaciones.', error));
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [ready, students, attendances]);

  const queryStudents = (text: string) => students.filter(s => `${s.code} ${s.fullName} ${s.dpi} ${s.phone}`.toLocaleLowerCase('es').includes(text.toLocaleLowerCase('es')));
  const filtered = useMemo(() => queryStudents(query), [students, query]);
  const activeCount = students.filter(s => ['active', 'expiring'].includes(getMembershipInfo(s.expiryDate).status)).length;
  const expiring = students.filter(s => getMembershipInfo(s.expiryDate).status === 'expiring');
  const unreadNotificationCount = notifications.filter(notification => notification.status === 'active' && notification.readAt === null).length;
  const visibleNotifications = notifications.filter(notification => showAllNotifications || (notification.status === 'active' && notification.readAt === null));
  const recentCount = students.filter(s => s.createdAt.slice(0,7) === today().slice(0,7)).length;
  const localHour = Number(clockNow().slice(0, 2));
  const dashboardGreeting = localHour < 12 ? 'Buenos días' : localHour < 19 ? 'Buenas tardes' : 'Buenas noches';
  const openCreate = () => { setSelected(null); setForm({ ...emptyForm, startDate: today(), expiryDate: addMembershipDuration(today(), 'Mensual') }); setModal('create'); };
  const openEdit = (student: Student) => { setSelected(student); const { id, createdAt, ...values } = student; setForm({ ...values, code: student.code }); setMenu(null); setModal('edit'); };
  const openProfile = async (student: Student) => { setProfile(student); const [measurements] = await Promise.all([measurementRepository.listByStudent(student.id)]); setProfileMeasures(measurements); setView('profile'); setMenu(null); };
  const saveStudent = async (event: React.FormEvent) => { event.preventDefault(); if (selected) { const updated = await studentRepository.update(selected.id, form); if (profile?.id === updated.id) setProfile(updated); } else await studentRepository.create(form); await refresh(); setModal(null); };
  const remove = async (student: Student) => { if (window.confirm(`¿Eliminar el registro de ${student.fullName}?`)) { await studentRepository.remove(student.id); await refresh(); if (profile?.id === student.id) { setProfile(null); setView('students'); } } setMenu(null); };
  const exportStudents = async () => {
    const rows = students.map(s => ({ 'Código del alumno':s.code, 'Nombre completo':s.fullName, DPI:s.dpi, 'Fecha de nacimiento':isoDateToExcelSerial(s.birthDate), Teléfono:s.phone, Correo:s.email, 'Tipo de membresía':s.membershipType, 'Fecha de inicio':isoDateToExcelSerial(s.startDate), 'Fecha de vencimiento':isoDateToExcelSerial(s.expiryDate), 'Objetivo de entrenamiento':s.trainingGoal }));
    const measures = await measurementRepository.listAll();
    const studentById = new Map(students.map(student => [student.id, student]));
    const evaluationRows = measures.map(record => {
      const student = studentById.get(record.studentId);
      const row: Record<string,string|number> = { 'Código del alumno':student?.code ?? '', 'Nombre completo':student?.fullName ?? '', 'Fecha de evaluación':isoDateToExcelSerial(record.date) };
      for (const field of measurementFields) row[`${field.label}${field.unit ? ` (${field.unit})` : ''}`] = record[field.key] === undefined ? '' : record[field.key] as number;
      for (const legacy of legacyMeasurementLabels) { const value=record.legacyMeasurements?.[legacy.key]; row[`${legacy.label} (in)`] = value ?? ''; }
      return row;
    });
    const book = XLSX.utils.book_new();
    const studentsSheet=XLSX.utils.json_to_sheet(rows); formatDateColumns(studentsSheet,['Fecha de nacimiento','Fecha de inicio','Fecha de vencimiento']);
    const evaluationSheet=XLSX.utils.json_to_sheet(evaluationRows); formatDateColumns(evaluationSheet,['Fecha de evaluación']);
    XLSX.utils.book_append_sheet(book, studentsSheet, 'Alumnos'); XLSX.utils.book_append_sheet(book, evaluationSheet, 'Evaluaciones'); XLSX.writeFile(book, `alumnos-gimnasio-${today()}.xlsx`);
  };
  const exportAttendance = () => {
    const rows = filteredAttendance.map(a => ({ 'Código del alumno':a.studentCode, 'Nombre completo':a.studentName, Fecha:isoDateToExcelSerial(a.date), 'Hora de entrada':a.checkIn }));
    const sheet=XLSX.utils.json_to_sheet(rows); formatDateColumns(sheet,['Fecha']);
    const book = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(book, sheet, 'Asistencia'); XLSX.writeFile(book, `asistencia-${attendanceDate}.xlsx`);
  };
  const filteredAttendance = useMemo(() => attendances.filter(a => a.date === attendanceDate && (!attendanceStudent || a.studentId === attendanceStudent.id) && `${a.studentCode} ${a.studentName} ${students.find(s => s.id === a.studentId)?.dpi || ''} ${students.find(s => s.id === a.studentId)?.phone || ''}`.toLocaleLowerCase('es').includes(attendanceQuery.toLocaleLowerCase('es'))).sort((a,b)=>b.checkIn.localeCompare(a.checkIn)), [attendances, attendanceDate, attendanceStudent, attendanceQuery, students]);
  const recordCheckIn = async () => {
    if (!attendanceStudent) return;
    if (attendances.some(a => a.studentId === attendanceStudent.id && a.date === today())) { window.alert('Este alumno ya tiene registrada su asistencia de hoy.'); return; }
    await attendanceRepository.checkIn({ studentId: attendanceStudent.id, studentCode: attendanceStudent.code, studentName: attendanceStudent.fullName, date: today(), checkIn: clockNow() });
    await refresh(); setAttendanceStudent(null); setAttendanceQuery('');
  };
  const setNotificationRead = (notification: GymNotification, read: boolean) => setNotifications(notificationRepository.setRead(notification.id, read));
  const openNotificationStudent = async (notification: GymNotification) => {
    setNotificationRead(notification, true);
    const student = students.find(row => row.id === notification.studentId);
    setNotificationPanelOpen(false);
    if (student) await openProfile(student);
  };
  const beginEditMeasurement = (record: BodyMeasurement) => {
    const formValues: Record<string,string> = { date: record.date };
    for (const field of measurementInputFields) { const value=record[field.key]; if(value!==undefined) formValues[field.key]=String(value); }
    setMeasureForm(formValues); setEditingMeasurementId(record.id);
    document.querySelector('.progress-card')?.scrollIntoView({ behavior:'smooth', block:'start' });
  };
  const cancelEditMeasurement = () => { setEditingMeasurementId(null); setMeasureForm({date:today()}); };
  const saveMeasurement = async (event: React.FormEvent) => {
    event.preventDefault(); if (!profile) return;
    const values: Record<string,number> = {};
    for (const field of measurementInputFields) {
      const raw=measureForm[field.key];
      if(raw===undefined || raw.trim()==='') continue;
      const numeric=Number(raw);
      if(!Number.isFinite(numeric)||numeric<0){window.alert(`El valor de ${field.label} debe ser un número válido igual o mayor que cero.`);return;}
      values[field.key as string]=numeric;
    }
    const weight = values.weightKg, height = values.heightIn;
    const bmi = calculateBmi(weight, height);
    const existing=editingMeasurementId?profileMeasures.find(record=>record.id===editingMeasurementId):undefined;
    const recordValues = { ...values, ...(existing?.legacyMeasurements?{legacyMeasurements:existing.legacyMeasurements}:{}), ...(existing?.notes?{notes:existing.notes}:{}), studentId:profile.id, date:measureForm.date || today(), ...(bmi !== undefined ? {bmi} : {}) };
    if(editingMeasurementId) await measurementRepository.update(editingMeasurementId,recordValues);
    else await measurementRepository.create(recordValues);
    setProfileMeasures(await measurementRepository.listByStudent(profile.id)); cancelEditMeasurement(); await refresh();
  };

  const activeNav = view === 'profile' ? 'students' : view;
  return <div className="app-shell">
    <aside className="sidebar"><div className="brand"><img className="brand-logo" src="/brand/infinity%20logo-azul.png" alt="Infinity Gym"/></div><div className="workspace-label">GESTIÓN DEL GIMNASIO</div>
      <nav className="side-nav"><button className={`nav-link ${activeNav==='dashboard'?'active':''}`} onClick={()=>setView('dashboard')}><LayoutDashboard size={18}/>Dashboard</button><button className={`nav-link ${activeNav==='students'?'active':''}`} onClick={()=>setView('students')}><Users size={18}/>Alumnos<span className="nav-count">{students.length}</span></button><button className={`nav-link ${activeNav==='payments'?'active':''}`} onClick={()=>setView('payments')}><Wallet size={18}/>Pagos</button><button className={`nav-link ${activeNav==='expenses'?'active':''}`} onClick={()=>setView('expenses')}><Receipt size={18}/>Egresos</button><button className={`nav-link ${activeNav==='closures'?'active':''}`} onClick={()=>setView('closures')}><ClipboardList size={18}/>Cierres e informes</button><button className={`nav-link ${activeNav==='attendance'?'active':''}`} onClick={()=>setView('attendance')}><ClipboardCheck size={18}/>Asistencia</button><button className={`nav-link ${activeNav==='personnel'?'active':''}`} onClick={()=>setView('personnel')}><UserRound size={18}/>Personal</button></nav>
      <div className="sidebar-bottom"><div className="sidebar-avatar">IG</div><div className="sidebar-user"><b>Infinity Gym</b><span>Plan administrador</span></div><ChevronDown size={16}/></div>
    </aside>
    <main className="main-area"><header className="topbar"><div className="breadcrumb">Gimnasio <span>/</span> <b>{view === 'dashboard' ? 'Dashboard' : view === 'students' ? 'Alumnos' : view === 'attendance' ? 'Asistencia' : view === 'payments' ? 'Pagos' : view === 'personnel' ? 'Personal' : view === 'expenses' ? 'Egresos' : view === 'closures' ? 'Cierres e informes' : 'Perfil del alumno'}</b></div><div className="top-actions"><span className="today-label"><CalendarDays size={15}/>{formatDate(today())}</span><div className="notification-anchor"><button className="icon-button notification" aria-label="Notificaciones" aria-expanded={notificationPanelOpen} onClick={()=>setNotificationPanelOpen(open=>!open)}><Bell size={18}/>{unreadNotificationCount>0&&<span className="notification-count">{unreadNotificationCount>99?'99+':unreadNotificationCount}</span>}</button>{notificationPanelOpen&&<section className="notification-panel" aria-label="Centro de notificaciones"><div className="notification-panel-header"><div><b>Notificaciones</b><span>{unreadNotificationCount?`${unreadNotificationCount} pendientes de revisar`:'Sin pendientes'}</span></div><button className="notification-close" onClick={()=>setNotificationPanelOpen(false)} aria-label="Cerrar notificaciones"><X size={17}/></button></div><div className="notification-tabs"><button className={!showAllNotifications?'selected':''} onClick={()=>setShowAllNotifications(false)}>Pendientes</button><button className={showAllNotifications?'selected':''} onClick={()=>setShowAllNotifications(true)}>Todas</button></div><div className="notification-list">{visibleNotifications.map(notification=><article className={`notification-item ${notification.status==='resolved'?'resolved':''}`} key={notification.id}><div className={`notification-kind ${notification.kind}`}><CircleAlert size={16}/></div><div className="notification-copy"><div className="notification-title-row"><b>{notification.title}</b><span>{notification.status==='resolved'?'Resuelta':notification.readAt?'Leída':'Pendiente'}</span></div><button className="notification-student" onClick={()=>void openNotificationStudent(notification)}>{notification.studentName} · Ver perfil</button><p>{notification.description}</p><small>Fecha relacionada: {formatDate(notification.relatedDate)}</small>{notification.status==='active'&&<button className="notification-read-action" onClick={()=>setNotificationRead(notification,notification.readAt===null)}>{notification.readAt?'Marcar como pendiente':'Marcar como leída'}</button>}</div></article>)}{visibleNotifications.length===0&&<div className="notification-empty"><Bell size={20}/><b>{showAllNotifications?'Aún no hay notificaciones':'No hay avisos pendientes'}</b><span>Los avisos se generan a partir de los registros actuales.</span></div>}</div></section>}</div><div className="top-avatar">IG</div></div></header>
      <div className="content">
        {view === 'personnel' && <PersonnelView/>}
        {view === 'expenses' && <ExpensesView/>}
        {view === 'closures' && <ClosuresView/>}
        {view === 'payments' && <PaymentsView students={students} onStudentsChanged={refresh}/>}
        {view === 'dashboard' && <>
          <section className="welcome-row"><div><div className="eyebrow"><Sparkles size={14}/> TU ESPACIO, EN ORDEN</div><h1>¡{dashboardGreeting}, Infinity Gym<span className="heading-period">!</span></h1><p>Esto es lo que está pasando en tu gimnasio hoy.</p></div><button className="primary-button" onClick={openCreate}><Plus size={18}/> Registrar alumno</button></section>
          <section className="stats-grid"><StatCard icon={<Users size={19}/>} label="Total de alumnos" value={students.length} note="Registros en el gimnasio" tone="green"/><StatCard icon={<Check size={19}/>} label="Membresías activas" value={activeCount} note="Al día con su membresía" tone="blue"/><StatCard icon={<Clock3 size={19}/>} label="Próximas a vencer" value={expiring.length} note="En los próximos 7 días" tone="orange"/><StatCard icon={<Sparkles size={19}/>} label="Nuevos alumnos" value={recentCount} note="Registrados este mes" tone="violet"/></section>
          {expiring.length > 0 && <section className="attention-strip"><div className="attention-icon"><CircleAlert size={18}/></div><div><b>Hay {expiring.length} {expiring.length===1?'membresía próxima a vencer':'membresías próximas a vencer'}</b><span>Un recordatorio a tiempo hace la diferencia.</span></div><button onClick={()=>setView('students')}>Ver alumnos →</button></section>}
          <StudentsTable students={students.slice(0,5)} attendances={attendances} onProfile={openProfile} onEdit={openEdit} onDelete={remove} onAll={()=>setView('students')} menu={menu} setMenu={setMenu}/>
          <div className="dashboard-shortcuts"><button onClick={()=>setView('attendance')}><ClipboardCheck size={17}/> Abrir control de asistencia <span>→</span></button><span>Datos de demostración, guardados en este dispositivo</span></div>
        </>}
        {view === 'students' && <><section className="welcome-row"><div><div className="eyebrow"><Users size={14}/> DIRECTORIO</div><h1>Alumnos<span className="heading-period">.</span></h1><p>Busca perfiles, membresías y progreso físico.</p></div><button className="primary-button" onClick={openCreate}><Plus size={18}/> Registrar alumno</button></section>
          <section className="table-card"><div className="table-heading"><div><h2>Todos los alumnos</h2><p>Selecciona el código o nombre para abrir el perfil individual.</p></div><div className="table-actions"><label className="search-box"><Search size={17}/><input aria-label="Buscar alumno" placeholder="Código, nombre, DPI o teléfono..." value={query} onChange={e=>setQuery(e.target.value)}/>{query&&<button onClick={()=>setQuery('')} aria-label="Limpiar"><X size={15}/></button>}</label><button className="export-button" onClick={exportStudents}><ArrowDownToLine size={16}/><span>Exportar</span></button></div></div><div className="table-meta"><span><b>{filtered.length}</b> de {students.length} alumnos</span><span className="table-hint"><SlidersHorizontal size={13}/> Membresía calculada automáticamente</span></div><div className="table-scroll"><StudentRows students={filtered} attendances={attendances} onProfile={openProfile} onEdit={openEdit} onDelete={remove} menu={menu} setMenu={setMenu}/></div><footer className="table-footer"><span>Mostrando <b>{filtered.length}</b> de <b>{students.length}</b></span><span>Almacenamiento local <span className="local-dot"/></span></footer></section></>}
        {view === 'attendance' && <><section className="welcome-row"><div><div className="eyebrow"><ClipboardCheck size={14}/> CONTROL DIARIO</div><h1>Asistencia<span className="heading-period">.</span></h1><p>Registra entradas y consulta el historial de visitas.</p></div><button className="export-button attendance-export" onClick={exportAttendance}><ArrowDownToLine size={16}/> EXPORTAR ASISTENCIA A EXCEL</button></section>
          <section className="attendance-checkin"><div className="checkin-copy"><div className="checkin-icon"><CalendarCheck size={20}/></div><div><b>Registrar llegada</b><span>Selecciona al alumno; guardaremos fecha y hora actuales.</span></div></div><div className="checkin-controls"><div className="student-picker"><label className="search-box"><Search size={16}/><input placeholder="Código, nombre, DPI o teléfono..." value={attendanceQuery} onChange={e=>{setAttendanceQuery(e.target.value);setAttendanceStudent(null);}} onFocus={()=>setAttendanceStudent(null)}/>{attendanceQuery&&<button onClick={()=>{setAttendanceQuery('');setAttendanceStudent(null);}} aria-label="Limpiar"><X size={15}/></button>}</label>{attendanceQuery && !attendanceStudent && <div className="student-suggestions">{queryStudents(attendanceQuery).slice(0,5).map(s=><button key={s.id} onClick={()=>{setAttendanceStudent(s);setAttendanceQuery(`${s.code} · ${s.fullName}`);}}><b>{s.code}</b><span>{s.fullName} · {s.phone}</span></button>)}{queryStudents(attendanceQuery).length===0&&<span className="suggestion-empty">No hay alumnos coincidentes.</span>}</div>}</div><button className="primary-button" disabled={!attendanceStudent} onClick={recordCheckIn}><Check size={16}/> Registrar asistencia</button></div></section>
          <section className="stats-grid attendance-stats"><StatCard icon={<CalendarCheck size={18}/>} label="Asistencias del día" value={attendances.filter(a=>a.date===today()).length} note={formatDate(today())} tone="green"/><StatCard icon={<Users size={18}/>} label="Alumnos con asistencia" value={new Set(attendances.filter(a=>a.date===today()).map(a=>a.studentId)).size} note="Hoy" tone="blue"/><StatCard icon={<TrendingUp size={18}/>} label="Registros históricos" value={attendances.length} note="Todas las fechas" tone="violet"/><StatCard icon={<Clock3 size={18}/>} label="Alumnos inscritos" value={students.length} note="Disponibles para registrar" tone="orange"/></section>
          <section className="table-card"><div className="table-heading"><div><h2>Registro de asistencias</h2><p>Filtra por fecha o encuentra un alumno por código, nombre, DPI o teléfono.</p></div><div className="attendance-filters"><label className="search-box"><Search size={16}/><input placeholder="Buscar alumno..." value={attendanceQuery} onChange={e=>{setAttendanceQuery(e.target.value);setAttendanceStudent(null);}}/></label><label className="date-filter"><CalendarDays size={15}/><DateInput value={attendanceDate} onChange={setAttendanceDate} ariaLabel="Filtrar asistencias por fecha"/></label></div></div><div className="table-meta"><span><b>{filteredAttendance.length}</b> asistencias para {formatDate(attendanceDate)}</span>{attendanceStudent&&<button className="clear-filter" onClick={()=>{setAttendanceStudent(null);setAttendanceQuery('');}}>Quitar filtro de alumno <X size={13}/></button>}</div><div className="table-scroll"><table><thead><tr><th>CÓDIGO</th><th>ALUMNO</th><th>FECHA</th><th>HORA DE ENTRADA</th><th>VISITAS TOTALES</th></tr></thead><tbody>{filteredAttendance.map(a=><tr key={a.id}><td><button className="code-link" onClick={()=>{const student=students.find(s=>s.id===a.studentId);if(student)openProfile(student);}}>{a.studentCode}</button></td><td><button className="student-name-link" onClick={()=>{const student=students.find(s=>s.id===a.studentId);if(student)openProfile(student);}}>{a.studentName}</button></td><td>{formatDate(a.date)}</td><td><span className="time-pill"><Clock3 size={14}/>{a.checkIn}</span></td><td><span className="visit-count">{attendances.filter(row=>row.studentId===a.studentId).length}</span></td></tr>)}{ready&&filteredAttendance.length===0&&<tr><td colSpan={5}><EmptyState title="No hay asistencias para esta búsqueda" detail="Cambia la fecha o registra una llegada."/></td></tr>}</tbody></table></div><footer className="table-footer"><span>Mostrando <b>{filteredAttendance.length}</b> registros</span><span>Historial guardado en este dispositivo <span className="local-dot"/></span></footer></section>
        </>}
        {view === 'profile' && profile && <ProfileView student={profile} attendances={attendances.filter(a=>a.studentId===profile.id).sort((a,b)=>b.date.localeCompare(a.date)||b.checkIn.localeCompare(a.checkIn))} measurements={profileMeasures} measureForm={measureForm} editingMeasurementId={editingMeasurementId} setMeasureForm={setMeasureForm} onSaveMeasurement={saveMeasurement} onEditMeasurement={beginEditMeasurement} onCancelMeasurementEdit={cancelEditMeasurement} onDownloadPdf={()=>{void import('./utils/exportBodyHistoryPdf').then(({downloadBodyHistoryPdf})=>downloadBodyHistoryPdf(profile,profileMeasures)).catch(error=>{console.error('Error al generar el PDF del historial corporal',error);window.alert('No se pudo generar el PDF. Intenta nuevamente.');});}} onBack={()=>setView('students')} onEdit={()=>openEdit(profile)}/>}
        <footer className="page-footer"><span>© 2026 Infinity Gym</span><span>Hecho para moverse <span className="footer-heart">♥</span></span></footer>
      </div>
    </main>
    {modal&&<StudentModal mode={modal} form={form} setForm={setForm} onClose={()=>setModal(null)} onSubmit={saveStudent}/>}
  </div>;
}

function StudentsTable({students,attendances,onProfile,onEdit,onDelete,onAll,menu,setMenu}:{students:Student[];attendances:AttendanceRecord[];onProfile:(s:Student)=>void;onEdit:(s:Student)=>void;onDelete:(s:Student)=>void;onAll:()=>void;menu:string|null;setMenu:(s:string|null)=>void}) { return <section className="table-card"><div className="table-heading"><div><h2>Alumnos</h2><p>Consulta los perfiles y el estado de sus membresías.</p></div><button className="export-button" onClick={onAll}>Ver directorio completo <ChevronLeft className="rotate-right" size={14}/></button></div><div className="table-meta"><span><b>{students.length}</b> alumnos recientes</span><span className="table-hint"><SlidersHorizontal size={13}/> Estado calculado automáticamente</span></div><div className="table-scroll"><StudentRows students={students} attendances={attendances} onProfile={onProfile} onEdit={onEdit} onDelete={onDelete} menu={menu} setMenu={setMenu}/></div></section>; }

function StudentRows({students,attendances,onProfile,onEdit,onDelete,menu,setMenu}:{students:Student[];attendances:AttendanceRecord[];onProfile:(s:Student)=>void;onEdit:(s:Student)=>void;onDelete:(s:Student)=>void;menu:string|null;setMenu:(s:string|null)=>void}) { return <table><thead><tr><th>CÓDIGO / ALUMNO</th><th>TIPO DE MEMBRESÍA</th><th>INICIO</th><th>VENCIMIENTO</th><th>VISITAS</th><th>ESTADO</th><th></th></tr></thead><tbody>{students.map(s=>{const info=getMembershipInfo(s.expiryDate);return <tr key={s.id}><td><div className="student-cell"><div className={`student-avatar avatar-${s.id.charCodeAt(s.id.length-1)%5}`}>{initials(s.fullName)}</div><div><button className="code-link" onClick={()=>onProfile(s)}>{s.code}</button><button className="student-name-link" onClick={()=>onProfile(s)}>{s.fullName}</button><span>{s.phone}</span></div></div></td><td><span className="membership-name"><Dumbbell size={14}/>{s.membershipType}</span></td><td>{formatDate(s.startDate)}</td><td><div className="expiry-cell"><span>{formatDate(s.expiryDate)}</span><small>{dayMessage(info.daysRemaining)}</small></div></td><td><span className="visit-count">{attendances.filter(a=>a.studentId===s.id).length}</span></td><td><StatusBadge status={info.status}/></td><td className="row-menu-cell"><button className="icon-button row-menu" aria-label={`Opciones de ${s.fullName}`} onClick={()=>setMenu(menu===s.id?null:s.id)}><Ellipsis size={19}/></button>{menu===s.id&&<div className="dropdown"><button onClick={()=>onProfile(s)}>Ver perfil</button><button onClick={()=>onEdit(s)}>Editar alumno</button><button className="danger" onClick={()=>onDelete(s)}>Eliminar alumno</button></div>}</td></tr>})}{students.length===0&&<tr><td colSpan={7}><EmptyState title="No encontramos alumnos" detail="Prueba con otro código, nombre, DPI o teléfono."/></td></tr>}</tbody></table>; }

function ProfileView({student,attendances,measurements,measureForm,editingMeasurementId,setMeasureForm,onSaveMeasurement,onEditMeasurement,onCancelMeasurementEdit,onDownloadPdf,onBack,onEdit}:{student:Student;attendances:AttendanceRecord[];measurements:BodyMeasurement[];measureForm:Record<string,string>;editingMeasurementId:string|null;setMeasureForm:React.Dispatch<React.SetStateAction<Record<string,string>>>;onSaveMeasurement:(e:React.FormEvent)=>void;onEditMeasurement:(measurement:BodyMeasurement)=>void;onCancelMeasurementEdit:()=>void;onDownloadPdf:()=>void;onBack:()=>void;onEdit:()=>void}) {
  const membership=getMembershipInfo(student.expiryDate);
  const chronological=[...measurements].sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
  const latest=chronological[chronological.length-1];
  const weight=measureForm.weightKg===''||measureForm.weightKg===undefined?undefined:Number(measureForm.weightKg);
  const height=measureForm.heightIn===''||measureForm.heightIn===undefined?undefined:Number(measureForm.heightIn);
  const bmi=calculateBmi(weight,height);
  return <><section className="profile-back-row"><button className="back-button" onClick={onBack}><ArrowLeft size={16}/> Volver a alumnos</button><button className="export-button" onClick={onEdit}>Editar perfil</button></section>
    <section className="profile-hero"><div className="profile-avatar">{initials(student.fullName)}</div><div className="profile-identity"><div className="profile-code">{student.code}</div><h1>{student.fullName}</h1><span>{student.trainingGoal||'Objetivo de entrenamiento no especificado'}</span></div><StatusBadge status={membership.status}/></section>
    <div className="profile-grid"><section className="profile-card"><div className="section-title"><UserRound size={17}/><h2>Datos personales</h2></div><Detail label="DPI" value={student.dpi}/><Detail label="Fecha de nacimiento" value={formatDate(student.birthDate)}/><Detail label="Teléfono" value={student.phone}/><Detail label="Correo electrónico" value={student.email||'—'}/><Detail label="Contacto de emergencia" value={student.emergencyContact||'—'}/><Detail label="Teléfono de emergencia" value={student.emergencyPhone||'—'}/><Detail label="Observaciones" value={student.notes||'—'}/></section>
      <section className="profile-card"><div className="section-title"><Dumbbell size={17}/><h2>Membresía</h2></div><div className="membership-summary"><div><span>Tipo de plan</span><b>{student.membershipType}</b></div><div><span>Días restantes</span><b>{membership.daysRemaining===null?'Fecha inválida':membership.daysRemaining<0?`Venció hace ${Math.abs(membership.daysRemaining)} días`:membership.daysRemaining}</b></div></div><Detail label="Fecha de inicio" value={formatDate(student.startDate)}/><Detail label="Fecha de vencimiento" value={formatDate(student.expiryDate)}/><div className="profile-status"><span>Estado actual</span><StatusBadge status={membership.status}/></div></section>
    </div>
    <section className="table-card profile-history"><div className="table-heading"><div><h2><CalendarCheck size={16}/> Historial de asistencia</h2><p>{attendances.length} visitas registradas</p></div></div><div className="table-scroll"><table><thead><tr><th>FECHA</th><th>HORA DE ENTRADA</th><th>CÓDIGO</th></tr></thead><tbody>{attendances.slice(0,8).map(a=><tr key={a.id}><td>{formatDate(a.date)}</td><td><span className="time-pill"><Clock3 size={14}/>{a.checkIn}</span></td><td>{student.code}</td></tr>)}{attendances.length===0&&<tr><td colSpan={3}><EmptyState title="Sin asistencias registradas" detail="Las visitas registradas aparecerán aquí."/></td></tr>}</tbody></table></div></section>
    <PaymentHistory student={student}/>
    <section className="profile-card progress-card"><div className="section-title"><Ruler size={17}/><div><h2>Medidas corporales</h2><p>Registra y edita evaluaciones; cada fecha conserva su propio historial.</p></div></div>
      {latest&&<div className="latest-measure"><div><span>Evaluación más reciente</span><b>{formatDate(latest.date)}</b></div><div><span>Peso</span><b>{latest.weightKg??'—'} kg</b></div><div><span>Estatura</span><b>{latest.heightIn===undefined?'—':`${formatMeasurementNumber(latest.heightIn,'in')} in`}</b></div><div><span>IMC</span><b>{latest.bmi??'—'}</b></div><div><span>% grasa</span><b>{latest.fatPercent??'—'}%</b></div></div>}
      <form className="measure-form" onSubmit={onSaveMeasurement}><div className="measure-form-heading"><b>{editingMeasurementId?'Editar evaluación física':'Nueva evaluación física'}</b><span>Completa las medidas disponibles. El IMC se calcula con peso y estatura.</span></div><label className="field measure-date"><span>Fecha de evaluación</span><DateInput required value={measureForm.date||''} onChange={date=>setMeasureForm(prev=>({...prev,date}))} ariaLabel="Fecha de evaluación"/></label><div className="measure-grid">{measurementInputFields.map(field=><label className="field" key={String(field.key)}><span>{field.label} {field.unit&&<small>({field.unit})</small>}</span><input type="number" min="0" step="any" value={measureForm[String(field.key)]?formatMeasurementNumber(Number(measureForm[String(field.key)]),field.unit):''} onChange={e=>setMeasureForm(prev=>({...prev,[String(field.key)]:e.target.value}))} placeholder="—"/></label>)}<div className="bmi-preview"><span>IMC calculado automáticamente</span><b>{bmi??'—'}</b><small>kg/m²</small></div></div><div className="measurement-form-actions"><button className="primary-button" type="submit">{editingMeasurementId?'Guardar cambios':'Guardar evaluación'}</button>{editingMeasurementId&&<button className="cancel-button" type="button" onClick={onCancelMeasurementEdit}>Cancelar edición</button>}</div></form>
      <div className="history-heading"><h3>Historial de progreso</h3><span>{chronological.length} evaluaciones · de la más antigua a la más reciente</span></div><div className="table-scroll"><table className="measure-history-table"><thead><tr><th>FECHA</th>{measurementFields.map(field=><th key={String(field.key)}>{field.label.toLocaleUpperCase('es')}{field.unit?` (${field.unit})`:''}</th>)}{legacyMeasurementLabels.map(field=><th key={field.key}>{field.label.toLocaleUpperCase('es')} (IN)</th>)}<th>ACCIONES</th></tr></thead><tbody>{chronological.map(record=><tr key={record.id}><td>{formatDate(record.date)}</td>{measurementFields.map(field=><td key={String(field.key)}>{record[field.key]===undefined?'—':formatMeasurementNumber(record[field.key] as number,field.unit)}</td>)}{legacyMeasurementLabels.map(field=><td key={field.key}>{record.legacyMeasurements?.[field.key]===undefined?'—':formatMeasurementNumber(record.legacyMeasurements[field.key],'in')}</td>)}<td><button className="text-action" onClick={()=>onEditMeasurement(record)}>Editar</button></td></tr>)}{chronological.length===0&&<tr><td colSpan={measurementFields.length+legacyMeasurementLabels.length+2}><EmptyState title="Aún no hay evaluaciones" detail="Registra la primera evaluación física arriba."/></td></tr>}</tbody></table></div><div className="pdf-export-row"><div><b>Reporte completo del alumno</b><span>Resumen actual y todas las evaluaciones corporales en orden cronológico.</span></div><button className="pdf-download-button" onClick={onDownloadPdf}><ArrowDownToLine size={17}/> DESCARGAR HISTORIAL CORPORAL EN PDF</button></div>
    </section>
  </>;
}
function StudentModal({mode,form,setForm,onClose,onSubmit}:{mode:'create'|'edit';form:StudentInput;setForm:React.Dispatch<React.SetStateAction<StudentInput>>;onClose:()=>void;onSubmit:(e:React.FormEvent)=>void}) {
  const setMembership = (membershipType:string) => setForm(prev=>({...prev,membershipType,...(membershipType==='Personalizada'?{}:{expiryDate:addMembershipDuration(prev.startDate,membershipType)})}));
  const setStart = (startDate:string) => setForm(prev=>({...prev,startDate,...(prev.membershipType==='Personalizada'?{}:{expiryDate:addMembershipDuration(startDate,prev.membershipType)})}));
  const calculated = form.membershipType!=='Personalizada';
  return <div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}><section className="modal student-modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><div className="modal-header"><div><span className="modal-eyebrow">PERFIL DEL ALUMNO</span><h2 id="modal-title">{mode==='create'?'Registrar alumno':'Editar alumno'}</h2></div><button className="icon-button" onClick={onClose} aria-label="Cerrar"><X size={19}/></button></div><form onSubmit={onSubmit}><div className="form-grid"><div className="field full"><label>Nombre completo <i>*</i></label><input required autoFocus value={form.fullName} onChange={e=>setForm({...form,fullName:e.target.value})} placeholder="Ej. Andrea López"/></div><div className="field"><label>Código personal</label><input readOnly value={mode==='edit'?form.code:'Se asignará al guardar'} className="readonly-field"/></div><div className="field"><label>DPI <i>*</i></label><input required value={form.dpi} onChange={e=>setForm({...form,dpi:e.target.value})} placeholder="0000 00000 0000"/></div><div className="field"><label>Fecha de nacimiento</label><DateInput value={form.birthDate} onChange={birthDate=>setForm({...form,birthDate})} ariaLabel="Fecha de nacimiento"/></div><div className="field"><label>Teléfono <i>*</i></label><input required type="tel" value={form.phone} onChange={e=>setForm({...form,phone:e.target.value})} placeholder="5555-5555"/></div><div className="field"><label>Correo electrónico</label><input type="email" value={form.email} onChange={e=>setForm({...form,email:e.target.value})} placeholder="alumno@correo.com"/></div><div className="form-section full"><Dumbbell size={16}/> DATOS DE MEMBRESÍA</div><div className="field"><label>Tipo de membresía <i>*</i></label><select required value={form.membershipType} onChange={e=>setMembership(e.target.value)}><option>Mensual</option><option>Trimestral</option><option>Semestral</option><option>Anual</option><option>Personalizada</option></select></div><div className="field"><label>Fecha de inicio <i>*</i></label><DateInput required value={form.startDate} onChange={setStart} ariaLabel="Fecha de inicio"/></div><div className="field"><label>Fecha de vencimiento {calculated&&<span className="calculated-tag">Calculada</span>} <i>*</i></label><DateInput required min={form.startDate||undefined} readOnly={calculated} value={form.expiryDate} onChange={expiryDate=>setForm({...form,expiryDate})} ariaLabel="Fecha de vencimiento"/>{calculated&&<small className="field-hint">Se actualiza al cambiar el plan o la fecha de inicio.</small>}</div><div className="field"><label>Objetivo de entrenamiento</label><input value={form.trainingGoal} onChange={e=>setForm({...form,trainingGoal:e.target.value})} placeholder="Ej. Mejorar resistencia"/></div><div className="form-section full"><Bell size={15}/> CONTACTO Y NOTAS</div><div className="field"><label>Contacto de emergencia</label><input value={form.emergencyContact} onChange={e=>setForm({...form,emergencyContact:e.target.value})} placeholder="Nombre del contacto"/></div><div className="field"><label>Teléfono de emergencia</label><input type="tel" value={form.emergencyPhone} onChange={e=>setForm({...form,emergencyPhone:e.target.value})} placeholder="5555-5555"/></div><div className="field full"><label>Observaciones</label><textarea rows={2} value={form.notes} onChange={e=>setForm({...form,notes:e.target.value})} placeholder="Información adicional sobre el alumno..."/></div></div><div className="modal-actions"><span><i>*</i> Campos obligatorios</span><div><button type="button" className="cancel-button" onClick={onClose}>Cancelar</button><button className="primary-button" type="submit">{mode==='create'?'Registrar alumno':'Guardar cambios'}</button></div></div></form></section></div>;
}

function initials(name:string){return name.split(' ').slice(0,2).map(part=>part[0]).join('').toUpperCase();}
function formatDateColumns(sheet:XLSX.WorkSheet,headers:string[]){
  const range=XLSX.utils.decode_range(sheet['!ref']||'A1');
  for(let column=range.s.c;column<=range.e.c;column++){
    const header=sheet[XLSX.utils.encode_cell({r:range.s.r,c:column})];
    if(!header||!headers.includes(String(header.v)))continue;
    for(let row=range.s.r+1;row<=range.e.r;row++){
      const cell=sheet[XLSX.utils.encode_cell({r:row,c:column})];
      if(cell&&typeof cell.v==='number')cell.z='dd/mm/yyyy';
    }
  }
}
function statusText(status:string){return status==='active'?'Activa':status==='expiring'?'Próxima a vencer':status==='expired'?'Vencida':'Fecha inválida';}
function dayMessage(days:number|null){if(days===null)return'Fecha inválida';if(days<0)return`Venció hace ${Math.abs(days)} ${Math.abs(days)===1?'día':'días'}`;if(days===0)return'Vence hoy';return`${days} ${days===1?'día':'días'} restantes`;}
function StatCard({icon,label,value,note,tone}:{icon:React.ReactNode;label:string;value:number;note:string;tone:string}){return <article className="stat-card"><div className="stat-top"><div className={`stat-icon ${tone}`}>{icon}</div><span className="stat-period">Hoy <ChevronDown size={12}/></span></div><div className="stat-value">{value}</div><div className="stat-label">{label}</div><div className="stat-note">{note}</div><div className={`stat-accent ${tone}`}/></article>;}
function StatusBadge({status}:{status:'active'|'expiring'|'expired'|'invalid'}){return <span className={`status-badge ${status}`}><i/>{statusText(status)}</span>;}
function EmptyState({title,detail}:{title:string;detail:string}){return <div className="empty-state"><div className="empty-icon"><Users size={22}/></div><b>{title}</b><span>{detail}</span></div>;}
function Detail({label,value}:{label:string;value:string}){return <div className="detail-row"><span>{label}</span><b>{value}</b></div>;}

createRoot(document.getElementById('root')!).render(<React.StrictMode><App/></React.StrictMode>);
