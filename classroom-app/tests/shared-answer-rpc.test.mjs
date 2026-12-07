import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createSharedAnswerRpc} from '../src/builder/sharedAnswerRpc.ts';
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const scope={sessionId:uuid(1),snapshotId:uuid(2),studentId:uuid(3),accessToken:uuid(4)},writer=uuid(5);
const state={answers:{},position:null,passed:[]};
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
