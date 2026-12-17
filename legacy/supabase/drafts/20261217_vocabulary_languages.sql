-- Existing CRM staging schema. Keep all previously supported values.
alter table public.students drop constraint crm_learning_language,
 add constraint crm_learning_language check (learning_language in ('en','pl','de','es','fr','other'));
-- Only the active dictionary is exposed to legacy readers, imports and practice.
create table public.student_vocabulary_inactive (
 student_id uuid references public.student_vocabulary_documents(student_id) on delete cascade,
 language text not null, words jsonb not null, meanings jsonb not null,
 metadata jsonb, sources jsonb, primary key(student_id,language)
);
alter table public.student_vocabulary_inactive enable row level security;
revoke all on public.student_vocabulary_inactive from public,anon,authenticated;

create function public.switch_student_dictionary() returns trigger
language plpgsql security definer set search_path='' as $$
declare d public.student_vocabulary_documents; target public.student_vocabulary_inactive;
begin
 -- Serialize with the token resolver. Bump revision even for an empty document.
 insert into public.student_vocabulary_documents(student_id,words,revision)
 values(new.id,'[]',0) on conflict do nothing;
 select * into strict d from public.student_vocabulary_documents where student_id=new.id for update;
 -- First assignment adopts existing words. Unsetting moves them into storage.
 if old.learning_language is not null and old.learning_language is distinct from new.learning_language then
  insert into public.student_vocabulary_inactive
  select new.id,old.learning_language,d.words,d.meaning_groups,
   (select jsonb_agg(m) from public.student_vocabulary_word_metadata m where student_id=new.id),
   (select jsonb_agg(s) from public.student_vocabulary_word_sources s where student_id=new.id);
 end if;
 if old.learning_language is distinct from new.learning_language then
  delete from public.student_vocabulary_inactive where student_id=new.id and language=new.learning_language returning * into target;
 end if;
 if target.language is not null or (old.learning_language is not null and old.learning_language is distinct from new.learning_language) then
  if old.learning_language is null and d.words<>'[]'::jsonb then
   raise exception 'Assign unclassified words before restoring an existing dictionary' using errcode='PT409';
  end if;
  update public.student_vocabulary_documents set words=coalesce(target.words,'[]'),meaning_groups=coalesce(target.meanings,'{}'),
   revision=revision+1,updated_at=now() where student_id=new.id;
  delete from public.student_vocabulary_word_metadata where student_id=new.id;
  insert into public.student_vocabulary_word_metadata select * from jsonb_populate_recordset(null::public.student_vocabulary_word_metadata,target.metadata);
  insert into public.student_vocabulary_word_sources select * from jsonb_populate_recordset(null::public.student_vocabulary_word_sources,target.sources);
 else
  update public.student_vocabulary_documents set revision=revision+1 where student_id=new.id;
 end if;
 return new;
end;$$;
revoke all on function public.switch_student_dictionary() from public,anon,authenticated;
create trigger student_dictionary_languages after update of learning_language,native_language on public.students
 for each row when (old.learning_language is distinct from new.learning_language or old.native_language is distinct from new.native_language)
 execute function public.switch_student_dictionary();
CREATE OR REPLACE FUNCTION public.get_secure_student_vocabulary_v2(p_access_token uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE sid uuid:=public.notebook_token_student(p_access_token); result jsonb; lang text; study text;
BEGIN
 SELECT s.native_language,s.learning_language INTO lang,study FROM public.students s WHERE s.id=sid;
 SELECT jsonb_build_object('words',d.words,'meaningGroups',d.meaning_groups,'revision',d.revision)
 INTO result FROM public.student_vocabulary_documents d WHERE d.student_id=sid;
 RETURN coalesce(result,jsonb_build_object('words','[]'::jsonb,'meaningGroups','{}'::jsonb,'revision',0))||jsonb_build_object('nativeLanguage',case when lang in ('en','ru','pl') then lang end,'learningLanguage',study);
END;$$;
-- CREATE OR REPLACE retains the previously verified EXECUTE grants.
NOTIFY pgrst,'reload schema';
