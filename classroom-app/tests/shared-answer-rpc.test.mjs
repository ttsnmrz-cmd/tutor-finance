import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createSharedAnswerRpc} from '../src/builder/sharedAnswerRpc.ts';
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const scope={sessionId:uuid(1),snapshotId:uuid(2),studentId:uuid(3),accessToken:uuid(4)},writer=uuid(5);
const state={answers:{},position:null,passed:[]};
test('compact polls reuse only the requested revision, rotate permits and drop state on disconnect',async()=>{
 const params=[];
 const adapter=createSharedAnswerRpc({rpc:async(_,args)=>{
  params.push(args);
  return {data:args.p_if_revision?{revision:2,unchanged:true,completed:false,permit:uuid(11)}:{revision:2,state,completed:false,permit:uuid(10)}};
 }},scope,writer);
 await adapter.api.read();
 assert.equal((await adapter.api.read()).state,state);
 assert.equal(adapter.credentialForNewEdit(2),uuid(11));
 adapter.disconnect();await adapter.api.read();
 assert.deepEqual(params.map(p=>p.p_if_revision),[undefined,2,undefined]);
});
test('missing overload falls back once, denial and mismatched compact replies fail closed',async()=>{
 for(const code of ['PGRST202','42501','mismatch']){
  let count=0;
  const adapter=createSharedAnswerRpc({rpc:async(_,args)=>{
   count++;
   if(args.p_if_revision)return code==='mismatch'?{data:{revision:3,unchanged:true,completed:false}}:{error:{code}};
   return {data:{revision:2,state,completed:false,permit:uuid(10)}};
  }},scope,writer);
  await adapter.api.read();
  if(code==='PGRST202'){await adapter.api.read();await adapter.api.read();assert.equal(count,4);}
  else{await assert.rejects(adapter.api.read());assert.equal(count,2);assert.equal(adapter.credentialForNewEdit(2),undefined);}
 }
});
const op=(base,w=writer)=>({id:uuid(6),writer:w,sequence:1,predecessor:null,base,intent:{block:'gap',kind:'set',field:'answers',item:'0',value:'answer'}});
test('RPC adapter only supplies captured first-attempt permit, bound to writer and base',async()=>{
 const calls=[];let revision=3;
 const rpc=createSharedAnswerRpc({rpc:async(name,args)=>{
  calls.push({name,args});
  if(name==='pp384_read_transport')return {data:{state,revision,completed:false,permit:uuid(10)}};
  return {data:{state,revision:++revision,completed:false,operationId:args.p_operation_id,outcome:'accepted',permit:uuid(11)}};
 }},scope,writer);
 await rpc.api.read();
 assert.equal(rpc.credentialForNewEdit(3),uuid(10));
 assert.equal(rpc.credentialForNewEdit(2),undefined);
 await rpc.api.send(op(3),rpc.credentialForNewEdit(3));
 assert.equal(calls[1].args.p_permit,uuid(10));
 assert.equal(calls[1].args.p_access_token,scope.accessToken);
 assert.deepEqual(calls[1].args.p_intent,op(3).intent);
 assert.equal(rpc.credentialForNewEdit(4),uuid(11));
 await rpc.api.send(op(3));assert.equal(calls[2].args.p_permit,null);
 await rpc.api.send(op(3,uuid(20)),uuid(10));assert.equal(calls[3].args.p_permit,null);
 rpc.disconnect();assert.equal(rpc.credentialForNewEdit(5),undefined);
});
test('failed or disconnected read cannot restore a live permit',async()=>{
 let resolve;
 const request=new Promise(r=>resolve=r);
 const adapter=createSharedAnswerRpc({rpc:async()=>request},scope,writer);
 const read=adapter.api.read();adapter.disconnect();
 resolve({data:{state,revision:1,completed:false,permit:uuid(10)}});
 await read;assert.equal(adapter.credentialForNewEdit(1),undefined);
 const failure=createSharedAnswerRpc({rpc:async()=>({error:Error('offline')})},scope,writer);
 await assert.rejects(failure.api.read(),/offline/);
 assert.equal(failure.credentialForNewEdit(1),undefined);
});

test('revision hints require a new confirmed write and carry no state',async()=>{
 const events=[];
 let response;
 const rpc=createSharedAnswerRpc({rpc:async()=>response},scope,writer,(...args)=>events.push(args));
 const accepted={operationId:op(1).id,revision:2,operationRevision:2,outcome:'accepted',duplicate:false,state};
 response={error:{code:'42501'}};
 await assert.rejects(rpc.api.send(op(1)));
 for(const patch of [{duplicate:true},{outcome:'superseded'},{operationRevision:1},{completed:true}]){
  response={data:{...accepted,...patch}};
  await rpc.api.send(op(1));
 }
 assert.deepEqual(events,[]);
 response={data:accepted};
 await rpc.api.send(op(1));
 await rpc.api.send(op(1));
 await rpc.publishPresentation(2,uuid(9),'gap','check');
 assert.deepEqual(events,[[]]);
 response={data:{revision:3}};
 await rpc.publishPresentation(2,uuid(9),'gap','check');
 assert.deepEqual(events,[[],[]]);
});
