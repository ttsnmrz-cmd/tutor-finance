-- Extend the level check from 060_filler_questions without rewriting saved banks.
alter table public.filler_question_banks
 drop constraint filler_question_banks_level_check,
 add constraint filler_question_banks_level_check
  check (level in ('All','A1','A2','B1','B2','C1','C2'));
