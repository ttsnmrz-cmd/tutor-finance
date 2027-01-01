import * as notices from "../_shared/telegramText.mjs";
import { cabinetButtons, teacherLanguages } from "../_shared/telegramButtons.mjs";
// Supabase Edge Function: telegram-student-bot
// Required secrets: TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET,
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (provided by Supabase runtime).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const botToken = Deno.env.get("TELEGRAM_BOT_TOKEN");
const webhookSecret = Deno.env.get("TELEGRAM_WEBHOOK_SECRET");
const supabaseUrl = Deno.env.get("SUPABASE_URL");
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

const headers = { "Content-Type": "application/json" };

async function sendMessage(chatId: number, text: string, buttons: object = {}): Promise<number> {
  if (!botToken) throw new Error("Missing TELEGRAM_BOT_TOKEN");
  const response = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      chat_id: chatId,
      text,
      ...buttons,
      parse_mode: "HTML",
      disable_web_page_preview: true,
    }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.ok) {
    console.error("Telegram sendMessage failed", result);
    throw new Error("Telegram sendMessage failed");
  }
  return Number(result.result?.message_id);
}

const escapeHtml = (value: string) => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const connected = (lang: string) => ({
  en: "✅ Telegram is connected to ProfiProfit. You’ll receive notifications according to your settings.",
  ru: "✅ Telegram подключён к ProfiProfit. Уведомления будут приходить согласно вашим настройкам.",
  pl: "✅ Telegram został połączony z ProfiProfit. Powiadomienia będą wysyłane zgodnie z ustawieniami."
}[lang] ?? "");

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });

  if (!botToken || !webhookSecret || !supabaseUrl || !serviceKey) {
    console.error("Missing required environment configuration");
    return new Response("Server configuration error", { status: 500 });
  }

  const suppliedSecret = req.headers.get("x-telegram-bot-api-secret-token");
  if (suppliedSecret !== webhookSecret) return new Response("Unauthorized", { status: 401 });

  const update = await req.json().catch(() => null);
  const message = update?.message;
  const chatId = message?.chat?.id;
  const text = typeof message?.text === "string" ? message.text.trim() : "";
  if (!chatId) return new Response("ok");

  const db = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
  const languageFor = teacherLanguages(db);
  const clientLang = notices.teacherLocale(String(message?.from?.language_code ?? '').toLowerCase().split(/[-_]/)[0]);
  const pendingLanguage = (lang: string) => ({
    en:'✅ Telegram is connected to ProfiProfit. Notifications are off until your teacher selects a notification language.',
    ru:'✅ Telegram подключён к ProfiProfit. Уведомления отключены, пока преподаватель не выберет их язык.',
    pl:'✅ Telegram został połączony z ProfiProfit. Powiadomienia są wyłączone, dopóki nauczyciel nie wybierze ich języka.'
  }[lang] ?? '');
  const setupError = (lang: string) => ({
    en:"Could not connect Telegram. Please request a new connection link.",
    ru:"Не удалось подключить Telegram. Запросите новую ссылку.",
    pl:"Nie udało się połączyć z Telegramem. Poproś o nowy link."
  }[lang]!);
  const command = text.split(/\s+/, 1)[0].split("@")[0];

  // Support replies from the teacher: reply to a support notification in the bot chat.
  if (message?.reply_to_message?.message_id) {
    const { data: teacher } = await db.from("profiles").select("id,telegram_chat_id")
      .eq("telegram_chat_id", chatId).maybeSingle();
    if (teacher) {
      const lang = await languageFor(teacher.id);
      const { data: ticket } = await db.from("telegram_support_messages")
        .select("student_chat_id,student_id").eq("teacher_id", teacher.id)
        .eq("teacher_chat_id", chatId)
        .eq("support_message_id", message.reply_to_message.message_id).maybeSingle();
      if (ticket && text) {
        const safeReply = text.replace(/[&<>]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[ch]!));
        await sendMessage(Number(ticket.student_chat_id),
          `💬 ProfiProfit Support / Поддержка ProfiProfit\n\n${safeReply}`);
        await sendMessage(chatId, {en:"Your reply has been sent.",ru:"Ответ отправлен ученику.",pl:"Wysłano odpowiedź."}[lang]!);
      } else if (ticket) {
        await sendMessage(chatId, {en:"Please send your reply as text.",ru:"Отправьте ответ текстом.",pl:"Wyślij odpowiedź jako tekst."}[lang]!);
      }
      return new Response("ok");
    }
  }

  const parts = text.split(/\s+/, 2);
  const payload = parts.length > 1 ? parts[1] : "";

  if (command === "/stop" || command === "/disconnect") {
    const { data: linkedStudents } = await db.from("students")
      .select("id,name,teacher_id,notification_language,learning_language").eq("telegram_chat_id", chatId);
    if (linkedStudents?.length) {
      await db.from("students").update({ telegram_chat_id: null, telegram_connected_at: null })
        .eq("telegram_chat_id", chatId);
      for (const student of linkedStudents) {
        const { data: teacher } = await db.from("profiles").select("telegram_chat_id")
          .eq("id", student.teacher_id).maybeSingle();
        if (teacher?.telegram_chat_id) {
          const lang = await languageFor(student.teacher_id);
          const title = {en:"Telegram notifications disconnected",ru:"Уведомления Telegram отключены",pl:"Powiadomienia Telegram wyłączone"}[lang];
          await sendMessage(Number(teacher.telegram_chat_id), `⚠️ ${title}\n${escapeHtml(student.name)}`);
        }
      }
      const confirmation = notices.studentText(linkedStudents[0], (lang: string) => ({
        en:"Telegram notifications have been disconnected.",ru:"Уведомления Telegram отключены.",pl:"Powiadomienia Telegram zostały wyłączone."
      }[lang]));
      await sendMessage(chatId, confirmation || ({en:'Telegram notifications have been disconnected.',ru:'Уведомления Telegram отключены.',pl:'Powiadomienia Telegram zostały wyłączone.'}[clientLang] ?? ''));
      return new Response("ok");
    }
    await sendMessage(chatId, "No linked student account was found. / Подключённый аккаунт ученика не найден.");
    return new Response("ok");
  }
  // Messages from linked students are forwarded to their teacher as support requests.
  if (command !== "/start" && command !== "/stop" && command !== "/disconnect") {
    const { data: student } = await db.from("students")
      .select("id,name,teacher_id,notification_language,learning_language").eq("telegram_chat_id", chatId).maybeSingle();
    if (student) {
      const confirm = async (texts: Record<string,string>) => {
        const response = notices.studentText(student, (lang: string) => texts[lang]) || texts[clientLang];
        if (response) await sendMessage(chatId, response);
      };
      const { data: teacher } = await db.from("profiles").select("id,telegram_chat_id")
        .eq("id", student.teacher_id).maybeSingle();
      if (!teacher?.telegram_chat_id) {
        await confirm({en:"Support is temporarily unavailable.",ru:"Поддержка временно недоступна.",pl:"Pomoc jest tymczasowo niedostępna."});
        return new Response("ok");
      }
      if (!text) {
        await confirm({en:"Please send your question as text.",ru:"Отправьте вопрос текстом.",pl:"Wyślij pytanie jako tekst."});
        return new Response("ok");
      }
      const safeName = student.name.replace(/[&<>]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[ch]!));
      const safeText = text.replace(/[&<>]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[ch]!));
      const lang = await languageFor(student.teacher_id);
      const heading = {en:"Support request",ru:"Запрос в поддержку",pl:"Zgłoszenie do pomocy technicznej"}[lang];
      const hint = {en:"Reply to this message to answer the student.",ru:"Ответьте на это сообщение, чтобы написать ученику.",pl:"Odpowiedz na tę wiadomość, aby napisać do ucznia."}[lang];
      const teacherMessageId = await sendMessage(Number(teacher.telegram_chat_id),
        `💬 <b>${heading}</b> · ${safeName}\n\n${safeText}\n\n<i>${hint}</i>`);
      const { error: ticketError } = await db.from("telegram_support_messages").insert({
        teacher_id: teacher.id, student_id: student.id, student_chat_id: chatId,
        teacher_chat_id: teacher.telegram_chat_id, support_message_id: teacherMessageId
      });
      if (ticketError) {
        console.error("Support message mapping insert failed", ticketError.message);
        await confirm({en:"Message received, but replies are unavailable.",ru:"Сообщение получено, но ответить на него пока нельзя.",pl:"Wiadomość dotarła, ale odpowiedź jest chwilowo niemożliwa."});
        return new Response("ok");
      }
      await confirm({en:"Your message reached support.",ru:"Сообщение отправлено в поддержку.",pl:"Wysłano wiadomość do pomocy technicznej."});
      return new Response("ok");
    }
    return new Response("ok");
  }

  if (!payload) {
    const { data: linked } = await db.from("students").select("notification_language,learning_language").eq("telegram_chat_id",chatId).maybeSingle();
    if (linked) {
      const text = notices.studentText(linked, connected) || pendingLanguage(clientLang);
      if (text) await sendMessage(chatId, text);
    } else {
      const { data: teacher } = await db.from("profiles").select("id").eq("telegram_chat_id",chatId).maybeSingle();
      if (teacher) await sendMessage(chatId, connected(await languageFor(teacher.id)));
      else await sendMessage(chatId, "Welcome to ProfiProfit! Use the connection link from your profile.");
    }
    return new Response("ok");
  }
  if(payload.startsWith("teacher_")){
    const token=payload.slice("teacher_".length);
    const {data:teacher,error:teacherError}=await db.from("profiles").select("id,telegram_chat_id").eq("telegram_link_token",token).maybeSingle();
    if(teacherError){console.error("Teacher lookup failed",teacherError.message);await sendMessage(chatId,setupError("en"));return new Response("ok");}
    if(!teacher){await sendMessage(chatId,setupError("en"));return new Response("ok");}
    const lang = await languageFor(teacher.id);
    if(teacher.telegram_chat_id&&Number(teacher.telegram_chat_id)!==Number(chatId)){await sendMessage(chatId,setupError(lang));return new Response("ok");}
    const {error:updateTeacherError}=await db.from("profiles").update({telegram_chat_id:chatId,telegram_connected_at:new Date().toISOString()}).eq("id",teacher.id).eq("telegram_link_token",token);
    if(updateTeacherError){console.error("Teacher connection update failed",updateTeacherError.message);await sendMessage(chatId,setupError(lang));return new Response("ok");}
    await sendMessage(chatId, connected(await languageFor(teacher.id)));
    return new Response("ok");
  }

  const { data: student, error } = await db
    .from("students")
    .select("id,name,notification_language,learning_language,telegram_chat_id")
    .eq("telegram_link_token", payload)
    .maybeSingle();

  if (error) {
    console.error("Student lookup failed", error.message);
    await sendMessage(chatId, setupError("en"));
    return new Response("ok");
  }

  if (!student) {
    await sendMessage(chatId, setupError("en"));
    return new Response("ok");
  }

  if (student.telegram_chat_id && Number(student.telegram_chat_id) !== Number(chatId)) {
    const failure = notices.studentText(student,setupError) || setupError(clientLang);
    if (failure) await sendMessage(chatId, failure);
    return new Response("ok");
  }

  const { error: updateError } = await db
    .from("students")
    .update({ telegram_chat_id: chatId, telegram_connected_at: new Date().toISOString() })
    .eq("id", student.id)
    .eq("telegram_link_token", payload);

  if (updateError) {
    console.error("Student connection update failed", updateError.message);
    const failure = notices.studentText(student,setupError) || setupError(clientLang);
    if (failure) await sendMessage(chatId, failure);
    return new Response("ok");
  }

  const confirmation = notices.studentText(student, (lang: string) => {
    const greeting = {en:"Hi",ru:"Здравствуйте",pl:"Cześć"}[lang];
    return `${greeting}, ${escapeHtml(student.name)}!\n${connected(lang)}`;
  });
  await sendMessage(chatId, confirmation || pendingLanguage(clientLang), cabinetButtons(notices.supported(student.notification_language) ? student.notification_language : clientLang, student.id));
  return new Response("ok");
});
