-- Applied and verified in production on 2026-11-29.
BEGIN;
REVOKE TRUNCATE, TRIGGER, REFERENCES
ON TABLE public.telegram_balance_notifications,
 public.telegram_balance_processed_events,
 public.telegram_payment_notifications,
 public.telegram_student_balance_state
FROM anon, authenticated;
COMMIT;
