-- Keep both workers on the same routing version during the cutover.
select pg_advisory_xact_lock(20261025, 1);
select pg_advisory_xact_lock(20261027, 2);

CREATE OR REPLACE FUNCTION bebepunt_private.process_application_mail()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  cfg bebepunt_private.application_mail_settings%rowtype;
  item record;
  result record;
  api_key text;
  req_id bigint;
  body_text text;
begin
  -- Serialize manual and scheduled workers, without blocking sign-ups.
  if not pg_try_advisory_xact_lock(20261025, 1) then return; end if;
  select * into cfg from bebepunt_private.application_mail_settings where singleton;

  -- Poll confirmed requests: no network calls/triggers inside the signup transaction.
  insert into bebepunt_private.application_mail_outbox(applicant_id)
    select p.id from public.profiles p join auth.users u on u.id=p.id
    where p.role='shop' and p.status='pending' and u.email_confirmed_at is not null
    on conflict do nothing;

  for item in select * from bebepunt_private.application_mail_outbox where state='sending' loop
    select status_code, timed_out, error_msg into result from net._http_response
      where id=item.request_id order by created desc limit 1;
    if found then
      if result.status_code between 200 and 299 then
        update bebepunt_private.application_mail_outbox set state='accepted',
          accepted_at=now(),last_http_status=result.status_code where applicant_id=item.applicant_id;
      else
        update bebepunt_private.application_mail_outbox set
          state=case when attempts>=5 or (result.status_code between 400 and 499
            and result.status_code not in (408,429)) then 'failed' else 'queued' end,
          last_http_status=result.status_code, next_attempt_at=now()+interval '15 minutes'
          where applicant_id=item.applicant_id;
      end if;
    elsif item.last_attempt_at < now()-interval '15 minutes' then
      -- A lost network response may require at-least-once delivery; never retry indefinitely.
      update bebepunt_private.application_mail_outbox set
        state=case when attempts>=5 then 'failed' else 'queued' end,
        next_attempt_at=now() where applicant_id=item.applicant_id;
    end if;
  end loop;

  update bebepunt_private.application_mail_outbox o set state='cancelled'
    where o.state in ('queued','failed') and not exists (
      select 1 from public.profiles p join auth.users u on u.id=p.id
      where p.id=o.applicant_id and p.role='shop' and p.status='pending'
        and u.email_confirmed_at is not null);

  if not coalesce(cfg.enabled,false) then return; end if;
  -- The intake mailbox receives notifications, not credentials. Require a
  -- confirmed reviewer and the fixed admin panel for this shared mailbox.
  -- Other recipients must themselves be approved administrators.
  if not exists (
    select 1 from public.profiles p join auth.users u on u.id=p.id
    where p.role='admin' and p.status='approved' and u.email_confirmed_at is not null
      and (lower(u.email)=lower(cfg.recipient)
        or (cfg.recipient='pedidos@bebepunt.com'
          and cfg.review_url='https://bebepunt.com/portal/admin.html'))
  ) then return; end if;
  select decrypted_secret into api_key from vault.decrypted_secrets
    where name='bebepunt_brevo_api_key';
  if api_key is null or length(trim(api_key))<20 then return; end if;

  for item in
    select o.applicant_id,p.shop_name,p.contact_name,u.email
    from bebepunt_private.application_mail_outbox o
    join public.profiles p on p.id=o.applicant_id join auth.users u on u.id=p.id
    where o.state='queued' and o.attempts<5 and o.next_attempt_at<=now()
      and p.role='shop' and p.status='pending' and u.email_confirmed_at is not null
    order by o.created_at limit 5
  loop
    body_text := 'BEBEPUNT · Nueva solicitud pendiente de aprobación' || E'\n\n' ||
      'Tienda: ' || left(coalesce(item.shop_name,''),300) || E'\n' ||
      'Contacto: ' || left(coalesce(item.contact_name,''),300) || E'\n' ||
      'Correo verificado: ' || item.email || E'\n\n' ||
      'Revisar, aprobar o denegar: ' || cfg.review_url || E'\n\n' ||
      'Entra con tu cuenta de administrador. En Solicitudes y tiendas, localiza esta tienda, ' ||
      'selecciona Aprobada o Rechazada y pulsa Guardar. Abrir el enlace no cambia el acceso.' || E'\n\n' ||
      '---' || E'\n\n' || 'BEBEPUNT · New application awaiting approval' || E'\n\n' ||
      'Shop: ' || left(coalesce(item.shop_name,''),300) || E'\n' ||
      'Contact: ' || left(coalesce(item.contact_name,''),300) || E'\n' ||
      'Verified email: ' || item.email || E'\n\n' ||
      'Review, approve or reject: ' || cfg.review_url || E'\n\n' ||
      'Sign in with your administrator account. Under Applications and shops, find this shop, ' ||
      'select Approved or Rejected and press Save. Opening the link does not change access.';
    req_id := net.http_post(
      url := 'https://api.brevo.com/v3/smtp/email',
      headers := jsonb_build_object('api-key',api_key,'Content-Type','application/json','accept','application/json'),
      body := jsonb_build_object(
        'sender',jsonb_build_object('name','BEBEPUNT','email',cfg.sender),
        'to',jsonb_build_array(jsonb_build_object('email',cfg.recipient)),
        'subject','BEBEPUNT · Solicitud pendiente / Pending application',
        'textContent',body_text,'tags',jsonb_build_array('wholesale-application')),
      timeout_milliseconds := 10000);
    update bebepunt_private.application_mail_outbox set state='sending',request_id=req_id,
      attempts=attempts+1,last_attempt_at=now() where applicant_id=item.applicant_id;
  end loop;
