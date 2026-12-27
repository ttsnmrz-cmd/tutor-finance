import test from 'node:test';
import assert from 'node:assert/strict';
import {lesson} from './staging/video-server.mjs';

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
 time+=600000;await assert.rejects(join());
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

test('one shared ten minute window starts on first click and never restarts',async()=>{
 let time=100000;
 const s=lesson({start:0,now:()=>time,provider:{ticket:(role,name,exp)=>({role,name,exp})}});
 await s.action('teacher','start');
 assert.equal(s.state('student').expires,0);
 assert.deepEqual(await s.action('student','join'),{role:'student',name:'Alex',exp:700});
 time=699999;
 assert.deepEqual(await s.action('teacher','join'),{role:'teacher',name:'Taylor',exp:700});
 time++;
 await assert.rejects(s.action('student','join'));
 assert.equal(s.state('teacher').phase,'active');
});
