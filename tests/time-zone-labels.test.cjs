const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const app=fs.readFileSync(require('node:path').join(__dirname,'../legacy/js/app.js'),'utf8');
const catalogs=Object.fromEntries(['ru','en','pl'].map(lang=>[lang,require('../localization/'+lang+'.json')]));
function fixture(lang='en'){
  const context={window:{ppSharedMessage:key=>catalogs[lang][key]},Intl,Date};
  const extract=(start,end)=>app.slice(app.indexOf(start),app.indexOf(end));
  vm.createContext(context);
  vm.runInContext(extract('function dateTimePartsInTimezone(','function zonedDateTimeToTimestamp(')+
    extract('const PP_COMMON_ZONES=','const PP_RUSSIAN_EUROPE_ZONES='),context);
  return context;
}
const winter=new Date('2027-01-02T22:45:59Z');
const summer=new Date('2027-07-02T22:45:59Z');
test('current UTC labels and relative teacher offset use same instant and preserve minutes',()=>{
  const {timeZoneLabel:label,timeZoneOffsetMinutes:offset}=fixture();
  assert.equal(offset('Europe/Moscow',winter),180);
  assert.equal(label('Asia/Irkutsk',winter,180),'Irkutsk · UTC+8 (+5h vs yours)');
  assert.equal(label('Asia/Kathmandu',winter,180),'Kathmandu · UTC+5:45 (+2:45h vs yours)');
  assert.equal(label('America/St_Johns',winter,180),'St Johns · UTC−3:30 (−6:30h vs yours)');
  assert.equal(label('Etc/GMT-14',winter,180),'UTC+14 (+11h vs yours)');
  assert.equal(label('Etc/GMT+12',winter,180),'UTC−12 (−15h vs yours)');
  assert.equal(label('UTC',winter,180),'UTC (−3h vs yours)');
  assert.equal(label('Europe/Minsk',winter,180),'Minsk · UTC+3 (0h vs yours)');
  assert.equal(label('Asia/Irkutsk',winter),'Irkutsk · UTC+8');
});
test('seasonal offset depends on teacher-specific zone and dates; localizes common names and comparison',()=>{
  const {timeZoneLabel:label,timeZoneOffsetMinutes:offset}=fixture('ru');
  assert.equal(label('Europe/Warsaw',winter,offset('Europe/Minsk',winter)),'Варшава · UTC+1 (−2 ч к вашему)');
  assert.equal(label('Europe/Warsaw',summer,offset('Europe/Minsk',summer)),'Варшава · UTC+2 (−1 ч к вашему)');
  assert.equal(label('Asia/Irkutsk',summer,offset('Europe/Warsaw',summer)),'Irkutsk · UTC+8 (+6 ч к вашему)');
  assert.equal(fixture('pl').timeZoneLabel('Europe/Warsaw',winter,180),'Warszawa · UTC+1 (−2 h względem Twojej)');
});
