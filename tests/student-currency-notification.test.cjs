const {test}=require('node:test');
const assert=require('node:assert/strict');
const notices=require('../legacy/supabase/functions/_shared/telegramText.mjs');
test('all financial Telegram text uses recipient currency, preserves legacy BYN',()=>{
 for (const lang of ['ru','en','pl']) {
  for (const currency of ['BYN','RUB','PLN','EUR','USD']) {
   for (const teacher of [true,false]) {
    const text=notices.payment(lang,teacher,{name:'Synthetic',amount:'1200',total:'1250',count:1,rest:'50',currency});
    assert.match(text,new RegExp('1200 '+currency));assert.match(text,new RegExp('50 '+currency));
    if(currency!=='BYN')assert.doesNotMatch(text,/ BYN/);
   }
   for (const type of ['debt','empty','less_than_one','low']) {
    const text=notices.balance(lang,'Synthetic','1200','1500',{type,remaining:1},currency);
    assert.ok(text.includes(currency));if(currency!=='BYN')assert.doesNotMatch(text,/ BYN/);
   }
   assert.match(notices.debt(lang,'Synthetic','1200','1500',currency),new RegExp('1500 '+currency));
  }
  assert.match(notices.payment(lang,true,{name:'Synthetic',amount:'40',total:'80',count:2,rest:''}),/40 BYN/);
 }
});
