// Node 24, disposable loopback Supabase only. Requires an active synthetic lesson.
// PP301_FIXTURE is a local JSON path. Never commit credentials or tokens.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {setProfiProfitSupabase} from '../src/supabase.ts';
import {guardedClassroomChannel} from '../src/live/guardedChannel.ts';

const {url,anonKey,teacher,outside,session,token}=JSON.parse(readFileSync(process.env.PP301_FIXTURE));
assert.match(url,/^http:\/\/127\.0\.0\.1:\d+$/);
const client=()=>createClient(url,anonKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
async function login({email,password}){
 const c=client();
 const {data,error}=await c.auth.signInWithPassword({email,password});
 assert.ifError(error);
 await c.realtime.setAuth(data.session.access_token);
 return c;
}
const t=await login(teacher),x=await login(outside),s=client();
const args={p_session_id:session,p_token:null};
const event='lesson-navigation';
async function rpc(c,name,body){
 const {data,error}=await c.rpc(name,body);
 assert.ifError(error);
 return data;
}
const teacherTopic=await rpc(t,'platform_live_topic',args);
const studentTopic=await rpc(s,'platform_live_topic',{...args,p_token:token});
assert.notEqual(teacherTopic,studentTopic);
const invalid=await x.functions.invoke('live-student-ticket',{body:{...args,p_token:randomUUID()}});
assert.equal(invalid.error?.context.status,403);
const subscribe=(channel,deny=false)=>new Promise((resolve,reject)=>{
 const timeout=setTimeout(()=>reject(Error('Subscription timeout')),20000);
 channel.subscribe((status,error)=>{
  clearTimeout(timeout);
  if(deny ? status==='CHANNEL_ERROR' && /Unauthorized/.test(error?.message)
          : status==='SUBSCRIBED') resolve();
  else reject(Error('Unexpected subscription status: '+status));
 });
});
const socket=(c,topic)=>c.channel(topic+':'+event,{config:{private:true}});
async function delivered(message){
 let timer;
 try{
  return await Promise.race([message.promise,new Promise((_,reject)=>{
   timer=setTimeout(()=>reject(Error('Delivery timeout')),10000);
  })]);
 }finally{clearTimeout(timer);}
}
const received=[];
setProfiProfitSupabase(s);
globalThis.location={search:'?token='+token};
const student=guardedClassroomChannel(session,event,true);
try{
 for(const topic of [teacherTopic,studentTopic]){
  const raw=socket(x,topic).on('broadcast',{event},()=>received.push('outsider'));
  await subscribe(raw,true);
 }
 console.log('Outsider denied on both known topics');
 const teacherMessage=Promise.withResolvers(),studentMessage=Promise.withResolvers();
 await subscribe(socket(t,teacherTopic).on('broadcast',{event},m=>teacherMessage.resolve(m.payload)));
 await subscribe(student.on('broadcast',{event},m=>studentMessage.resolve(m.payload)));
 const nonce=randomUUID();
 await rpc(t,'platform_live_dispatch',{...args,p_event:event,p_target:null,p_payload:{type:'teacher-position',nonce}});
 assert.equal((await delivered(studentMessage)).nonce,nonce);
 const reply=randomUUID();
 assert.equal(await student.send({type:'broadcast',event,payload:{type:'student-position',nonce:reply}}),'ok');
 const {event_id}=await delivered(teacherMessage);
 const message=await rpc(t,'platform_live_receive',{...args,p_event:event,p_event_id:event_id});
 assert.equal(message.nonce,reply);
 assert.deepEqual(received,[]);
 console.log('Teacher → student → teacher OK');
}finally{
 student.close();
 await Promise.all([t,x,s].map(c=>c.removeAllChannels()));
}
// Standalone runner. Denied Realtime joins can leave SDK retry timers active.
process.exit(0);
