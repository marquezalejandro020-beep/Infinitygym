begin;
select plan(24);

select has_table('public','students','student table exists');
select has_table('public','role_assignments','role table exists');
select has_table('public','payroll_adjustments','payroll correction table exists');
select has_table('public','expenses','expense table exists');
select has_column('public','students','version','students carry an optimistic concurrency version');
select has_function('public','update_student_if_version',array['uuid','integer','jsonb'],'compare-and-update RPC exists');
select ok(not has_function_privilege('anon','private.bootstrap_first_owner(uuid)','EXECUTE'),'anonymous users cannot bootstrap owner');
select ok(not has_function_privilege('authenticated','private.bootstrap_first_owner(uuid)','EXECUTE'),'signed-in users cannot bootstrap owner');
select ok(has_function_privilege('authenticated','public.update_student_if_version(uuid,integer,jsonb)','EXECUTE'),'authenticated client can use the compare-and-update RPC');
select ok(not has_table_privilege('anon','public.students','SELECT'),'anonymous users cannot read students');
select ok(not has_table_privilege('authenticated','public.students','UPDATE'),'clients cannot bypass version check with direct student updates');
select ok(not has_table_privilege('authenticated','public.payments','UPDATE'),'payment history cannot be overwritten');
select ok(not has_table_privilege('authenticated','public.payroll_adjustments','UPDATE'),'payroll corrections cannot be overwritten');
select ok(not has_table_privilege('authenticated','public.payroll_adjustment_settlements','DELETE'),'payroll settlements cannot be deleted');
select ok((select relrowsecurity from pg_class where oid='public.student_private_data'::regclass),'private student data has RLS enabled');

insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values
 ('10000000-0000-4000-8000-000000000001','authenticated','authenticated','owner-test@example.invalid','',now(),'{}'::jsonb,'{}'::jsonb,now(),now()),
 ('10000000-0000-4000-8000-000000000002','authenticated','authenticated','reception-test@example.invalid','',now(),'{}'::jsonb,'{}'::jsonb,now(),now());
insert into public.role_assignments(user_id,role) values ('10000000-0000-4000-8000-000000000002','reception');
insert into public.user_permission_grants(user_id,permission_key,granted_by)
values ('10000000-0000-4000-8000-000000000002','students.read','10000000-0000-4000-8000-000000000001');
insert into public.students(id,code,full_name) values ('20000000-0000-4000-8000-000000000001','TEST-1','Original');
insert into public.student_private_data(student_id,dpi,emergency_contact)
values ('20000000-0000-4000-8000-000000000001','TEST-DPI-1','Contacto ficticio');
select private.bootstrap_first_owner('10000000-0000-4000-8000-000000000001');

set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
select is((select result from public.update_student_if_version(
  '20000000-0000-4000-8000-000000000001',1,'{"full_name":"Cambio dispositivo A"}'::jsonb)),
  'updated','first update with the current version succeeds');
select is((select version from public.students where id='20000000-0000-4000-8000-000000000001'),2,
  'successful update increments the server version');
select is((select result from public.update_student_if_version(
  '20000000-0000-4000-8000-000000000001',1,'{"full_name":"Cambio desactualizado B"}'::jsonb)),
  'conflict','stale update is rejected');
select is((select full_name from public.students where id='20000000-0000-4000-8000-000000000001'),
  'Cambio dispositivo A','stale update does not overwrite the newer value');
select throws_ok($$select private.bootstrap_first_owner('10000000-0000-4000-8000-000000000001')$$,
  '42501',null,'authenticated client cannot call owner bootstrap');

select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
select is((select count(*)::integer from public.students),1,'reception can read explicitly permitted student data');
select is((select count(*)::integer from public.student_private_data),0,'reception cannot read private DPI/contact data without permission');
select throws_ok($$insert into public.role_assignments(user_id,role) values ('10000000-0000-4000-8000-000000000002','admin')$$,
  '42501',null,'reception cannot promote itself');
select throws_ok($$insert into public.user_permission_grants(user_id,permission_key,granted_by) values ('10000000-0000-4000-8000-000000000002','payments.export','10000000-0000-4000-8000-000000000002')$$,
  '42501',null,'reception cannot grant itself additional permissions');

select * from finish();
rollback;
