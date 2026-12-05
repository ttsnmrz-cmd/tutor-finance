// Real PostgREST contract test, isolated synthetic data only. No Supabase project or Telegram.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const base = "http://127.0.0.1:3000";
const student_id = "11111111-1111-4111-8111-111111111111";
const teacher_id = "22222222-2222-4222-8222-222222222222";
const db = createClient(base, "fixture-only", {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  global: { fetch: (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.origin !== base || !url.pathname.startsWith("/rest/v1/")) {
      throw new Error("Non-fixture HTTP request blocked");
    }
    url.pathname = url.pathname.slice("/rest/v1".length);
    const headers = new Headers(init?.headers);
    headers.delete("authorization");
    headers.delete("apikey");
    return fetch(url, { ...init, headers });
  }},
});
function check(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message);
}
function event(lesson_id: number) {
  return db.from("telegram_balance_processed_events")
    .upsert({ lesson_id, student_id }, { onConflict: "lesson_id,student_id", ignoreDuplicates: true })
    .select("lesson_id").maybeSingle();
}
function recipient(lesson_id: number, recipient_type: string) {
  return db.from("telegram_balance_notifications")
    .upsert({ lesson_id, student_id, teacher_id, recipient_type, notification_type: "low", balance: 40, remaining_lessons: 1 },
      { onConflict: "lesson_id,student_id,recipient_type", ignoreDuplicates: true })
    .select("id").maybeSingle();
}
Deno.test("new event, duplicate event, and concurrent event return exactly one claim", async () => {
  const first = await event(1);
  check(!first.error && first.data?.lesson_id === 1, JSON.stringify(first.error));
  const duplicate = await event(1);
  check(!duplicate.error && duplicate.data === null, JSON.stringify(duplicate.error));
  const raced = await Promise.all([event(2), event(2)]);
  check(raced.every(r => !r.error), JSON.stringify(raced.map(r => r.error)));
  check(raced.filter(r => r.data !== null).length === 1, "concurrent claim must have one winner");
});
Deno.test("recipient dedupe is independent, a released recipient can be retried", async () => {
  const first = await recipient(1, "student");
  check(!first.error && first.data?.id, JSON.stringify(first.error));
  const duplicate = await recipient(1, "student");
  check(!duplicate.error && duplicate.data === null, JSON.stringify(duplicate.error));
  const teacher = await recipient(1, "teacher");
  check(!teacher.error && teacher.data?.id, JSON.stringify(teacher.error));
  const release = await db.from("telegram_balance_notifications").delete().eq("id", teacher.data.id);
  check(!release.error, JSON.stringify(release.error));
  const retry = await recipient(1, "teacher");
  check(!retry.error && retry.data?.id && retry.data.id !== teacher.data.id, JSON.stringify(retry.error));
  const preserved = await recipient(1, "student");
  check(!preserved.error && preserved.data === null, "successful recipient must not replay");
});
Deno.test("genuine foreign-key error is not suppressed by conflict handling", async () => {
  const invalid = await event(999);
  check(invalid.error?.code === "23503", JSON.stringify(invalid.error));
});
