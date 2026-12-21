do $$
begin
 if has_function_privilege('anon','public.get_lesson_feedback_context(bigint)','execute')
 or not has_function_privilege('authenticated','public.get_lesson_feedback_context(bigint)','execute')
 or public.get_lesson_feedback_context(-1) is not null then raise exception 'Unexpected access';end if;
end $$;
