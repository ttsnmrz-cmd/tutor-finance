-- Isolated staging. Same scope and unknown-size semantics as platform administration.
begin;
create or replace function public.get_my_storage_bytes()
returns numeric language sql stable security definer set search_path = ''
as $$
  select case when auth.uid() is not null and count(*) = count(bytes)
              then coalesce(sum(bytes), 0) end
  from (
    select case when (metadata->>'size') ~ '^[0-9]{1,18}$'
                then (metadata->>'size')::numeric end as bytes
    from storage.objects
    where bucket_id in ('classroom-images','classroom-media','teacher-documents')
      and split_part(name,'/',1) = auth.uid()::text
  ) files;
$$;
revoke all on function public.get_my_storage_bytes() from public, anon, service_role;
grant execute on function public.get_my_storage_bytes() to authenticated;
notify pgrst,'reload schema';
commit;
