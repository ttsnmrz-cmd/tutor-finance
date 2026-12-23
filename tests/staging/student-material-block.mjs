// #301 only. Use #604's private fixture. No credentials or response bodies in logs.
import {readFileSync} from 'node:fs';

async function check() {
  const phase = process.argv[2];
  if (!['blocked', 'restored'].includes(phase)) throw Error();
  const {accounts, anon} = JSON.parse(readFileSync(process.env.PP512_FIXTURE, 'utf8'));
  const [active, , subject] = accounts;
  if (!anon || active.teacher === subject.teacher) throw Error();

  async function post(route, body) {
    const response = await fetch('http://127.0.0.1:54321/' + route, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000),
      headers: {apikey: anon, Authorization: 'Bearer ' + anon, 'Content-Type': 'application/json'},
      body: JSON.stringify(body)
    });
    return [response.status, await response.json()];
  }

  let passed = 0;
  for (const a of [active, subject]) {
    const deny = a === subject && phase === 'blocked';
    for (const [type, resource, target] of [
      ['lesson', {p_calendar_lesson_id: a.lesson}, {lessonId: a.lesson, path: a.lessonPath}],
      ['homework', {p_assignment_id: a.assignment}, {assignmentId: a.assignment, path: a.homeworkPath}]
    ]) {
      for (const [mode, identity, link] of [
        ['public', {p_student_id: a.student}, {studentId: a.student}],
        ['secure', {p_access_token: a.token}, {accessToken: a.token}]
      ]) {
        const [http, data] = await post('rest/v1/rpc/get_' + mode + '_student_' + type + '_material',
          {...resource, ...identity});
        if (http === 200 && (deny ? data === null : data?.plan?.blocks?.some(b => b.storagePath === target.path))) passed++;
        const [code, asset] = await post('functions/v1/student-material-image', {...target, ...link});
        if (deny ? code === 403 && typeof asset?.error === 'string' && Object.keys(asset).length === 1
          : code === 200 && typeof asset?.signedUrl === 'string' && asset.signedUrl.length > 0) passed++;
      }
    }
  }
  console.log('Passed checks ' + passed + ' / 16');
  if (passed !== 16) process.exitCode = 1;
}

check().catch(() => {
  console.error('Fixture or transport failed');
  process.exitCode = 1;
});
