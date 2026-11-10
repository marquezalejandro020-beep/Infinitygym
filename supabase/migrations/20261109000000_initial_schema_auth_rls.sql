-- Initial single-gym schema. Structure only: no application data is imported,
-- seeded, deleted, or rewritten by this migration.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '', active boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.role_assignments (
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  role text not null check (role in ('owner','admin','reception')),
  assigned_by uuid references public.profiles(user_id), assigned_at timestamptz not null default now(),
  primary key (user_id, role)
);
create unique index one_gym_owner on public.role_assignments(role) where role = 'owner';
create table public.permission_catalog (permission_key text primary key, description text not null);
create table public.user_permission_grants (
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  permission_key text not null references public.permission_catalog(permission_key),
  granted_by uuid not null references public.profiles(user_id), granted_at timestamptz not null default now(),
  primary key (user_id, permission_key)
);
insert into public.permission_catalog(permission_key, description) values
 ('dashboard.read','Consultar el panel principal'),('users.manage','Administrar cuentas y permisos'),
 ('students.read','Consultar alumnos'),('students.create','Registrar alumnos'),('students.edit','Editar alumnos'),('students.delete','Eliminar alumnos'),
 ('students.private.read','Consultar DPI y contactos privados'),('students.private.edit','Editar DPI y contactos privados'),
 ('memberships.read','Consultar membresías'),('memberships.edit','Gestionar membresías'),
 ('payments.read','Consultar pagos'),('payments.create','Registrar pagos completos'),('payments.export','Exportar pagos'),
 ('attendance.read','Consultar asistencia'),('attendance.create','Registrar asistencia'),
 ('measurements.read','Consultar evaluaciones corporales'),('measurements.create','Registrar evaluaciones'),('measurements.edit','Editar evaluaciones'),
 ('employees.read','Consultar personal'),('employees.create','Registrar personal'),('employees.edit','Editar personal'),
 ('employees.private.read','Consultar datos sensibles del personal'),('employees.private.edit','Editar datos sensibles del personal'),
 ('payroll.read','Consultar nómina'),('payroll.manage','Gestionar nómina'),
 ('expenses.read','Consultar egresos'),('expenses.create','Registrar egresos'),('expenses.edit','Editar egresos'),('expenses.delete','Eliminar egresos manuales'),('expenses.export','Exportar egresos'),
 ('expense_categories.manage','Administrar categorías'),('expense_recurrence.manage','Administrar recurrencias'),
 ('notifications.read','Consultar notificaciones'),('notifications.manage','Administrar notificaciones')
on conflict (permission_key) do nothing;

create or replace function private.handle_new_auth_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles(user_id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''))
  on conflict (user_id) do nothing;
  return new;
end;
$$;
revoke all on function private.handle_new_auth_user() from public, anon, authenticated;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_auth_user();

create or replace function private.has_permission(p_permission text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(exists (
    select 1 from public.profiles p
    join public.role_assignments r on r.user_id = p.user_id
    where p.user_id = (select auth.uid()) and p.active
      and (r.role = 'owner' or exists (
        select 1 from public.user_permission_grants g
        where g.user_id = p.user_id and g.permission_key = p_permission
      ))
  ), false);
$$;
revoke all on function private.has_permission(text) from public, anon;
grant execute on function private.has_permission(text) to authenticated;

create or replace function private.is_owner()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    join public.role_assignments r on r.user_id = p.user_id
    where p.user_id = (select auth.uid()) and p.active and r.role = 'owner'
  );
$$;
revoke all on function private.is_owner() from public, anon;
grant execute on function private.is_owner() to authenticated;

-- Trusted operator only: invite/confirm the exact owner in Auth first, then call
-- this once from SQL Editor. There is no public signup or client-side owner grant.
create or replace function private.bootstrap_first_owner(p_user_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.role_assignments where role = 'owner') then
    raise exception 'The initial owner is already configured';
  end if;
  if not exists (select 1 from auth.users where id = p_user_id and email_confirmed_at is not null) then
    raise exception 'The invited, email-confirmed Auth user was not found';
  end if;
  insert into public.profiles(user_id, full_name)
    select id, coalesce(raw_user_meta_data ->> 'full_name','') from auth.users where id = p_user_id
    on conflict (user_id) do nothing;
  insert into public.role_assignments(user_id, role) values (p_user_id, 'owner');
