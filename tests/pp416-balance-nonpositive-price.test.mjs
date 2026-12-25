import * as notices from '../legacy/supabase/functions/_shared/telegramText.mjs';
import { cabinetButtons, teacherLanguages } from '../legacy/supabase/functions/_shared/telegramButtons.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { test } from 'node:test';

const source=readFileSync(new URL('../legacy/supabase/functions/notify-student-balance/index.ts',import.meta.url),'utf8').replace(/\r\n/g,'\n').replace(/^import .*;\n/gm,'');
const prior=source.replace(/        \/\/ An explicit nonpositive lesson or member price[^\n]*\n[^\n]*\n[^\n]*\n\n/,'');
assert.notEqual(source,prior);
const start=new Date('2026-12-10T12:00Z').valueOf();
const NativeDate=Date;
class FrozenDate extends NativeDate {
  static now(){return start;}
}
const lesson=(id,price,group_id=null)=>({id,price,group_id,student_id:'a',teacher_id:'t',date:'2026-12-10',time:'10:00',timezone:'UTC',duration:60,status:'conducted'});
const student={id:'a',name:'Synthetic',teacher_id:'t',price:25,archived:false};
async function run(code,lessons,members=[],processed=[]){
  let handler;
  const reads=[],claims=[];
  const db={from(table){
    let selecting='',verb='GET',claim;
    const q={
      select(v){selecting=v;return q;},eq(){return q;},in(){return q;},gte(){return q;},lte(){return q;},order(){return q;},
      range(a,b){return result(a,b);},maybeSingle(){return result(0,0,true);},
      upsert(row){verb='POST';claim=row;return q;},delete(){verb='DELETE';return q;},
      then(ok){ok(result());}
    };
    function result(a=0,b=Infinity,single=false){
      if(verb!=='GET'){
        if(table==='telegram_balance_processed_events'&&verb==='POST'){claims.push(claim);return {data:{lesson_id:claim.lesson_id},error:null};}
        return {data:null,error:null};
      }
      reads.push(table);
      const data={
        lessons:selecting.includes('date')?lessons:[],
        lesson_members:selecting.includes('attendance_status')?members:[],
        students:[student],
        payments:[{amount:100}],
        telegram_balance_processed_events:processed,
        telegram_student_balance_state:[{last_state:'ok'}]
      }[table]??[];
      return {data:single?(data[a]??null):data.slice(a,b+1),error:null};
    }
    return q;
  }};
  const deno={env:{get:k=>k.startsWith('ENABLE')?'false':'fixture'},serve:fn=>{handler=fn;}};
  new Function('notices','cabinetButtons','teacherLanguages','Deno','createClient','fetch','Date',stripTypeScriptTypes(code))(notices,cabinetButtons,teacherLanguages,deno,()=>db,()=>{throw Error('Network disabled');},FrozenDate);
  const response=await handler(new Request('https://isolated.invalid',{method:'POST',headers:{'x-cron-secret':'fixture'}}));
  assert.equal(response.status,200);
  return {body:await response.json(),reads,claims};
}
async function equivalent(lessons,members,processed){
  const before=await run(prior,lessons,members,processed);
  const after=await run(source,lessons,members,processed);
  assert.deepEqual(after.body,before.body);
  assert.deepEqual(after.claims,before.claims);
  return {before,after};
}
test('four explicit nonpositive prices skip repeated student reads without claiming',async()=>{
  const {before,after}=await equivalent([lesson(1,0),lesson(2,-1),lesson(3,'0'),lesson(4,'-10')]);
  assert.equal(before.reads.length,6);
  assert.equal(after.reads.length,2);
  assert.equal(after.body.skipped,4);
  assert.deepEqual(after.claims,[]);
});
test('a later positive price for a previously skipped lesson is processed',async()=>{
  const skipped=await equivalent([lesson(1,0)]);
  assert.deepEqual(skipped.after.claims,[]);
  const updated=await equivalent([lesson(1,25)]);
  assert.equal(updated.after.claims[0]?.lesson_id,1);
  assert.deepEqual(updated.after.reads,updated.before.reads);
});
test('group null still falls back, explicit zero skips, existing claims and uncharged members are respected',async()=>{
  const group=[lesson(1,0,'g')];
  const testMember=(price,charged=true)=>[{student_id:'a',price,charged}];
  const fallback=await equivalent(group,testMember(null));
  assert.equal(fallback.after.claims.length,1);
  const zero=await equivalent(group,testMember(0));
  assert.equal(zero.after.reads.length,zero.before.reads.length-1);
  const processed=await equivalent(group,testMember(25),[{lesson_id:1,student_id:'a'}]);
  assert.equal(processed.after.claims.length,0);
  assert.ok(!processed.after.reads.includes('students'));
  const uncharged=await equivalent(group,testMember(25,false));
  assert.equal(uncharged.after.claims.length,0);
  assert.ok(!uncharged.after.reads.includes('students'));
});
