begin;
-- Only the last deadline is needed to show the footer. The planner can
-- discard all title projections from the private UNION ALL view.
create function public.material_trash_expiry() returns timestamptz
language sql stable security definer set search_path='' as $$
 select max(deleted_at) + interval '168 hours'
 from material_private.items
 where teacher_id=(select auth.uid())
   and (select public.platform_teacher_access_mode())='active'
   and deleted_at>statement_timestamp()-interval '168 hours'
$$;
revoke all on function public.material_trash_expiry() from public, anon, authenticated;
grant execute on function public.material_trash_expiry() to authenticated;
notify pgrst,'reload schema';
commit;
