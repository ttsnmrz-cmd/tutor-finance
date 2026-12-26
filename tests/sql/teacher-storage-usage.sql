-- Disposable teacher-intro staging only. Compare two principals with actual objects.
begin;
do $$
begin
  assert not has_function_privilege('anon','public.get_my_storage_bytes()','execute');
  assert to_regprocedure('public.get_my_storage_bytes(uuid)') is null;
end $$;
create temporary table expected_usage on commit drop as
select split_part(name,'/',1) as teacher, sum((metadata->>'size')::numeric) as bytes
from storage.objects
where bucket_id in ('classroom-images','classroom-media','teacher-documents')
group by 1;
grant select on expected_usage to authenticated;
set local role authenticated;
do $$
declare
  account text;
  first_total numeric;
  actual numeric;
begin
  perform set_config('request.jwt.claims','{}',true);
  assert public.get_my_storage_bytes() is null;
  foreach account in array array['10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002'] loop
    perform set_config('request.jwt.claims',json_build_object('sub',account)::text,true);
    actual := public.get_my_storage_bytes();
    assert actual > 0 and actual = (select bytes from expected_usage where teacher=account);
    assert first_total is distinct from actual;
    first_total := actual;
  end loop;
end $$;
rollback;
