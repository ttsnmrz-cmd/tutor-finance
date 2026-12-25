import postgres from 'npm:postgres@3.4.5';
import { deliver } from './message.mjs';

const db = postgres(Deno.env.get('SUPABASE_DB_URL')!, {
  prepare: false, max: 1, idle_timeout: 5, connect_timeout: 5
});

Deno.serve(async req => {
  const reply = (status: number) => new Response(null, {status});
  if (req.method !== 'POST') return reply(405);
  const ticket = (await req.json().catch(() => null))?.ticket;
  if (typeof ticket !== 'string' || !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(ticket)) return reply(400);
  const token = Deno.env.get('TELEGRAM_BOT_TOKEN');
  if (!token) return reply(503);
  try {
    // The ticket is a one-use bearer credential. All recipient data comes from SQL.
    const [row] = await db`
      update homework_private.events e set state='claimed'
      from public.homework_assignments h,
           public.students s left join public.student_portal_access portal
             on portal.student_id=s.id and portal.teacher_id=s.teacher_id,
           homework_private.delivery c,
           public.profiles p left join public.teacher_appearance a on a.teacher_id=p.id
      where e.ticket=${ticket} and e.state='pending' and e.created_at>now()-interval '5 minutes'
        and h.id=e.assignment and h.teacher_id=e.teacher and h.student_id=e.student
        and h.unassigned_at is null and s.id=e.student and s.teacher_id=e.teacher and not s.archived
        and p.id=e.teacher
        and ((e.status='assigned' and c.student_assignment_enabled
              and h.status in ('assigned','in_progress')
              and s.telegram_chat_id>0 and s.telegram_notify_homework)
          or (e.status in ('in_progress','submitted')
              and p.telegram_chat_id>0 and p.homework_telegram<>'off'))
        and (c.only_assignment is null or c.only_assignment=e.assignment)
        and (c.only_teacher is null or c.only_teacher=p.id)
        and c.edge_origin=${Deno.env.get('SUPABASE_URL')!}
      returning e.student,e.assignment,e.status,s.name,h.title,c.web_origin,
        case when e.status='assigned' then portal.access_token::text end as portal_token,
        (case when e.status='assigned' then s.telegram_chat_id else p.telegram_chat_id end)::text as chat,
        case when e.status='assigned' then
          coalesce(case when s.native_language in ('ru','en','pl') then s.native_language end,a.language,'ru')
        else coalesce(nullif(p.homework_telegram,'auto'),a.language,'ru') end as lang`;
    if (!row) return reply(403);
    const state = await deliver(token, row);
    await db`update homework_private.events set state=${state!} where ticket=${ticket}`;
    return reply(state === 'sent' ? 204 : 502);
  } catch { return reply(500); }
});
