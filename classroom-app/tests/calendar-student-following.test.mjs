import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const read=file=>readFileSync(new URL('../../'+file,import.meta.url),'utf8');
const app=read('legacy/js/app.js');
const code=app.slice(app.indexOf('function calendarText('),app.indexOf('function closeLessonModal(){'));
for(const locale of ['en','pl','ru']){
 test('calendar '+locale+': Cancel never applies the preview, Confirm uses the exact server selection',async()=>{
  const catalog=JSON.parse(read('localization/'+locale+'.json'));
  const anchor={id:'42',date:'2031-02-04',time:'10:00',timezone:'UTC',student_id:'a'};
  const preview={name:'Alina',rows:[anchor,{...anchor,id:'43',date:'2031-02-06'}]};
  const calls=[],dialogs=[];
  let choice='cancel';
  const ctx={
   lessons:[anchor],students:[],lessonDeleteInProgress:false,
   document:{getElementById:id=>({value:id==='edit-id'?'42':'student:a'})},
   window:{ppSharedMessage:key=>catalog[key]},
   ppAskDialog:async(...args)=>{dialogs.push(args);return choice;},
   supabaseClient:{rpc:async(name,args)=>{calls.push({name,args});return {data:preview};}},
   hideBlockingLoader(){},showBlockingLoader(){},closeLessonModal(){},loadData(){},renderWeek(){},renderDay(){}
  };
  const remove=runInNewContext(code+';deleteThisAndFollowingFromModal',ctx);
  await remove();
  assert.equal(calls.length,1);
  assert.equal(calls[0].name,'calendar_student_following');
  assert.equal(calls[0].args.p_student_id,'a');
  assert.equal(calls[0].args.p_lesson_id,'42');
  assert.equal(calls[0].args.p_expected,undefined);
  assert.equal(dialogs[0][1],catalog['calendar.deleteMany'].replace('{name}','Alina').replace('{count}','2'));
  assert.equal(dialogs[0][2][0].label,catalog['common.cancel']);
  choice='ok';
  await remove();
  assert.equal(calls.length,3);
  assert.equal(calls[2].args.p_expected,preview);
  assert.equal(dialogs.length,2);
  assert.equal(ctx.lessonDeleteInProgress,false);
 });
}