end;
$$;
revoke all on function private.bootstrap_first_owner(uuid) from public, anon, authenticated, service_role;

create table public.students (
  id uuid primary key default gen_random_uuid(), code text not null unique, full_name text not null,
  birth_date date, phone text not null default '', email text not null default '',
  training_goal text not null default '', notes text not null default '',
  created_at timestamptz not null default now(), created_by uuid references public.profiles(user_id),
  updated_at timestamptz not null default now(), updated_by uuid references public.profiles(user_id),
  version integer not null default 1 check (version > 0)
);
create table public.student_private_data (
  student_id uuid primary key references public.students(id) on delete restrict,
  dpi text unique, emergency_contact text not null default '', emergency_phone text not null default '',
  updated_at timestamptz not null default now(), updated_by uuid references public.profiles(user_id),
  version integer not null default 1 check (version > 0)
);
create table public.memberships (
  id uuid primary key default gen_random_uuid(), student_id uuid not null references public.students(id) on delete restrict,
  membership_type text not null, start_date date not null, expiry_date date not null,
  created_at timestamptz not null default now(), created_by uuid references public.profiles(user_id),
  updated_at timestamptz not null default now(), updated_by uuid references public.profiles(user_id),
  version integer not null default 1 check (version > 0), check (expiry_date >= start_date)
);
create index memberships_student_dates on public.memberships(student_id, start_date, expiry_date);
create table public.payments (
  id uuid primary key default gen_random_uuid(), receipt_number text not null unique,
  student_id uuid not null references public.students(id) on delete restrict,
  student_name_snapshot text not null, student_code_snapshot text not null, paid_at timestamptz not null,
  concept text not null, description text not null default '', period_start date, period_end date,
  total_amount numeric(12,2) not null check (total_amount > 0),
  amount_received numeric(12,2) not null check (amount_received > 0), method text not null,
  idempotency_key text not null unique, created_by uuid references public.profiles(user_id),
  created_at timestamptz not null default now(), check (total_amount = amount_received)
);
create table public.membership_events (
  id uuid primary key default gen_random_uuid(), student_id uuid not null references public.students(id) on delete restrict,
  payment_id uuid not null unique references public.payments(id) on delete restrict,
  previous_membership_id uuid references public.memberships(id) on delete restrict,
  new_membership_id uuid not null unique references public.memberships(id) on delete restrict,
  previous_start_date date, previous_expiry_date date, new_start_date date not null, new_expiry_date date not null,
  created_at timestamptz not null default now(), created_by uuid references public.profiles(user_id)
);
create table public.attendance_records (
  id uuid primary key default gen_random_uuid(), student_id uuid not null references public.students(id) on delete restrict,
  attended_at timestamptz not null, request_key text unique, created_by uuid references public.profiles(user_id),
  created_at timestamptz not null default now()
);
create index attendance_student_date on public.attendance_records(student_id, attended_at desc);
create table public.body_measurements (
  id uuid primary key default gen_random_uuid(), student_id uuid not null references public.students(id) on delete restrict,
  evaluated_on date not null, metrics jsonb not null default '{}'::jsonb check (jsonb_typeof(metrics) = 'object'),
  notes text not null default '', created_by uuid references public.profiles(user_id),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(user_id), version integer not null default 1 check (version > 0)
);

