import { cabinetButtons, teacherLanguages } from "../_shared/telegramButtons.mjs";
// Supabase Edge Function: notify-student-balance
// Runs from pg_cron every minute. Uses LESSON_REMINDERS_CRON_SECRET
// and ENABLE_TELEGRAM_LESSON_REMINDERS, shared with lesson reminders.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const botToken = Deno.env.get("TELEGRAM_BOT_TOKEN");
const supabaseUrl = Deno.env.get("SUPABASE_URL");
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const cronSecret = Deno.env.get("LESSON_REMINDERS_CRON_SECRET");
const deliveryEnabled = Deno.env.get("ENABLE_TELEGRAM_LESSON_REMINDERS") === "true";
const queueEnabled = Deno.env.get("BALANCE_QUEUE_ENABLED") === "true";
const CHARGE_STATUSES = new Set(["conducted", "cancelled_charge"]);

function zonedTimestamp(date: string, time: string, timezone: string): number {
  const [year, month, day] = date.split("-").map(Number);
  const [hour, minute] = time.slice(0, 5).replace(".", ":").split(":").map(Number);
  if (![year, month, day, hour, minute].every(Number.isFinite)) return NaN;
  const target = Date.UTC(year, month - 1, day, hour, minute);
  let guess = target;
  for (let i = 0; i < 4; i++) {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).formatToParts(new Date(guess));
    const values = Object.fromEntries(parts.map((p) => [p.type, p.value]));
    const represented = Date.UTC(
      Number(values.year), Number(values.month) - 1, Number(values.day),
      Number(values.hour), Number(values.minute),
    );
    const correction = target - represented;
    guess += correction;
    if (correction === 0) break;
  }
  return guess;
}

async function fetchAll(query: any): Promise<any[]> {
  const pageSize = 1000;
  const rows: any[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await query.range(offset, offset + pageSize - 1);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < pageSize) break;
  }
  return rows;
}

// Limit URL size and paginate in primary-key order. The atomic claim below
// remains authoritative even if another cron invocation races this snapshot.
function eventKey(lessonId: unknown, studentId: unknown): string {
  return JSON.stringify([String(lessonId), String(studentId)]);
}

async function loadProcessedEvents(db: any, lessons: any[]): Promise<Set<string>> {
  const ids = [...new Set(lessons.map(lesson => lesson.id))];
  const processed = new Set<string>();
  for (let i = 0; i < ids.length; i += 100) {
    const rows = await fetchAll(
      db.from("telegram_balance_processed_events")
        .select("lesson_id,student_id")
        .in("lesson_id", ids.slice(i, i + 100))
        .order("lesson_id", { ascending: true })
        .order("student_id", { ascending: true })
    );
    for (const row of rows) processed.add(eventKey(row.lesson_id, row.student_id));
  }
  return processed;
}

async function sendTelegram(chatId: string | number, text: string, buttons: object, queued = false) {
  const response = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text, ...buttons, disable_web_page_preview: true }),
    ...(queued ? { signal: AbortSignal.timeout(10000) } : {}),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.ok) {
    // A provider error document with a definitive 4xx rejection is retryable.
    // Timeouts, proxy errors and lost acknowledgements are ambiguous.
    const rejected = queued && response.status >= 400 && response.status < 500 &&
      response.status !== 408 && result.ok === false && result.error_code === response.status;
    throw Object.assign(new Error("Telegram sendMessage failed"), { rejected });
  }
}

function classify(balance: number, price: number) {
  if (balance < 0) return { type: "debt", remaining: Math.floor(balance / price) };
  if (balance <= 0) return { type: "empty", remaining: 0 };
  const remaining = Math.floor((balance + 1e-9) / price);
  if (remaining < 1) return { type: "less_than_one", remaining };
  if (remaining <= 2) return { type: "low", remaining };
  return null;
}

function formatMoney(value: number) {
  return new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(value);
}

