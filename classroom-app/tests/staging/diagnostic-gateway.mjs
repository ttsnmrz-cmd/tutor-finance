import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {request} from 'node:https';
import {gunzipSync} from 'node:zlib';
import {randomUUID} from 'node:crypto';

const config=JSON.parse(process.env.PP_DIAGNOSTIC_STAGING_FIXTURE??'{}');
const origin='https://ffwhgvhdrsbyqcxtwris.supabase.co';
for(const field of ['publicKey','email','password','student','token','peerToken']){
  assert.ok(config[field],`Missing synthetic staging fixture field ${field}`);
}
assert.ok(config.email.endsWith('@example.invalid'),'Expected a synthetic, isolated fixture account');
const fixture=JSON.parse(readFileSync(new URL('../fixtures/diagnostics/polish.json',import.meta.url),'utf8'));
const traffic={calls:0,requestBodyBytes:0,responseBodyWireBytes:0,responseBodyDecodedBytes:0};

function post(path,payload,jwt,track=true){
  const body=JSON.stringify(payload);
  return new Promise((resolve,reject)=>{
    const req=request(origin+path,{
      method:'POST',
      headers:{
        apikey:config.publicKey,...(jwt?{authorization:'Bearer '+jwt}:{}),
        'content-type':'application/json','content-length':Buffer.byteLength(body),'accept-encoding':'gzip',
      },
    },res=>{
      const chunks=[];
      res.on('data',chunk=>chunks.push(chunk));
      res.on('error',reject);
      res.on('end',()=>{
        try {
          const wire=Buffer.concat(chunks);
          const decoded=res.headers['content-encoding']==='gzip'?gunzipSync(wire):wire;
          if(track){
            traffic.calls++;
            traffic.requestBodyBytes+=Buffer.byteLength(body);
            traffic.responseBodyWireBytes+=wire.length;
            traffic.responseBodyDecodedBytes+=decoded.length;
          }
          resolve({status:res.statusCode,data:decoded.length?JSON.parse(decoded.toString('utf8')):null});
        }catch(error){reject(error);}
      });
    });
    req.setTimeout(8000,()=>req.destroy(Error('Staging request timed out')));
    req.on('error',reject);
    req.end(body);
  });
}

function expect(reply,status){
  assert.equal(reply.status,status,`Staging HTTP ${reply.status}, code ${reply.data?.code??'unknown'}`);
  return reply.data;
}

const session=expect(await post('/auth/v1/token?grant_type=password',{email:config.email,password:config.password},null,false),200);
const teacher=(action,args={})=>post('/rest/v1/rpc/diagnostic_teacher',{p_action:action,...args},session.access_token);
const student=(action,args={},token=config.token)=>post('/rest/v1/rpc/diagnostic_student',{p_action:action,p_access_token:token,...args});
const id=randomUUID();
const saved=expect(await teacher('save',{p_id:id,p_payload:{revision:0,package:fixture}}),200);
const assignment={p_id:id,p_student_id:config.student,p_payload:{requestId:randomUUID(),revision:saved.revision}};
const assigned=expect(await teacher('assign',assignment),200);
assert.deepEqual(expect(await teacher('assign',assignment),200),assigned);
const denied=await student('open',{p_id:assigned.id},config.peerToken);
assert.ok([401,403].includes(denied.status)&&denied.data?.code==='42501','Another cabinet must be denied by the staging RPC');
const open=expect(await student('open',{p_id:assigned.id}),200);
assert.doesNotMatch(JSON.stringify(open),/accepted|provenance|topicIds|"p1"|"p2"/);
const [p1,p2]=open.exercises[0].units.map(unit=>unit.id);
const answers={[p1]:' Z\u0301RO\u0301DŁO  ',[p2]:'PONIEWAŻ！'};
const checkpoint=expect(await student('save',{p_id:assigned.id,p_payload:{revision:0,answers}}),200);
assert.deepEqual(expect(await student('open',{p_id:assigned.id}),200).answers,answers);
const submit={p_id:assigned.id,p_payload:{revision:checkpoint.revision,answers}};
const responses=await Promise.all([student('submit',submit),student('submit',submit)]);
const result=expect(responses[0],200);
assert.deepEqual(expect(responses[1],200),result);
assert.deepEqual(result.stats,{correct:2,incorrect:0,unanswered:0,manual:0,total:2});
const review=expect(await teacher('result',{p_id:assigned.id,p_student_id:config.student}),200);
assert.equal(review.units[0].accepted[0],'źródło');
const again=expect(await student('retry',{p_id:assigned.id}),200);
assert.notEqual(again.id,assigned.id);
console.log('PASS · staged GoTrue + PostgREST · '+JSON.stringify(traffic));
