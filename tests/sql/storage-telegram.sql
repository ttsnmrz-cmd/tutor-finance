-- Disposable Postgres fixture ONLY. Require no pg_net and two isolated #690 accounts.
-- Intercept network inside this transaction. Never install a real delivery target.
begin;
create schema net;
create table net.calls(ticket uuid unique);
create function net.http_post(url text,body jsonb,timeout_milliseconds integer)
returns bigint language plpgsql as $$
begin
 assert url='https://abcdefghijklmnopqrst.supabase.co/functions/v1/notify-storage';
 insert into net.calls values((body->>'ticket')::uuid);
 return 1;
end $$;
insert into storage_alerts.delivery(origin) values('https://abcdefghijklmnopqrst.supabase.co');
do $$
declare
 a uuid:='10000000-0000-4000-8000-000000000001';
 b uuid:='10000000-0000-4000-8000-000000000002';
 account uuid; tariff text; quota bigint; amount bigint; file_name text;
 initial numeric; expected integer; actual integer; token uuid; payload jsonb;
begin
 assert not has_function_privilege('authenticated','public.claim_storage_alert(uuid)','execute');
 assert not has_schema_privilege('authenticated','storage_alerts','usage');
 for account,tariff,quota in values (a,'demo',524288000::bigint),(b,'paid',10737418240::bigint),(a,'paid',734003200::bigint) loop
   file_name:=account||'/test-notifications.png';
   update public.platform_teacher_controls set plan=tariff,
    storage_alert_bytes=case when quota=734003200 then quota end where teacher_id=account;
   assert found;
   initial:=storage_alerts.bytes_for(account);
   assert initial<quota;
   insert into storage.objects(bucket_id,name,metadata)
    values('classroom-images',file_name,jsonb_build_object('size',quota-initial-1));
   assert not exists(select from net.calls);
   for amount,expected in values (quota,1),(quota+1,0),(2*quota,1),(3*quota,0),
      (quota+10,0),(2*quota,1),(quota-1,0),(2*quota+1,1),(3*quota,0) loop
     update storage.objects set metadata=jsonb_build_object('size',amount-initial)
       where bucket_id='classroom-images' and name=file_name;
     select count(*) into actual from net.calls;
     assert actual=expected,format('%s %s expected %s got %s',tariff,amount,expected,actual);
     if expected=1 then
       delete from net.calls returning ticket into token;
       payload:=public.claim_storage_alert(token);
       assert payload->>'plan'=tariff and (payload->>'teacher')::uuid=account;
       assert (payload->>'used')::numeric=amount and (payload->>'allocation')::numeric=quota;
       assert public.claim_storage_alert(token) is null;
     end if;
   end loop;
   -- A transient unknown size must not re-arm either threshold.
   update storage.objects set metadata='{}' where bucket_id='classroom-images' and name=file_name;
   update storage.objects set metadata=jsonb_build_object('size',3*quota-initial)
    where bucket_id='classroom-images' and name=file_name;
   assert not exists(select from net.calls);
   delete from storage.objects where bucket_id='classroom-images' and name=file_name;
   assert (select band=0 from storage_alerts.levels l where l.teacher=account);
 end loop;
end $$;
-- Simulate a broken network queue. The original write must commit normally.
create or replace function net.http_post(url text,body jsonb,timeout_milliseconds integer)
returns bigint language plpgsql as $$begin raise exception 'test unavailable'; end$$;
do $$
declare path text:='10000000-0000-4000-8000-000000000001/fail-open.png';
begin
 insert into storage.objects(bucket_id,name,metadata)
 values('classroom-images',path,'{"size":2000000000}');
 assert exists(select from storage.objects where name=path);
end $$;
rollback;
