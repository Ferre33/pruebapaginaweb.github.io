-- Run in its own transaction after the routing migration. No messages leave
-- PostgreSQL and no real profiles, submissions or secrets are read.
begin;
set local lock_timeout='3s';

create temp table application_mail_settings as select * from bebepunt_private.application_mail_settings;
create temp table web_form_settings as select * from bebepunt_private.web_form_settings;
create temp table application_mail_outbox (like bebepunt_private.application_mail_outbox including defaults including indexes);
create temp table web_form_outbox (like bebepunt_private.web_form_outbox including defaults);
create temp table web_submissions as select * from public.web_submissions with no data;
create temp table profiles (id uuid primary key, role text, status text, shop_name text, contact_name text, email text);
create temp table users (id uuid primary key, email text, email_confirmed_at timestamptz, raw_user_meta_data jsonb);
create temp table privacy_acceptances(user_id uuid,policy_version text,policy_path text,language text);
create temp table test_keys as select 'bebepunt_brevo_api_key' as name,repeat('x',30) as decrypted_secret;
create temp table responses (id bigint, status_code int, timed_out boolean, error_msg text, created timestamptz, content text);
create temp table captured (id bigint generated always as identity, endpoint text, payload jsonb);
create function pg_temp.capture(url text, headers jsonb, body jsonb, timeout_milliseconds int)
returns bigint language sql as 'insert into pg_temp.captured(endpoint,payload) values ($1,$3) returning id';

-- Execute isolated copies of the actual delivery functions, replacing all I/O.
do $clone$
declare proc regprocedure; def text;
begin
  foreach proc in array array[
    'bebepunt_private.process_application_mail()'::regprocedure,
    'bebepunt_private.process_web_forms()'::regprocedure,
    'public.handle_new_user()'::regprocedure
  ] loop
    def:=replace(pg_get_functiondef(proc),'SECURITY DEFINER','SECURITY INVOKER');
    def:=replace(replace(def,'net.http_post','pg_temp.capture'),'net._http_response','pg_temp.responses');
    def:=replace(replace(def,'vault.decrypted_secrets','pg_temp.test_keys'),'auth.users','pg_temp.users');
    def:=replace(replace(def,'bebepunt_private.','pg_temp.'),'public.','pg_temp.');
    if def ~* '(net|vault|auth|public|bebepunt_private)\.' or def not like 'CREATE OR REPLACE FUNCTION pg_temp.%'
       then raise exception 'Test isolation failed for %',proc; end if;
    execute def;
  end loop;
end $clone$;

-- Exercise the approval boundary and the new privacy notice using a fake shop.
insert into users values ('00000000-0000-4000-8000-000000000001','reviewer@example.invalid',now(),null);
insert into profiles select id,'admin','approved','Admin','Reviewer',email from users;
create trigger test_signup after insert on users for each row execute function pg_temp.handle_new_user();
insert into users values ('00000000-0000-4000-8000-000000000002','shop@example.invalid',null,
  '{"privacy_accepted":true,"privacy_version":"2026-12-17","shop_name":"Test","contact_name":"Shop"}');
do $checks$
begin
  perform pg_temp.process_application_mail();
  if exists(select 1 from captured) or not exists(select 1 from privacy_acceptances where policy_version='2026-12-17')
    then raise exception 'Registration must require verification and record consent'; end if;
  update users set email_confirmed_at=now() where email='shop@example.invalid';
  update application_mail_settings set recipient='stranger@example.invalid';
  perform pg_temp.process_application_mail();
  if exists(select 1 from captured) then raise exception 'Arbitrary mailbox permitted'; end if;
  update application_mail_settings set recipient=(select recipient from bebepunt_private.application_mail_settings where singleton);
  update profiles set status='suspended' where role='admin';
  perform pg_temp.process_application_mail();
  if exists(select 1 from captured) then raise exception 'Missing approved reviewer'; end if;
  update profiles set status='approved' where role='admin';
  perform pg_temp.process_application_mail();
end $checks$;

insert into web_submissions(id,category,email,name,message,shop_name,phone,city,language)
  select gen_random_uuid(),kind,kind||'@example.invalid','Test','Consulta pedido','Test','123','Ayora','es'
  from unnest(array['contact','retailer','newsletter']) as f(kind);
insert into web_form_outbox(submission_id,kind)
  select id,k from web_submissions cross join unnest(array['notify','sync']) as t(k);
select pg_temp.process_web_forms();
do $assert$
begin
  if (select array_agg(payload#>>'{tags,0}' order by payload#>>'{tags,0}') from captured
      where endpoint='https://api.brevo.com/v3/smtp/email'
      and payload->'to'='[{"email":"pedidos@bebepunt.com"}]'::jsonb
      and not (payload ?| array['cc','bcc']))
      is distinct from array['web-contact','web-newsletter','web-retailer','wholesale-application']
     or (select count(*) from captured where endpoint like '%/smtp/email')<>4
    then raise exception 'Unexpected admin notification routing'; end if;
  if (select count(*) from captured where payload#>>'{replyTo,email}'=
      substr(payload#>>'{tags,0}',5)||'@example.invalid')<>3
     or not exists (select 1 from captured where endpoint like '%/doubleOptinConfirmation'
                    and payload->>'email'='newsletter@example.invalid')
    then raise exception 'Customer reply or confirmation misrouted'; end if;
  if not exists(select 1 from captured where payload#>>'{tags,0}'='wholesale-application'
                  and payload->>'textContent' like '%https://bebepunt.com/portal/admin.html%')
     or not exists(select 1 from profiles where role='shop' and status='pending')
    then raise exception 'Review workflow changed'; end if;
end $assert$;
select payload#>>'{tags,0}' as category,payload#>>'{to,0,email}' as recipient
  from captured where endpoint like '%/smtp/email' order by 1;
rollback;
