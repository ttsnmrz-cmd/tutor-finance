-- After #690. Disabled until delivery is configured. Requires pg_net.
begin;
create schema storage_alerts;
revoke all on schema storage_alerts from public,anon,authenticated;
create table storage_alerts.delivery (
 singleton boolean primary key default true check(singleton),
 origin text not null check(origin ~ '^https://[a-z]{20}[.]supabase[.]co$')
);
create table storage_alerts.levels (
 teacher uuid primary key references auth.users on delete cascade,
 band smallint not null check(band in (0,1,2))
);
create table storage_alerts.events (
 ticket uuid primary key default gen_random_uuid(),
 teacher uuid not null references auth.users on delete cascade,
 plan text not null, used numeric not null, allocation bigint not null,
 created_at timestamptz not null default now()
);
create index storage_event_age on storage_alerts.events(created_at);
revoke all on all tables in schema storage_alerts from public,anon,authenticated;

-- Share the existing accounting query with the authenticated, no-argument RPC.
create function storage_alerts.bytes_for(account uuid)
returns numeric language sql stable set search_path='' as $$
  select case when account is not null and count(*) = count(bytes)
              then coalesce(sum(bytes), 0) end
  from (
    select case when (metadata->>'size') ~ '^[0-9]{1,18}$'
                then (metadata->>'size')::numeric end as bytes
    from storage.objects
    where bucket_id in ('classroom-images','classroom-media','teacher-documents')
      and split_part(name,'/',1) = account::text
  ) files;
$$;
create or replace function public.get_my_storage_bytes()
returns numeric language sql stable security definer set search_path='' as $$
 select storage_alerts.bytes_for(auth.uid())
$$;

create function storage_alerts.refresh(account uuid, baseline boolean default false)
returns void language plpgsql set search_path='' as $$
declare endpoint text; tariff text; quota bigint; amount numeric;
 previous smallint; current_band smallint; event_id uuid;
begin
 select origin into endpoint from storage_alerts.delivery;
 if endpoint is null or account is null then return; end if;
 perform pg_advisory_xact_lock(hashtextextended('storage-alert:'||account,0));
 select case when plan<>'paid' and trial_ends_on is not null then 'demo' else plan end,
        public.platform_storage_alert(plan,trial_ends_on,storage_alert_bytes)
 into tariff,quota from public.platform_teacher_controls where teacher_id=account;
 if quota is null or quota<=0 then
   delete from storage_alerts.levels where teacher=account;
   return;
 end if;
 amount:=storage_alerts.bytes_for(account);
 if amount is null then return; end if;
 current_band:=case when amount>=2::numeric*quota then 2 when amount>=quota then 1 else 0 end;
 select band into previous from storage_alerts.levels where teacher=account;
 if previous=current_band then return; end if;
 insert into storage_alerts.levels values(account,current_band)
 on conflict(teacher) do update set band=excluded.band;
 if baseline or current_band<=coalesce(previous,0) then return; end if;
 delete from storage_alerts.events where created_at<now()-interval '10 minutes';
 insert into storage_alerts.events(teacher,plan,used,allocation)
 values(account,tariff,amount,quota) returning ticket into event_id;
 perform net.http_post(url=>endpoint||'/functions/v1/notify-storage',
   body=>jsonb_build_object('ticket',event_id),timeout_milliseconds=>15000);
end $$;

create function storage_alerts.changed() returns trigger
language plpgsql security definer set search_path='' as $$
declare before_id text; after_id text; path_id text;
begin
 if tg_table_schema='public' then
   perform storage_alerts.refresh(coalesce(new.teacher_id,old.teacher_id));
   return null;
 end if;
 if tg_op<>'INSERT' and old.bucket_id in ('classroom-images','classroom-media','teacher-documents') then
   before_id:=split_part(old.name,'/',1);
 end if;
 if tg_op<>'DELETE' and new.bucket_id in ('classroom-images','classroom-media','teacher-documents') then
   after_id:=split_part(new.name,'/',1);
 end if;
 if tg_op='UPDATE' and before_id=after_id and
    old.metadata->>'size' is not distinct from new.metadata->>'size' then return null; end if;
 for path_id in select distinct x from unnest(array[before_id,after_id]) x order by x loop
   if path_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
     perform storage_alerts.refresh(path_id::uuid);
   end if;
 end loop;
 return null;
exception when others then
 raise warning 'Storage notification skipped (%)',sqlstate;
 return null;
end $$;
revoke all on all functions in schema storage_alerts from public,anon,authenticated;
create trigger pp_storage_alert after insert or delete or update of metadata,name,bucket_id
 on storage.objects for each row execute function storage_alerts.changed();
create trigger pp_storage_quota after insert or delete or update of plan,storage_alert_bytes,trial_ends_on
 on public.platform_teacher_controls for each row execute function storage_alerts.changed();

-- A committed ticket can be consumed once, even by concurrent Edge invocations.
create function public.claim_storage_alert(p_ticket uuid)
returns jsonb language sql volatile security definer set search_path='' as $$
 with claimed as (
   delete from storage_alerts.events where ticket=p_ticket
    and created_at>=now()-interval '10 minutes'
    and exists(select from storage_alerts.delivery)
   returning teacher,plan,used,allocation
 )
 select jsonb_build_object('teacher',c.teacher,'email',u.email,'plan',c.plan,
     'used',c.used::text,'allocation',c.allocation::text)
 from claimed c join auth.users u on u.id=c.teacher;
$$;
revoke all on function public.claim_storage_alert(uuid) from public,anon,authenticated;
grant execute on function public.claim_storage_alert(uuid) to service_role;
notify pgrst,'reload schema';
commit;
