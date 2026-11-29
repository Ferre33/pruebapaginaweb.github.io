-- Preserve earlier confirmed/manual contributions; new automatic readings are estimates.
alter table public.website_zone_daily drop constraint website_zone_daily_method_check;
alter table public.website_zone_daily add constraint website_zone_daily_method_check
 check (method in ('device','selected','device_estimate'));
alter table public.website_zone_daily drop constraint website_zone_daily_consent_version_check;
alter table public.website_zone_daily add constraint website_zone_daily_consent_version_check
 check (consent_version in ('2026-11-26','2026-11-29'));
alter table public.website_zone_daily add constraint website_zone_estimate_version_check
 check (method<>'device_estimate' or consent_version='2026-11-29');

create or replace function public.website_zone_dashboard(days integer default 30) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare today date:=(now() at time zone 'Europe/Madrid')::date; since date; answer jsonb;
begin
 if not coalesce(public.is_admin(),false) then raise exception 'admin_only' using errcode='42501'; end if;
 if days is null or days not in (1,7,30,90) then raise exception 'invalid_period'; end if;
 since:=today-days+1;
 select jsonb_build_object(
  'reports',coalesce(sum(reports),0),
  'estimated_reports',coalesce(sum(reports) filter(where method='device_estimate'),0),
  'device_reports',coalesce(sum(reports) filter(where method='device'),0),
  'selected_reports',coalesce(sum(reports) filter(where method='selected'),0),
  'locations_total',(select count(*) from (select country,region,province,city from public.website_zone_daily where day between since and today group by country,region,province,city)t),
  'locations',(select coalesce(jsonb_agg(to_jsonb(t)),'[]') from (
   select country,region,province,city,sum(reports) reports,
    coalesce(sum(reports) filter(where method='device_estimate'),0) estimated_reports,
    sum(reports) filter(where method='device') device_reports,
    sum(reports) filter(where method='selected') selected_reports
   from public.website_zone_daily where day between since and today group by country,region,province,city
   order by reports desc,country,region,province,city limit 1000)t)
 ) into answer from public.website_zone_daily where day between since and today;
 return answer;
end $$;
revoke all on function public.website_zone_dashboard(integer) from public,anon;
grant execute on function public.website_zone_dashboard(integer) to authenticated;

-- Accept the published policy without breaking cached registration forms.
create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path='' as $$
declare version text:=new.raw_user_meta_data->>'privacy_version';
begin
 if coalesce(new.raw_user_meta_data->>'privacy_accepted','')<>'true' or version is null or version not in ('2026-10-22','2026-11-05','2026-11-18','2026-11-20','2026-11-26','2026-11-29') then raise exception 'Debes aceptar la política de privacidad vigente.'; end if;
 insert into public.profiles(id,shop_name,contact_name,email,role,status) values(new.id,coalesce(nullif(trim(new.raw_user_meta_data->>'shop_name'),''),'Tienda pendiente'),coalesce(nullif(trim(new.raw_user_meta_data->>'contact_name'),''),'Contacto pendiente'),new.email,'shop','pending');
 insert into public.privacy_acceptances(user_id,policy_version,policy_path,language) values(new.id,version,'/politica-privacidad-bebepunt/privacidad/index.html',case when new.raw_user_meta_data->>'preferred_language'='en' then 'en' else 'es' end);
 return new;
end $$;
revoke all on function public.handle_new_user() from public,anon,authenticated;
