begin;
-- Keep dictionary preferences independent. Older records with no explicit
-- supported language stay editable and receive no student notifications.
alter table public.students add column notification_language text
  check (notification_language in ('ru','en','pl'));
update public.students set notification_language=native_language
where native_language in ('ru','en','pl');
commit;
