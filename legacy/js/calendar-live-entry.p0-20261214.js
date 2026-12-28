/* Calendar → live session foundation. No finance mutations. */
(function(){
'use strict';
const button=()=>document.getElementById('calendar-live-open');
const modal=()=>document.getElementById('calendar-live-picker');
let pending=false,changingSession=null;
let releaseDeviceButton;
const tr=(en,ru)=>document.documentElement.lang==='ru'?ru:en;
function localizePicker(picker){
 picker.querySelector('#pp-prepare-lesson')?.remove();
 const title=picker.querySelector('h2'),field=picker.querySelector('.pp-material-field>div:first-child'),close=picker.querySelector('h2+button'),confirm=picker.querySelector('#calendar-live-confirm'),cancel=confirm?.previousElementSibling;
 if(title)title.textContent=tr('Start lesson','Начать занятие');
 picker.setAttribute('aria-label',tr('Start lesson','Запуск занятия'));
 if(field)field.textContent=tr('Material','Материал');
 picker.querySelector('#calendar-live-material')?.setAttribute('aria-label',tr('Material','Материал'));
 if(close)close.setAttribute('aria-label',tr('Close','Закрыть'));
 if(cancel)cancel.textContent=tr('Cancel','Отмена');
 if(confirm)confirm.textContent=tr('Continue','Продолжить');
}
function sync(){
 const id=document.getElementById('edit-id')?.value;
 button()?.classList.toggle('hidden',!id);
 releaseDeviceButton?.();
 const modal=document.getElementById('lesson-modal');
 const header=document.getElementById('lesson-modal-title')?.parentElement;
 if(!id||!modal||!header||!window.mountProfiProfitTeacherDeviceCheck)return;
 const lesson=lessons.find(row=>String(row.id)===id);
 if(!scheduled(lesson)||lesson.group_id||!lesson.student_id)return;
 const start=lessonTimestamp(lesson);
 if(!Number.isFinite(start))return;
 const control=document.createElement('button');
 control.type='button';control.className='pp-calendar-device-button rounded-xl border px-3 py-2 text-sm';
 control.textContent=window.ppSharedMessage('video.settings');
 control.setAttribute('aria-haspopup','dialog');
 let timer,dialog;
 function showWhenAvailable(){
  const delay=start-300000-Date.now();
  if(delay>0){timer=setTimeout(showWhenAvailable,Math.min(delay,2147483647));return;}
  header.after(control);
 }
 control.onclick=()=>{
  if(dialog||Date.now()<start-300000)return;
  const panel=document.createElement('dialog'),close=document.createElement('button'),host=document.createElement('div');
  dialog=panel;panel.className='pp-app-dialog mb-dialog pp-calendar-device-dialog';
  panel.setAttribute('aria-label',control.textContent);
  const title=document.createElement('strong');title.textContent=window.ppSharedMessage('video.checkDevices');
  close.type='button';close.textContent='×';close.setAttribute('aria-label',window.ppSharedMessage('calendar.close'));
  close.onclick=()=>panel.close();
  panel.append(title,close,host);document.body.append(panel);
  const release=window.mountProfiProfitTeacherDeviceCheck(host,start,window.currentUser?.id);
  panel.addEventListener('close',()=>{release();panel.remove();dialog=null;},{once:true});
  panel.showModal();
 };
 const observer=new MutationObserver(()=>{if(modal.classList.contains('hidden'))dispose();});
 function dispose(){
  observer.disconnect();clearTimeout(timer);dialog?.close();control.remove();
  if(releaseDeviceButton===dispose)releaseDeviceButton=null;
 }
 releaseDeviceButton=dispose;observer.observe(modal,{attributes:true,attributeFilter:['class']});
 showWhenAvailable();
}
const oldEdit=window.openEditLesson;
if(typeof oldEdit==='function')window.openEditLesson=function(...args){const result=oldEdit.apply(this,args);sync();return result;};
const oldNew=window.openNewLesson;
if(typeof oldNew==='function')window.openNewLesson=function(...args){const result=oldNew.apply(this,args);sync();return result;};
function hideCalendarLivePicker(){
 modal()?.classList.add('hidden');
}
window.closeCalendarLivePicker=function(){if(!pending)hideCalendarLivePicker();};
function launchCalendarMaterial(sessionId,materialId){
 const detail=materialId?{sessionId,materialId}:{sessionId};
 hideCalendarLivePicker();
 sessionStorage.setItem('profiprofit:pending-live-material',JSON.stringify(detail));
 if(typeof closeLessonModal==='function')closeLessonModal();
 else document.getElementById('lesson-modal')?.classList.add('hidden');
 if(!modal()?.dataset.calendarId&&typeof switchTab==='function')switchTab('materials');
 window.dispatchEvent(new CustomEvent('profiprofit:open-live-material',{detail}));
}
function notifyCalendarEntry(en,ru,pl){
 const message=({ru,pl,en})[document.documentElement.lang]||en;
 if(typeof ppNotify==='function')return ppNotify(message);
 window.alert(message);
}
function scheduled(lesson){
 return lesson && ['pending','scheduled'].includes(lesson.status);
}
function sameLesson(row,shown){
 return scheduled(row)&&lessonTimestamp(row)===shown.start&&
  row.student_id===shown.student_id&&row.group_id===shown.group_id&&
  (row.group_id||row.student_id||row.student===shown.student);
}
window.ppUpcomingLesson=function(materialId){
 const now=Date.now();
 // Skip distant dates before doing timezone conversions.
 const earliest=new Date(now-86400000).toISOString().slice(0,10);
 const latest=new Date(now+86400000).toISOString().slice(0,10);
 // Prefer an in-progress scheduled lesson over an upcoming one. Keep the
 // existing ten-minute lead, and stop showing the shortcut at scheduled end.
 let current,currentStart=-Infinity,currentEnd=0,next,start=Infinity;
 for(const row of lessons){
  if(!scheduled(row)||row.date<earliest||row.date>latest)continue;
  const time=lessonTimestamp(row);
  if(!Number.isFinite(time))continue;
  const end=time+Math.max(1,Number(row.duration)||60)*60000;
  if(time<=now&&now<end&&time>currentStart){current=row;currentStart=time;currentEnd=end;}
  else if(time>now&&time<start){next=row;start=time;}
 }
 if(current){next=current;start=currentStart;}
 const until=start-now-600000;
 if(!next||(!current&&until>0))return {delay:until};
 const name=next.group_id?groups.find(g=>String(g.id)===String(next.group_id))?.name:next.student;
 const label=(name||lessonTitle(next))+' · '+lessonDateTimeInTimezone(next,getTeacherTimezone()).time.slice(0,5);
 const shown={...next,start,label,materialId};
 return {delay:Math.max(1,(current?currentEnd:start)-now+1),label:tr('Start lesson','Начать занятие')+' · '+label,
  open:()=>window.openCalendarLivePicker(null,shown)};
};
window.openCalendarLivePicker=async function(sessionId=null,shown=null){
 if(pending)return;
 if(modal())modal().dataset.calendarId='';
 changingSession=typeof sessionId==='string'?sessionId:null;
 const id=shown?.id||document.getElementById('edit-id')?.value;
 if(!id&&!changingSession)return;
 const picker=modal(),select=document.getElementById('calendar-live-material'),status=document.getElementById('calendar-live-status');
 if(!picker||!select||!status)return;
 // Resolve the session BEFORE displaying the picker; historical lessons need no library queries.
 pending=true;
 const trigger=button(),confirm=document.getElementById('calendar-live-confirm');
 if(trigger)trigger.disabled=true;
 if(confirm)confirm.disabled=true;
 hideCalendarLivePicker();
 try{
  const {data:{user},error:authError}=await supabaseClient.auth.getUser();
  if(authError||!user)throw Error(tr('Sign in as a teacher.','Войдите в аккаунт преподавателя.'));
  const [session,calendar]=await Promise.all([
   supabaseClient.from('live_sessions').select('id,material_plan_id,material_version_id,material_snapshot_id,status').eq(changingSession?'id':'calendar_lesson_id',changingSession||id).maybeSingle(),
   changingSession?Promise.resolve({data:null,error:null}):supabaseClient.from('lessons').select(shown?'id,status,date,time,timezone,student_id,group_id,student':'id,status').eq('id',id).maybeSingle()
  ]);
  if(session.error)throw session.error;
  if(calendar.error)throw calendar.error;
  const existing=session.data;
  if(!changingSession&&!calendar.data)throw Error(tr('Lesson not found.','Занятие не найдено.'));
  if(shown&&(!sameLesson(calendar.data,shown)||existing?.status==='completed')){
   throw Error(tr('Lesson changed. Check the calendar.','Занятие изменилось. Проверьте календарь.'));
  }
  const completedCalendar=['conducted','completed'].includes(calendar.data?.status);
  if(existing?.status==='completed'||completedCalendar){
   if(existing?.material_snapshot_id&&['completed','active'].includes(existing.status)){
    // No material ID fallback: this route must load the actual lesson snapshot,
    // never the current editable library material.
    launchCalendarMaterial(existing.id);return;
   }
   await notifyCalendarEntry('No saved Classroom lesson is available for this calendar entry.','Для этого занятия нет сохранённого урока Classroom.','Dla tego terminu nie ma zapisanej lekcji Classroom.');
   return;
  }
  picker.dataset.calendarId=shown?String(id):'';
  localizePicker(picker);
  if(shown)picker.querySelector('h2').textContent+=' · '+shown.label;
  picker.classList.remove('hidden');status.textContent=tr('Loading materials…','Загружаем материалы…');select.hidden=false;select.disabled=false;select.style.removeProperty('display');select.replaceChildren();select.parentElement.querySelector('.pp-material-dropdown')?.remove();
  picker.dataset.sessionId='';picker.dataset.completedMaterial='';picker.dataset.versions='{}';
  const [plans,versions,folders,numbers]=await Promise.all([
   supabaseClient.from('teaching_lesson_plans').select('id,body,section_id,updated_at').eq('teacher_id',user.id),
   supabaseClient.from('teaching_lesson_versions').select('id,plan_id,published_at').eq('teacher_id',user.id).order('published_at',{ascending:false}),
   supabaseClient.from('material_sections').select('id,title,parent_id,position').eq('teacher_id',user.id).order('position'),
   supabaseClient.from('teacher_material_numbers').select('material_id,number').eq('teacher_id',user.id)
  ]);
  for(const r of [plans,versions,folders,numbers])if(r.error)throw r.error;
  select.append(new Option(tr('No material (choose later)','Без материала (выбрать позже)'),''));
  // The library is RLS-filtered. Historical versions and session snapshots
  // remain readable, but can't become new selections.
  const active=new Set((plans.data||[]).map(row=>row.id));
  const missingSource=existing?.material_plan_id&&!active.has(existing.material_plan_id);
  if(missingSource&&existing.material_snapshot_id&&existing.status==='active'&&!changingSession&&!shown?.materialId){
   launchCalendarMaterial(existing.id);return;
  }
  const latest=new Map();
  for(const v of versions.data||[])if(active.has(v.plan_id)&&!latest.has(v.plan_id))latest.set(v.plan_id,v.id);
  const numberById=new Map((numbers.data||[]).map(row=>[String(row.material_id),Number(row.number)]));
  const all=(plans.data||[]).map(p=>({...p,library_number:numberById.get(String(p.id))})),sections=folders.data||[],seen=new Set(),added=new Set();
  const order=materialPickerOrder(user.id,all);
  const en=document.documentElement.lang!=='ru';
  const label=p=>(p.body?.title|| (en?'Untitled':'Без названия'))+' · '+(p.body?.readiness==='ready'?(en?'Ready':'Готово'):(en?'Draft':'Черновик'));
  const append=(parent,rows)=>{for(const p of [...rows].sort(order.plans)){parent.append(new Option(label(p),p.id));added.add(p.id);}};
  append(select,all.filter(p=>!p.section_id));
  function visit(folder,path){if(seen.has(folder.id))return;seen.add(folder.id);const full=[...path,folder.title];const rows=all.filter(p=>p.section_id===folder.id);if(rows.length){const group=document.createElement('optgroup');group.label=full.join(' › ');append(group,rows);select.append(group);}for(const child of sections.filter(f=>f.parent_id===folder.id).sort(order.folders))visit(child,full);}
  for(const folder of sections.filter(f=>!f.parent_id).sort(order.folders))visit(folder,[]);
  for(const folder of sections)if(!seen.has(folder.id))visit(folder,[]);
  append(select,all.filter(p=>!added.has(p.id)));
  select.value=shown?.materialId||existing?.material_plan_id||'';
  if(select.selectedIndex<0)select.value='';
  select.disabled=!!picker.dataset.completedMaterial;
  if(!select.disabled)renderMaterialDropdown(select,sections,all,order);

  picker.dataset.sessionId=existing?.id||'';
  picker.dataset.assigned=existing?.material_snapshot_id?existing.material_plan_id||'':'';
  picker.dataset.active=existing?.status==='active'?'yes':'';
  if(!changingSession&&(!existing||existing.status==='ready')){
   confirm.textContent=window.ppSharedMessage('cover.start');
   const prepare=document.createElement('button');
   prepare.type='button';prepare.id='pp-prepare-lesson';prepare.className='rounded-xl px-4 py-2 border';
   prepare.textContent=window.ppSharedMessage('cover.prepare');
   prepare.onclick=()=>window.confirmCalendarLiveSession(true);
   confirm.parentElement.style.flexWrap='wrap';confirm.before(prepare);
  }
  // Don't detach a hidden source by silently defaulting to 'No material'.
  confirm.disabled=!!missingSource&&!select.value;
  select.onchange=()=>{if(!pending)confirm.disabled=false;};
  status.textContent=picker.dataset.completedMaterial?tr('Open the saved lesson in view-only mode.','Откройте сохранённый урок в режиме просмотра.'):'';
  picker.dataset.versions=JSON.stringify(Object.fromEntries(latest));
 }catch(e){
  if(picker.classList.contains('hidden'))await notifyCalendarEntry('Could not open lesson: '+(e.message||e),'Не удалось открыть занятие: '+(e.message||e),'Nie udało się otworzyć lekcji: '+(e.message||e));
  else status.textContent=tr('Error: ','Ошибка: ')+(e.message||e);
  if(confirm)confirm.disabled=true;
 }finally{pending=false;if(trigger)trigger.disabled=false;}
};
// Read the same account-scoped preferences and ordering rules as the Materials library.
// No writes to the library preferences; new arrivals are ranked first in manual mode.
function materialPickerOrder(user,plans){
 const read=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key+user)||'null')||fallback;}catch{return fallback;}};
 let sort='number-desc';try{const saved=localStorage.getItem('profiprofit:material-sort:v3:'+user);if(['manual','updated','name','number-asc','number-desc'].includes(saved))sort=saved;}catch{}
 const manual=read('profiprofit:material-order:',{}),folders=read('profiprofit:folder-order:',{});
 const rank=(orders,folder,id)=>{const ids=orders[folder||'root'];const index=Array.isArray(ids)?ids.indexOf(id):-1;return index<0?Number.MAX_SAFE_INTEGER:index;};
 const effective={};const groups=new Map();
 for(const p of plans){const key=p.section_id||'root';if(!groups.has(key))groups.set(key,[]);groups.get(key).push(p);}
 const newest=(a,b)=>String(b.updated_at||'').localeCompare(String(a.updated_at||''))||String(a.id).localeCompare(String(b.id));
 for(const [key,rows] of groups){const known=new Set(rows.map(p=>p.id)),seen=new Set();const retained=(Array.isArray(manual[key])?manual[key]:[]).filter(id=>known.has(id)&&!seen.has(id)&&!!seen.add(id));effective[key]=[...rows.slice().sort(newest).filter(p=>!seen.has(p.id)).map(p=>p.id),...retained];}
 return {
  plans:(a,b)=>{if(sort==='manual')return rank(effective,a.section_id,a.id)-rank(effective,b.section_id,b.id)||newest(a,b);if(sort==='name')return (a.body?.title||'').localeCompare(b.body?.title||'');if(sort==='updated')return String(b.updated_at||'').localeCompare(String(a.updated_at||''));const an=a.library_number,bn=b.library_number;if(an===undefined||bn===undefined)return Number(an===undefined)-Number(bn===undefined)||String(a.id).localeCompare(String(b.id));return (sort==='number-desc'?bn-an:an-bn)||String(a.id).localeCompare(String(b.id));},
  folders:(a,b)=>rank(folders,a.parent_id,a.id)-rank(folders,b.parent_id,b.id)||(sort==='name'?a.title.localeCompare(b.title):(Number(a.position)||0)-(Number(b.position)||0)||a.title.localeCompare(b.title))
 };
}
// Notify mounted calendar and homework pickers only. Keeping subscriptions
// on the dropdown itself lets discarded dialogs and their plans be collected.
function invalidatePickers(change){
 if(change?.kind!=='lesson'||change.restored||!change.id)return;
 for(const root of document.querySelectorAll('.pp-material-dropdown')){
  root.dispatchEvent(new CustomEvent('remove-plan',{detail:change.id}));
 }
}
window.addEventListener('pp-material-trash',event=>invalidatePickers(event.detail));
if(typeof BroadcastChannel==='function'){
 const channel=new BroadcastChannel('pp-material-trash');
 channel.onmessage=event=>invalidatePickers(event.data);
}
function renderMaterialDropdown(select,sections,plans,order,{homeworkSections=null}={}){
 select.parentElement.querySelector('.pp-material-dropdown')?.remove();
 const en=document.documentElement.lang!=='ru',tr=(enText,ruText)=>en?enText:ruText;
 const root=document.createElement('div');root.className='pp-material-dropdown';
 const search=document.createElement('input');search.type='search';search.placeholder=(homeworkSections&&window.ppSharedMessage?.('materials.searchPlaceholder'))||tr('Search materials…','Поиск материала…');search.setAttribute('aria-label',search.placeholder);
 const tree=document.createElement('div');tree.className='pp-material-tree';tree.setAttribute('role','group');tree.setAttribute('aria-label',(homeworkSections&&window.ppSharedMessage?.('materials.library'))||tr('Material library','Библиотека материалов'));
 const current=document.createElement('div');current.className='pp-material-current';current.setAttribute('role','status');
 const expanded=new Set(),expandedMaterials=new Set(),folders=new Map(sections.map(f=>[String(f.id),f]));
 const planIdFor=value=>{if(!homeworkSections)return value;try{return String(JSON.parse(value)[0]);}catch{return '';}};
 const options=new Map([...select.options].map(o=>[String(o.value),o]));
 const planByFolder=new Map();
 for(const p of plans){const id=String(p.section_id??'');const key=folders.has(id)?id:'';if(!planByFolder.has(key))planByFolder.set(key,[]);planByFolder.get(key).push(p);}
 for(const rows of planByFolder.values())rows.sort(order.plans);
 const children=new Map();
 for(const f of sections){const parent=String(f.parent_id??'');const key=folders.has(parent)&&parent!==String(f.id)?parent:'';if(!children.has(key))children.set(key,[]);children.get(key).push(f);}
 for(const rows of children.values())rows.sort(order.folders);
 function openAncestors(id){const planId=planIdFor(id);if(homeworkSections&&planId)expandedMaterials.add(planId);const seen=new Set();let parent=String(plans.find(p=>String(p.id)===planId)?.section_id??'');while(folders.has(parent)&&!seen.has(parent)){seen.add(parent);expanded.add(parent);parent=String(folders.get(parent).parent_id??'');}}
 openAncestors(select.value);
 const titleOf=p=>p.body?.title||tr('Untitled','Без названия');
 function choose(id){if(!options.has(id))return;select.value=id;openAncestors(id);select.dispatchEvent(new Event('change',{bubbles:true}));updateSelection();}
 function updateSelection(){for(const b of tree.querySelectorAll('[data-plan-id]'))b.setAttribute('aria-pressed',String(b.dataset.planId===select.value));current.textContent=((homeworkSections&&window.ppSharedMessage?.('homework.selectedMaterial'))||tr('Selected: ','Выбрано: '))+(select.value?(options.get(select.value)?.text||''):(homeworkSections?options.get('')?.text||'':tr('No material','Без материала')));}
 function material(parent,p,section=null){
  const expandable=!!(homeworkSections&&p&&!section);
  const id=section?JSON.stringify([p.id,section.id]):p?String(p.id):'',b=document.createElement('button');b.type='button';b.className=expandable?'pp-material-tree-toggle':'pp-material-tree-option';if(!expandable)b.dataset.planId=id;
  const spacer=document.createElement('span');spacer.className='pp-material-tree-chevron';spacer.setAttribute('aria-hidden','true');
  const icon=document.createElement('span');icon.className='pp-material-tree-icon';icon.setAttribute('aria-hidden','true');icon.innerHTML=p?'<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h6"/></svg>':'<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="7"/></svg>';
  const label=document.createElement('span');label.className='pp-material-tree-title';label.textContent=section?section.name||window.ppSharedMessage?.('students.homework')||tr('Homework','Домашняя работа'):p?(p.library_number===undefined?'':p.library_number+'. ')+titleOf(p):tr('No material (choose later)','Без материала (выбрать позже)');b.append(icon,label);
  if(p&&!section){const badge=document.createElement('span');badge.className='pp-material-tree-badge';badge.textContent=p.body?.readiness==='ready'?((homeworkSections&&window.ppSharedMessage?.('builder.ready'))||tr('Ready','Готово')):((homeworkSections&&window.ppSharedMessage?.('builder.draft'))||tr('Draft','Черновик'));b.append(badge);}
  if(expandable){
   b.append(spacer);
   const group=document.createElement('div'),content=document.createElement('div');group.className='pp-material-tree-folder';content.className='pp-material-tree-children';
   const setOpen=open=>{content.hidden=!open;b.setAttribute('aria-expanded',String(open));spacer.textContent=open?'⌄':'›';};
   setOpen(!!search.value.trim()||expandedMaterials.has(id));
   for(const stage of homeworkSections.get(id)||[])material(content,p,stage);
   b.onclick=()=>{const open=content.hidden;if(open)expandedMaterials.add(id);else expandedMaterials.delete(id);setOpen(open);};group.append(b,content);parent.append(group);return;
  }
  b.onclick=()=>choose(id);parent.append(b);
 }
 function render(){
  const q=search.value.trim().toLocaleLowerCase(),matches=p=>!q||titleOf(p).toLocaleLowerCase().includes(q)||(homeworkSections?.get(String(p.id))||[]).some(s=>String(s.name||'').toLocaleLowerCase().includes(q));
  const matchingFolders=new Set();if(q||homeworkSections)for(const p of plans.filter(matches)){let id=String(p.section_id??'');const seen=new Set();while(folders.has(id)&&!seen.has(id)){seen.add(id);matchingFolders.add(id);id=String(folders.get(id).parent_id??'');}}
  tree.replaceChildren();if(!homeworkSections)material(tree,null);
  const visited=new Set();
  function visit(parent,f){
   const id=String(f.id);if(visited.has(id)||((q||homeworkSections)&&!matchingFolders.has(id)))return;visited.add(id);
   const group=document.createElement('div');group.className='pp-material-tree-folder';
   const toggle=document.createElement('button');toggle.type='button';toggle.className='pp-material-tree-toggle';toggle.setAttribute('aria-expanded',String(!!q||expanded.has(id)));
   const folderIcon=document.createElement('span');folderIcon.className='pp-material-folder-icon';folderIcon.setAttribute('aria-hidden','true');
   const setFolderIcon=open=>{
    folderIcon.dataset.folderState=open?'open':'closed';
    folderIcon.innerHTML='<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+(open?'<path d="M3 17V7a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v1"/><path d="M5 11h15a1 1 0 0 1 1 1.3l-2 5.5a2 2 0 0 1-1.9 1.2H5a2 2 0 0 1-1.9-2.7l1-4.5A1 1 0 0 1 5 11z"/>':'<path d="M3 7a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>')+'</svg>';
   };
   setFolderIcon(!!q||expanded.has(id));
   const label=document.createElement('span');label.textContent=f.title;toggle.append(folderIcon,label);group.append(toggle);
   const content=document.createElement('div');content.className='pp-material-tree-children';content.hidden=!(q||expanded.has(id));
   for(const sub of children.get(id)||[])visit(content,sub);
   for(const p of planByFolder.get(id)||[])if(matches(p))material(content,p);
   toggle.onclick=()=>{if(q)return;const open=!expanded.has(id);if(open)expanded.add(id);else expanded.delete(id);content.hidden=!open;toggle.setAttribute('aria-expanded',String(open));setFolderIcon(open);};
   group.append(content);parent.append(group);
  }
  for(const f of children.get('')||[])visit(tree,f);
  for(const f of sections)if(!visited.has(String(f.id)))visit(tree,f);
  for(const p of planByFolder.get('')||[])if(matches(p))material(tree,p);
  if(q&&!plans.some(matches)){const msg=document.createElement('p');msg.textContent=(homeworkSections&&window.ppSharedMessage?.('homework.noMatchingMaterials'))||tr('No matching materials.','Материалы не найдены.');tree.append(msg);}
  updateSelection();
 }
 root.addEventListener('remove-plan',event=>{
  const id=event.detail;
  if(!plans.some(p=>String(p.id)===id))return;
  const selected=planIdFor(select.value)===id;
  plans=plans.filter(p=>String(p.id)!==id);
  for(const [key,rows] of planByFolder)planByFolder.set(key,rows.filter(p=>String(p.id)!==id));
  for(const [value,option] of options)if(planIdFor(value)===id){options.delete(value);option.remove();}
  if(selected){
   select.value='';
   if(homeworkSections)select.dispatchEvent(new Event('change',{bubbles:true}));
   else document.getElementById('calendar-live-confirm').disabled=true;
  }
  render();
 });
 search.addEventListener('input',render);if(homeworkSections)search.addEventListener('keydown',e=>{if(e.key==='Enter')e.preventDefault();});root.append(search,tree,current);select.hidden=true;select.style.display='none';select.after(root);render();
}
window.ppMaterialPicker={order:materialPickerOrder,render:renderMaterialDropdown};
window.confirmCalendarLiveSession=async function(prepareOnly=false){
 if(pending)return;
 const id=modal()?.dataset.calendarId||document.getElementById('edit-id')?.value;
 const picker=modal(),select=document.getElementById('calendar-live-material'),status=document.getElementById('calendar-live-status'),confirm=document.getElementById('calendar-live-confirm');
 if((!id&&!changingSession)||!picker||confirm.disabled)return;
 pending=true;confirm.disabled=true;status.textContent=tr('Opening lesson…','Открываем занятие…');
 try{
  const plan=select.value||null,versions=JSON.parse(picker.dataset.versions||'{}');
  const existing=picker.dataset.sessionId,completedMaterial=picker.dataset.completedMaterial;
  if(prepareOnly){
   const prepared=await supabaseClient.rpc('prepare_calendar_live_session',{p_calendar_lesson_id:Number(id),p_material_plan_id:plan,p_material_version_id:plan?(versions[plan]||null):null});
   if(prepared.error)throw prepared.error;
   hideCalendarLivePicker();return;
  }
  const {data,error}=existing?{data:existing,error:null}:await supabaseClient.rpc('open_calendar_live_session',{p_calendar_lesson_id:Number(id),p_material_plan_id:plan,p_material_version_id:plan?(versions[plan]||null):null});
  if(error)throw error;
  if(existing&&!completedMaterial&&(changingSession||picker.dataset.assigned!==(plan||''))){const changed=await supabaseClient.rpc('change_calendar_live_material',{p_session_id:data,p_material_plan_id:plan,p_material_version_id:plan?(versions[plan]||null):null});if(changed.error)throw changed.error;}
  const started=completedMaterial||changingSession||picker.dataset.active==='yes'?{}:await supabaseClient.rpc('start_calendar_live_session',{p_session_id:data});
  if(started.error)throw started.error;
  // open_calendar_live_session reuses a session without replacing its material.
  // Keep the confirmed ID for 'choose later' and retries after a failed read.
  picker.dataset.sessionId=data;
  picker.dataset.active='yes';
  const {data:session,error:sessionError}=await supabaseClient.from('live_sessions').select('material_plan_id,material_snapshot_id').eq('id',data).single();
  if(sessionError)throw sessionError;
  const materialId=completedMaterial||session?.material_plan_id;
  picker.dataset.assigned=session?.material_snapshot_id?materialId||'':'';
  if(materialId&&(completedMaterial||session?.material_snapshot_id)){
   launchCalendarMaterial(data,materialId);
  }else{
   picker.querySelector('#pp-prepare-lesson')?.remove();
   confirm.textContent=tr('Continue','Продолжить');
   status.textContent=tr('Lesson created. Choose a material to open it in ProfiProfit.','Сессия создана. Выберите материал, чтобы открыть его в ProfiProfit.');
   picker.classList.remove('hidden');
  }
 }catch(e){status.textContent=tr('Could not open lesson: ','Не удалось открыть сессию: ')+(e.message||e);}
 finally{pending=false;confirm.disabled=false;}
};
sync();
})();
