import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';

const source=readFileSync(new URL('../legacy/js/app.js',import.meta.url),'utf8');
const selector=source.slice(source.indexOf('function ppCalendarMeetEnabled'),source.indexOf('function ensureStudentQuickActions'));
const rpc=source.slice(source.indexOf('const ppSecureStudentRpcNames'),source.indexOf('async function initPublicStudent'));
const next='https://meet.google.com/abc-defg-hij', profile='https://meet.google.com/old-room-abc';
function fixture({enabled=true,search='?token=fixture',lessons=[]}={}){
 const calls=[];
 const ctx=vm.createContext({window:{PP_GOOGLE_CALENDAR_STUDENT_MEET_ENABLED:enabled}, location:{search},
  URL,URLSearchParams, publicStudent:{google_meet_url:profile},publicStudentLessons:lessons,
  lessonTimestamp:l=>l.start, supabaseClient:{rpc:(...args)=>{calls.push(args);}}});
 vm.runInContext(selector+rpc,ctx);
 return {ctx,calls};
}
test('next linked individual lesson overrides only the profile room for that slot',()=>{
 const {ctx}=fixture({lessons:[
  {status:'pending',start:1000200,calendar_meet_url:next},
  {status:'pending',start:1000500},
  {status:'cancelled_free',start:999900,calendar_meet_url:profile},
 ]});
 assert.equal(ctx.ppStudentHeaderMeet(1000000),next);
 assert.equal(ctx.ppLinkedCalendarMeet(ctx.publicStudentLessons[1]),undefined);
 assert.equal(ctx.ppLinkedCalendarMeet(ctx.publicStudentLessons[0]),next);
});
test('native, feature-off, and legacy ID entries keep the profile room',()=>{
 for(const args of [{lessons:[{status:'pending',start:1001000}]},{enabled:false,lessons:[{status:'pending',start:1001000,calendar_meet_url:next}]},{search:'?student=fixture',lessons:[{status:'pending',start:1001000,calendar_meet_url:next}]}]){
  assert.equal(fixture(args).ctx.ppStudentHeaderMeet(1000000),profile);
 }
});
test('missing or malformed room for a linked lesson never falls back to the profile room',()=>{
 for(const url of [null,'https://meet.google.com.example.invalid/abc-defg-hij','https://meet.google.com/abc-defg-hij?q=1']){
  assert.equal(fixture({lessons:[{status:'pending',start:1001000,calendar_meet_url:url}]}).ctx.ppStudentHeaderMeet(1000000),null);
 }
});
test('opt-in uses the same cabinet request count and only forwards the token',()=>{
 const {ctx,calls}=fixture();
 ctx.ppStudentRpc('get_public_student_cabinet',{p_student_id:'not-forwarded'});
 assert.equal(JSON.stringify(calls),JSON.stringify([['get_secure_student_cabinet_with_calendar_meet',{p_access_token:'fixture'}]]));
 const legacy=fixture({search:'?student=fixture'});
 legacy.ctx.ppStudentRpc('get_public_student_cabinet',{p_student_id:'fixture'});
 assert.equal(legacy.calls[0][0],'get_public_student_cabinet');
});
