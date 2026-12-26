// The destination and token are server configuration, never request fields.
const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
}
function reply(status) {
  return Response.json({sent: status === 200}, {status, headers})
}

export function supportHandler({authorize, token, chat, transport = fetch}) {
  return async request => {
    if (request.method === 'OPTIONS') return new Response(null, {headers})
    if (request.method !== 'POST') return reply(405)
    const auth = request.headers.get('authorization')
    if (!auth || !/^Bearer \S+$/i.test(auth)) return reply(401)
    if (!token || !chat || !/^-?[1-9]\d*$/.test(chat)) return reply(503)
    try {
      const status = await authorize(auth)
      if (status !== 200) return reply(status === 401 ? 401 : 403)
      if (Number(request.headers.get('content-length')) > 32768) return reply(413)
      const input = await request.json().catch(() => null)
      if (typeof input?.message !== 'string' || Object.keys(input).length !== 1 ||
          !input.message.trim() || input.message.length > 4096) return reply(400)
      const response = await transport('https://api.telegram.org/bot' + token + '/sendMessage', {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(9000),
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({chat_id: chat, text: input.message, link_preview_options: {is_disabled:true}}),
      })
      if (!response.ok) return reply(502)
      const {ok, result} = await response.json()
      return reply(ok === true && Number.isSafeInteger(result?.message_id) &&
        result.message_id > 0 && String(result.chat?.id) === chat ? 200 : 502)
    } catch {
      // Neither transport errors (may include the bot URL) nor messages belong in logs.
      return reply(502)
    }
  }
}
