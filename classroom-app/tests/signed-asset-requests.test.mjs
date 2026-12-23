import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {test} from 'node:test';

registerHooks({resolve(specifier, context, next) {
  if (specifier.startsWith('.') && !specifier.endsWith('.ts') && context.parentURL?.includes('/src/')) {
    return next(specifier + '.ts', context);
  }
  return next(specifier, context);
}});
const {setProfiProfitSupabase} = await import('../src/supabase.ts');
const {classroomImageUrl} = await import('../src/builder/galleryStorage.ts');
const {mediaUrl} = await import('../src/builder/mediaStorage.ts');
const image = {storagePath: 'fixture/path'};
const lesson = (studentId = 'student-a') => 'public-image:' + JSON.stringify({lessonId: 1, studentId});
const homework = 'public-image:' + JSON.stringify({assignmentId: 'homework-a', studentId: 'student-a'});

function fixture(search) {
  globalThis.location = {search};
  const calls = [];
  setProfiProfitSupabase({functions: {invoke(name, options) {
    assert.equal(name, 'student-material-image');
    assert.deepEqual(Object.keys(options), ['body']);
    const pending = Promise.withResolvers();
    calls.push({body: options.body, ...pending});
    return pending.promise;
  }}});
  return calls;
}

function sign(calls) {
  calls.forEach(({resolve}, index) => resolve({
    data: {signedUrl: 'fixture-signed-' + index, expiresIn: 40},
    error: null,
  }));
}

test('duplicate student renders share one pending request and renewal makes a fresh request', async () => {
  const calls = fixture('?token=student-token');
  const first = mediaUrl(image, lesson());
  const second = mediaUrl(image, lesson());
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].body, {
    lessonId: 1, studentId: 'student-a', accessToken: 'student-token',
    bucket: 'classroom-media', path: 'fixture/path',
  });
  sign(calls);
  const source = await first;
  assert.deepEqual(await second, source);
  assert.ok(source.expiresAt > Date.now());
  const renewal = mediaUrl(image, lesson());
  assert.equal(calls.length, 2);
  sign(calls);
  assert.notEqual((await renewal).src, source.src);
});

test('distinct signing capabilities, scopes, buckets, paths, clients and teacher requests stay independent', async () => {
  const calls = fixture('?token=first');
  const requests = [
    classroomImageUrl(image, lesson()),
    classroomImageUrl(image, lesson()),
    mediaUrl(image, lesson()),
    classroomImageUrl({...image, storagePath: 'fixture/other'}, lesson()),
    classroomImageUrl(image, homework),
    classroomImageUrl(image, lesson('student-b')),
    classroomImageUrl(image, 'teacher-preview'),
    classroomImageUrl(image, 'teacher-preview'),
    classroomImageUrl(image, 'public-image:{"studentId":"student-a","lessonId":1,"teacher":true}'),
    classroomImageUrl(image, 'public-image:{"studentId":"student-a","lessonId":1,"teacher":true}'),
  ];
  globalThis.location.search = '?token=second';
  requests.push(classroomImageUrl(image, lesson()), classroomImageUrl(image, lesson()));
  assert.equal(calls.length, 10);
  assert.equal(calls.at(-1).body.accessToken, 'second');
  const otherClient = fixture('?token=second');
  requests.push(classroomImageUrl(image, lesson()));
  assert.equal(otherClient.length, 1);
  sign(calls);
  sign(otherClient);
  await Promise.all(requests);
});

test('public student failures are shared only until settlement; a retry can succeed', async () => {
  const calls = fixture('');
  const requests = [classroomImageUrl(image, lesson()), classroomImageUrl(image, lesson())];
  assert.equal(calls.length, 1);
  assert.equal('accessToken' in calls[0].body, false);
  calls[0].resolve({data: null, error: 'denied'});
  const outcomes = await Promise.allSettled(requests);
  assert.deepEqual(outcomes.map(({status}) => status), ['rejected', 'rejected']);
  const retry = classroomImageUrl(image, lesson());
  assert.equal(calls.length, 2);
  sign(calls);
  assert.deepEqual(await retry, {src: 'fixture-signed-1'});
});

test('diagnostic playback requests only the attempt and public exercise reference with the cabinet token',async()=>{
  const {studentDiagnosticAudioUrl}=await import('../src/builder/signedAssetRequests.ts');
  const client={functions:{invoke:async(name,{body})=>{
    assert.equal(name,'student-material-image');
    assert.deepEqual(body,{diagnostic:true,accessToken:'token',attemptId:'attempt',exerciseId:'opaque'});
    return {data:{signedUrl:'temporary',expiresIn:300}};
  }}};
  const source=await studentDiagnosticAudioUrl(client,'token','attempt','opaque');
  assert.equal(source.src,'temporary');
  client.functions.invoke=async()=>({error:'denied'});
  await assert.rejects(studentDiagnosticAudioUrl(client,'other','attempt','opaque'));
});
