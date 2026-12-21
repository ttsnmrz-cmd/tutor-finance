-- Synthetic projection regression. No lesson or account data required.
do $$
declare
 plan jsonb:='{"title":"Past tense","cefr":"A2","objectives":[{"text":"Describe yesterday"}],
 "vocabulary":"not automatically new","blocks":[
 {"id":"a","scope":"lesson","title":"Timeline"},
 {"id":"b","scope":"lesson","title":"Opened only"},
 {"id":"c","scope":"lesson","title":"Unchecked"},
 {"id":"d","scope":"reserve","title":"Unopened reserve"},
 {"id":"e","scope":"lesson","reserveForLesson":true,"title":"Hidden reserve"},
 {"id":"f","scope":"homework","title":"Homework"},
 {"id":"g","scope":"lesson","title":"Empty check"}]}';
 result jsonb;
begin
 result:=public.feedback_context_fields(plan,'{"a:checked":true,"a:answers":{"0":0},
 "b:checked":false,"c:answers":{"0":"text"},"d:checked":true,"d:answers":[1],
 "e:checked":true,"e:answers":[1],"f:checked":true,"f:answers":[1],"g:checked":true,"g:answers":{}}');
 if result is distinct from '{"title":"Past tense","level":"A2","goal":"Describe yesterday","completed":["Timeline"]}'::jsonb
 then raise exception 'Unexpected context fields';end if;
 if public.feedback_context_fields(plan,null)->'completed' is distinct from '[]'::jsonb
 then raise exception 'Guessed completion';end if;
 if has_function_privilege('anon','public.get_lesson_feedback_context(bigint)','execute')
 or has_function_privilege('authenticated','public.feedback_context_fields(jsonb,jsonb)','execute')
 or public.get_lesson_feedback_context(-1) is not null then raise exception 'Unexpected access';end if;
end $$;
