import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {randomUUID as uuid} from 'node:crypto';

// Execute the Edge entry point offline. Only the Supabase boundary is simulated.
function offline(accounts) {
  const source = readFileSync(new URL('../legacy/supabase/functions/student-material-image/index.ts', import.meta.url), 'utf8');
  let handler, signed, calls;
  const service = {
    storage: {from: () => ({createSignedUrl(path) {
      signed.push(path);
      return {data: {signedUrl: 'synthetic'}};
    }})},
    rpc(name, args) {
      calls++;
      for (const a of accounts) {
        for (const [type, key, id, path] of resources(a)) {
          const secure = name === 'get_secure_student_' + type + '_material';
          if (!secure && name !== 'get_public_student_' + type + '_material') continue;
          const identity = secure ? 'p_access_token' : 'p_student_id';
          if (Object.keys(args).length !== 2 || args[key] !== id ||
              args[identity] !== (secure ? a.token : a.student)) continue;
          if (a.blocked) return {error: {code: '42501'}};
          return {data: {plan: {blocks: [{storagePath: path}]}}};
        }
      }
      return {data: null};
    }
  };
  function createClient(url, key, options) {
    if (key === 'SUPABASE_SERVICE_ROLE_KEY') return service;
    const a = accounts.find(row => options.global.headers.Authorization === 'Bearer ' + row.jwt);
    return {
      auth: {getUser: () => ({data: {user: a && {id: a.teacher}}})},
      rpc: name => ({data: name === 'get_platform_access_state' && {access_status: a.blocked ? 'blocked' : 'active'}}),
      storage: {from: () => ({exists: path => ({data: path === a.lessonPath})})}
    };
  }
  const code = stripTypeScriptTypes(source.replace(/^import .*$/gm, ''));
  new Function('Deno', 'createClient', code)({serve: fn => {handler = fn}, env: {get: k => k}}, createClient);
  return async (body, jwt, status) => {
    signed = [];
    calls = 0;
    const response = await handler(new Request('http://localhost', request(body, jwt)));
    const expectedCalls = body.teacher || status === 400 ? 0 : 1;
    return calls === expectedCalls && signed.length === Number(status === 200) &&
      (!signed.length || signed[0] === body.path) && matches(response, status);
  };
}

function resources(a) {
  return [
    ['lesson', 'p_calendar_lesson_id', a.lesson, a.lessonPath],
    ['homework', 'p_assignment_id', a.assignment, a.homeworkPath]
  ];
}

function request(body, jwt, anon) {
  const headers = {'Content-Type': 'application/json'};
  if (anon) headers.apikey = anon;
  if (jwt) headers.Authorization = 'Bearer ' + jwt;
  return {method: 'POST', redirect: 'error', headers, body: JSON.stringify(body)};
}

async function matches(response, status) {
  if (response.status !== status) return false;
  const data = await response.json();
  return status === 200 ? typeof data.signedUrl === 'string' && data.signedUrl.length > 0
    : typeof data.error === 'string' && Object.keys(data).length === 1;
}

function synthetic(_, i) {
  const teacher = uuid();
  return {teacher, jwt: uuid(), student: uuid(), token: uuid(), retired: uuid(),
    lesson: i + 1, assignment: uuid(), blocked: i === 2,
    lessonPath: teacher + '/' + uuid() + '.png', homeworkPath: teacher + '/' + uuid() + '.png'};
}

async function localChecks(a, b, anon) {
  async function call(route, jwt, body) {
    const response = await fetch('http://127.0.0.1:54321/' + route, {
      method: body ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(5000),
      headers: {apikey: anon, Authorization: 'Bearer ' + jwt, 'Content-Type': 'application/json'},
      body: JSON.stringify(body)
    });
    return [response.status, await response.json()];
  }
  const results = [];
  for (const actor of [a, b]) {
    const own = actor === a;
    const [status, rows] = await call('rest/v1/students?select=id&id=eq.' + a.student, actor.jwt);
    results.push(status === 200 && Array.isArray(rows) &&
      (own ? rows.length === 1 && rows[0].id === a.student : rows.length === 0));
    const [code, asset] = await call('storage/v1/object/sign/classroom-images/' + a.lessonPath,
      actor.jwt, {expiresIn: 60});
    // Only the Edge handler can sign classroom media, even for the owner.
    results.push([400, 403, 404].includes(code) && !asset.signedURL && !asset.signedUrl &&
      /not found|unauthorized|denied/i.test(asset.message));
    for (const [type, key, id] of resources(a)) {
      for (const [mode, identity] of [['secure', {p_access_token: actor.token}], ['public', {p_student_id: actor.student}]]) {
        const [http, data] = await call('rest/v1/rpc/get_' + mode + '_student_' + type + '_material',
          anon, {...identity, [key]: id});
        results.push(own ? http === 200 && !!data?.plan :
          (http === 200 && data === null) || ([401, 403].includes(http) && data?.code === '42501'));
      }
    }
  }
  return results;
}

test('account scope and media signing', async () => {
  let total = 0, failed = 0;
  try {
    const local = process.env.PP512_FIXTURE;
    const {accounts, anon} = local ? JSON.parse(readFileSync(local, 'utf8'))
      : {accounts: Array.from({length: 3}, synthetic)};
    if (local && (!anon || accounts.length !== 3 || accounts.some(a =>
      ['teacher', 'student', 'token', 'retired', 'jwt', 'lesson', 'assignment', 'lessonPath', 'homeworkPath']
        .some(key => !a[key]) || a.token === a.retired))) throw Error();
    const send = local ? async (body, jwt, status) => matches(await fetch(
      'http://127.0.0.1:54321/functions/v1/student-material-image',
      {...request(body, jwt || anon, anon), signal: AbortSignal.timeout(5000)}), status) : offline(accounts);
    const [first, second, blocked] = accounts;
    for (const [a, b] of [[first, second], [second, first], [blocked, first]]) {
      const teacherBlocked = a === blocked;
      if (local && !teacherBlocked) {
        const results = await localChecks(a, b, anon);
        total += results.length;
        failed += results.filter(ok => !ok).length;
      }
      const cases = [];
      for (const [type, , id, path] of resources(a)) {
        const target = type === 'lesson' ? {lessonId: id, path} : {assignmentId: id, path};
        const legacy = {...target, studentId: a.student};
        // Blocking the teacher must also deny student access through either link.
        cases.push([legacy, teacherBlocked ? 403 : 200],
          [{...target, accessToken: a.token}, teacherBlocked ? 403 : 200],
          [{...target, studentId: b.student}, 403],
          [{...legacy, accessToken: b.token}, 403],
          [{...legacy, accessToken: a.retired}, 403],
          [{...legacy, accessToken: null}, 400],
          [{...target, accessToken: a.token, path: b.lessonPath}, 403]);
      }
      const teacher = {teacher: true, path: a.lessonPath};
      cases.push([teacher, teacherBlocked ? 403 : 200, a.jwt], [teacher, 403, b.jwt]);
      for (const [body, status, jwt] of cases) {
        total++;
        if (!await send(body, jwt, status)) failed++;
      }
    }
  } catch {
    throw Error('Account scope setup or transport failed');
  }
  if (failed || total !== (process.env.PP512_FIXTURE ? 72 : 48)) throw Error('Failed checks ' + failed + ' / ' + total);
});
