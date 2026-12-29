-- Existing installations after teacher_plan_attention.sql. Preserve existing function grants.
begin;
do $$ begin
  if to_regprocedure('public.get_my_plan_state(boolean)') is null then
    raise exception 'Install teacher_plan_attention.sql first';
  end if;
end $$;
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
notify pgrst,'reload schema';
commit;
