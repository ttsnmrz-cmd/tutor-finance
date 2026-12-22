import {SignJWT} from 'npm:jose@6.1.3';

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
};
const reply = (status: number, body: object = {}) => Response.json(body, {status, headers});
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, {headers});
  if (req.method !== 'POST') return reply(405);
  const key = Deno.env.get('LIVE_REALTIME_JWT_SECRET');
  const url = Deno.env.get('SUPABASE_URL');
  const apikey = Deno.env.get('SUPABASE_ANON_KEY');
  if (!key || !url || !apikey) return reply(503);

  const args = await req.json().catch(() => null);
  const valid = (value: unknown) => typeof value === 'string' && uuid.test(value);
  // A null portal token would select the teacher branch. Never sign a caller-provided topic.
  if (!valid(args?.p_session_id) || !valid(args?.p_token)) return reply(400);
  const {p_session_id, p_token} = args;
  try {
    const result = await fetch(url + '/rest/v1/rpc/platform_live_topic', {
      method: 'POST',
      headers: {apikey, Authorization: req.headers.get('authorization') || 'Bearer ' + apikey,
        'Content-Type': 'application/json'},
      body: JSON.stringify({p_session_id, p_token}),
    });
    if (!result.ok) return reply(result.status >= 500 ? 503 : 403);
    const topic = await result.json();
    if (typeof topic !== 'string' || !topic.startsWith('platform-v1:') ||
        !uuid.test(topic.slice('platform-v1:'.length))) return reply(403);
    const ticket = await new SignJWT({role: 'anon', pp_topic: topic, pp_session: p_session_id.toLowerCase()})
      .setProtectedHeader({alg: 'HS256', typ: 'JWT'}).setIssuedAt().setExpirationTime('5m')
      .sign(new TextEncoder().encode(key));
    return reply(200, {topic, ticket});
  } catch {
    return reply(503);
  }
});
