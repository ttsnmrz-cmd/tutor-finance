import assert from 'node:assert/strict';
import test from 'node:test';
import {createDailyProvider, dailyRoomSeconds} from '../functions/_shared/dailyRoom.mjs';

test('pilot and default calls last 70 minutes, independent of the two-minute admission token', () => {
  assert.equal(dailyRoomSeconds(undefined, '48'), 4200);
  assert.equal(dailyRoomSeconds('600', '48'), 4200);
  assert.equal(dailyRoomSeconds(undefined), 4200);
  assert.equal(dailyRoomSeconds('14400'), 4200);
  assert.equal(dailyRoomSeconds('1800'), 1800);
});

const name = 'pp149-' + 'a'.repeat(32);
const url = 'https://test.daily.co/' + name;
const teacher = '11111111-1111-4111-8111-111111111111';
const pupil = '22222222-2222-4222-8222-222222222222';
const expiry = 1234567890;

function provider(responses) {
  const calls = [];
  const api = createDailyProvider({apiKey: 'fixture-key', fetchImpl: async (target, options) => {
    calls.push({target, ...options, body: options.body && JSON.parse(options.body)});
    assert.ok(responses.length, 'Unexpected Daily API request');
    return responses.shift();
  }});
  return {api, calls};
}

test('creates a private two-person room with a hard expiry and issues scoped guest tokens', async () => {
  const {api, calls} = provider([
    Response.json({name, url, privacy: 'private'}),
    Response.json({token: 'fixture-token'}),
  ]);
  assert.equal(await api.createRoom(name, expiry), url);
  assert.equal(await api.issueToken(name, pupil, expiry - 180), 'fixture-token');
  const [room, token] = calls;
  assert.equal(room.target, 'https://api.daily.co/v1/rooms');
  assert.equal(room.headers.Authorization, 'Bearer fixture-key');
  assert.equal(room.redirect, 'error');
  assert.equal(room.body.privacy, 'private');
  assert.equal(room.body.properties.max_participants, 2);
  assert.equal(room.body.properties.exp, expiry);
  assert.equal(room.body.properties.eject_at_room_exp, true);
  assert.equal(room.body.properties.sfu_switchover, 0.5);
  assert.equal(room.body.properties.enable_knocking, false);
  assert.equal(token.target, 'https://api.daily.co/v1/meeting-tokens');
  assert.equal(token.body.properties.room_name, name);
  assert.equal(token.body.properties.user_id, pupil);
  assert.equal(token.body.properties.exp, expiry - 180);
  assert.equal(token.body.properties.is_owner, false);
  assert.equal(token.body.properties.start_cloud_recording, false);
  assert.equal(token.body.properties.auto_start_transcription, false);
});

test('Finish ejects both identities and deletes the room, including repeat calls', async () => {
  const {api, calls} = provider([
    Response.json({ejectedIds: [teacher, pupil]}), Response.json({deleted: true}),
    new Response(null, {status: 404}), new Response(null, {status: 404}),
  ]);
  await api.closeRoom(name, [teacher, pupil]);
  await api.closeRoom(name, [teacher, pupil]);
  assert.equal(calls[0].target, 'https://api.daily.co/v1/rooms/' + name + '/eject');
  assert.deepEqual(calls[0].body, {user_ids: [teacher, pupil], ban: true});
  assert.equal(calls[1].method, 'DELETE');
  assert.equal(calls[1].target, 'https://api.daily.co/v1/rooms/' + name);
});

test('rejects a mismatched Daily URL and reports failed revocation for retry', async () => {
  const {api} = provider([
    Response.json({name, url: 'https://test.daily.co/unrelated', privacy: 'private'}),
    new Response(null, {status: 503}), new Response(null, {status: 503}),
  ]);
  await assert.rejects(api.createRoom(name, expiry), /Invalid Daily room/);
  await assert.rejects(api.closeRoom(name, [teacher, pupil]), /Daily room deletion failed/);
});
