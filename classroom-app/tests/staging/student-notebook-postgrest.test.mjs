import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {test} from 'node:test';

const base='http://127.0.0.1:55483';
const id=n=>'60000000-0000-4000-8000-'+String(n).padStart(12,'0');
const A=id(4),B=id(5),rotated=id(10);
function sql(statement){
 const target='pp-mvp-stage-db';
 const inspection=spawnSync('docker',['inspect','--format','{{index .Config.Labels "profiprofit.synthetic"}}',target],{encoding:'utf8'});
 assert.equal(inspection.stdout.trim(),'true');
 const result=spawnSync('docker',['exec',target,'psql','-U','postgres','-At','-v','ON_ERROR_STOP=1','-c',statement],{encoding:'utf8'});
 assert.equal(result.status,0,result.stderr);
 return result.stdout.trim();
}
async function rpc(name,args){
 const response=await fetch(base+'/rpc/'+name,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(args)});
 return {status:response.status,data:await response.json()};
}
const read=token=>rpc('get_secure_student_notebook',{p_access_token:token});
const save=(token,date,html,revision)=>rpc('save_secure_student_notebook_entry',{p_access_token:token,p_entry_date:date,p_content_html:html,p_expected_revision:revision});

test('real PostgREST isolates tokens and handles concurrent writes and token rotation',async()=>{
 const initial=await read(A),second=await read(B);
 assert.equal(initial.status,200);
 assert.equal(second.status,200);
 const day=initial.data.today;
 const current=(result)=>result.data.entries.find(entry=>entry.entry_date===day);
 const aRevision=current(initial)?.revision||0,bRevision=current(second)?.revision||0;
 const attempts=await Promise.all([save(A,day,'gateway-A1',aRevision),save(A,day,'gateway-A2',aRevision)]);
 assert.deepEqual(attempts.map(r=>r.status).sort(),[200,409]);
 assert.equal(attempts.find(r=>r.status===409).data.code,'PT409');
 assert.equal((await save(B,day,'gateway-B',bRevision)).status,200);
 assert.match(current(await read(A)).content_html,/^gateway-A[12]$/);
 assert.equal(current(await read(B)).content_html,'gateway-B');
 assert.equal((await read(id(2))).status,401);
 assert.equal((await read(null)).status,401);
 assert.equal((await rpc('get_student_notebook',{p_student_id:id(2)})).status,401);
 const direct=await fetch(base+'/student_notebook_entries?select=*');
 assert.equal(direct.status,401);
 const revision=current(await read(A)).revision;
 assert.equal((await save(A,day,null,revision)).status,200);
 assert.equal(current(await read(A)).content_html,null);
 assert.equal((await save(A,day,'gateway-A-restored',revision+1)).status,200);
 assert.equal((await save(A,day,'stale',revision)).status,409);

 sql("UPDATE public.student_portal_access SET access_token='"+rotated+"' WHERE student_id='"+id(2)+"';");
 try{
  assert.equal((await read(A)).status,401);
  assert.equal((await save(A,day,'revoked',revision+2)).status,401);
  assert.equal(current(await read(rotated)).content_html,'gateway-A-restored');
  assert.equal(current(await read(B)).content_html,'gateway-B');
 }finally{
  sql("UPDATE public.student_portal_access SET access_token='"+A+"' WHERE student_id='"+id(2)+"';");
 }
});
