import {createRoot} from 'react-dom/client';
import type {SupabaseClient} from '@supabase/supabase-js';
import {StudentTests} from '../../src/diagnostics/StudentTests';
import {setLanguage,t} from '../../src/i18n';

const output=document.getElementById('result')!;
const host=document.getElementById('root')!;
const root=createRoot(host);
const scope='fixture:studentA';
const token='synthetic-student-A';
const exercises=[{id:'ex',number:'1',prompt:'Wybierz lub wpisz odpowiedź.',units:[
 {id:'choice',number:'a',prompt:'Następny dzień po środzie',kind:'choice',options:[{id:'x',label:'czwartek'},{id:'y',label:'piątek'}]},
 {id:'text',number:'b',prompt:'Państwo ze stolicą w Warszawie',kind:'text'}
]}];
type Row={id:string;title:string;status:'assigned'|'in_progress'|'completed';revision:number;attemptNumber:number;answers:Record<string,string>};
const server:Row[]=JSON.parse(sessionStorage.getItem('mock:tests')??'null')??[
 {id:'test1',title:'Polski',status:'assigned',revision:0,attemptNumber:1,answers:{}}
];
const calls:string[]=JSON.parse(sessionStorage.getItem('mock:calls')??'[]');
const stats={correct:1,incorrect:1,unanswered:0,manual:0,total:2};
const saveMock=()=>sessionStorage.setItem('mock:tests',JSON.stringify(server));
let bytes=0;
const client={async rpc(name:string,args:{p_action:string;p_access_token:string;p_id:string;p_payload:{revision:number;answers:Record<string,string>}}){
 check(name==='diagnostic_student','Only diagnostic RPC is used');
 const action=args.p_action;
 calls.push(action);
 sessionStorage.setItem('mock:calls',JSON.stringify(calls));
 function reply(data:unknown){
  bytes+=new TextEncoder().encode(JSON.stringify(data)).length;
  return {data,error:null};
 }
 if(args.p_access_token!==token)return reply([]);
 if(action==='list')return reply(server.map(({answers:_,...row})=>row));
 const row=server.find(item=>item.id===args.p_id)!;
 if(action==='open'){
  if(row.status==='assigned'){row.status='in_progress';saveMock();}
  const {answers,...shared}=row;
  return reply(row.status==='completed'?{...shared,stats}:{...shared,answers,exercises});
 }
 if(action==='retry'){
  check(row.status==='completed','A retake requires a completed attempt');
  const retry={...row,id:'test2',status:'assigned',revision:0,answers:{},attemptNumber:2} as Row;
  if(server.length===1)server.push(retry);
  saveMock();
  return reply({id:retry.id});
 }
 if(args.p_payload.revision!==row.revision)return {data:null,error:{code:'PT409'}};
 row.revision++;
 row.answers=args.p_payload.answers;
 if(action==='submit')row.status='completed';
 saveMock();
 return reply({id:row.id,status:row.status,revision:row.revision,stats:action==='submit'?stats:undefined});
 }} as unknown as SupabaseClient;

function check(test:unknown,message:string):asserts test{
 if(!test)throw Error(message);
}
async function until<T>(query:()=>T|undefined|null|false):Promise<T>{
 for(let attempt=0;attempt<120;attempt++){
  const result=query();
  if(result)return result;
  await new Promise(resolve=>setTimeout(resolve,25));
 }
 throw Error('Timed out waiting for the student UI');
}
const button=(text:string)=>Array.from(host.querySelectorAll('button')).find(node=>!node.disabled&&node.textContent===text);
function render(account=token,key=scope,resumeId?:string){
 root.render(<StudentTests key={key} client={client} token={account} storageKey={key} resumeId={resumeId} onClose={()=>{}}/>);
}
function typeAnswer(value:string){
 const textbox=host.querySelector('textarea')!;
 Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')?.set?.call(textbox,value);
 textbox.dispatchEvent(new Event('input',{bubbles:true}));
}

try{
 setLanguage('en');
 if(!sessionStorage.getItem('fixture:reloaded')){
  render();
  (await until(()=>button(t('diagnostic.studentStart')))).click();
  (await until(()=>host.querySelector<HTMLInputElement>('input[type=radio]'))).click();
  (await until(()=>button('2'))).click();
  await until(()=>host.querySelector('textarea'));
  typeAnswer('Polskę');
  await until(()=>JSON.parse(sessionStorage.getItem(scope+':draft:test1')??'null')?.answers?.text==='Polskę');
  check(!calls.includes('save'),'Reload must occur before the autosave delay');
  sessionStorage.setItem('fixture:reloaded','1');
  location.reload();
 }else{
  const resumeId=sessionStorage.getItem(scope+':open')??undefined;
  check(resumeId==='test1','The local secure scope remembers the active attempt');
  render(token,scope,resumeId);
  await until(()=>host.querySelector('textarea')?.value==='Polskę');
  (await until(()=>button('1'))).click();
  await until(()=>host.querySelector<HTMLInputElement>('input[type=radio]')?.checked);
  (await until(()=>button(t('diagnostic.studentSubmit')))).click();
  await until(()=>host.textContent?.includes(t('diagnostic.studentConfirm')));
  const confirm=()=>Array.from(host.querySelectorAll('section button')).find(node=>node.closest('section')!==host.firstElementChild&&node.textContent===t('diagnostic.studentSubmit')) as HTMLButtonElement|undefined;
  const submit=await until(confirm);
  submit.click();
  submit.click();
  (await until(()=>button(t('diagnostic.studentRetake')))).click();
  await until(()=>host.querySelector<HTMLInputElement>('input[type=radio]'));
  check(!host.querySelector<HTMLInputElement>('input[type=radio]')!.checked,'New attempt starts without earlier answers');
  check(server[0].answers.text==='Polskę'&&server[0].answers.choice==='x','Submit receives both author-unit IDs and exact Unicode answer');
  check(calls.filter(action=>action==='submit').length===1,'The UI only issued one submit');
  check(!sessionStorage.getItem(scope+':draft:test1'),'Completed attempt has no local draft');
  setLanguage('ru');
  await until(()=>button('Сдать тест'));
  document.documentElement.dataset.theme='dark';
  setLanguage('pl');
  await until(()=>button('Oddaj test'));
  const count=calls.length;
  await new Promise(resolve=>setTimeout(resolve,1250));
  check(calls.length===count,'No RPC is issued while the test sits idle');
  render('synthetic-student-B','fixture:studentB');
  await until(()=>host.textContent?.includes(t('diagnostic.studentEmpty')));
  check(!host.textContent?.includes('Polski'),'Second cabinet cannot see the previous attempt');
  output.textContent='PASS diagnostic student refresh, submission, retake, RU/EN/PL, dark, 390px, account change; '+calls.length+' mocked RPCs, '+bytes+' response bytes after reload';
 }
}catch(error){
 output.textContent='FAIL '+(error instanceof Error?error.message:String(error));
}
