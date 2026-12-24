-- Resolve links once at capture, including launches outside the open Builder.
-- Never touch a stored session, its answers or the source lesson/version.
begin;
create or replace function public.capture_bingo_sets()
returns trigger language plpgsql security invoker set search_path='' as $$
declare
 item jsonb;
 blocks jsonb := '[]'::jsonb;
 cards jsonb;
begin
 if jsonb_typeof(new.body->'blocks') is distinct from 'array' then return new; end if;
 for item in select value from jsonb_array_elements(new.body->'blocks') loop
  if item->>'choiceMode'='game' and item#>>'{game,kind}'='bingo'
     and jsonb_typeof(item#>'{game,sources}')='array' and item#>'{game,sources}' <> '[]'::jsonb then
   -- Keep the first spelling in set order, preferring a usable picture.
   with candidates as (
    select btrim(pair->>0) as word, coalesce(pair->>1,'') as image, source_pos, word_pos
    from jsonb_array_elements(item#>'{game,sources}') with ordinality as refs(ref,source_pos)
    join public.vocabulary_sets v on v.id::text=ref->>'id'
      and v.teacher_id=new.teacher_id and v.deleted_at is null and v.purged_at is null
    cross join lateral jsonb_array_elements(v.pairs) with ordinality as words(pair,word_pos)
    where btrim(pair->>0)<>'' and char_length(pair->>0)<=512
   ), ranked as (
    select *,row_number() over(partition by lower(normalize(word,NFKC))
     order by (btrim(image)=''),source_pos,word_pos) as priority,
     min(source_pos*1000+word_pos) over(partition by lower(normalize(word,NFKC))) as first_pos
    from candidates
   )
   select coalesce(jsonb_agg(jsonb_build_array(word,image) order by first_pos),'[]'::jsonb)
   into cards from ranked where priority=1 and
    (item#>>'{game,mode}'='words' or btrim(image)<>'');
   item:=jsonb_set(item #- '{game,sources}','{game,pairs}',cards);
  end if;
  blocks:=blocks||jsonb_build_array(item);
 end loop;
 new.body:=jsonb_set(new.body,'{blocks}',blocks);
 return new;
end;
$$;
revoke all on function public.capture_bingo_sets() from public;
drop trigger if exists capture_bingo_sets on public.live_material_snapshots;
create trigger capture_bingo_sets before insert on public.live_material_snapshots
 for each row when (new.body @? '$.blocks[*].game.sources[0]')
 execute function public.capture_bingo_sets();
commit;