create table public.employees (
  id uuid primary key default gen_random_uuid(), code text not null unique, full_name text not null,
  phone text not null default '', email text not null default '', department text not null default '',
  position text not null default '', hire_date date,
  employment_status text not null default 'active' check (employment_status in ('active','inactive')),
  created_at timestamptz not null default now(), created_by uuid references public.profiles(user_id),
  updated_at timestamptz not null default now(), updated_by uuid references public.profiles(user_id),
  version integer not null default 1 check (version > 0)
);
create table public.employee_private_data (
  employee_id uuid primary key references public.employees(id) on delete restrict,
  dpi text unique, birth_date date, address text not null default '',
  emergency_data jsonb not null default '{}'::jsonb check (jsonb_typeof(emergency_data) = 'object'),
  updated_at timestamptz not null default now(), updated_by uuid references public.profiles(user_id),
  version integer not null default 1 check (version > 0)
);
create table public.employee_compensation (
  employee_id uuid primary key references public.employees(id) on delete restrict,
  monthly_salary numeric(12,2) not null default 0 check (monthly_salary >= 0),
  recurring_bonus numeric(12,2) not null default 0 check (recurring_bonus >= 0),
  contract_type text not null default '', updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(user_id), version integer not null default 1 check (version > 0)
);
create table public.payroll_records (
  id uuid primary key default gen_random_uuid(), employee_id uuid not null references public.employees(id) on delete restrict,
  period date not null, employee_name_snapshot text not null, employee_code_snapshot text not null,
  position_snapshot text not null, base_salary numeric(12,2) not null check (base_salary >= 0),
  bonuses jsonb not null default '[]'::jsonb check (jsonb_typeof(bonuses) = 'array'),
  deductions jsonb not null default '[]'::jsonb check (jsonb_typeof(deductions) = 'array'),
  net_amount numeric(12,2) not null check (net_amount >= 0),
  status text not null default 'pending' check (status in ('pending','paid')),
  receipt_number text unique, paid_at timestamptz, payment_method text,
  created_by uuid references public.profiles(user_id), created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(), updated_by uuid references public.profiles(user_id),
  version integer not null default 1 check (version > 0), unique(employee_id, period),
  check ((status = 'pending' and paid_at is null and receipt_number is null)
      or (status = 'paid' and paid_at is not null and receipt_number is not null))
);
create or replace function private.prevent_paid_payroll_mutation()
returns trigger language plpgsql set search_path = '' as $$
begin
  if old.status = 'paid' then raise exception 'Paid payroll records are immutable; append a correction instead'; end if;
  if tg_op = 'DELETE' then raise exception 'Payroll records cannot be deleted'; end if;
  return new;
end;
$$;
revoke all on function private.prevent_paid_payroll_mutation() from public, anon, authenticated;
create trigger payroll_records_immutable before update or delete on public.payroll_records
  for each row execute function private.prevent_paid_payroll_mutation();
create table public.payroll_adjustments (
  id uuid primary key default gen_random_uuid(), original_payroll_id uuid not null references public.payroll_records(id) on delete restrict,
  reason text not null check (length(trim(reason)) > 0), original_amount numeric(12,2) not null,
  corrected_amount numeric(12,2) not null,
  difference_amount numeric(12,2) generated always as (corrected_amount - original_amount) stored,
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  created_by uuid not null references public.profiles(user_id), created_at timestamptz not null default now()
);
create table public.payroll_adjustment_settlements (
  id uuid primary key default gen_random_uuid(), adjustment_id uuid not null references public.payroll_adjustments(id) on delete restrict,
  direction text not null check (direction in ('outflow','recovery','future_payroll_offset')),
  amount numeric(12,2) not null check (amount > 0), status text not null default 'pending' check (status in ('pending','settled')),
  effective_at timestamptz, method text, reference text,
  linked_payroll_id uuid references public.payroll_records(id) on delete restrict,
  created_by uuid references public.profiles(user_id), created_at timestamptz not null default now(),
  check ((status = 'pending' and effective_at is null) or (status = 'settled' and effective_at is not null)),
  check ((direction = 'future_payroll_offset' and linked_payroll_id is not null) or direction <> 'future_payroll_offset')
);

