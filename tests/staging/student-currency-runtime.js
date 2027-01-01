// Synthetic fixture only. No Supabase credentials, auth, Telegram, or REST calls.
const SUPABASE_URL='https://fixture.invalid', SUPABASE_KEY='fixture-only', API=SUPABASE_URL+'/rest/v1', AUTH_SITE_URL=location.origin;
const session={user:{id:'currency-demo-teacher',email:'demo@example.invalid'},access_token:'fixture-only'};
const supabase={createClient:()=>({
  auth:{onAuthStateChange(){},getSession:async()=>({data:{session}}),getUser:async()=>({data:{user:session.user}})},
  rpc:async(name)=>({data:name==='issue_student_portal_token'?'11111111-2222-4333-8444-555555555555':[],error:null}),
  functions:{invoke:async()=>({data:{},error:null})},
  storage:{from:()=>({getPublicUrl:()=>({data:{publicUrl:'data:image/svg+xml,%3Csvg%20xmlns=%22http://www.w3.org/2000/svg%22/%3E'}})})},
  from(){const query={select:()=>query,eq:()=>query,order:()=>query,in:()=>query,maybeSingle:async()=>({data:null,error:null}),then(resolve){resolve({data:[],error:null});}};return query;}
})};
const fixtureKey='pp-student-currency-demo-v1';const q=new URLSearchParams(location.search);
if(q.has('reset'))localStorage.removeItem(fixtureKey);
const day=(offset=0)=>{const d=new Date();d.setDate(d.getDate()+offset);return d.toISOString().slice(0,10)};
const initial={
 students:[
  {id:'demo-byn',name:'Anna',price:40,currency:'BYN',group_id:'demo-group',notification_language:'ru',telegram_link_token:'synthetic-anna'},
  {id:'demo-rub',name:'Alex',price:1200,currency:'RUB',group_id:'demo-group',notification_language:'ru',telegram_chat_id:12345,telegram_link_token:'synthetic-demo'},
  {id:'demo-pln',name:'Mia',price:60,currency:'PLN',notification_language:'pl'},
 ],
 lessons:[
  {id:1,student:'Anna',student_id:'demo-byn',date:day(0),time:'13:00',timezone:'Europe/Minsk',price:40,currency:'BYN',status:'conducted',duration:60},
  {id:2,student:'Alex',student_id:'demo-rub',date:day(0),time:'14:15',timezone:'Europe/Minsk',price:1200,currency:'RUB',status:'conducted',duration:60},
  {id:3,student:'Mixed group',group_id:'demo-group',date:day(0),time:'15:30',timezone:'Europe/Minsk',price:0,status:'conducted',duration:60},
  {id:4,student:'Mia',student_id:'demo-pln',date:day(1),time:'14:15',timezone:'Europe/Minsk',price:60,currency:'PLN',status:'pending',duration:60},
  {id:5,student:'Alex',student_id:'demo-rub',date:day(1),time:'15:30',timezone:'Europe/Minsk',price:1200,currency:'RUB',status:'pending',duration:60},
 ],
 payments:[
  {id:1,student_id:'demo-byn',student:'Anna',amount:120,date:day(0),currency:'BYN'},
  {id:2,student_id:'demo-rub',student:'Alex',amount:3600,date:day(0),currency:'RUB'},
  {id:3,student_id:'demo-pln',student:'Mia',amount:120,date:day(0),currency:'PLN'}
 ],
 groups:[{id:'demo-group',name:'Mixed group'}],
 lesson_members:[{id:1,lesson_id:3,student_id:'demo-byn',price:40,currency:'BYN',charged:true},{id:2,lesson_id:3,student_id:'demo-rub',price:1200,currency:'RUB',charged:true}],
 operations:{}
};
let demo=JSON.parse(localStorage.getItem(fixtureKey)||'null')||initial;
function saveDemo(){localStorage.setItem(fixtureKey,JSON.stringify(demo))}
const originalFetch=window.fetch;
window.fetch=async (input,opts={})=>{
 const url=new URL(typeof input==='string'?input:input.url,location.href);
 if(url.origin!==SUPABASE_URL)return originalFetch(input,opts);
 const path=url.pathname.slice('/rest/v1/'.length),method=opts.method||'GET';
 const response=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
 const getStudent=id=>demo.students.find(s=>String(s.id)===String(id));
 if(path==='rpc/create_payment_once'||path==='rpc/create_payment_in_currency_once'){
  const d=JSON.parse(opts.body);
  if(path==='rpc/create_payment_in_currency_once'&&(getStudent(d.p_student_id)?.currency??null)!==d.p_expected_currency)return response({code:'23514',message:'Student currency changed; reopen the payment form'},400);
  if(!demo.operations[d.p_operation_id]){
    const s=getStudent(d.p_student_id);if(!s)return response({message:'Student unavailable'},400);
    const record={id:Date.now(),student_id:s.id,student:s.name,amount:d.p_amount,currency:s.currency??null,date:d.p_date};
    demo.payments.push(record);demo.operations[d.p_operation_id]=record;saveDemo();
  }
  return response(demo.operations[d.p_operation_id]);
 }
 const rows=demo[path];
 if(!Array.isArray(rows))return response([]);
 let matching=rows.filter(r=>[...url.searchParams].every(([key,v])=>v==='is.null'?r[key]==null:!v.startsWith('eq.')||key==='teacher_id'||String(r[key])===v.slice(3)));
 if(method==='GET')return response(matching);
 if(method==='POST'){
  const data=JSON.parse(opts.body),row={...data,id:data.id||Date.now()+rows.length};
  if(['lessons','lesson_members','payments'].includes(path)&&row.student_id)row.currency=getStudent(row.student_id)?.currency??null;
  rows.push(row);saveDemo();return response([row],201);
 }
 if(method==='PATCH'){
  const data=JSON.parse(opts.body);
  for(const row of matching)Object.assign(row,data);
  saveDemo();return response(matching);
 }
 if(method==='DELETE'){
  if(path==='groups'){const ids=new Set(matching.map(g=>String(g.id)));if(demo.lessons.some(l=>ids.has(String(l.group_id))))return response({code:'23503',message:'lessons_group_id_fkey'},409);for(const student of demo.students)if(ids.has(String(student.group_id)))student.group_id=null;}
  demo[path]=rows.filter(row=>!matching.includes(row));saveDemo();return response(matching);
 }
 return response({message:'Unsupported fixture request'},400);
};
window.ppCurrencyFixtureStart=async ()=>{
  window.currentUser=session.user;window.supabaseClient=supabaseClient;
  document.getElementById('landing-page')?.classList.add('hidden');
  for(const id of ['teacher-app','teacher-header','teacher-main'])document.getElementById(id)?.classList.remove('hidden');
  // Stay inside this isolated Pages directory, including navigation.
  const realSwitch=switchTab;
  switchTab=(tab,options={})=>{realSwitch(tab,{...options,history:false});if(tab==='dashboard'){renderDashboard();renderWeek();renderDay();}};
  // No real portal link exists for synthetic users.
  window.ppCurrencyDemoStudent=async id=>{
    publicStudent=demo.students.find(s=>s.id===id);
    if(!publicStudent)return;
    const matches=demo.lesson_members.filter(m=>m.student_id===id);
    publicStudentLessons=demo.lessons.filter(l=>l.student_id===id||matches.some(m=>m.lesson_id===l.id)).map(l=>{
      const member=matches.find(m=>m.lesson_id===l.id);
      return member?{...l,price:member.charged===false?0:member.price,currency:member.currency}:l;
    });
    publicStudentPayments=demo.payments.filter(p=>p.student_id===id);
    document.getElementById('teacher-app').classList.add('hidden');
    const view=document.getElementById('student-public-view');view.classList.remove('hidden');
    document.getElementById('student-public-content').classList.remove('hidden');
    document.getElementById('student-public-login')?.classList.add('hidden');
    ensureStudentPortalLayout();
    await openStudentCabinet();
  };
  window.setLanguage?.(q.get('lang')||'ru');
  applyTheme(q.get('theme')==='dark'?'dark':'light');
  appCurrency='BYN';initCurrency();
  await loadData();
  nativeSelectedStudentId='demo-rub';nativeStudentDetailTab='payments';
  renderDashboard(); renderStudents();renderWeek();renderDay();fillStudentSelects();
  switchTab(q.get('view')==='dashboard'?'dashboard':'students',{history:false});
  const banner=document.createElement('div');banner.style.cssText='position:fixed;bottom:6px;right:6px;z-index:45;background:var(--pp-surface,#fff);color:var(--pp-text,#2b2140);border:1px solid #9c87bc99;border-radius:10px;padding:4px 8px;display:flex;gap:8px;align-items:center;font-size:12px';
  banner.innerHTML='<span>Demo data · local only</span><button type="button" id="currency-demo-learner">Student view</button><button type="button" id="currency-demo-back">Teacher</button><button type="button" id="currency-demo-reset">Reset</button>';
  document.body.append(banner);
  banner.querySelector('#currency-demo-learner').onclick=()=>ppCurrencyDemoStudent('demo-rub');
  banner.querySelector('#currency-demo-back').onclick=()=>{document.getElementById('student-public-view').classList.add('hidden');document.getElementById('teacher-app').classList.remove('hidden');};
  banner.querySelector('#currency-demo-reset').onclick=()=>{localStorage.removeItem(fixtureKey);location.reload();};
  window.ppCurrencyFixtureReady=true;
};
