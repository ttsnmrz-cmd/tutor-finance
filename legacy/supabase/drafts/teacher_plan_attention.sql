-- Isolated staging only. Apply after teacher_storage_usage.sql and platform administration.
begin;

-- No owner argument. Avoid a Storage scan on login for accounts without an alert threshold.
create or replace function public.get_my_plan_state(include_usage boolean default true)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare account_plan text; threshold bigint; deadline date; used numeric;
begin
  if auth.uid() is null then raise insufficient_privilege; end if;
  select plan, case when plan='custom' then storage_alert_bytes
                    else public.platform_storage_alert(plan,trial_ends_on,storage_alert_bytes) end,
         case when plan <> 'paid' then trial_ends_on end
    into account_plan, threshold, deadline
    from public.platform_teacher_controls where teacher_id=auth.uid();
  -- Missing controls also mean Free. Keep the notification worker's policy separate.
  if coalesce(account_plan,'free')='free' and threshold is null then
    threshold := public.platform_storage_alert('demo',null,null);
  end if;
  if include_usage or threshold is not null then
    used := public.get_my_storage_bytes();
  end if;
  return jsonb_build_object('plan',coalesce(account_plan,'free'),'storage_alert_bytes',threshold,'trial_ends_on',deadline,'storage_bytes',used);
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
