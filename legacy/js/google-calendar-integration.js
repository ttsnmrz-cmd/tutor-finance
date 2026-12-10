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
 function createController({root,actor=currentTeacher,call,storage=sessionStorage,navigate=url=>location.assign(url),confirm,confirmLinks=async()=>false,confirmImports=async()=>false,afterImport=async()=>{},now=()=>Date.now()}){
  let teacher=null,status=null,calendars=null,events=null,mapping=null,activation=null,selectedLinks=new Map(),selectedImports=new Map(),busy=false,error=null,notice=null,sequence=0,disposed=false;
  const isCurrent=(id,seq)=>!disposed&&teacher===id&&actor()===id&&sequence===seq;
  const setError=e=>{error=e?.code==='reconnect_required'?'reconnect':e?.code==='integration_not_enabled'?'disabled':e?.code==='invalid_or_expired_state'?'expired':['stale_calendar_generation','stale_link_review','stale_import_review','stale_activation_review'].includes(e?.code)?'stale':'failed';};
  function render(){
   if(disposed||!teacher||actor()!==teacher){root.replaceChildren();return;}
   root.replaceChildren();
   const heading=make('div','flex items-start justify-between gap-3 flex-wrap');
   const left=make('div');
   left.append(make('h3','text-lg font-bold',tr('title')),make('p','text-sm text-slate-500',tr('description')));
   heading.append(left,make('span','text-xs font-semibold rounded-lg border px-2 py-1',tr(status?.mode==='google'?'googleMode':'nativeMode')));
   root.append(heading);
   const detail=make('p','text-sm text-slate-500',tr(status?.mode==='google'?'activePilot':'previewOnly'));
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
    add('loadMapping',loadMapping,true);add('loadEvents',loadEvents);if(setup==='authorized'&&status.activationEnabled===true)add('activationPreview',loadActivation);add('disconnect',disconnect);
   }
   add('refresh',load);
   root.append(actions);
   if(activation&&setup==='authorized'){
    const panel=make('div','border rounded-xl p-3 space-y-2');
    panel.append(make('h4','text-sm font-bold',tr('activationPreview')));
    for(const [key,value] of [['activationLinked',activation.linked],['activationChanges',activation.eligibleChanges],['activationUnresolved',activation.unresolved],['activationConflicts',activation.conflicts]])panel.append(make('p','text-sm',tr(key)+': '+value));
    panel.append(make('p','text-xs text-slate-500',tr('activationHint')));
    const b=make('button','primary-btn rounded-xl px-3 py-2 text-sm font-semibold',tr('activateHybrid'));b.type='button';b.disabled=busy;b.dataset.calendarAction='activateHybrid';b.onclick=activateHybrid;panel.append(b);root.append(panel);
   }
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
   if(mapping){
    const fmt=new Intl.DateTimeFormat(window.getLanguage?.()||'en',{dateStyle:'medium',timeStyle:'short',...(typeof getTeacherTimezone==='function'?{timeZone:getTeacherTimezone()}:{})});
    root.append(make('h4','text-sm font-semibold',tr('mappingTitle')+' ('+mapping.groups.length+')'),make('p','text-xs text-slate-500',tr('mappingHint')));
    const names=new Map();for(const s of mapping.students)names.set(s.name,(names.get(s.name)||0)+1);
    const toolbar=make('div','flex items-center flex-wrap gap-2');
    const eligible=mapping.groups.flatMap(g=>g.occurrences).filter(e=>e.review);
    const all=make('button','border rounded-xl px-3 py-1 text-sm',tr('selectMatches'));all.type='button';all.dataset.calendarAction='selectMatches';all.disabled=busy||status?.mode!=='native'||!eligible.length;
    const apply=make('button','primary-btn rounded-xl px-3 py-1 text-sm font-semibold');apply.type='button';apply.dataset.calendarAction='confirmLinks';
    const update=()=>{apply.disabled=busy||!selectedLinks.size;apply.textContent=tr('confirmLinks')+' ('+selectedLinks.size+')';};
    all.addEventListener('click',()=>{selectedLinks=new Map(eligible.slice(0,50).map(e=>[e.eventId,e.review]));render();});
    apply.addEventListener('click',saveLinks);update();toolbar.append(all,apply);root.append(toolbar);
    const imports=mapping.groups.flatMap(g=>g.occurrences).filter(e=>e.importReview);
    const importAll=make('button','border rounded-xl px-3 py-1 text-sm',tr('selectImports'));importAll.type='button';importAll.dataset.calendarAction='selectImports';importAll.disabled=busy||status?.mode!=='native'||!imports.length;
    const importApply=make('button','primary-btn rounded-xl px-3 py-1 text-sm font-semibold');importApply.type='button';importApply.dataset.calendarAction='confirmImports';
    const updateImports=()=>{importApply.disabled=busy||!selectedImports.size;importApply.textContent=tr('confirmImports')+' ('+selectedImports.size+')';};
    importAll.addEventListener('click',()=>{selectedImports=new Map(imports.slice(0,50).map(e=>[e.eventId,e.importReview]));render();});
    importApply.addEventListener('click',saveImports);updateImports();toolbar.append(importAll,importApply);
    if(eligible.length>50||imports.length>50)root.append(make('p','text-xs text-slate-500',tr('linkLimit')));
    const list=make('div','divide-y');
    for(const g of mapping.groups){
     const row=make('div','py-2 space-y-2');
     const line=make('div','flex items-start justify-between gap-2 flex-wrap');
     const text=make('div');text.append(make('div','text-sm font-semibold',g.title||tr('untitled')),make('div','text-xs text-slate-500',tr(g.kind==='series'?'series':'singleEvent')+' · '+g.count+' · '+fmt.format(g.firstStartMs)));
     const state=make('span','text-xs text-slate-500',tr('mapping'+g.state[0].toUpperCase()+g.state.slice(1)));line.append(text,state);row.append(line);
     const controls=make('div','flex items-center gap-3 flex-wrap');
     const select=make('select','soft-input rounded-xl px-2 py-1 text-sm');
     select.dataset.mappingId=g.googleId;select.setAttribute('aria-label',tr('chooseStudent'));select.disabled=busy||status?.mode!=='native'||status?.setup!=='authorized';
     const empty=make('option','',tr('chooseStudent'));empty.value='';select.append(empty);
     const ignored=make('option','',tr('ignoreEvent'));ignored.value='ignore';select.append(ignored);
     for(const s of mapping.students){const option=make('option','',s.name+(names.get(s.name)>1?' · '+s.id.slice(-8):''));option.value='student:'+s.id;select.append(option);}
     const original=g.state==='ignored'?'ignore':g.state==='mapped'?'student:'+g.studentId:'';
     select.value=original;
     const save=make('button','primary-btn rounded-xl px-3 py-1 text-sm font-semibold',tr('saveMapping'));save.type='button';save.dataset.mappingSave=g.googleId;save.disabled=true;
     select.addEventListener('change',()=>save.disabled=busy||!select.value||select.value===original);
     save.addEventListener('click',()=>saveMapping(g,select.value));controls.append(select,save);row.append(controls);
     if(g.state==='mapped'){
      const detail=make('div','text-xs text-slate-500 space-y-1');
      for(const ev of g.occurrences){
       const count=ev.candidateLessonIds.length;
       const label=ev.importReview?tr('importNew')+' · '+tr('lessonPrice')+' '+ev.importReview.price:ev.lessonId&&['unchanged','review_update'].includes(ev.action)?tr('alreadyLinked')+' #'+ev.lessonId:ev.action==='conflict'||count>1?tr('candidateConflict'):ev.action==='review_link_or_import'?(count===1?tr('candidateFound')+' #'+ev.candidateLessonIds[0]:tr('candidateNone')):tr('candidateReview');
       const text=fmt.format(ev.startMs)+' · '+label+' · '+tr(ev.meetState==='available'?'meetAvailable':'meetMissing');
       if(ev.review||ev.importReview){
        const line=make('label','flex items-center gap-2');const cb=make('input');cb.type='checkbox';cb.dataset.linkEvent=ev.eventId;
        const selection=ev.review?selectedLinks:selectedImports;
        cb.checked=selection.has(ev.eventId);cb.disabled=busy||status?.mode!=='native'||status?.setup!=='authorized';
        cb.addEventListener('change',()=>{if(cb.checked){if(selection.size>=50){cb.checked=false;return;}selection.set(ev.eventId,ev.review||ev.importReview);}else selection.delete(ev.eventId);update();updateImports();});
        line.append(cb,make('span','',text));detail.append(line);
       }else detail.append(make('div','',text));
      }
      detail.className+=' max-h-64 overflow-y-auto';
      row.append(detail);
     }
     list.append(row);
    }
    root.append(list);
    if(!mapping.groups.length)root.append(make('p','text-sm text-slate-500',tr('noEvents')));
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
   await run(async guard=>{const result=await call({action:'status'});if(guard()){status=result;calendars=null;events=null;mapping=null;activation=null;selectedLinks.clear();selectedImports.clear();}});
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
   await run(async guard=>{const r=await call({action:'select',calendarId:id});if(guard()){status=r;calendars=null;events=null;mapping=null;activation=null;selectedLinks.clear();selectedImports.clear();notice='selected';}});
  }
  async function loadActivation(){
   await run(async guard=>{activation=null;const r=await call({action:'activation_preview'});if(guard()){activation=r;mapping=null;events=null;selectedLinks.clear();selectedImports.clear();}});
  }
  async function activateHybrid(){
   if(!activation||busy||status?.mode!=='native'||status?.setup!=='authorized')return;
   const review=activation;
   await run(async guard=>{const r=await call({action:'activate',confirmed:true,generation:review.generation,previewId:review.previewId});if(guard()){status=r;activation=null;mapping=null;events=null;selectedLinks.clear();selectedImports.clear();notice='activationDone';}});
  }
  async function loadMapping(){
   await run(async guard=>{const r=await call({action:'mapping'});if(guard()){activation=null;mapping=r;selectedLinks.clear();selectedImports.clear();events=null;}});
  }
  async function saveMapping(group,value){
   if(!mapping||!value||!mapping.groups.includes(group))return;
   const ignored=value==='ignore',studentId=ignored?null:value.startsWith('student:')?value.slice(8):null;
   if(!ignored&&!mapping.students.some(s=>s.id===studentId))return;
   const generation=mapping.generation;
   await run(async guard=>{
    await call({action:'save_binding',kind:group.kind,googleId:group.googleId,studentId,ignored,generation});
    if(!guard())return;
    // The metadata save has committed. Do not retain the old generation even
    // if refreshing the preview fails.
    mapping=null;activation=null;selectedLinks.clear();selectedImports.clear();notice='mappingSaved';
    const r=await call({action:'mapping'});if(guard())mapping=r;selectedLinks.clear();selectedImports.clear();
   });
  }
  async function saveLinks(){
   if(!mapping||!selectedLinks.size||busy)return;
   const id=teacher,generation=mapping.generation,choices=[...selectedLinks.values()];
   if(!await confirmLinks(choices.length)||actor()!==id||teacher!==id||mapping?.generation!==generation)return;
   await run(async guard=>{
    await call({action:'confirm_links',confirmed:true,generation,choices});
    if(!guard())return;
    selectedLinks.clear();selectedImports.clear();mapping=null;activation=null;selectedLinks.clear();selectedImports.clear();notice='linksSaved';
    const r=await call({action:'mapping'});if(guard())mapping=r;selectedLinks.clear();selectedImports.clear();
   });
  }
  async function saveImports(){
   if(!mapping||!selectedImports.size||busy||status?.mode!=='native'||status?.setup!=='authorized')return;
   const id=teacher,generation=mapping.generation,choices=[...selectedImports.values()];
   if(!await confirmImports(choices.length)||actor()!==id||teacher!==id||mapping?.generation!==generation)return;
   await run(async guard=>{
    await call({action:'confirm_imports',confirmed:true,generation,choices});
    if(!guard())return;
    selectedImports.clear();selectedLinks.clear();mapping=null;notice='importsSaved';
    // Reload native calendar only after successful commit. Failure to reload
    // must not be interpreted as a failed import or trigger automatic retry.
    try{await afterImport();}catch{if(guard())notice='importsReload';}
    if(!guard())return;
    const r=await call({action:'mapping'});if(guard())mapping=r;
   });
  }
  async function loadEvents(){
   await run(async guard=>{const r=await call({action:'events'});if(guard()){mapping=null;activation=null;selectedLinks.clear();selectedImports.clear();events=(Array.isArray(r.events)?r.events:[]).filter(e=>Number.isFinite(e.startMs)&&Number.isFinite(e.duration)).sort((a,b)=>a.startMs-b.startMs);}});
  }
  async function disconnect(){
   const id=teacher;
   if(busy||!await confirm()||actor()!==id||teacher!==id)return;
   await run(async guard=>{
    const r=await call({action:'disconnect',confirmed:true});
    if(guard()){remove(storage,attemptKey);remove(storage,callbackKey);status={mode:'native',setup:'not_started'};calendars=null;events=null;mapping=null;activation=null;selectedLinks.clear();selectedImports.clear();notice=r.revoked===false?'revokeWarning':'disconnected';}
   });
  }
  async function open(){
   const id=actor();if(!id||disposed)return;
   if(teacher!==id){sequence++;teacher=id;status=null;events=null;calendars=null;mapping=null;activation=null;selectedLinks.clear();selectedImports.clear();busy=false;error=null;notice=null;}
   render();
   if(busy)return;
   if(await finish())return;
   await load();
  }
  function dispose(){disposed=true;sequence++;teacher=null;status=null;calendars=null;events=null;mapping=null;activation=null;selectedLinks.clear();selectedImports.clear();root.replaceChildren();}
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
  if(['status','activate','disconnect'].includes(body.action)&&typeof data.mode==='string')window.ppGoogleCalendarAccessState?.(currentTeacher(),data);
  return data;
 }
 window.ppGoogleCalendarOpen=function(){
  const root=document.getElementById('pp-google-calendar-settings');
  if(!root||!enabled()||!currentTeacher())return;
  root.classList.remove('hidden');
  if(!controller)controller=createController({root,call:invoke,afterImport:async()=>{await loadData();renderDashboard();renderWeek();renderDay();renderStudents();},confirmImports:async n=>await ppAskDialog(tr('confirmImports')+' ('+n+')',tr('importConfirmMessage'),[{value:'cancel',label:tr('cancel')},{value:'confirm',label:tr('confirmImports'),primary:true}])==='confirm',confirmLinks:async n=>await ppAskDialog(tr('confirmLinks')+' ('+n+')',tr('linkConfirmMessage'),[{value:'cancel',label:tr('cancel')},{value:'confirm',label:tr('confirmLinks'),primary:true}])==='confirm',confirm:async()=>await ppAskDialog(tr('disconnect'),tr('disconnectConfirm'),[{value:'cancel',label:tr('cancel')},{value:'confirm',label:tr('disconnect'),primary:true}])==='confirm'});
  // Never block settings navigation or normal app startup.
  void controller.open();
 };
 
 // Foreground refresh uses the same server lease as the scheduled worker.
 // Mode arrives with the existing access RPC; native accounts never invoke refresh.
 const syncCopy={
 en:{refresh:'Refresh Google Calendar',running:'Syncing…',fresh:'Updated',waiting:'Awaiting sync',offline:'Google unavailable · saved schedule',reconnect:'Reconnect Google Calendar',disabled:'Sync not running',dry:'Preview only'},
 ru:{refresh:'Обновить Google Calendar',running:'Синхронизация…',fresh:'Обновлено',waiting:'Ожидает синхронизации',offline:'Google недоступен · сохранённое расписание',reconnect:'Переподключите Google Calendar',disabled:'Синхронизация не запущена',dry:'Тестовый просмотр'},
 pl:{refresh:'Odśwież Kalendarz Google',running:'Synchronizacja…',fresh:'Zaktualizowano',waiting:'Oczekuje na synchronizację',offline:'Google niedostępny · zapisany harmonogram',reconnect:'Połącz ponownie Kalendarz Google',disabled:'Synchronizacja nie działa',dry:'Tylko podgląd'}
 };
 let syncOwner=null,syncMode=null,syncBusy=false,syncReady=false,syncEpoch=0,syncAttempt=0,syncRenderedGeneration=null,syncState=null;
 const syncSafe=()=>enabled()&&syncReady&&currentTeacher()===syncOwner&&!!syncOwner&&document.visibilityState==='visible'&&
  document.getElementById('teacher-main')?.classList.contains('hidden')===false&&
  ['dashboard','students','settings'].some(id=>{const el=document.getElementById('tab-'+id);return el&&!el.classList.contains('hidden');})&&
  !document.querySelector('dialog[open], #lesson-modal:not(.hidden)');
 function renderSync(){
  let root=document.getElementById('pp-google-calendar-sync');
  const show=enabled()&&!!syncOwner&&currentTeacher()===syncOwner&&syncMode?.mode==='google';
  if(!show){if(root){root.classList.add('hidden');root.style.display='none';}return;}
  const range=document.getElementById('week-range');
  if(!range?.parentNode)return;
  // Keep the date and status on one non-wrapping line, even with an older HTML shell.
  let line=document.getElementById('pp-calendar-date-line');
  if(!line||range.parentNode!==line){
   line=make('div','flex items-center gap-2 min-w-0');
   line.id='pp-calendar-date-line';
   range.insertAdjacentElement('beforebegin',line);
   line.append(range);
  }
  line.style.cssText='display:flex;align-items:center;gap:8px;min-width:0;white-space:nowrap;';
  range.style.whiteSpace='nowrap';range.style.flexShrink='0';
  if(!root){
   root=make('span');
   root.id='pp-google-calendar-sync';
   const b=make('button');b.type='button';
   b.innerHTML='<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 7v5h-5M4 17v-5h5"/><path d="M6 8a7 7 0 0 1 11-2l3 6M4 12l3 6a7 7 0 0 0 11-2"/></svg>';
   b.addEventListener('click',()=>void window.ppGoogleCalendarRefresh(true));
   const label=make('span');label.setAttribute('data-sync-label','');label.setAttribute('role','status');
   root.append(b,label);
  }
  if(root.parentNode!==line)line.append(root);
  root.className='inline-flex items-center gap-1 min-w-0 text-xs text-slate-400';
  root.style.cssText='display:inline-flex;align-items:center;gap:4px;min-width:0;overflow:hidden;white-space:nowrap;';
  const t=syncCopy[window.getLanguage?.()]||syncCopy.en;
  const b=root.querySelector('button'),label=root.querySelector('[data-sync-label]');
  if(b){b.className='inline-flex items-center justify-center shrink-0';b.style.cssText='border:0;background:transparent;padding:0;min-width:14px;height:16px;flex-shrink:0;color:inherit;';b.disabled=syncBusy||syncMode.health==='reconnect_required';b.title=t.refresh;b.setAttribute('aria-label',t.refresh);}
  if(label){
   let message=syncBusy?t.running:syncMode.health==='reconnect_required'?t.reconnect:syncState==='disabled'?t.disabled:syncState==='dry'?t.dry:syncMode.health==='unavailable'||syncState==='error'?t.offline:t.waiting;
   if(!syncBusy&&!['disabled','dry','error'].includes(syncState)&&syncMode.health==='ready'&&syncMode.lastSyncAt){const d=new Date(syncMode.lastSyncAt);if(Number.isFinite(d.getTime()))message=t.fresh+' '+new Intl.DateTimeFormat(window.getLanguage?.()||'en',{hour:'2-digit',minute:'2-digit',timeZone:getTeacherTimezone()}).format(d);}
   label.textContent=message;label.title=message;label.style.cssText='overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0;';
  }
 }
 window.ppGoogleCalendarRenderSync=renderSync;
 window.ppGoogleCalendarAccessState=function(owner,mode){
  if(!enabled()||!owner)return;
  if(syncOwner!==owner){syncEpoch++;syncOwner=owner;syncBusy=false;syncAttempt=0;syncRenderedGeneration=null;syncState=null;syncReady=false;}
  if(mode&&typeof mode.mode==='string'){const previous=syncMode?.mode;syncMode=mode;if(previous!==mode.mode){syncAttempt=0;syncState=null;syncRenderedGeneration=null;}}
  else if(!syncMode)syncMode={mode:'native'};
  renderSync();
 };
 window.ppGoogleCalendarRefresh=async function(force=false){
  if(!syncSafe()||syncMode?.mode!=='google'||syncBusy||syncMode.health==='reconnect_required')return;
  const now=Date.now();if(now-syncAttempt<(force?15000:60000))return;
  syncAttempt=now;syncBusy=true;syncState=null;renderSync();
  const owner=syncOwner,epoch=syncEpoch,valid=()=>currentTeacher()===owner&&syncOwner===owner&&syncEpoch===epoch;
  try{
   const result=await invoke({action:'refresh_schedule',force:force===true});
   if(!valid())return;
   if(result.mode==='native'){syncMode={mode:'native'};return;}
   syncMode={...syncMode,mode:result.mode,health:result.health,lastSyncAt:result.lastSyncAt,generation:result.generation};
   syncState=result.state==='disabled'?'disabled':result.dryRun?'dry':null;
   if(syncSafe()&&(result.applied>0||(Number.isSafeInteger(result.generation)&&result.generation!==syncRenderedGeneration))){
    // Receipt check also refreshes data on unread changes. Keep this explicit
    // refresh for already acknowledged changes or changes from another device.
    await loadData();if(!valid()||!syncSafe())return;
    renderDashboard();renderWeek();renderDay();renderStudents();syncRenderedGeneration=result.generation;
   }
   if(syncSafe()&&result.applied>0){receiptLast=0;void window.ppGoogleCalendarReceiptsCheck?.();}
  }catch{if(valid())syncState='error';}
  finally{if(valid()){syncBusy=false;renderSync();}}
 };
 // One grouped receipt dialog, loaded only when the feature is enabled.
 // No interval and no read acknowledgement on dismiss or rendering.
 const receiptCopy={
  en:{title:'Schedule updated',intro:'Google Calendar changes have been applied in ProfiProfit.',rescheduled:'Rescheduled',duration_changed:'Duration changed',cancelled_free:'Cancelled without charge',was:'Before',now:'After',minutes:'min',price:'Price at sync',unchanged:'Price unchanged',charge:'Current charge',deleted:'Deleted in ProfiProfit',later:'Later',ok:'Got it',edit:'Edit lesson',failed:'Could not acknowledge. Please try again.',pending:'Current status changed — open lesson for details.',more:'More changes may be available. Check again after acknowledging.',unknown:'Lesson'},
  ru:{title:'Расписание обновлено',intro:'Изменения из Google Calendar применены в ProfiProfit.',rescheduled:'Перенесено',duration_changed:'Изменена длительность',cancelled_free:'Отменено без списания',was:'Было',now:'Стало',minutes:'мин',price:'Стоимость на момент синхронизации',unchanged:'Стоимость не изменилась',charge:'Текущее списание',deleted:'Удалено в ProfiProfit',later:'Позже',ok:'Понятно',edit:'Редактировать',failed:'Не удалось подтвердить. Попробуйте ещё раз.',pending:'Текущий статус изменён — откройте занятие.',more:'Возможно, есть ещё изменения. Проверьте после подтверждения.',unknown:'Занятие'},
  pl:{title:'Harmonogram zaktualizowany',intro:'Zmiany z Google Calendar zostały zapisane w ProfiProfit.',rescheduled:'Przeniesiono',duration_changed:'Zmieniono czas trwania',cancelled_free:'Odwołano bez opłaty',was:'Przed',now:'Po',minutes:'min',price:'Cena w chwili synchronizacji',unchanged:'Cena bez zmian',charge:'Aktualna opłata',deleted:'Usunięto w ProfiProfit',later:'Później',ok:'Rozumiem',edit:'Edytuj lekcję',failed:'Nie udało się potwierdzić. Spróbuj ponownie.',pending:'Status uległ zmianie — otwórz lekcję.',more:'Mogą być dostępne kolejne zmiany. Sprawdź po potwierdzeniu.',unknown:'Lekcja'}
 };
 const receiptText=(language)=>receiptCopy[language]||receiptCopy.en;
 function receiptLines(row,language,formatSlot,formatMoney){
  const t=receiptText(language);
  const title=(row.studentName||t.unknown)+' · '+(t[row.kind]||t.unknown);
  const lines=[t.was+': '+formatSlot(row.oldStartMs)+' · '+row.oldDuration+' '+t.minutes];
  if(row.kind!=='cancelled_free')lines.push(t.now+': '+formatSlot(row.newStartMs)+' · '+row.newDuration+' '+t.minutes,t.price+': '+formatMoney(row.originalPrice)+' · '+t.unchanged);
  else if(row.lessonDeleted)lines.push(t.deleted);
  else if(['cancelled_free','cancelled_charge'].includes(row.currentStatus))lines.push(t.charge+': '+formatMoney(row.currentStatus==='cancelled_charge'?row.currentPrice:0));
  else lines.push(t.pending);
  if(row.lessonDeleted&&row.kind!=='cancelled_free')lines.push(t.deleted);
  return {title,lines};
 }
 let receiptOwner=null,receiptLast=0,receiptBusy=false,receiptEpoch=0,receiptDialog=null,receiptReady=false;
 const receiptEligible=()=>enabled()&&receiptReady&&!!currentTeacher()&&document.visibilityState==='visible'&&
  !document.getElementById('teacher-app')?.classList.contains('hidden')&&
  ['dashboard','students','settings'].some(id=>{const el=document.getElementById('tab-'+id);return el&&!el.classList.contains('hidden');})&&
  !document.querySelector('dialog[open], #lesson-modal:not(.hidden)');
 function resetReceipts(){
  receiptEpoch++;receiptOwner=null;receiptLast=0;receiptBusy=false;receiptReady=false;receiptDialog?.remove();receiptDialog=null;
 }
 function showReceipts(rows,actor,epoch){
  const language=window.getLanguage?.()||'en',t=receiptText(language);
  const fmtSlot=ms=>{try{return new Intl.DateTimeFormat({ru:'ru-RU',en:'en-GB',pl:'pl-PL'}[language]||'en-GB',{timeZone:getTeacherTimezone(),dateStyle:'medium',timeStyle:'short'}).format(new Date(ms));}catch{return '—';}};
  const fmtMoney=value=>value==null?'—':money(value);
  const d=make('dialog','pp-app-dialog mb-dialog');receiptDialog=d;d.style.maxWidth='min(540px, 94vw)';d.style.width='100%';
  const h=make('h2','',t.title);d.setAttribute('aria-label',t.title);
  const info=make('p','text-sm',t.intro+' ('+rows.length+')');
  const list=make('div','grid gap-2');list.style.maxHeight='45vh';list.style.overflowY='auto';
  const status=make('p','text-sm');status.setAttribute('role','alert');
  const valid=()=>currentTeacher()===actor&&receiptEpoch===epoch&&receiptDialog===d;
  const close=()=>{d.remove();if(receiptDialog===d)receiptDialog=null;};
  for(const row of rows){
   const item=make('div','border rounded-xl p-3');
   const description=receiptLines(row,language,fmtSlot,fmtMoney);
   item.append(make('strong','text-sm',description.title));
   for(const line of description.lines)item.append(make('p','text-sm',line));
   if(!row.lessonDeleted&&typeof row.lessonId==='string'){
    const edit=make('button','text-xs font-semibold underline mt-1',t.edit);edit.type='button';
    edit.onclick=()=>{if(!valid())return;close();if(typeof openEditLesson==='function')openEditLesson(row.lessonId);};
    item.append(edit);
   }
   list.append(item);
  }
  const actions=make('div','mb-dialog-actions');
  const later=make('button','',t.later);later.type='button';later.onclick=close;
  const ok=make('button','primary',t.ok);ok.type='button';
  let acknowledging=false;
  ok.onclick=async()=>{
   if(!valid()||acknowledging)return;
   acknowledging=true;ok.disabled=true;later.disabled=true;status.textContent='';
   try{
    const {error}=await supabaseClient.rpc('pp_google_calendar_ack_receipts',{p_ids:rows.map(r=>r.id)});
    if(error)throw error;
    if(valid()){close();if(rows.length===100){receiptLast=0;void window.ppGoogleCalendarReceiptsCheck();}}
   }catch{if(valid())status.textContent=t.failed;}
   finally{acknowledging=false;ok.disabled=false;later.disabled=false;}
  };
  actions.append(later,ok);d.append(h,info,list,status,actions);document.body.append(d);
  d.addEventListener('cancel',e=>{e.preventDefault();if(!acknowledging)close();});
  try{d.showModal();ok.focus();}catch{close();}
 }
 window.ppGoogleCalendarReceiptsReady=()=>{receiptReady=true;syncReady=true;syncRenderedGeneration=syncMode?.generation??null;renderSync();void window.ppGoogleCalendarRefresh();void window.ppGoogleCalendarReceiptsCheck();};
 window.ppGoogleCalendarReceiptsCheck=async function(){
  if(!receiptEligible()||receiptBusy||receiptDialog)return;
  const actor=currentTeacher();
  if(receiptOwner!==actor){receiptOwner=actor;receiptLast=0;receiptEpoch++;}
  if(Date.now()-receiptLast<60000)return;
  receiptLast=Date.now();receiptBusy=true;
  const epoch=receiptEpoch;
  const valid=()=>currentTeacher()===actor&&receiptEpoch===epoch;
  try{
   const {data,error}=await supabaseClient.rpc('pp_google_calendar_unread_receipts',{p_limit:100});
   if(error||!Array.isArray(data)||!data.length||!valid()||!receiptEligible())return;
   await loadData();
   if(!valid()||!receiptEligible())return;
   renderDashboard();renderWeek();renderDay();renderStudents();
   showReceipts(data.filter(r=>r&&typeof r.id==='string'&&['rescheduled','duration_changed','cancelled_free'].includes(r.kind)),actor,epoch);
  }catch{/* Nonblocking: a failed read never acknowledges or changes lessons. */}
  finally{if(receiptEpoch===epoch)receiptBusy=false;}
 };
 window.ppCalendarReceiptLines=receiptLines;

 window.ppGoogleCalendarReset=function(){
  resetReceipts();syncEpoch++;syncOwner=null;syncMode=null;syncBusy=false;syncReady=false;syncAttempt=0;syncRenderedGeneration=null;syncState=null;renderSync();
  controller?.dispose();controller=null;
  document.getElementById('pp-google-calendar-settings')?.classList.add('hidden');
  remove(sessionStorage,attemptKey);remove(sessionStorage,callbackKey);
 };
 window.addEventListener('profiprofit:language',()=>{controller?.render();renderSync();});
 // Export a dependency-injected controller for offline browser fixtures only.
 window.ppCreateCalendarIntegration=createController;
})();