end;
$function$;
revoke all on function bebepunt_private.process_application_mail() from public, anon, authenticated;

-- Keep accepting the previous disclosure for forms already open in a browser.
CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare version text:=new.raw_user_meta_data->>'privacy_version';
begin
 if coalesce(new.raw_user_meta_data->>'privacy_accepted','')<>'true' or version is null or version not in ('2026-10-22','2026-11-05','2026-11-18','2026-11-20','2026-11-26','2026-11-29','2026-12-10','2026-12-14','2026-12-17') then raise exception 'Debes aceptar la política de privacidad vigente.'; end if;
 insert into public.profiles(id,shop_name,contact_name,email,role,status) values(new.id,coalesce(nullif(trim(new.raw_user_meta_data->>'shop_name'),''),'Tienda pendiente'),coalesce(nullif(trim(new.raw_user_meta_data->>'contact_name'),''),'Contacto pendiente'),new.email,'shop','pending');
 insert into public.privacy_acceptances(user_id,policy_version,policy_path,language) values(new.id,version,'/politica-privacidad-bebepunt/privacidad/index.html',case when new.raw_user_meta_data->>'preferred_language'='en' then 'en' else 'es' end);
 return new;
end $function$;
revoke all on function public.handle_new_user() from public, anon, authenticated;

do $route$
declare inbox constant text := 'pedidos@bebepunt.com';
begin
  update bebepunt_private.application_mail_settings
     set recipient=inbox, review_url='https://bebepunt.com/portal/admin.html' where singleton;
  if not found then raise exception 'Missing BEBEPUNT registration mail settings'; end if;
  update bebepunt_private.web_form_settings set recipient=inbox where singleton;
  if not found then raise exception 'Missing BEBEPUNT form settings'; end if;
  if exists (select 1 from bebepunt_private.application_mail_settings where enabled)
     and not exists (select 1 from public.profiles p join auth.users u on u.id=p.id
                     where p.role='admin' and p.status='approved' and u.email_confirmed_at is not null)
     then raise exception 'No approved administrator can review applications'; end if;
end $route$;
