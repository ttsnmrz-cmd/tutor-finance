-- Keep vocabulary_owner RLS, trash, IDs and the original pair positions.
alter table public.vocabulary_sets
 add column if not exists properties jsonb not null default '{}'::jsonb
  check (jsonb_typeof(properties) = 'object'),
 add column if not exists updated_at timestamptz;

create or replace function public.touch_vocabulary_set()
returns trigger language plpgsql set search_path = '' as $$
begin
 new.updated_at := now();
 return new;
end;
$$;
drop trigger if exists vocabulary_set_modified on public.vocabulary_sets;
create trigger vocabulary_set_modified before insert or update of name,pairs,properties
 on public.vocabulary_sets for each row execute function public.touch_vocabulary_set();
