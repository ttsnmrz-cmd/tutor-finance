-- Isolated staging only. Apply after teacher_storage_usage.sql and platform administration.
begin;
alter table public.platform_teacher_controls
  add column if not exists storage_limit_bytes bigint check (storage_limit_bytes > 0),
  add column if not exists trial_ends_on date;

-- No owner argument. Avoid a Storage scan on login for accounts without a quota.
create or replace function public.get_my_plan_state(include_usage boolean default true)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare quota bigint; deadline date; used numeric;
begin
  if auth.uid() is null then raise insufficient_privilege; end if;
  select storage_limit_bytes, trial_ends_on into quota, deadline
    from public.platform_teacher_controls where teacher_id=auth.uid();
  if include_usage or quota is not null then
    used := public.get_my_storage_bytes();
  end if;
  return jsonb_build_object('storage_limit_bytes',quota,'trial_ends_on',deadline,'storage_bytes',used);
end $$;
revoke all on function public.get_my_plan_state(boolean) from public,anon,service_role;
grant execute on function public.get_my_plan_state(boolean) to authenticated;

-- Preserve the existing access decision even when ancillary usage data fails.
create or replace function public.get_platform_access_state()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare result jsonb;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
  result := jsonb_build_object('access_status',public.platform_teacher_access_mode(),'is_admin',public.platform_admin_is_admin());
  if result->>'access_status' = 'active' then
    begin
      result := result || jsonb_build_object('plan_state',public.get_my_plan_state(false));
    exception when others then
      raise warning 'Plan state unavailable (%)', sqlstate;
    end;
  end if;
  return result;
end $$;
revoke all on function public.get_platform_access_state() from public,anon;
grant execute on function public.get_platform_access_state() to authenticated;
notify pgrst,'reload schema';
commit;
