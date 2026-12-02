import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const source=readFileSync(new URL('../../legacy/js/lessons.js',import.meta.url),'utf8');
const helpers=source.slice(source.indexOf('function syncLessonPriceStatus(){'),source.indexOf('let lessonDatePickerMonth=null;'));
test('no charge displays zero while preserving a custom stored tariff across reopening and status changes',()=>{
 const price={value:'',dataset:{},disabled:false},status={value:'conducted'},student={value:'student:1'};
 const document={getElementById:id=>({'edit-price':price,'edit-status':status,'edit-student':student}[id]||null)};
 const api=runInNewContext(helpers+';({initLessonPriceStatus,syncLessonPriceStatus,updateNewLessonPrice,lessonPriceForSave})',{document});
 api.initLessonPriceStatus(42.5);status.value='cancelled_free';status.onchange();
 assert.equal(price.value,'0');assert.equal(price.disabled,true);assert.equal(api.lessonPriceForSave(),42.5);
 api.initLessonPriceStatus(42.5);assert.equal(price.value,'0');assert.equal(api.lessonPriceForSave(),42.5);
 status.value='conducted';status.onchange();assert.equal(price.value,'42.5');assert.equal(price.disabled,false);
 price.value='0';status.value='cancelled_free';status.onchange();status.value='pending';status.onchange();assert.equal(price.value,'0');
 status.value='cancelled_free';api.initLessonPriceStatus('');api.updateNewLessonPrice(35);assert.equal(price.value,'0');assert.equal(api.lessonPriceForSave(),35);
 student.value='group:1';status.value='conducted';status.onchange();assert.equal(price.value,'35');assert.equal(price.disabled,true);
});
