const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {test}=require('node:test');
const vm=require('node:vm');
const path=require('node:path');

const root=path.resolve(__dirname,'..');
const source=readFileSync(path.join(root,'legacy/js/students.js'),'utf8');
const sampleId='10000000-0000-4000-8000-000000000001';
const sampleToken='10000000-0000-4000-8000-000000000002';
function fixture({issuerFails=false,copyFails=false,locale='en'}={}){
 const calls=[],clipboard=[],errors=[],prompts=[],alerts=[];
 const messages=JSON.parse(readFileSync(path.join(root,'localization',locale+'.json'),'utf8'));
 const fields={'add-student-name':{value:'Test fixture'},'add-student-group':{value:''},'add-student-learning-language':{value:'en'},'add-student-price':{value:'1200'},'add-student-currency':{value:'RUB'},'add-student-timezone':{value:'Europe/Moscow'}};
 const context={
  isCurrencyCode:v=>['BYN','RUB','USD','EUR','PLN'].includes(v),isValidTimezone:v=>v==='Europe/Moscow',window:{addEventListener(){},ppSharedMessage:id=>messages[id]},esc:value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;'),document:{addEventListener(){},documentElement:{lang:locale},getElementById:id=>fields[id],
   createElement:()=>({style:{},focus(){},select(){},remove(){}}),body:{append(){}},execCommand:()=>false},
  localStorage:{getItem:()=>null},location:{origin:'https://example.invalid'},URL,
  navigator:{clipboard:{async writeText(value){if(copyFails)throw Error('clipboard');clipboard.push(value);}}},
  crypto:{randomUUID:()=>sampleId},headers:{},setTimeout:fn=>fn(),showError:e=>errors.push(e.message),
  prompt:(_,value)=>prompts.push(value),alert:value=>alerts.push(value),
  supabaseClient:{
   auth:{getUser:async()=>({data:{user:{id:'teacher'}}})},
   async rpc(name,args){
    calls.push([name,args.p_student_id,args.p_rotate]);
    return issuerFails?{error:{message:'sensitive provider data'}}:{data:sampleToken};
   },
  },
  async db(url,options){
   if(options?.method==='POST'){calls.push(['insert',JSON.parse(options.body)]);return;}
   return [];
  },
  closeModal(){calls.push(['close']);},async loadData(){calls.push(['reload']);},
 };
 vm.createContext(context);
 vm.runInContext(source,context);
 context.renderStudents=()=>calls.push(['render']);
 return {context,calls,clipboard,errors,prompts,alerts,messages};
}
test('existing student uses teacher RPC and copies token-only link without rotating',async()=>{
 const f=fixture();const button={disabled:false,innerHTML:'Student link'};
 await f.context.window.copyStudentLink(sampleId,button);
 await f.context.window.copyStudentLink(sampleId,button);
 assert.deepEqual(f.calls,[['issue_student_portal_token',sampleId,false],['issue_student_portal_token',sampleId,false]]);
 assert.deepEqual(f.clipboard,['https://example.invalid/?token='+sampleToken,'https://example.invalid/?token='+sampleToken]);
 assert.equal(button.disabled,false);
});
test('clipboard fallback offers the secure link only after successful issuance',async()=>{
 const f=fixture({copyFails:true});
 await f.context.window.copyStudentLink(sampleId);
 assert.deepEqual(f.prompts,['https://example.invalid/?token='+sampleToken]);
});
test('failed issuance reports a safe error and never copies a UUID-only fallback',async()=>{
 const f=fixture({issuerFails:true});
 await f.context.window.copyStudentLink(sampleId);
 assert.deepEqual(f.clipboard,[]);
 assert.deepEqual(f.prompts,[]);
 assert.deepEqual(f.errors,['Could not get the secure student link. Try again.']);
});
test('new student gets token automatically after a successful insert',async()=>{
 const f=fixture();
 await f.context.addStudent();
 assert.equal(f.calls[0][0],'insert');
 assert.equal(f.calls[0][1].id,sampleId);
 assert.equal(f.calls[0][1].notification_language,null);assert.equal(f.calls[0][1].price,1200);assert.equal(f.calls[0][1].currency,'RUB');assert.equal(f.calls[0][1].timezone,'Europe/Moscow');
 assert.deepEqual(f.calls.slice(1),[['close'],['issue_student_portal_token',sampleId,false],['reload'],['render']]);
 assert.deepEqual(f.errors,[]);
});
test('failed provisioning keeps the new student and renders a retry path',async()=>{
 const f=fixture({issuerFails:true});
 await f.context.addStudent();
 assert.equal(f.calls.filter(call=>call[0]==='insert').length,1);
 assert.deepEqual(f.calls.slice(-2),[['reload'],['render']]);
 assert.match(f.errors[0],/Student created.*Student link/);
});

test('student portal copy messages use shared RU EN PL strings without changing issued link',async()=>{
 for(const locale of ['ru','en','pl']){
  const f=fixture({locale});
  await f.context.window.copyStudentLink(sampleId);
  assert.deepEqual(f.alerts,[f.messages['students.portalLinkCopiedNotice']]);
  assert.deepEqual(f.clipboard,['https://example.invalid/?token='+sampleToken]);
  const bad=fixture({locale,issuerFails:true});await bad.context.window.copyStudentLink(sampleId);
  assert.deepEqual(bad.errors,[bad.messages['students.portalLinkError']]);
 }
 assert.match(source,/data-student-message="students\.portalLink"/);
 assert.match(source,/data-student-label="students\.copyPortalLink"/);
});
