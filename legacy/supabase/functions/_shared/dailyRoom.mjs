const roomNamePattern = /^pp149-[a-f0-9]{32}$/;

const maxRoomSeconds = 70 * 60;

export function dailyRoomSeconds(configured, allowedLesson) {
  const seconds = Number(configured);
  if (allowedLesson || !Number.isSafeInteger(seconds) || seconds < 600) return maxRoomSeconds;
  return Math.min(seconds, maxRoomSeconds);
}

export function createDailyProvider({apiKey, fetchImpl = fetch}) {
  if (!apiKey) throw new Error('Daily is unavailable');

  function roomPath(name) {
    if (!roomNamePattern.test(name)) throw new Error('Invalid video room');
    return '/rooms/' + name;
  }

  async function request(path, method, body) {
    return fetchImpl('https://api.daily.co/v1' + path, {
      method,
      redirect: 'error',
      signal: AbortSignal.timeout(6000),
      headers: {Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json'},
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  async function createRoom(name, exp) {
    roomPath(name);
    const response = await request('/rooms', 'POST', {
      name,
      privacy: 'private',
      properties: {
        exp, max_participants: 2, eject_at_room_exp: true, enforce_unique_user_ids: true,
        sfu_switchover: 0.5,
        start_audio_off: true, start_video_off: true, enable_knocking: false,
        enable_screenshare: false, enable_chat: false, enable_live_captions_ui: false,
        enable_transcription_storage: false,
      },
    });
    if (!response.ok) throw new Error('Daily room creation failed');
    const room = await response.json();
    const url = new URL(room.url);
    if (room.name !== name || room.privacy !== 'private' || url.protocol !== 'https:' ||
        !/^[-a-z0-9]+\.daily\.co$/.test(url.host) || url.username || url.password ||
        url.search || url.hash || !['/' + name, '/' + name + '/'].includes(url.pathname)) {
      throw new Error('Invalid Daily room response');
    }
    return url.href;
  }

  async function issueToken(name, userId, exp) {
    roomPath(name);
    const response = await request('/meeting-tokens', 'POST', {properties: {
      room_name: name, user_id: userId, exp, is_owner: false, eject_at_token_exp: false,
      start_audio_off: true, start_video_off: true, enable_screenshare: false,
      enable_recording_ui: false, start_cloud_recording: false, auto_start_transcription: false,
      permissions: {canAdmin: false, canSend: ['audio', 'video']},
    }});
    if (!response.ok) throw new Error('Daily token creation failed');
    const {token} = await response.json();
    if (typeof token !== 'string' || !token) throw new Error('Invalid Daily token response');
    return token;
  }

  async function closeRoom(name, userIds) {
    const path = roomPath(name);
    // Ban both token identities as well as ejecting their current connections.
    // Deletion revokes the outstanding room-bound tokens.
    const ejection = await request(path + '/eject', 'POST', {user_ids: userIds, ban: true})
      .catch(() => undefined);
    const deletion = await request(path, 'DELETE');
    if (!deletion.ok && deletion.status !== 404) throw new Error('Daily room deletion failed');
    // An idle room may have no meeting to eject from. A successful deletion
    // still revokes tokens. Provider room expiry is the final bound on ejection.
    await ejection?.body?.cancel();
    await deletion.body?.cancel();
  }

  return {createRoom, issueToken, closeRoom};
}