create table public.expense_categories (
  id uuid primary key default gen_random_uuid(), name text not null, active boolean not null default true,
  created_by uuid references public.profiles(user_id), created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(), version integer not null default 1 check (version > 0)
);
create unique index expense_categories_name_ci on public.expense_categories(lower(name));
create table public.expense_recurrence_templates (
  id uuid primary key default gen_random_uuid(), category_id uuid references public.expense_categories(id) on delete restrict,
  description text not null, amount numeric(12,2) not null check (amount > 0), beneficiary text not null default '',
  payment_method text, reference text, observations text not null default '', next_due_date date not null,
  enabled boolean not null default false, created_by uuid references public.profiles(user_id),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  version integer not null default 1 check (version > 0)
);
create table public.expenses (
  id uuid primary key default gen_random_uuid(), category_id uuid references public.expense_categories(id) on delete restrict,
  description text not null, amount numeric(12,2) not null check (amount > 0), beneficiary text not null default '',
  due_date date not null, paid_at timestamptz,
  status text not null default 'pending' check (status in ('pending','paid')),
  payment_method text, reference text, observations text not null default '',
  recurrence_template_id uuid references public.expense_recurrence_templates(id) on delete restrict, recurrence_period date,
  source_type text not null default 'manual' check (source_type in ('manual','payroll','payroll_adjustment')),
  source_id uuid, created_by uuid references public.profiles(user_id), created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(), updated_by uuid references public.profiles(user_id),
  version integer not null default 1 check (version > 0),
  check ((status = 'pending' and paid_at is null) or (status = 'paid' and paid_at is not null)),
  check ((source_type = 'manual' and source_id is null) or (source_type <> 'manual' and source_id is not null)),
  check ((recurrence_template_id is null and recurrence_period is null)
      or (recurrence_template_id is not null and recurrence_period is not null))
);
create unique index expenses_source_once on public.expenses(source_type, source_id) where source_id is not null;
create unique index expenses_recurrence_once on public.expenses(recurrence_template_id, recurrence_period) where recurrence_template_id is not null;
create index expenses_due_date on public.expenses(due_date);
create index expenses_paid_at on public.expenses(paid_at) where status = 'paid';
create table public.expense_change_log (
  id uuid primary key default gen_random_uuid(), expense_id uuid not null references public.expenses(id) on delete restrict,
  changed_by uuid references public.profiles(user_id), changed_at timestamptz not null default now(),
  before_row jsonb not null, after_row jsonb not null
);
create table public.notifications (
  id uuid primary key default gen_random_uuid(), kind text not null, subject_type text not null, subject_id uuid not null,
  title text not null, description text not null default '', status text not null default 'active' check (status in ('active','resolved')),
  created_at timestamptz not null default now(), resolved_at timestamptz, unique(kind, subject_type, subject_id)
);
create table public.notification_user_state (
  notification_id uuid not null references public.notifications(id) on delete cascade,
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  read_at timestamptz, primary key(notification_id, user_id)
);
create table public.audit_log (
  id uuid primary key default gen_random_uuid(), actor_user_id uuid references public.profiles(user_id),
  action text not null, entity_type text not null, entity_id uuid, reason text,
  before_values jsonb, after_values jsonb, occurred_at timestamptz not null default now()
);
create table public.gym_settings (
  singleton boolean primary key default true check (singleton), gym_name text not null default 'Gimnasio',
  updated_at timestamptz not null default now(), updated_by uuid references public.profiles(user_id)
);

create or replace function private.touch_versioned_row()
returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); new.version := old.version + 1; return new; end;
$$;
revoke all on function private.touch_versioned_row() from public, anon, authenticated;
do $$
declare t text;
begin
  foreach t in array array['students','student_private_data','memberships','body_measurements','employees',
    'employee_private_data','employee_compensation','payroll_records','expense_categories',
    'expense_recurrence_templates','expenses'] loop
    execute format('create trigger touch_versioned_row before update on public.%I for each row execute function private.touch_versioned_row()', t);
  end loop;
end;
$$;

-- Database-enforced optimistic concurrency for student edits. The SECURITY DEFINER
-- function checks permissions itself; direct client UPDATE on students is revoked.
create or replace function public.update_student_if_version(p_id uuid, p_expected_version integer, p_patch jsonb)
returns table(result text, current_version integer)
language plpgsql security definer set search_path = '' as $$
declare v_current integer;
begin
  if not private.has_permission('students.edit') then
    return query select 'forbidden'::text, null::integer; return;
  end if;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' or p_patch = '{}'::jsonb
     or exists (select 1 from jsonb_object_keys(p_patch) as keys(key)
       where key <> all (array['full_name','birth_date','phone','email','training_goal','notes'])) then
    raise exception 'Invalid student patch';
  end if;
  select s.version into v_current from public.students s where s.id = p_id for update;
  if not found then return query select 'not_found'::text, null::integer; return; end if;
  if v_current <> p_expected_version then return query select 'conflict'::text, v_current; return; end if;
  update public.students s set
    full_name = case when p_patch ? 'full_name' then p_patch ->> 'full_name' else s.full_name end,
    birth_date = case when p_patch ? 'birth_date' then (p_patch ->> 'birth_date')::date else s.birth_date end,
    phone = case when p_patch ? 'phone' then coalesce(p_patch ->> 'phone','') else s.phone end,
    email = case when p_patch ? 'email' then coalesce(p_patch ->> 'email','') else s.email end,
    training_goal = case when p_patch ? 'training_goal' then coalesce(p_patch ->> 'training_goal','') else s.training_goal end,
    notes = case when p_patch ? 'notes' then coalesce(p_patch ->> 'notes','') else s.notes end,
    updated_by = (select auth.uid()) where s.id = p_id;
  select s.version into v_current from public.students s where s.id = p_id;
  return query select 'updated'::text, v_current;
