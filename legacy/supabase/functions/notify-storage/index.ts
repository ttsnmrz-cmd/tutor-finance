// Deploy with --no-verify-jwt. The private queue issues single-use, short-lived tickets.
const plans: Record<string,string> = {
  demo:'Демо', paid:'Платный', free:'Бесплатный', custom:'Индивидуальный', beta:'Бета'
};
function volume(bytes: bigint) {
  const units = ['Б','КБ','МБ','ГБ','ТБ'];
  let scale = 1n, i = 0;
  while (i < units.length - 1 && bytes >= scale * 1024n) {
    scale *= 1024n;
    i++;
  }
  return new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2}).format(Number(bytes)/Number(scale))+' '+units[i];
}

Deno.serve(async req => {
  const reply = (status: number) => new Response(null,{status});
  if (req.method !== 'POST') return reply(405);
  const ticket = (await req.json().catch(()=>null))?.ticket;
  if (typeof ticket !== 'string' || !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(ticket)) return reply(400);
  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const token = Deno.env.get('TELEGRAM_BOT_TOKEN');
  const chat = Deno.env.get('TELEGRAM_ADMIN_CHAT_ID');
  if (!url || !key || !token || !chat) return reply(503);
  try {
    const claim = await fetch(url+'/rest/v1/rpc/claim_storage_alert',{
      method:'POST', headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},
      body:JSON.stringify({p_ticket:ticket}),signal:AbortSignal.timeout(4000)
    });
    if (!claim.ok) return reply(502);
    const event = await claim.json();
    if (!event) return reply(204);
    const used = BigInt(event.used), quota = BigInt(event.allocation);
    const percent = used*100n/quota;
    const text = [
      'Хранилище ProfiProfit · порог '+(percent>=200n?'200':'100')+'%',
      'Преподаватель — '+(event.email || event.teacher),
      (plans[event.plan] || event.plan)+': '+volume(used)+' из '+volume(quota)+' ('+percent+'%)'
    ].join('\n');
    const sent = await fetch('https://api.telegram.org/bot'+token+'/sendMessage',{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({chat_id:chat,text}),signal:AbortSignal.timeout(8000)
    });
    return reply(sent.ok && (await sent.json()).ok ? 204 : 502);
  } catch {
    // Never log ticket, service credentials or Telegram request URLs.
    return reply(502);
  }
});
