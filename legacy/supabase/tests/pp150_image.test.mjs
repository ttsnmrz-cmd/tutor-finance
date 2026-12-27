import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {runInNewContext} from 'node:vm';

const edge=readFileSync(new URL('../functions/student-material-image/index.ts',import.meta.url),'utf8');
const teacher='00000000-0000-4000-8000-000000000001';
const id='00000000-0000-4000-8000-000000000002';
const path=teacher+'/'+id+'.jpg';
const request={accessToken:'00000000-0000-4000-8000-000000000003',lessonId:1,cover:true};

function fixture(data,owner=teacher){
 const calls=[];
 let handle;
 const client={
  rpc:async(name,params)=>{calls.push([name,params]);return {data}},
  storage:{from:bucket=>({createSignedUrl:async file=>{
   calls.push([bucket,file]);return {data:{signedUrl:'signed'}};
  }})},
  from:()=>({select(){return this},eq(){return this},async maybeSingle(){return {data:{teacher_id:owner}}}})
 };
 runInNewContext(stripTypeScriptTypes(edge.replace(/^import .*$/gm,'')),{
  createClient:()=>client,Response,Deno:{serve:fn=>{handle=fn},env:{get:()=>''}}
 });
 return {calls,send:body=>handle({method:'POST',json:async()=>body})};
}

test('waiting room signs only the server-selected image for the authenticated lesson',async()=>{
 const {calls,send}=fixture(path);
 for(const invalid of [{path},{bucket:'classroom-media'},{teacher:true},{assignmentId:id},{accessToken:undefined},{lessonId:-1}]){
  assert.equal((await send({...request,...invalid})).status,400);
 }
 assert.deepEqual(calls,[]);
 assert.equal((await send(request)).status,200);
 assert.deepEqual(JSON.parse(JSON.stringify(calls)),[
  ['pp150_cover_image_path',{p_access_token:request.accessToken,p_calendar_lesson_id:1}],
  ['classroom-images',path]
 ]);
 const denied=fixture(null);
 assert.equal((await denied.send(request)).status,403);
 assert.equal(denied.calls.length,1);
});

test('direct exercise path cannot use the cover route, active cover requires matching ID and owner',async()=>{
 const direct={accessToken:request.accessToken,lessonId:1,path};
 const data={session_id:id,plan:{lessonCover:{image:{id}},lessonCoverAsset:{id,storagePath:path},blocks:[]}};
 assert.equal((await fixture(null).send(direct)).status,403);
 assert.equal((await fixture(data).send(direct)).status,200);
 assert.equal((await fixture(data,id).send(direct)).status,403);
 data.plan.lessonCover.image.id='other';
 assert.equal((await fixture(data).send(direct)).status,403);
});
