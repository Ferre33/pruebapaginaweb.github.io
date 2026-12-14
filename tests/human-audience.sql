-- All fixtures, counters and receipts are rolled back; never pollute live statistics.
begin;
set local role service_role;
do $$
declare p jsonb:='{"page":"/index.html","country":"ES","region":"VC","city":"Ayora","entry":true}'; before_count bigint; before_visits bigint; old_count bigint; r text:=md5(random()::text)||md5(random()::text);
begin
 select coalesce(sum(visits),0) into before_visits from public.website_human_daily;
 select coalesce(sum(views),0) into before_count from public.website_human_daily;
 select coalesce(sum(views),0) into old_count from public.website_daily_totals;
 if public.record_website_human_pageview(p,r) is not true then raise exception 'first view missing';end if;
 if public.record_website_human_pageview(p,r) is not false then raise exception 'duplicate view counted';end if;
 if (select coalesce(sum(views),0) from public.website_human_daily)<>before_count+1 then raise exception 'total mismatch';end if;
 if not public.record_website_human_pageview(p||'{"entry":false}',md5(r)||md5(r)) then raise exception 'second page missing';end if;
 if (select coalesce(sum(visits),0) from public.website_human_daily)<>before_visits+1 then raise exception 'one visit expected';end if;
 if (select coalesce(sum(views),0) from public.website_human_daily)<>before_count+2 then raise exception 'two views expected';end if;
 perform public.record_website_pageview(p-'entry');
 if (select coalesce(sum(views),0) from public.website_daily_totals)<>old_count then raise exception 'historical counter still active';end if;
 begin perform public.record_website_human_pageview(p||'{"latitude":39.0}',repeat('b',64));raise exception 'PII accepted';exception when raise_exception then if sqlerrm<>'invalid_counter' then raise;end if;end;
 begin perform public.record_website_human_pageview(p||'{"page":"/portal/admin.html"}',repeat('c',64));raise exception 'admin page accepted';exception when raise_exception then if sqlerrm<>'invalid_page' then raise;end if;end;
end $$;
reset role;
set local role anon;
do $$begin
 begin perform public.website_human_dashboard(30);raise exception 'anonymous dashboard exposed';exception when insufficient_privilege then null;end;
 begin perform public.record_website_human_pageview('{}',repeat('a',64));raise exception 'anonymous write allowed';exception when insufficient_privilege then null;end;
end $$;
reset role;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000000',true);
set local role authenticated;
do $$begin
 if (select count(*) from public.website_human_daily)<>0 then raise exception 'RLS exposed data';end if;
 begin perform public.website_zone_series(30,true);raise exception 'private zones exposed';exception when insufficient_privilege then null;end;
 begin perform public.website_human_dashboard(30);raise exception 'non-admin dashboard exposed';exception when insufficient_privilege then null;end;
 begin perform public.record_website_human_pageview('{}',repeat('a',64));raise exception 'client write allowed';exception when insufficient_privilege then null;end;
 begin perform count(*) from bebepunt_analytics_private.website_human_receipts;raise exception 'receipts exposed';exception when insufficient_privilege then null;end;
end $$;
reset role;
do $$declare administrator text;begin
 select id::text into administrator from public.profiles where role='admin' and status='approved' order by created_at limit 1;
 if administrator is null then raise exception 'admin fixture unavailable';end if;
 perform set_config('request.jwt.claim.sub',administrator,true);
end $$;
set local role authenticated;
do $$declare d jsonb;begin
 if (public.website_zone_series(90,true)->>'reports')::bigint+(public.website_zone_series(90,false)->>'reports')::bigint<>(public.website_zone_dashboard(90)->>'reports')::bigint then raise exception 'zone split';end if;
 d:=public.website_human_dashboard(30);
 if d->>'series'<>'human_v1' or (d->>'views')::bigint<1 or jsonb_typeof(d->'locations')<>'array' then raise exception 'admin dashboard failed';end if;
 if (d->>'visits')::bigint<1 or (d->>'today_visits')::bigint<1 or (d->>'views')::bigint<2 then raise exception 'visits and views';end if;
 if d->>'measurement_from'<>'2026-12-14' or d->'daily'->0->>'day_label'<'2026-12-14' then raise exception 'misleading launch date';end if;
 if jsonb_array_length(d->'daily')<>least(30,(now() at time zone 'Europe/Madrid')::date-date '2026-12-14'+1) then raise exception 'daily range';end if;
 if (select sum((t->>'visits')::bigint) from jsonb_array_elements(d->'daily') t)<>(d->>'visits')::bigint then raise exception 'daily visits mismatch';end if;
 begin perform public.website_human_dashboard(0);raise exception 'invalid period accepted';exception when raise_exception then if sqlerrm<>'invalid_period' then raise;end if;end;
end $$;
reset role;
rollback;
select 'PASS: new series, duplicate suppression, frozen history, data minimisation, administrator access, RLS and rollback' as result;
