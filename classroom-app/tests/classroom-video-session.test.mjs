import test from 'node:test';
import assert from 'node:assert/strict';
import {calendarLessonDeviceCheckOpen,calendarLessonStartsAt} from '../src/planning/lessonTiming.ts';

test('local device check opens at T-5 in the lesson time zone without starting the call',()=>{
 const start=calendarLessonStartsAt('2026-01-15','10:00','Europe/Warsaw');
 assert.equal(start,Date.parse('2026-01-15T09:00:00Z'));
 assert.equal(calendarLessonDeviceCheckOpen('2026-01-15','10:00','Europe/Warsaw',start-300_000),true);
 assert.equal(calendarLessonDeviceCheckOpen('2026-01-15','10:00','Europe/Warsaw',start-300_001),false);
 assert.equal(calendarLessonDeviceCheckOpen('bad-date','10:00','Europe/Warsaw',start),false);
});
import {createDailyFixtureProvider,lesson} from './staging/video-server.mjs';

test('teacher confirmation and the five minute boundary are independent gates',async()=>{
 let time=0,calls=0;
 const s=lesson({start:360000,now:()=>time,provider:{ticket(){return ++calls;}}});
 const join=()=>s.action('student','join');
 await assert.rejects(s.action('student','start'));
 await assert.rejects(s.action('guest','join'));
 time=60000;
 await assert.rejects(join());
 s.reschedule(420000);
 await s.action('teacher','start');
 await assert.rejects(join());
 time=119999;await assert.rejects(join());
 assert.equal(calls,0);
 time++;assert.equal(await join(),1);
 assert.equal(await join(),2);
 s.reschedule(500000);await assert.rejects(join());
 time+=4_200_000;await assert.rejects(join());
 await assert.rejects(s.action('student','finish'));
 assert.equal(s.state('student').phase,'active');
});

test('Finish closes both roles even with ticket in flight, provider errors can be retried',async()=>{
 let resolve,tries=0;
 const s=lesson({start:0,provider:{ticket:()=>new Promise(r=>resolve=r),end(){if(!tries++)throw Error();}}});
 await s.action('teacher','start');
 const pending=s.action('student','join');
 await assert.rejects(s.action('teacher','finish'));
 resolve('stale');await assert.rejects(pending);
 for(const role of ['student','teacher']){
  assert.equal(s.state(role).phase,'finished');
  await assert.rejects(s.action(role,'join'));
 }
 await s.action('teacher','finish');
 assert.equal(tries,2);
 await assert.rejects(s.action('teacher','start'));
});

test('one shared 70 minute window starts on first join and never restarts',async()=>{
 let time=100000;
 const s=lesson({start:0,now:()=>time,provider:{ticket:(role,name,exp)=>({role,name,exp})}});
 await s.action('teacher','start');
 assert.equal(s.state('student').expires,0);
 assert.deepEqual(await s.action('student','join'),{role:'student',name:'Alex',exp:220});
 time=700000;
 assert.equal((await s.action('teacher','join')).exp,820);
 time=3_700_000;
 assert.equal((await s.action('student','join')).exp,3820);
 assert.equal(s.state('teacher').expires,4_300_000);
 time=4_299_000;
 assert.deepEqual(await s.action('teacher','join'),{role:'teacher',name:'Taylor',exp:4300});
 time+=1000;
 await assert.rejects(s.action('student','join'));
 await assert.rejects(s.action('teacher','join'));
 assert.equal(s.state('teacher').phase,'active');
});

test('Daily fixture creates one private room, caps tickets at two minutes, and closes both synthetic users',async()=>{
 let time=100000;
 const rooms=[],tokens=[],closed=[];
 const daily={
  createRoom:async(name,exp)=>{rooms.push({name,exp});return 'https://test.daily.co/'+name;},
  issueToken:async(name,userId,exp)=>{tokens.push({name,userId,exp});return 'ticket-'+userId;},
  closeRoom:async(name,userIds)=>{closed.push({name,userIds});},
 };
 const provider=await createDailyFixtureProvider({apiKey:'test-only',createDailyProvider:()=>daily,now:()=>time});
 const session=lesson({start:0,now:()=>time,provider});
 await session.action('teacher','start');
 const teacher=await session.action('teacher','join');
 const student=await session.action('student','join');
 assert.match(teacher.url,/^https:\/\/test\.daily\.co\/pp149-[a-f0-9]{32}$/);
 assert.equal(rooms.length,1);
 assert.equal(rooms[0].exp,4300);
 assert.equal(tokens.length,2);
 assert.notEqual(tokens[0].userId,tokens[1].userId);
 assert.deepEqual(tokens.map(token=>token.exp),[220,220]);
 time=250000;
 await session.action('teacher','join');
 assert.equal(tokens[2].exp,370);
 await session.action('teacher','finish');
 assert.equal(closed.length,1);
 assert.equal(closed[0].name,rooms[0].name);
 assert.equal(closed[0].userIds.length,2);
 assert.ok([teacher.token,student.token].every(Boolean));
 await assert.rejects(session.action('student','join'));
});

test('Finish during room creation waits for the private room and deletes it before closing',async()=>{
 let resolveRoom;
 const closed=[];
 const daily={
  createRoom:name=>new Promise(resolve=>{resolveRoom=()=>resolve('https://test.daily.co/'+name);}),
  issueToken:async()=>{throw Error('ticket issuance must stop after Finish');},
  closeRoom:async name=>closed.push(name),
 };
 const provider=await createDailyFixtureProvider({apiKey:'test-only',createDailyProvider:()=>daily});
 const session=lesson({start:0,provider});
 await session.action('teacher','start');
 const joining=session.action('student','join');
 await new Promise(resolve=>setImmediate(resolve));
 const finishing=session.action('teacher','finish');
 resolveRoom();
 await finishing;
 await assert.rejects(joining);
 assert.equal(closed.length,1);
 assert.match(closed[0],/^pp149-[a-f0-9]{32}$/);
});

test('local acceptance has a fixed ten-minute budget from first admission, even across rejoin',async()=>{
 let time=100000;
 const tickets=[];
 const provider={ticket(role,name,exp,end){tickets.push({role,exp,end})},end(){}};
 const session=lesson({start:0,now:()=>time,provider,roomLifetimeMs:600000});
 await session.action('teacher','start');
 assert.equal(session.state('student').expires,0);
 await session.action('student','join');
 time=699000;
 await session.action('teacher','join');
 assert.deepEqual(tickets,[{role:'student',exp:220,end:700},{role:'teacher',exp:700,end:700}]);
 time=700000;
 await assert.rejects(session.action('student','join'));
 assert.equal(session.state('teacher').phase,'active');
 await session.action('teacher','finish');
 await assert.rejects(session.action('teacher','join'));
});
