import { cabinetButtons } from "../_shared/telegramButtons.mjs";
// Supabase Edge Function: notify-lesson-change
// Sends schedule-change notifications only after an authenticated teacher explicitly confirms.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const botToken = Deno.env.get("TELEGRAM_BOT_TOKEN")!;

function formatDate(date: string, time: string) {
  // The lesson date and time are already stored in the teacher's local timezone.
  // Formatting them as UTC and converting again would shift the displayed time.
  const [year, month, day] = date.split("-").map(Number);
  const monthName = new Intl.DateTimeFormat("ru-RU", { month: "long" })
    .format(new Date(Date.UTC(year, month - 1, day, 12)));
  return `${day} ${monthName} в ${time.slice(0, 5)}`;
}

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function send(chatId: string | number, text: string, buttons: object = {}) {
  const response = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text, ...buttons, disable_web_page_preview: true })
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.ok) throw new Error("Telegram sendMessage failed");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);
  if (!supabaseUrl || !serviceKey || !botToken) return jsonResponse({ error: "Server configuration error" }, 500);

  const authorization = req.headers.get("Authorization") || "";
  const authClient = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY") || "", {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false }
  });
  const { data: { user }, error: authError } = await authClient.auth.getUser();
  if (authError || !user) return jsonResponse({ error: "Unauthorized" }, 401);
  const {data:access,error:accessError}=await authClient.rpc("get_platform_access_state");
  if(accessError||access?.access_status!=="active")return jsonResponse({error:"Teacher account is not active"},403);

  const body = await req.json().catch(() => null);
  const event = body?.event;
  const isDeleted = event === "deleted";
  const deletedLessons = Array.isArray(body?.deleted_lessons) ? body.deleted_lessons.slice(0, 100) : [];
  const ids = Array.isArray(body?.lesson_ids) ? [...new Set(body.lesson_ids.map(String))].slice(0, 100) : [];
  if (!["created", "updated", "rescheduled", "cancelled", "deleted"].includes(event) || (isDeleted ? !deletedLessons.length : !ids.length)) {
    return jsonResponse({ error: "Invalid lesson payload or event" }, 400);
  }

  const db = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

  // A recurring-series deletion is one user action: send one consolidated
  // Telegram message per student, not one message for every removed lesson.
  if (isDeleted) {
    const lessonsByStudent = new Map<string, Array<{ date: string; time: string }>>();
    const invalid: any[] = [];
    for (const item of deletedLessons) {
      const lessonId = String(item?.lesson_id || "");
      const date = String(item?.date || "");
      const time = String(item?.time || "");
      const studentIds = Array.isArray(item?.student_ids) ? [...new Set(item.student_ids.map(String))] : [];
      if (!lessonId || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !time || !studentIds.length) {
        invalid.push({ lesson_id: lessonId, sent: 0, failed: 0, skipped_count: 1, skipped: "invalid_deleted_snapshot" });
        continue;
      }
      for (const studentId of studentIds) {
        const list = lessonsByStudent.get(studentId) || [];
        if (!list.some(x => x.date === date && x.time === time)) list.push({ date, time });
        lessonsByStudent.set(studentId, list);
      }
    }
    const studentIds = [...lessonsByStudent.keys()];
    if (!studentIds.length) return jsonResponse({ ok: true, results: invalid });
    const { data: students, error } = await db.from("students")
      .select("id,name,native_language,telegram_chat_id,telegram_notify_changes")
      .eq("teacher_id", user.id).in("id", studentIds);
    if (error) {
      console.error("Deleted-series students lookup failed", error);
      return jsonResponse({ ok: true, results: [...invalid, { sent: 0, failed: 1, skipped_count: 0, error: "students_lookup_failed" }] });
    }
    const results = [...invalid];
    for (const studentId of studentIds) {
      const student = (students || []).find((x: any) => String(x.id) === studentId);
      if (!student) {
        results.push({ student_id: studentId, sent: 0, failed: 0, skipped_count: 1, skipped: "no_students_found" });
        continue;
      }
      if (!student.telegram_chat_id || student.telegram_notify_changes === false) {
        results.push({ student_id: studentId, sent: 0, failed: 0, skipped_count: 1, skipped: "notifications_disabled" });
        continue;
      }
      const dates = (lessonsByStudent.get(studentId) || [])
        .sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
      const first = dates[0];
      const last = dates[dates.length - 1];
      const uniqueTimes = [...new Set(dates.map(x => x.time.slice(0, 5)))];
      const weekdayOrder = [1, 2, 3, 4, 5, 6, 0];
      const weekdays = [...new Set(dates.map(x => new Date(x.date + "T12:00:00Z").getUTCDay()))]
        .sort((a, b) => weekdayOrder.indexOf(a) - weekdayOrder.indexOf(b));
      const enDays = weekdays.map(day => new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" }).format(new Date(Date.UTC(2026, 0, 4 + day, 12))));
      const ruDays = weekdays.map(day => new Intl.DateTimeFormat("ru-RU", { weekday: "short", timeZone: "UTC" }).format(new Date(Date.UTC(2026, 0, 4 + day, 12))));
      const enDate = (value: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(value + "T12:00:00Z"));
      const ruDate = (value: string) => new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(value + "T12:00:00Z"));
      const timeEn = uniqueTimes.length === 1 ? ` at ${uniqueTimes[0]}` : ` (times: ${uniqueTimes.join(", ")})`;
      const timeRu = uniqueTimes.length === 1 ? ` в ${uniqueTimes[0]}` : ` (время: ${uniqueTimes.join(", ")})`;
      const scheduleEn = `${enDays.join("/")}${timeEn}`;
      const scheduleRu = `${ruDays.join("/")}${timeRu}`;
      const message = `Hello, ${student.name || "there"}! ${dates.length} lessons have been removed from your schedule: ${scheduleEn}, ${enDate(first.date)}–${enDate(last.date)}.\n\nЗдравствуйте, ${student.name || ""}! Из вашего расписания удалено занятий: ${dates.length}. ${scheduleRu}, ${ruDate(first.date)}–${ruDate(last.date)}.`;
      try {
        await send(student.telegram_chat_id, message, cabinetButtons(student.native_language, student.id));
        results.push({ student_id: studentId, sent: 1, failed: 0, skipped_count: 0, recipients: 1, lessons: dates.length });
      } catch (e) {
        console.error("Consolidated deletion notification failed", studentId, e);
        results.push({ student_id: studentId, sent: 0, failed: 1, skipped_count: 0, recipients: 1, lessons: dates.length });
      }
    }
    return jsonResponse({ ok: true, results });
  }

  const results: any[] = [];
  const items = ids.map((id: string) => ({ id }));


  for (const item of items) {
    let lesson: any;
    let recipients: any[] = [];
    const memberChargeByStudent = new Map<string, boolean>();
    if (isDeleted) {
      if (!item.id || !/^\d{4}-\d{2}-\d{2}$/.test(item.date) || !item.time || !item.student_ids.length) {
        results.push({ lesson_id: item.id, sent: 0, failed: 0, skipped_count: 1, skipped: "invalid_deleted_snapshot" });
        continue;
      }
      const { data, error } = await db.from("students").select("id,name,native_language,telegram_chat_id,telegram_notify_changes")
        .eq("teacher_id", user.id).in("id", item.student_ids);
      if (error) {
        console.error("Deleted-lesson students lookup failed", item.id, error);
        results.push({ lesson_id: item.id, sent: 0, failed: 1, skipped_count: 0, error: "students_lookup_failed" });
        continue;
      }
      recipients = data || [];
      lesson = { id: item.id, date: item.date, time: item.time };
    } else {
      const { data, error } = await db.from("lessons").select("id,student,student_id,group_id,date,time,timezone,teacher_id,status")
        .eq("id", item.id).eq("teacher_id", user.id).maybeSingle();
      if (error) {
        console.error("Lesson lookup failed", item.id, error);
        results.push({ lesson_id: item.id, sent: 0, failed: 1, skipped_count: 0, error: "lesson_lookup_failed" });
        continue;
      }
      if (!data) {
        results.push({ lesson_id: item.id, sent: 0, failed: 0, skipped_count: 1, skipped: "lesson_not_found" });
        continue;
      }
      lesson = data;
      if (lesson.group_id) {
        const { data: members, error: membersError } = await db.from("lesson_members").select("student_id,charged").eq("lesson_id", lesson.id).eq("teacher_id", user.id);
        if (membersError) {
          console.error("Lesson members lookup failed", lesson.id, membersError);
          results.push({ lesson_id: item.id, sent: 0, failed: 1, skipped_count: 0, error: "lesson_members_lookup_failed" });
          continue;
        }
        const memberIds = [...new Set((members || []).map((m: any) => {
          memberChargeByStudent.set(String(m.student_id), m.charged !== false);
          return String(m.student_id);
        }).filter(Boolean))];
        if (!memberIds.length) {
          results.push({ lesson_id: item.id, sent: 0, failed: 0, skipped_count: 1, skipped: "no_lesson_members" });
          continue;
        }
        const { data: students, error: studentsError } = await db.from("students").select("id,name,native_language,telegram_chat_id,telegram_notify_changes")
          .eq("teacher_id", user.id).in("id", memberIds);
        if (studentsError) {
          console.error("Group students lookup failed", lesson.id, studentsError);
          results.push({ lesson_id: item.id, sent: 0, failed: 1, skipped_count: 0, error: "students_lookup_failed" });
          continue;
        }
        recipients = students || [];
      } else if (lesson.student_id) {
        const { data: students, error: studentsError } = await db.from("students").select("id,name,native_language,telegram_chat_id,telegram_notify_changes")
          .eq("teacher_id", user.id).eq("id", lesson.student_id);
        if (studentsError) {
          console.error("Student lookup failed", lesson.id, studentsError);
          results.push({ lesson_id: item.id, sent: 0, failed: 1, skipped_count: 0, error: "students_lookup_failed" });
          continue;
        }
        recipients = students || [];
      } else {
        results.push({ lesson_id: item.id, sent: 0, failed: 0, skipped_count: 1, skipped: "lesson_has_no_student" });
        continue;
      }
      if (!recipients.length) {
        results.push({ lesson_id: item.id, sent: 0, failed: 0, skipped_count: 1, skipped: "no_students_found" });
        continue;
      }
    }

    const dateTime = formatDate(lesson.date, lesson.time);
    let message = "";
    if (event === "created") message = `Hello! 👋\nA new lesson has been added to your schedule: ${dateTime}.\nSee you in class! 😊\n\nЗдравствуйте! 👋\nВ расписании появилось новое занятие: ${dateTime}.\nДо встречи! 😊`;
    else if (event === "rescheduled") message = `Hello! 👋\nYour lesson has been rescheduled to ${dateTime}. No lesson fee will be deducted for this change.\n\nЗдравствуйте! 👋\nВаше занятие перенесено на ${dateTime}. Средства за это изменение списываться не будут.`;
    else if (event === "cancelled") {
      const charged = lesson.status === "cancelled_charge";
      const paymentEn = charged ? "The lesson fee will be deducted from your balance." : "No lesson fee will be deducted.";
      const paymentRu = charged ? "Стоимость занятия будет списана с вашего баланса." : "Средства за занятие списываться не будут.";
      message = `Hello!\nYour lesson scheduled for ${dateTime} has been cancelled. ${paymentEn}\n\nЗдравствуйте!\nЗанятие, запланированное на ${dateTime}, отменено. ${paymentRu}`;
    }
    else if (event === "deleted") message = `Hello!\nYour lesson scheduled for ${dateTime} has been removed from the schedule.\n\nЗдравствуйте!\nЗанятие ${dateTime} удалено из расписания.`;
    else message = `Hello! 👋\nYour lesson schedule has been updated: ${dateTime}.\n\nЗдравствуйте! 👋\nИнформация о занятии изменена: ${dateTime}.`;

    let sent = 0;
    let failed = 0;
    let skipped_count = 0;
    for (const student of recipients) {
      if (!student.telegram_chat_id || student.telegram_notify_changes === false) { skipped_count++; continue; }
      let studentMessage = message;
      if (event === "cancelled") {
        const charged = lesson.group_id
          ? memberChargeByStudent.get(String(student.id)) !== false
          : lesson.status === "cancelled_charge";
        const paymentEn = charged ? "The lesson fee will be deducted from your balance." : "No lesson fee will be deducted.";
        const paymentRu = charged ? "Стоимость занятия будет списана с вашего баланса." : "Средства за занятие списываться не будут.";
        studentMessage = `Hello!\nYour lesson scheduled for ${dateTime} has been cancelled. ${paymentEn}\n\nЗдравствуйте!\nЗанятие, запланированное на ${dateTime}, отменено. ${paymentRu}`;
      }
      try {
        await send(student.telegram_chat_id, studentMessage, cabinetButtons(student.native_language, student.id));
        sent++;
      } catch (e) {
        failed++;
        console.error("Notification failed", lesson.id, student.id, e);
      }
    }
    results.push({ lesson_id: lesson.id, sent, failed, skipped_count, recipients: recipients.length });
  }
  return jsonResponse({ ok: true, results });
});
