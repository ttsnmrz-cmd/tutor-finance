// Optional, explicitly enabled integration. No network request on normal login.
(function(){
 const attemptKey='pp-google-calendar-attempt-v1',callbackKey='pp-google-calendar-callback-v1';
 const proofPattern=/^[A-Za-z0-9_-]{43}$/;
 const ttl=10*60*1000;
 const read=(storage,key)=>{try{return JSON.parse(storage.getItem(key)||'null');}catch{return null;}};
 const remove=(storage,key)=>{try{storage.removeItem(key);}catch{}};
 const proof=()=>btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
 const currentTeacher=()=>window.currentUser?.id||null;
 const enabled=()=>window.PP_GOOGLE_CALENDAR_ENABLED===true;
 const tr=id=>window.ppSharedMessage?.('calendarIntegration.'+id)||id;
 const make=(tag,cls='',value='')=>{const el=document.createElement(tag);if(cls)el.className=cls;if(value)el.textContent=value;return el;};
 function createController({root,actor=currentTeacher,call,storage=sessionStorage,navigate=url=>location.assign(url),confirm,now=()=>Date.now()}){
  let teacher=null,status=null,calendars=null,events=null,busy=false,error=null,notice=null,sequence=0,disposed=false;
  const isCurrent=(id,seq)=>!disposed&&teacher===id&&actor()===id&&sequence===seq;
  const setError=e=>{error=e?.code==='reconnect_required'?'reconnect':e?.code==='integration_not_enabled'?'disabled':e?.code==='invalid_or_expired_state'?'expired':e?.code==='stale_calendar_generation'?'stale':'failed';};
  function render(){
   if(disposed||!teacher||actor()!==teacher){root.replaceChildren();return;}
   root.replaceChildren();
   const heading=make('div','flex items-start justify-between gap-3 flex-wrap');
   const left=make('div');
   left.append(make('h3','text-lg font-bold',tr('title')),make('p','text-sm text-slate-500',tr('description')));
   heading.append(left,make('span','text-xs font-semibold rounded-lg border px-2 py-1',tr(status?.mode==='google'?'googleMode':'nativeMode')));
   root.append(heading);
   const detail=make('p','text-sm text-slate-500',tr('previewOnly'));
   root.append(detail);
   if(error){const el=make('p','text-sm text-red-600',tr(error));el.setAttribute('role','alert');root.append(el);}
   if(notice){const el=make('p','text-sm text-slate-500',tr(notice));el.setAttribute('role','status');root.append(el);}
   if(busy){const el=make('p','text-sm text-slate-500',tr('loading'));el.setAttribute('role','status');root.append(el);}
   const actions=make('div','flex items-center flex-wrap gap-3');
   const add=(id,fn,primary=false)=>{
    const b=make('button',(primary?'primary-btn ':'border ')+'rounded-xl px-3 py-2 text-sm font-semibold',tr(id));b.type='button';b.disabled=busy;b.dataset.calendarAction=id;b.addEventListener('click',fn);actions.append(b);
   };
   const setup=status?.setup;
   if(!status){add('refresh',load);root.append(actions);return;}
   if(setup==='not_started'||setup==='authorizing'){
    add(setup==='authorizing'?'retryConnect':'connect',begin,true);
    if(setup==='authorizing')add('disconnect',disconnect);
   }else if(setup==='consented'){
    add('loadCalendars',loadCalendars,true);add('disconnect',disconnect);
   }else if(['authorized','review_ready','active'].includes(setup)){
    add('loadEvents',loadEvents,true);add('disconnect',disconnect);
   }
   add('refresh',load);
   root.append(actions);
   if(calendars&&setup==='consented'){
    if(!calendars.length){root.append(make('p','text-sm text-slate-500',tr('noCalendars')));}
    else{
     const label=make('label','block text-sm font-semibold',tr('selectCalendar'));
     const select=make('select','soft-input mt-1 w-full rounded-xl px-3 py-2');
     select.dataset.calendarPicker='true';select.disabled=busy;
     const empty=make('option','',tr('chooseCalendar'));empty.value='';select.append(empty);
     for(const c of calendars){const op=make('option','',c.title||c.id);op.value=c.id;select.append(op);}
     const b=make('button','primary-btn rounded-xl px-3 py-2 text-sm font-semibold',tr('confirmCalendar'));
     b.type='button';b.dataset.calendarAction='confirmCalendar';b.disabled=true;select.addEventListener('change',()=>b.disabled=busy||!select.value);
     b.addEventListener('click',()=>selectCalendar(select.value));label.append(select);root.append(label,b);
    }
   }
   if(events){
    root.append(make('h4','text-sm font-semibold',tr('events')+' ('+events.length+')'));
    if(!events.length)root.append(make('p','text-sm text-slate-500',tr('noEvents')));
    const list=make('div','divide-y max-h-80 overflow-y-auto');
    const fmt=new Intl.DateTimeFormat(window.getLanguage?.()||'en',{dateStyle:'medium',timeStyle:'short',...(typeof getTeacherTimezone==='function'?{timeZone:getTeacherTimezone()}:{})});
    for(const ev of events.slice(0,100)){
     const row=make('div','flex flex-wrap justify-between items-center py-2 gap-2');
     const name=make('div');name.append(make('div','text-sm font-semibold',ev.title||tr('untitled')),make('div','text-xs text-slate-500',fmt.format(ev.startMs)+' · '+ev.duration+' '+tr('minutes')));
     row.append(name,make('span','text-xs text-slate-500',tr(ev.meetState==='available'?'meetAvailable':'meetMissing')));list.append(row);
    }
    root.append(list);
    if(events.length>100)root.append(make('p','text-xs text-slate-500',tr('limited')));
   }
  }
  async function run(fn){
   if(busy||!teacher||actor()!==teacher||disposed)return;
   const id=teacher,seq=++sequence;
   const guard=()=>isCurrent(id,seq);
   busy=true;error=null;notice=null;render();
   try{await fn(guard,id);}catch(e){if(guard())setError(e);}finally{if(guard()){busy=false;render();}}
  }
  async function load(){
   await run(async guard=>{const result=await call({action:'status'});if(guard()){status=result;calendars=null;events=null;}});
  }
  async function begin(){
   await run(async(guard,id)=>{
    const browserProof=proof();
    // Fail before requesting consent if storage is unavailable.
    storage.setItem(attemptKey,JSON.stringify({teacherId:id,browserProof,createdAt:now()}));
    remove(storage,callbackKey);
    const r=await call({action:'begin',browserProof});
    if(!guard())return;
    const url=new URL(r.authorizeUrl);
    const state=url.searchParams.get('state');
    if(url.origin!=='https://accounts.google.com'||url.pathname!=='/o/oauth2/v2/auth'||!proofPattern.test(state||''))throw Error('Invalid authorization URL');
    storage.setItem(attemptKey,JSON.stringify({teacherId:id,browserProof,state,createdAt:now()}));
    navigate(url.href);
   });
  }
  async function finish(){
   const cb=read(storage,callbackKey);if(!cb)return false;
   const attempt=read(storage,attemptKey);
   // Consume in this browser before network. A replay, account switch or
   // malformed/expired callback never reaches the Edge endpoint.
   remove(storage,callbackKey);
   if(!attempt||attempt.teacherId!==teacher||!proofPattern.test(attempt.browserProof||'')||!proofPattern.test(cb.state||'')||attempt.state!==cb.state||!Number.isFinite(attempt.createdAt)||now()-attempt.createdAt<0||now()-attempt.createdAt>ttl||(!cb.cancelled&&(typeof cb.code!=='string'||!cb.code||cb.code.length>8192))){
    // Do not remove a pending attempt if an unrelated callback arrived.
    await load();error='expired';render();return true;
   }
   remove(storage,attemptKey);
   await run(async guard=>{
    const action=cb.cancelled?'cancel':'finalize';
    const result=await call({action,state:cb.state,browserProof:attempt.browserProof,...(!cb.cancelled?{code:cb.code}:{})});
    if(guard()){status=result;notice=cb.cancelled?'cancelled':'consented';}
   });
   return true;
  }
  async function loadCalendars(){
   await run(async guard=>{const r=await call({action:'calendars'});if(guard())calendars=Array.isArray(r.calendars)?r.calendars:[];});
  }
  async function selectCalendar(id){
   if(!calendars?.some(c=>c.id===id))return;
   await run(async guard=>{const r=await call({action:'select',calendarId:id});if(guard()){status=r;calendars=null;events=null;notice='selected';}});
  }
  async function loadEvents(){
   await run(async guard=>{const r=await call({action:'events'});if(guard())events=(Array.isArray(r.events)?r.events:[]).filter(e=>Number.isFinite(e.startMs)&&Number.isFinite(e.duration)).sort((a,b)=>a.startMs-b.startMs);});
  }
  async function disconnect(){
   const id=teacher;
   if(busy||!await confirm()||actor()!==id||teacher!==id)return;
   await run(async guard=>{
    const r=await call({action:'disconnect',confirmed:true});
    if(guard()){remove(storage,attemptKey);remove(storage,callbackKey);status={mode:'native',setup:'not_started'};calendars=null;events=null;notice=r.revoked===false?'revokeWarning':'disconnected';}
   });
  }
  async function open(){
   const id=actor();if(!id||disposed)return;
   if(teacher!==id){sequence++;teacher=id;status=null;events=null;calendars=null;busy=false;error=null;notice=null;}
   render();
   if(busy)return;
   if(await finish())return;
   await load();
  }
  function dispose(){disposed=true;sequence++;teacher=null;status=null;calendars=null;events=null;root.replaceChildren();}
  return {open,render,dispose};
 }
 let controller=null;
 async function invoke(body){
  const {data,error}=await supabaseClient.functions.invoke('google-calendar-connect',{body});
  if(error){
   let code='calendar_request_failed';
   try{const response=await error.context?.json();if(typeof response?.code==='string')code=response.code;}catch{}
   throw Object.assign(Error('Calendar integration request failed'),{code});
  }
  if(!data||typeof data!=='object')throw Error('Invalid calendar response');
  return data;
 }
 window.ppGoogleCalendarOpen=function(){
  const root=document.getElementById('pp-google-calendar-settings');
  if(!root||!enabled()||!currentTeacher())return;
  root.classList.remove('hidden');
  if(!controller)controller=createController({root,call:invoke,confirm:async()=>await ppAskDialog(tr('disconnect'),tr('disconnectConfirm'),[{value:'cancel',label:tr('cancel')},{value:'confirm',label:tr('disconnect'),primary:true}])==='confirm'});
  // Never block settings navigation or normal app startup.
  void controller.open();
 };
 window.ppGoogleCalendarReset=function(){
  controller?.dispose();controller=null;
  document.getElementById('pp-google-calendar-settings')?.classList.add('hidden');
  remove(sessionStorage,attemptKey);remove(sessionStorage,callbackKey);
 };
 window.addEventListener('profiprofit:language',()=>controller?.render());
 // Export a dependency-injected controller for offline browser fixtures only.
 window.ppCreateCalendarIntegration=createController;
})();
