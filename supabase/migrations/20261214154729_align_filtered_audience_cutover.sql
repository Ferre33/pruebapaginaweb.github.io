-- The 10 December deployment did not go live. Do not synthesize visits or chart the gap as zero.
-- Count entries and views in the same transaction. No visitor or session ID is accepted.
alter table public.website_human_daily add column visits bigint not null default 0
 check (visits between 0 and views);

create or replace function public.record_website_human_pageview(p jsonb,receipt text) returns boolean
language plpgsql security invoker set search_path='' as $$
declare inserted integer;
begin
 if p is null or jsonb_typeof(p)<>'object' or not(p ?& array['page','country','region','city','entry']) or p-array['page','country','region','city','entry']<>'{}'::jsonb then raise exception 'invalid_counter'; end if;
 if jsonb_typeof(p->'entry')<>'boolean' or exists(select 1 from jsonb_each(p-'entry') e where jsonb_typeof(e.value)<>'string') then raise exception 'invalid_counter'; end if;
 if p->>'page' not in ('/index.html','/about/index.html','/colecciones/index.html','/contacto/index.html','/para-tiendas/index.html','/puntos-de-venta/index.html','/politica-privacidad-bebepunt/privacidad/index.html','/portal/index.html','/portal/inicio.html','/portal/catalogo.html','/portal/colecciones.html','/portal/producto.html','/portal/perfil.html') then raise exception 'invalid_page'; end if;
 if receipt is null or receipt !~ '^[a-f0-9]{64}$' then raise exception 'invalid_receipt'; end if;
 insert into bebepunt_analytics_private.website_human_receipts(token_hash) values(receipt) on conflict do nothing;
 get diagnostics inserted=row_count;
 if inserted=0 then return false; end if;
 insert into public.website_human_daily(day,page,country,region,city,views,visits)
 values((now() at time zone 'Europe/Madrid')::date,p->>'page',p->>'country',p->>'region',p->>'city',1,(p->>'entry')::boolean::integer)
 on conflict(day,page,country,region,city) do update set views=public.website_human_daily.views+1, visits=public.website_human_daily.visits+excluded.visits;
 return true;
end $$;
revoke all on function public.record_website_human_pageview(jsonb,text) from public,anon,authenticated;
grant execute on function public.record_website_human_pageview(jsonb,text) to service_role;

create or replace function public.website_human_dashboard(days integer default 30) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare
 today date:=(now() at time zone 'Europe/Madrid')::date;
 launch constant date:=date '2026-12-14';
 since date;
 answer jsonb;
begin
 if not coalesce(public.is_admin(),false) then raise exception 'admin_only' using errcode='42501'; end if;
 if days is null or days not in (1,7,30,90) then raise exception 'invalid_period'; end if;
 since:=greatest(launch,today-days+1);
 with current_period as (
   select * from public.website_human_daily where day between since and today
 ), by_zone as (
   select country,region,city,sum(views) views,sum(visits) visits from current_period group by country,region,city
 ), by_day as (
   select day,sum(views) views,sum(visits) visits from current_period group by day
 )
 select jsonb_build_object(
   'series','human_v1','measurement_from',launch,'updated_at',now(),
   'views',coalesce(sum(views),0),'visits',coalesce(sum(visits),0),
   'today_views',coalesce(sum(views) filter(where day=today),0),
   'today_visits',coalesce(sum(visits) filter(where day=today),0),
   'previous_views',case when days<90 and since-days>launch then
     (select coalesce(sum(views),0) from public.website_human_daily where day>=since-days and day<since) end,
   'countries',count(distinct nullif(country,'Unknown')) filter(where visits>0),
   'located_visits',coalesce(sum(visits) filter(where country<>'Unknown'),0),
   'locations_total',(select count(*) from by_zone where visits>0),
   'locations',(select coalesce(jsonb_agg(to_jsonb(t)),'[]') from (
     select * from by_zone where visits>0 order by visits desc,views desc,country,region,city limit 100)t),
   'pages',(select coalesce(jsonb_agg(to_jsonb(t)),'[]') from (
     select page,sum(views) views,sum(visits) visits from current_period group by page order by views desc,page)t),
   'daily',(select coalesce(jsonb_agg(to_jsonb(t)),'[]') from (
     select to_char(since+i,'YYYY-MM-DD') day_label,coalesce(d.views,0) views,coalesce(d.visits,0) visits
     from generate_series(0,today-since)i left join by_day d on d.day=since+i order by i)t)
 ) into answer from current_period;
 return answer;
end $$;
revoke all on function public.website_human_dashboard(integer) from public,anon;
grant execute on function public.website_human_dashboard(integer) to authenticated;

-- Accept the revised privacy notice and retain cached sign-up compatibility.
create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path='' as $$
declare version text:=new.raw_user_meta_data->>'privacy_version';
begin
 if coalesce(new.raw_user_meta_data->>'privacy_accepted','')<>'true' or version is null or version not in ('2026-10-22','2026-11-05','2026-11-18','2026-11-20','2026-11-26','2026-11-29','2026-12-10','2026-12-14') then raise exception 'Debes aceptar la política de privacidad vigente.'; end if;
 insert into public.profiles(id,shop_name,contact_name,email,role,status) values(new.id,coalesce(nullif(trim(new.raw_user_meta_data->>'shop_name'),''),'Tienda pendiente'),coalesce(nullif(trim(new.raw_user_meta_data->>'contact_name'),''),'Contacto pendiente'),new.email,'shop','pending');
 insert into public.privacy_acceptances(user_id,policy_version,policy_path,language) values(new.id,version,'/politica-privacidad-bebepunt/privacidad/index.html',case when new.raw_user_meta_data->>'preferred_language'='en' then 'en' else 'es' end);
 return new;
end $$;
revoke all on function public.handle_new_user() from public,anon,authenticated;

-- Keep older voluntary contributions out of the filtered series as well.
create or replace function public.website_zone_series(days integer,filtered boolean) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare today date:=(now() at time zone 'Europe/Madrid')::date; since date; answer jsonb;
begin
 if not coalesce(public.is_admin(),false) then raise exception 'admin_only' using errcode='42501'; end if;
 if filtered is null or days is null or days not in (1,7,30,90) then raise exception 'invalid_period'; end if;
 since:=today-days+1;
 select jsonb_build_object(
  'reports',coalesce(sum(reports),0),
  'estimated_reports',coalesce(sum(reports) filter(where method='device_estimate'),0),
  'device_reports',coalesce(sum(reports) filter(where method='device'),0),
  'selected_reports',coalesce(sum(reports) filter(where method='selected'),0),
  'locations_total',(select count(*) from (select country,region,province,city from public.website_zone_daily where day between since and today and (day >= date '2026-12-14')=filtered group by country,region,province,city)t),
  'locations',(select coalesce(jsonb_agg(to_jsonb(t)),'[]') from (
   select country,region,province,city,sum(reports) reports,
    coalesce(sum(reports) filter(where method='device_estimate'),0) estimated_reports,
    sum(reports) filter(where method='device') device_reports,
    sum(reports) filter(where method='selected') selected_reports
   from public.website_zone_daily where day between since and today and (day >= date '2026-12-14')=filtered group by country,region,province,city
   order by reports desc,country,region,province,city limit 1000)t)
 ) into answer from public.website_zone_daily where day between since and today and (day >= date '2026-12-14')=filtered;
 return answer;
end $$;
revoke all on function public.website_zone_series(integer,boolean) from public,anon;
grant execute on function public.website_zone_series(integer,boolean) to authenticated;
