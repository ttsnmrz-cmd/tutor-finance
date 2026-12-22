import test from 'node:test';
import assert from 'node:assert/strict';
import {stripTypeScriptTypes} from 'node:module';
import {readFileSync} from 'node:fs';
import {setImmediate as tick} from 'node:timers/promises';
import {createSnapshotProgress} from '../src/builder/snapshotProgress.ts';

test('only committed advancing saves invalidate, never a failed request or a remote read',async()=>{
 let notices=0,deny=true;
 const state={answers:{},position:null,passed:[]};
 const api={rpc:async name=>name==='get_snapshot_progress_with_status'
  ?{data:{revision:1,state}}:deny?{error:{code:'42501'}}:{data:2}};
 const client=createSnapshotProgress(api,{sessionId:'s',snapshotId:'a',studentId:'b'},
  ()=>{},undefined,undefined,undefined,()=>notices++);
 await client.load();
 await client.enqueue({...state,answers:{value:1}});
 await tick();
 assert.equal(notices,0);
 deny=false;
 await client.retry();
 await tick();
 assert.equal(notices,1);
});

test('guarded hints reauthorize, suppress replay and ignore denials on a cached socket',async()=>{
 const code=readFileSync(new URL('../src/live/guardedChannel.ts',import.meta.url),'utf8')
  .replace(/^import .*$/m,'').replaceAll('export ','');
 const build=new Function('supabase',stripTypeScriptTypes(code)+';return guardedClassroomChannel');
 let deliver,subscribe,receives=0,reads=0,denied=false,unexpected=0;
 const channel={on(_,filter,fn){deliver=fn;return this;},subscribe(fn){subscribe=fn;return this;}};
 const api={channel:(_,opts)=>{assert(opts.config.private);return channel;},removeChannel(){},
  async rpc(name){
   if(name==='platform_live_topic')return {data:'platform-v1:test'};
   assert.equal(name,'platform_live_receive');
   receives++;
   return denied?{error:{code:'42501'}}:{data:{role:'student',studentId:'b',type:'live-answer',revisionChanged:true}};
  }};
 const hints={connected:false,read:()=>reads++};
 const handle=build(api)('s','lesson-navigation',false,'b',hints);
 handle.on('broadcast',{event:'lesson-navigation'},()=>unexpected++).subscribe(()=>{});
 await tick();
 subscribe('SUBSCRIBED');
 subscribe('SUBSCRIBED');
 assert.equal(reads,1);
 const signal=id=>deliver({payload:{event_id:id}});
 signal('one');signal('one');
 await tick();
 assert.deepEqual([receives,reads],[1,2]);
 denied=true;
 signal('two');
 await tick();
 assert.deepEqual([receives,reads,unexpected],[2,2,0]);
 handle.close();
 signal('three');
 await tick();
 assert.equal(receives,2);
});
