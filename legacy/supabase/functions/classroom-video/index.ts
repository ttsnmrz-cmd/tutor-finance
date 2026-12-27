import {createClient} from 'https://esm.sh/@supabase/supabase-js@2';
import {createDailyProvider} from '../_shared/dailyRoom.mjs';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: {...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store'},
});
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const roomName = /^pp149-[a-f0-9]{32}$/;
const denied = () => json({error: 'Video unavailable'}, 403);
type Room = {name: string; url?: string; claimed?: boolean; userId: string; exp: number};
type Closing = {name: string; users: string[]};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, {status: 204, headers: cors});
  if (req.method !== 'POST') return json({error: 'Method not allowed'}, 405);
  const apiKey = Deno.env.get('PP149_DAILY_API_KEY');
  if (Deno.env.get('PP149_VIDEO_ENABLED') !== 'true' || !apiKey) return json({error: 'Video unavailable'}, 503);
  let payload;
  try { payload = await req.json(); } catch { return json({error: 'Invalid request'}, 400); }
  if (!payload || typeof payload !== 'object') return json({error: 'Invalid request'}, 400);
  const {action, lessonId, accessToken, name} = payload;
  const client = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: {persistSession: false, autoRefreshToken: false},
  });
  const daily = createDailyProvider({apiKey});

  async function close(room: Closing) {
    await daily.closeRoom(room.name, room.users);
    const {error} = await client.rpc('pp149_video_mark_closed', {p_name: room.name});
    if (error) throw new Error('Video close state unavailable');
  }

  try {
    if (action === 'cleanup') {
      const cleanupSecret = Deno.env.get('PP149_VIDEO_CLEANUP_SECRET');
      if (!cleanupSecret || req.headers.get('X-PP149-Cleanup') !== cleanupSecret) return denied();
      if (name !== undefined && (typeof name !== 'string' || !roomName.test(name))) return denied();
      const {data, error} = await client.rpc('pp149_video_due', {p_name: name ?? null});
      if (error) throw new Error('Video close queue unavailable');
      const results = await Promise.allSettled((data as Closing[]).map(close));
      if (results.some(result => result.status === 'rejected')) throw new Error('Video cleanup incomplete');
      return json({closed: results.length});
    }

    if ((action !== 'join' && action !== 'finish') || !Number.isSafeInteger(lessonId) || lessonId <= 0 ||
        (accessToken !== undefined && (typeof accessToken !== 'string' || !uuid.test(accessToken)))) {
      return json({error: 'Invalid request'}, 400);
    }
    const allowedLesson = Deno.env.get('PP149_VIDEO_LESSON_ID');
    if (allowedLesson && String(lessonId) !== allowedLesson) return denied();
    const configuredSeconds = Number(Deno.env.get('PP149_VIDEO_ROOM_SECONDS'));
    const roomSeconds = Number.isSafeInteger(configuredSeconds) && !allowedLesson ? configuredSeconds : 600;
    let teacherId = null;
    if (!accessToken) {
      const bearer = req.headers.get('Authorization')?.match(/^Bearer (\S+)$/i)?.[1];
      if (!bearer) return denied();
      const {data, error} = await client.auth.getUser(bearer);
      if (error || !data.user || data.user.is_anonymous) return denied();
      teacherId = data.user.id;
    } else if (action === 'finish') {
      return denied();
    }

    async function access<T>(step: string, room: string | null = null, url: string | null = null): Promise<T | null> {
      const {data, error} = await client.rpc('pp149_video_access', {
        p_lesson_id: lessonId, p_teacher: teacherId, p_access_token: accessToken ?? null,
        p_action: step, p_room_name: room, p_url: url, p_room_seconds: roomSeconds,
      });
      if (error) throw new Error('Video access unavailable');
      return data as T | null;
    }

    if (action === 'finish') {
      const result = await access<Closing | {closed: true}>('finish');
      if (!result) return denied();
      if ('name' in result) await close(result);
      return json({closed: true});
    }

    const candidate = 'pp149-' + crypto.randomUUID().replaceAll('-', '');
    let room = await access<Room>('claim', candidate);
    for (let tries = 0; room && !room.url && !room.claimed && tries < 12; tries++) {
      await new Promise(resolve => setTimeout(resolve, 300));
      room = await access<Room>('claim', candidate);
    }
    if (!room) return denied();
    if (room.claimed) {
      const claimed = room;
      const url = await daily.createRoom(claimed.name, claimed.exp);
      room = await access<Room>('publish', claimed.name, url);
      if (!room) {
        // The DB explicitly rejected this claim. When the result is ambiguous
        // (e.g. the response was lost), preserve the room until cleanup/expiry.
        await daily.closeRoom(claimed.name, [claimed.userId]).catch(() => {});
        return denied();
      }
    }
    if (!room.url) return json({error: 'Video room is being prepared'}, 503);
    const now = Math.floor(Date.now() / 1000);
    if (room.exp <= now) return denied();
    const token = await daily.issueToken(room.name, room.userId, Math.min(now + 120, room.exp));
    if (!await access<Room>('verify', room.name)) return denied();
    return json({url: room.url, token});
  } catch {
    // Keep provider responses, portal credentials and meeting tokens out of logs.
    return json({error: 'Video unavailable'}, 502);
  }
});