end;
$$;
revoke all on function public.update_student_if_version(uuid, integer, jsonb) from public, anon;
grant execute on function public.update_student_if_version(uuid, integer, jsonb) to authenticated;

-- Apply RLS and remove the default client grants from every public table.
do $$
declare t text;
begin
  foreach t in array array['profiles','role_assignments','permission_catalog','user_permission_grants','students',
    'student_private_data','memberships','payments','membership_events','attendance_records','body_measurements',
    'employees','employee_private_data','employee_compensation','payroll_records','payroll_adjustments',
    'payroll_adjustment_settlements','expense_categories','expense_recurrence_templates','expenses',
    'expense_change_log','notifications','notification_user_state','audit_log','gym_settings'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end;
$$;

grant select on public.permission_catalog, public.profiles, public.role_assignments to authenticated;
grant insert, update, delete on public.role_assignments to authenticated;
grant update(full_name) on public.profiles to authenticated;
grant select, insert, delete on public.user_permission_grants to authenticated;
grant select, insert on public.students to authenticated;
grant select, insert on public.student_private_data, public.memberships,
  public.attendance_records, public.body_measurements, public.employees,
  public.employee_private_data, public.employee_compensation, public.payroll_records,
  public.payroll_adjustments, public.payroll_adjustment_settlements,
  public.expense_categories, public.expense_recurrence_templates, public.expenses,
  public.notifications, public.notification_user_state, public.gym_settings to authenticated;
-- Payment + renewal, payroll payment + expense, and audit writes are reserved for
-- transaction RPCs to be added with the feature integration; no partial direct API writes.
grant select on public.payments, public.membership_events, public.expense_change_log, public.audit_log to authenticated;
-- No direct client UPDATE is granted on versioned tables; future CRUD RPCs must use expected_version.

create policy profiles_read on public.profiles for select to authenticated
  using (user_id = (select auth.uid()) or (select private.has_permission('users.manage')));
create policy profiles_update_name on public.profiles for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy roles_read on public.role_assignments for select to authenticated
  using (user_id = (select auth.uid()) or (select private.has_permission('users.manage')));
create policy roles_insert_managed on public.role_assignments for insert to authenticated
  with check ((select private.is_owner()) and role <> 'owner');
create policy roles_update_managed on public.role_assignments for update to authenticated
  using ((select private.is_owner()) and role <> 'owner')
  with check ((select private.is_owner()) and role <> 'owner');
create policy roles_delete_managed on public.role_assignments for delete to authenticated
  using ((select private.is_owner()) and role <> 'owner');
create policy grants_read on public.user_permission_grants for select to authenticated
  using (user_id = (select auth.uid()) or (select private.has_permission('users.manage')));
create policy grants_insert on public.user_permission_grants for insert to authenticated
  with check ((select private.is_owner()) and granted_by = (select auth.uid()));
create policy grants_delete on public.user_permission_grants for delete to authenticated
  using ((select private.is_owner()));
create policy permission_catalog_read on public.permission_catalog for select to authenticated using (true);

create policy students_read on public.students for select to authenticated using ((select private.has_permission('students.read')));
create policy students_insert on public.students for insert to authenticated with check ((select private.has_permission('students.create')));
create policy students_delete on public.students for delete to authenticated using ((select private.has_permission('students.delete')));
create policy student_private_read on public.student_private_data for select to authenticated using ((select private.has_permission('students.private.read')));
create policy student_private_insert on public.student_private_data for insert to authenticated with check ((select private.has_permission('students.private.edit')));
create policy memberships_read on public.memberships for select to authenticated using ((select private.has_permission('memberships.read')));
create policy memberships_insert on public.memberships for insert to authenticated with check ((select private.has_permission('memberships.edit')));
create policy membership_events_read on public.membership_events for select to authenticated using ((select private.has_permission('memberships.read')));
create policy membership_events_insert on public.membership_events for insert to authenticated with check ((select private.has_permission('memberships.edit')));
create policy payments_read on public.payments for select to authenticated using ((select private.has_permission('payments.read')));
create policy payments_insert on public.payments for insert to authenticated with check ((select private.has_permission('payments.create')) and total_amount = amount_received);
create policy attendance_read on public.attendance_records for select to authenticated using ((select private.has_permission('attendance.read')));
create policy attendance_insert on public.attendance_records for insert to authenticated with check ((select private.has_permission('attendance.create')));
create policy measurements_read on public.body_measurements for select to authenticated using ((select private.has_permission('measurements.read')));
create policy measurements_insert on public.body_measurements for insert to authenticated with check ((select private.has_permission('measurements.create')));
create policy employees_read on public.employees for select to authenticated using ((select private.has_permission('employees.read')));
create policy employees_insert on public.employees for insert to authenticated with check ((select private.has_permission('employees.create')));
create policy employee_private_read on public.employee_private_data for select to authenticated using ((select private.has_permission('employees.private.read')));
create policy employee_private_insert on public.employee_private_data for insert to authenticated with check ((select private.has_permission('employees.private.edit')));
create policy compensation_read on public.employee_compensation for select to authenticated using ((select private.has_permission('payroll.read')));
create policy compensation_insert on public.employee_compensation for insert to authenticated with check ((select private.has_permission('payroll.manage')));
create policy payroll_read on public.payroll_records for select to authenticated using ((select private.has_permission('payroll.read')));
create policy payroll_insert on public.payroll_records for insert to authenticated with check ((select private.has_permission('payroll.manage')));
create policy payroll_adjustments_read on public.payroll_adjustments for select to authenticated using ((select private.has_permission('payroll.read')));
create policy payroll_adjustments_insert on public.payroll_adjustments for insert to authenticated with check ((select private.has_permission('payroll.manage')) and created_by = (select auth.uid()));
create policy settlements_read on public.payroll_adjustment_settlements for select to authenticated using ((select private.has_permission('payroll.read')));
create policy settlements_insert on public.payroll_adjustment_settlements for insert to authenticated with check ((select private.has_permission('payroll.manage')));
create policy categories_read on public.expense_categories for select to authenticated using ((select private.has_permission('expenses.read')));
create policy categories_insert on public.expense_categories for insert to authenticated with check ((select private.has_permission('expense_categories.manage')));
create policy recurrence_read on public.expense_recurrence_templates for select to authenticated using ((select private.has_permission('expenses.read')));
create policy recurrence_insert on public.expense_recurrence_templates for insert to authenticated with check ((select private.has_permission('expense_recurrence.manage')));
create policy expenses_read on public.expenses for select to authenticated using ((select private.has_permission('expenses.read')));
create policy expenses_insert on public.expenses for insert to authenticated with check ((select private.has_permission('expenses.create')));
create policy expense_log_read on public.expense_change_log for select to authenticated using ((select private.has_permission('expenses.read')));
create policy expense_log_insert on public.expense_change_log for insert to authenticated with check ((select private.has_permission('expenses.edit')));
create policy notifications_read on public.notifications for select to authenticated using ((select private.has_permission('notifications.read')));
create policy notification_state_read_self on public.notification_user_state for select to authenticated
  using (user_id = (select auth.uid()) and (select private.has_permission('notifications.read')));
create policy notification_state_insert_self on public.notification_user_state for insert to authenticated
  with check (user_id = (select auth.uid()) and (select private.has_permission('notifications.read')));
create policy gym_settings_read on public.gym_settings for select to authenticated using ((select private.has_permission('dashboard.read')));
create policy audit_log_read on public.audit_log for select to authenticated using ((select private.has_permission('users.manage')));

-- Financial records and audit history have no client UPDATE/DELETE grants or policies.