function notificationText(studentName: string, balance: number, price: number, state: any) {
  const money = formatMoney(Math.abs(balance));
  const remaining = state.remaining;
  if (state.type === "debt") {
    return "🚩 Outstanding balance: " + studentName + " owes " + money + " BYN.\n\n🚩 Задолженность ученика " + studentName + ": " + money + " BYN.";
  }
  if (state.type === "empty") {
    return "⚠️ " + studentName + " has run out of lesson funds. Balance: 0 BYN.\n\n⚠️ У ученика " + studentName + " закончились средства на занятия. Баланс: 0 BYN.";
  }
  if (state.type === "less_than_one") {
    return "⚠️ " + studentName + " has " + money + " BYN left — less than one lesson (" + formatMoney(price) + " BYN).\n\n⚠️ У ученика " + studentName + " осталось " + money + " BYN — этого меньше чем на одно занятие стоимостью " + formatMoney(price) + " BYN.";
  }
  return "🔔 " + studentName + " has " + money + " BYN left — enough for " + remaining + " more lesson(s).\n\n🔔 У ученика " + studentName + " осталось " + money + " BYN — хватит ещё на " + remaining + " занятий.";
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  if (!supabaseUrl || !serviceKey || !cronSecret || !botToken) {
    return new Response("Server configuration error", { status: 500 });
  }
  if (req.headers.get("x-cron-secret") !== cronSecret) {
    return new Response("Unauthorized", { status: 401 });
  }

  const queueRequest = req.headers.get("x-balance-mode") === "queue";
  if (queueRequest !== queueEnabled) return new Response("Worker mode conflict", { status: 409 });

  const db = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
  const languageFor = teacherLanguages(db);
  const now = Date.now();
  const from = new Date(now - 4 * 86400000).toISOString().slice(0, 10);
  const to = new Date(now + 1 * 86400000).toISOString().slice(0, 10);

  let job: { lesson_id: number; version: string; lease_token: string } | undefined;
  let retryJob = true;
  try {
    if (queueRequest) {
      // Dry run must never consume the queue or reserve a delivery.
      if (!deliveryEnabled) return new Response("Queue delivery disabled", { status: 503 });
      const { data, error } = await db.rpc("pp497_claim");
      if (error) throw error;
      job = data?.[0];
      if (!job) return Response.json({ ok: true, considered: 0 });
    }
    const candidateQuery =
      db.from("lessons")
        .select("id,student_id,student,date,time,timezone,duration,status,group_id,teacher_id,price")
        .in("status", ["conducted", "cancelled_charge"])
        .gte("date", from).lte("date", to)
        .order("date", { ascending: true }).order("id", { ascending: true });
    const candidates = await fetchAll(job ? candidateQuery.eq("id", job.lesson_id) : candidateQuery);
    const stopBy = now + 80000;

    let considered = 0;
    let sent = 0;
    let skipped = 0;
    let dryRun = 0;
    const errors: string[] = [];

    const eligible = candidates.filter(lesson => {
      const end = zonedTimestamp(
        lesson.date, lesson.time || "11:00", lesson.timezone || "Europe/Minsk",
      ) + Math.max(1, Number(lesson.duration) || 60) * 60000;
      return Number.isFinite(end) && end <= now - 5 * 60000;
    });
    // Fail closed on a failed lookup; a later cron invocation retries.
    const processed = await loadProcessedEvents(db, eligible);

    for (const lesson of eligible) {
      let members: any[] = [];
      if (lesson.group_id) {
        const { data, error } = await db.from("lesson_members")
          .select("student_id,price,charged,attendance_status")
          .eq("lesson_id", lesson.id);
        if (error) { errors.push(`members:${lesson.id}`); continue; }
        members = (data ?? []).filter((m: any) =>
          m.student_id && m.charged !== false && m.attendance_status !== "cancelled_free"
        );
      } else if (lesson.student_id) {
        members = [{ student_id: lesson.student_id, price: lesson.price, charged: true }];
      }

      for (const member of members) {
        if (job && Date.now() >= stopBy) { errors.push("queue-budget"); break; }
        considered++;
        const key = eventKey(lesson.id, member.student_id);
        if (processed.has(key)) { skipped++; continue; }

        // An explicit nonpositive lesson or member price already fails the price check.
        // Leave null prices to the existing student-price fallback.
        if (member.price != null && Number(member.price) <= 0) { skipped++; continue; }

        const { data: student, error: studentError } = await db.from("students")
          .select("id,name,price,native_language,telegram_chat_id,telegram_notify_balance,archived,teacher_id")
          .eq("id", member.student_id)
          .eq("teacher_id", lesson.teacher_id)
          .maybeSingle();
        if (studentError || !student || student.archived) {
          skipped++;
          if (studentError) errors.push(`student:${member.student_id}`);
          continue;
        }

        const price = Number(member.price ?? student.price ?? 0);
        if (!(price > 0)) { skipped++; continue; }

        const [studentPayments, studentLessons, groupMemberships] = await Promise.all([
          fetchAll(db.from("payments").select("amount").eq("student_id", student.id)),
          fetchAll(db.from("lessons").select("id,status,student_id,group_id,price").eq("teacher_id", lesson.teacher_id)),
          fetchAll(db.from("lesson_members").select("lesson_id,student_id,price,charged").eq("student_id", student.id)),
        ]);

        const income = studentPayments.reduce((sum: number, p: any) => sum + Number(p.amount || 0), 0);
        const memberByLesson = new Map(groupMemberships.map((m: any) => [String(m.lesson_id), m]));
        let expenses = 0;
        for (const item of studentLessons) {
          if (!CHARGE_STATUSES.has(item.status)) continue;
          if (!item.group_id && String(item.student_id || "") === String(student.id)) {
            expenses += Number(item.price || 0);
          } else if (item.group_id) {
            const m: any = memberByLesson.get(String(item.id));
            if (m && m.charged !== false) expenses += Number(m.price ?? student.price ?? 0);
          }
        }

        const balance = income - expenses;
        const state = classify(balance, price);
        const stateKey = state ? `${state.type}:${state.remaining}` : "ok";

        // Claim this lesson/student event once. Old lessons are never replayed on
        // every cron tick, even when the student's current balance is unchanged.
        const { data: eventClaim, error: eventError } = job ? { data: true, error: null } : await db.from("telegram_balance_processed_events")
          .upsert({ lesson_id: lesson.id, student_id: student.id },
            { onConflict: "lesson_id,student_id", ignoreDuplicates: true })
          .select("lesson_id")
          .maybeSingle();
        if (eventError) {
          errors.push(`event-claim:${lesson.id}:${student.id}`);
          continue;
        }
        // No returned row means another invocation already owns the event.
        if (!eventClaim) { processed.add(key); skipped++; continue; }

        const { data: previousState, error: stateReadError } = await db
          .from("telegram_student_balance_state")
          .select("last_state")
          .eq("student_id", student.id)
          .eq("teacher_id", lesson.teacher_id)
          .maybeSingle();
        if (stateReadError) {
          if (!job) await db.from("telegram_balance_processed_events").delete()
            .eq("lesson_id", lesson.id).eq("student_id", student.id);
          errors.push(`state-read:${student.id}`);
          continue;
        }

        const recordProcessed = async (updateState = false) => {
          if (!job) return;
          const result = await db.rpc("pp497_complete_member", {
            p_lesson_id: lesson.id, p_version: job.version, p_token: job.lease_token,
            p_student_id: student.id, p_teacher_id: lesson.teacher_id,
            p_state: updateState ? stateKey : null, p_balance: balance,
          });
          if (result.error || !result.data) errors.push("queue-processed");
        };

        // Same warning state means no repeat. A balance above the threshold
        // resets the state so a later drop can notify again.
        if ((previousState?.last_state || "ok") === stateKey) {
          await recordProcessed();
          skipped++;
          continue;
        }

        const recipients: Array<{ type: "student" | "teacher"; chatId: string | number }> = [];
        if (student.telegram_chat_id && student.telegram_notify_balance !== false) {
          recipients.push({ type: "student", chatId: student.telegram_chat_id });
        }
        const { data: teacher, error: teacherError } = await db.from("profiles")
          .select("telegram_chat_id")
          .eq("id", lesson.teacher_id)
          .maybeSingle();
        if (teacherError) {
          errors.push(`teacher:${lesson.teacher_id}`);
        } else if (teacher?.telegram_chat_id) {
          recipients.push({ type: "teacher", chatId: teacher.telegram_chat_id });
        }
        if (!state || !recipients.length) {
          if (job) {
            if (!teacherError) await recordProcessed(true);
            continue;
          }
          const { error: stateSaveError } = await db.from("telegram_student_balance_state")
            .upsert({
              student_id: student.id,
              teacher_id: lesson.teacher_id,
              last_state: stateKey,
              last_balance: balance,
              updated_at: new Date().toISOString(),
            }, { onConflict: "student_id,teacher_id" });
          if (stateSaveError) errors.push(`state-save:${student.id}`);
          if (!recipients.length) skipped++;
          continue;
        }

        const message = notificationText(student.name || "Ученик", balance, price, state);
        let deliveryFailed = !!job && !!teacherError;
        for (const recipient of recipients) {
          if (!deliveryEnabled) {
            dryRun++;
            continue;
          }

          const buttons = cabinetButtons(recipient.type === "teacher"
            ? await languageFor(lesson.teacher_id) : student.native_language, student.id);
          if (job) {
            if (Date.now() >= stopBy) { deliveryFailed = true; break; }
            const { data: attempt, error } = await db.rpc("pp497_begin_delivery", {
              p_lesson_id: lesson.id, p_version: job.version, p_token: job.lease_token,
              p_student_id: student.id, p_teacher_id: lesson.teacher_id,
              p_recipient: recipient.type, p_kind: state.type,
              p_balance: balance, p_remaining: state.remaining,
            });
            if (error) { deliveryFailed = true; errors.push("queue-delivery-reservation"); continue; }
            if (!attempt) continue;
            try {
              await sendTelegram(recipient.chatId, message, buttons, true);
            } catch (error) {
              if ((error as { rejected?: boolean })?.rejected) {
                const rejected = await db.rpc("pp497_resolve_delivery", { p_attempt: attempt, p_outcome: "rejected" });
                if (rejected.error || !rejected.data) errors.push("queue-rejection-ack");
                deliveryFailed = true;
              }
              // Unknown retains its legacy receipt and is never retried automatically.
              continue;
            }
            sent++;
            const ack = await db.rpc("pp497_resolve_delivery", { p_attempt: attempt, p_outcome: "confirmed" });
            if (ack.error || !ack.data) errors.push("queue-send-ack");
            continue;
          }

          const { data: claim, error: claimError } = await db.from("telegram_balance_notifications")
            .upsert({
              lesson_id: lesson.id,
              student_id: student.id,
              teacher_id: lesson.teacher_id,
              recipient_type: recipient.type,
              notification_type: state.type,
              balance,
              remaining_lessons: state.remaining,
            }, { onConflict: "lesson_id,student_id,recipient_type", ignoreDuplicates: true })
            .select("id")
            .maybeSingle();

          if (claimError) {
            errors.push(`dedupe:${lesson.id}:${student.id}:${recipient.type}`);
            deliveryFailed = true;
            continue;
          }
          if (!claim) continue;

          try {
            await sendTelegram(recipient.chatId, message, buttons);
            sent++;
          } catch (error) {
            await db.from("telegram_balance_notifications").delete().eq("id", claim.id);
            errors.push(`send:${lesson.id}:${student.id}:${recipient.type}`);
            deliveryFailed = true;
            console.error("Balance notification delivery failed", error);
          }
        }

        if (deliveryFailed) {
          if (job) { errors.push("queue-delivery-retry"); continue; }
          await db.from("telegram_balance_processed_events").delete()
            .eq("lesson_id", lesson.id).eq("student_id", student.id);
        } else if (job) {
          await recordProcessed(true);
        } else {
          const { error: stateSaveError } = await db.from("telegram_student_balance_state")
            .upsert({
              student_id: student.id,
              teacher_id: lesson.teacher_id,
              last_state: stateKey,
              last_balance: balance,
              updated_at: new Date().toISOString(),
            }, { onConflict: "student_id,teacher_id" });
          if (stateSaveError) errors.push(`state-save:${student.id}`);
        }
      }
    }

    retryJob = errors.length > 0;
    return new Response(JSON.stringify({
      ok: true, delivery_enabled: deliveryEnabled, considered, sent, dry_run: dryRun, skipped, errors,
    }), { headers: { "Content-Type": "application/json" } });
  } catch (error) {
    console.error("Balance notification job failed", error);
    return new Response(JSON.stringify({ ok: false, error: "Balance notification job failed" }), {
      status: 500, headers: { "Content-Type": "application/json" },
    });
  } finally {
    if (job) {
      try {
        const { error } = await db.rpc("pp497_finish", {
          p_lesson_id: job.lesson_id, p_version: job.version, p_token: job.lease_token, p_retry: retryJob,
        });
        if (error) console.error("Balance queue completion failed");
      } catch {
        console.error("Balance queue completion failed");
      }
    }
  }
});
