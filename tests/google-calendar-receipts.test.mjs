import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
const window={addEventListener(){}};
vm.runInNewContext(fs.readFileSync(new URL('../legacy/js/google-calendar-integration.js',import.meta.url),'utf8'),{window});
const lines=(r,lang='en')=>window.ppCalendarReceiptLines({studentName:'Alex',oldStartMs:1,newStartMs:2,oldDuration:60,newDuration:90,originalPrice:40,...r},lang,n=>'slot '+n,n=>n+' BYN');
test('move and duration labels are localized, unchanged price and new slot visible',()=>{
 for(const lang of ['en','ru','pl']){
  const result=lines({kind:'rescheduled'},lang);
  assert.match(result.title,/Alex/);
  assert.match(result.lines.join(' '),/slot 1.*slot 2.*40 BYN/);
 }
 assert.match(lines({kind:'duration_changed'}).title,/Duration changed/);
});
test('free cancellation receipt distinguishes subsequent charge override and deletion',()=>{
 assert.match(lines({kind:'cancelled_free',currentStatus:'cancelled_free'}).lines.join(' '),/0 BYN/);
 assert.match(lines({kind:'cancelled_free',currentStatus:'cancelled_charge',currentPrice:40}).lines.join(' '),/40 BYN/);
 assert.match(lines({kind:'cancelled_free',lessonDeleted:true}).lines.join(' '),/Deleted in ProfiProfit/);
 assert.match(lines({kind:'cancelled_free',currentStatus:'pending'}).lines.join(' '),/Current status changed/);
});
