begin;
alter table public.homework_assignments
  add column if not exists first_in_progress_at timestamptz;
comment on column public.homework_assignments.first_in_progress_at is
  'First assigned -> in_progress save. Unknown for legacy work and direct submissions.';

-- Stamp the same row, independently of notification delivery or preferences.
create or replace function public.stamp_homework_first_progress()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.first_in_progress_at := statement_timestamp();
  return new;
end;
$$;
revoke all on function public.stamp_homework_first_progress() from public, anon, authenticated;
drop trigger if exists stamp_homework_first_progress on public.homework_assignments;
create trigger stamp_homework_first_progress
  before update of status on public.homework_assignments
  for each row when (old.first_in_progress_at is null and old.status = 'assigned' and new.status = 'in_progress')
  execute function public.stamp_homework_first_progress();
notify pgrst, 'reload schema';
commit;
