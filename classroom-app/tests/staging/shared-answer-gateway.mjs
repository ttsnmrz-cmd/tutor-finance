// Real local PostgREST acceptance. The PowerShell harness owns the synthetic
// account, scope, candidate SQL installation, grants and rollback.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
const f=JSON.parse(process.env.PP384_FIXTURE||'null');
assert.ok(f?.teacherKey&&f?.session&&f?.snapshot&&f?.student&&f?.token,'Missing isolated fixture');
const base='http://rest:3000/rpc/';
const args={p_session_id:f.session,p_snapshot_id:f.snapshot,p_student_id:f.student,p_access_token:f.token};
async function rpc(name,p,teacher=false){
 const r=await fetch(base+name,{method:'POST',headers:{'Content-Type':'application/json',...(teacher?{Authorization:'Bearer '+f.teacherKey}:{})},body:JSON.stringify(p)});
 const raw=await r.text();let data;try{data=raw?JSON.parse(raw):null;}catch{throw Error('Non-JSON response from '+name+' HTTP '+r.status);}
 return {status:r.status,data};
}
function ok(r){assert.ok(r.status>=200&&r.status<300,JSON.stringify({status:r.status,code:r.data?.code,message:r.data?.message}));return r.data;}
const teacherArgs={...args,p_access_token:null};
const teacherWriter=randomUUID(),studentWriter=randomUUID(),offlineWriter=randomUUID();
const read=(writer,teacher=false)=>rpc('pp384_read_transport',{...(teacher?teacherArgs:args),p_writer:writer},teacher);
function body(writer,sequence,predecessor,base,intent,permit=null,id=randomUUID(),teacher=false){
 return {...(teacher?teacherArgs:args),p_writer:writer,p_sequence:sequence,p_predecessor:predecessor,p_operation_id:id,p_base:base,p_intent:intent,p_permit:permit};
}
const send=(p,teacher=false)=>rpc('pp384_send_transport',p,teacher);
const set=(item,value)=>({block:'gap',field:'answers',kind:'set',item:String(item),value});
let initial;
for(let i=0;i<40;i++){
 initial=await read(studentWriter);
 if(initial.status===200)break;
 if(initial.data?.code!=='PGRST202')break;
 await new Promise(r=>setTimeout(r,250));
}
let student=ok(initial),teacher=ok(await read(teacherWriter,true)),offline=ok(await read(offlineWriter));
assert.equal(student.revision,teacher.revision);
assert.ok(student.permit&&teacher.permit);
assert.equal(ok(await rpc('get_snapshot_progress_with_status',args)).protocol,'shared-answers-v1');
assert.equal((await rpc('get_snapshot_progress_with_status',{...args,p_access_token:randomUUID()})).data.code,'42501');
assert.equal((await rpc('save_snapshot_progress',{...args,p_revision:student.revision,p_state:student.state})).data.code,'PT409');
const a=body(teacherWriter,1,null,teacher.revision,set(0,'teacher independent'),teacher.permit,undefined,true);
const b=body(studentWriter,1,null,student.revision,set(1,'student independent'),student.permit);
const [aResult,bResult]=(await Promise.all([send(a,true),send(b)])).map(ok);
assert.equal(aResult.outcome,'accepted');assert.equal(bResult.outcome,'accepted');assert.notEqual(aResult.revision,bResult.revision);
let saved=ok(await read(studentWriter));
assert.deepEqual(saved.state.answers['gap:answers'],{'0':'teacher independent','1':'student independent'});
console.log('PASS real parallel independent edits in the same exercise');
teacher=ok(await read(teacherWriter,true));student=ok(await read(studentWriter));
const c=body(teacherWriter,2,a.p_operation_id,teacher.revision,set(0,'teacher same'),teacher.permit,undefined,true);
const d=body(studentWriter,2,b.p_operation_id,student.revision,set(0,'student same'),student.permit);
const [cr,dr]=(await Promise.all([send(c,true),send(d)])).map(ok);
assert.equal(cr.outcome,'accepted');assert.equal(dr.outcome,'accepted');
const winner=cr.operationRevision>dr.operationRevision?'teacher same':'student same';
saved=ok(await read(studentWriter));
assert.equal(saved.state.answers['gap:answers']['0'],winner);
console.log('PASS real parallel same-item actions use database acceptance order');
const stale=body(offlineWriter,1,null,offline.revision,set(0,'old offline'));
const sr=ok(await send(stale));assert.equal(sr.outcome,'superseded');assert.equal(sr.state.answers['gap:answers']['0'],winner);
const independent=body(offlineWriter,2,stale.p_operation_id,offline.revision,set(2,'offline independent'));
const ir=ok(await send(independent));assert.equal(ir.outcome,'accepted');
const follow=body(offlineWriter,3,independent.p_operation_id,offline.revision,set(2,'offline followup'));
const fr=ok(await send(follow));assert.equal(fr.outcome,'accepted');
assert.equal(fr.state.answers['gap:answers']['2'],'offline followup');
const duplicate=ok(await send(follow));assert.equal(duplicate.duplicate,true);assert.equal(duplicate.revision,fr.revision);
assert.equal((await send({...follow,p_intent:set(2,'mutated duplicate')})).data.code,'22023');
console.log('PASS stale replay, independent offline intent, causal followup and idempotent retry');
student=ok(await read(studentWriter));
const navigation=body(studentWriter,3,d.p_operation_id,student.revision,{block:'match',kind:'navigate'},student.permit);
const nr=ok(await send(navigation));assert.equal(nr.state.position,'match');
teacher=ok(await read(teacherWriter,true));
assert.equal((await send(body(teacherWriter,3,c.p_operation_id,teacher.revision,{block:'gap',kind:'navigate'},teacher.permit,undefined,true),true)).data.code,'42501');
const forbidden={...navigation,p_operation_id:randomUUID(),p_student_id:randomUUID()};
assert.equal((await send(forbidden)).data.code,'42501');
assert.equal((await send({...navigation,p_operation_id:randomUUID(),p_access_token:randomUUID()})).data.code,'42501');
const place=(item,value)=>({block:'match',kind:'place',field:'answers',exclusive:'value',item:String(item),value});
teacher=ok(await read(teacherWriter,true));student=ok(await read(studentWriter));
const e=body(teacherWriter,3,c.p_operation_id,teacher.revision,place(0,0),teacher.permit,undefined,true);
const g=body(studentWriter,4,navigation.p_operation_id,student.revision,place(1,0),student.permit);
const [er,gr]=(await Promise.all([send(e,true),send(g)])).map(ok);
assert.equal(er.outcome,'accepted');assert.equal(gr.outcome,'accepted');
saved=ok(await read(studentWriter));
assert.deepEqual(saved.state.answers['match:answers'],er.operationRevision>gr.operationRevision?{'0':0}:{'1':0});
assert.equal(saved.state.position,'match');
console.log('PASS exclusive matching destination, student navigation and scope authorization');
const grade=ok(await read(teacherWriter,true));assert.deepEqual(grade.state.answers,saved.state.answers);assert.equal(grade.revision,saved.revision);
const reset=body(studentWriter,5,g.p_operation_id,saved.revision,{block:'gap',kind:'reset'},saved.permit);
const rr=ok(await send(reset));assert.equal(rr.state.answers['gap:answers'],undefined);assert.deepEqual(rr.state.answers['match:answers'],saved.state.answers['match:answers']);
assert.equal((await rpc('acknowledge_snapshot_finish',{...args,p_revision:rr.revision})).status,204);
assert.equal((await rpc('finish_calendar_live_session',{p_session_id:f.session,p_snapshot_id:f.snapshot,p_revisions:{[f.student]:rr.revision}},true)).status,204);
const completed=ok(await read(studentWriter));assert.equal(completed.completed,true);assert.deepEqual(completed.state,rr.state);
assert.equal((await send(body(studentWriter,6,reset.p_operation_id,completed.revision,set(0,'late')))).data.code,'42501');
console.log('PASS fresh read, block-scoped reset, finish and immutable completed progress');
console.log('PP384 STAGING API PASS');
