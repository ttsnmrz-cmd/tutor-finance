/* Platform Administration screen — loaded only when opened or for invite setup. Shared access guard and helpers are loaded separately. */
async function ppAdminLoad(){
 const panel=document.getElementById('platform-admin-content');if(!panel)return;
 if(!ppAdminAuthorized()){ppAdminReset();return;}
 const owner=window.currentUser.id,id=++ppAdminState.request;
 if(ppAdminState.owner!==owner){ppAdminState.data=null;ppAdminState.directory=null;ppAdminState.view='teachers';if(ppAdminState.health?.owner!==owner)ppAdminState.health=null;ppAdminState.query='';ppAdminState.filter='all';ppAdminState.notice='';ppAdminState.owner=owner;}
 if(typeof ppShowContentSkeleton==='function')ppShowContentSkeleton(panel,'admin');else panel.replaceChildren(ppAdminEl('p','pp-admin-muted',ppAdminTr('Loading…','Загрузка…')));
 try{
  let result=await supabaseClient.rpc('get_platform_admin_dashboard_v2');
  if(ppAdminMissing(result.error))result=await supabaseClient.rpc('get_platform_admin_dashboard');
  if(result.error)throw result.error;
  if(!ppAdminAuthorized()||window.currentUser.id!==owner||id!==ppAdminState.request)return;
  if(!Array.isArray(result.data?.teachers))throw Error('Invalid administration response');
  // Independent, versioned read-only RPC. An older backend must never be
  // presented as having zero administrators or zero platform resources.
  let directory=null;
  try{
   const extra=await supabaseClient.rpc('get_platform_admin_directory_v1');
   if(extra.error?.code==='42501'||[401,403].includes(Number(extra.error?.status)))throw extra.error;
   if(!extra.error&&extra.data?.version===1&&Array.isArray(extra.data.administrators)&&extra.data.resources)directory=extra.data;
  }catch(e){if(e?.code==='42501'||[401,403].includes(Number(e?.status)))throw e;}
  if(!ppAdminAuthorized()||window.currentUser.id!==owner||id!==ppAdminState.request)return;
  ppAdminState.directory=directory;ppAdminState.data=result.data;ppAdminRender();
 }catch(e){if(id!==ppAdminState.request||!ppAdminAuthorized()||window.currentUser.id!==owner)return;ppAdminState.data=null;ppAdminState.directory=null;panel.replaceChildren(ppAdminEl('p','pp-admin-error',ppAdminTr('Unable to load administration data. Check your access and backend configuration.','Не удалось загрузить данные. Проверьте права администратора и серверную конфигурацию.')),ppAdminButton(ppAdminTr('Retry','Повторить'),ppAdminLoad));console.warn('Platform admin load failed',e?.code||'unknown');}
}
function ppAdminRender(){
 const panel=document.getElementById('platform-admin-content'),data=ppAdminState.data;if(!panel||!data||!ppAdminAuthorized())return;
 const full=Number(data.version)>=2,rows=data.teachers;
 panel.replaceChildren();
 const heading=ppAdminEl('div','pp-admin-heading'),name=ppAdminEl('div');name.append(ppAdminEl('h2','',ppAdminTr('Platform administration','Администрирование ProfiProfit')),ppAdminEl('p','pp-admin-muted',ppAdminTr('Teachers, activity and resources','Преподаватели, активность и ресурсы')));
 const buttons=ppAdminEl('div','pp-admin-actions'),invite=ppAdminButton('+ '+ppAdminTr('Add teacher','Добавить преподавателя'),()=>ppAdminInvite(),'primary');invite.disabled=!full;invite.title=full?ppAdminTr('Invite by email','Приглашение по email'):ppAdminTr('Server migration required','Нужно обновить сервер');
 buttons.append(invite,ppAdminButton(ppAdminTr('Refresh','Обновить'),ppAdminLoad));heading.append(name,buttons);panel.append(heading);
 if(!full)panel.append(ppAdminEl('p','pp-admin-notice',ppAdminTr('Monitoring is available. Account management and invitations require the new server migration.','Мониторинг доступен. Для управления аккаунтами и приглашений нужна новая серверная миграция.')));
 if(ppAdminState.notice)panel.append(ppAdminEl('p','pp-admin-notice',ppAdminState.notice));
 const directory=ppAdminState.directory;
 const resources=directory?.resources;
 const overview=ppAdminEl('div','pp-admin-overview');
 function metricGroup(title,items){
  const group=ppAdminEl('section','pp-admin-metric-group'),metrics=ppAdminEl('div','pp-admin-metrics');
  group.append(ppAdminEl('h3','pp-admin-muted',title));
  for(const [label,value] of items){
   const cell=ppAdminEl('div','pp-admin-metric');cell.append(ppAdminEl('span','pp-admin-muted',label),ppAdminEl('strong','',value));metrics.append(cell);
  }
  group.append(metrics);overview.append(group);
 }
 metricGroup(ppAdminTr('Teachers only','Только преподаватели'),[[ppAdminTr('Teachers','Преподаватели'),ppAdminFmt(data.total_teachers)],[ppAdminTr('New · 7 days','Новые · 7 дней'),ppAdminFmt(data.new_last_7_days)],[ppAdminTr('Active · 7 days','Активные · 7 дней'),ppAdminFmt(data.active_last_7_days)]]);
 metricGroup(ppAdminTr('All accounts · platform resources','Все аккаунты · ресурсы платформы'),[[ppAdminTr('Active students','Активные ученики'),ppAdminFmt(resources?.active_students)],[ppAdminTr('Materials','Материалы'),ppAdminFmt(resources?.materials)],[ppAdminTr('Classroom files','Файлы занятий'),ppAdminBytes(resources?.classroom_storage_bytes)]]);
 panel.append(overview);
 if(!directory)panel.append(ppAdminEl('p','pp-admin-notice',ppAdminTr('Administrator directory and platform totals are unavailable. Check the server migration or retry.','Список администраторов и общие ресурсы недоступны. Проверьте миграцию сервера или повторите запрос.')));
 if(Number(resources?.classroom_unknown_files)>0)panel.append(ppAdminEl('p','pp-admin-muted',ppAdminTr('Some classroom files have no size metadata. Total size is unavailable.','У некоторых файлов занятий нет данных о размере. Общий объём недоступен.')));
 const listBar=ppAdminEl('div','pp-admin-list-bar');
 const tabs=ppAdminEl('div','pp-admin-directory-tabs');tabs.setAttribute('role','group');tabs.setAttribute('aria-label',ppAdminTr('Account lists','Списки аккаунтов'));
 for(const [key,label,count] of [['teachers',ppAdminTr('Teachers','Преподаватели'),data.total_teachers],['administrators',ppAdminTr('Administrators','Администраторы'),directory?.administrators.length]]){
  const button=ppAdminButton(label+' ('+ppAdminFmt(count)+')',()=>{ppAdminState.view=key;ppAdminRender();panel.querySelector('[data-admin-list="'+key+'"]')?.focus();});
  button.dataset.adminList=key;button.setAttribute('aria-pressed',String(ppAdminState.view===key));tabs.append(button);
 }
 listBar.append(tabs);
 if(ppAdminState.view==='administrators'){panel.append(listBar);ppAdminRenderDirectory(panel,directory);return;}
 const warnings=rows.filter(ppAdminOverStorage);if(warnings.length)panel.append(ppAdminEl('p','pp-admin-notice',ppAdminTr('Storage threshold exceeded: ','Превышен порог хранилища: ')+ppAdminFmt(warnings.length)+' '+ppAdminTr('accounts','аккаунтов')));
 if(rows.some(t=>Number(t.storage_unknown_files)>0))panel.append(ppAdminEl('p','pp-admin-muted',ppAdminTr('Some objects have no size metadata. Their storage totals are unavailable.','У некоторых файлов нет данных о размере. Их суммарный объём недоступен.')));
 if(Array.isArray(data.registrations)&&data.registrations.length){const chart=ppAdminEl('div','pp-admin-chart'),bars=ppAdminEl('div','pp-admin-bars');chart.append(ppAdminEl('h3','',ppAdminTr('Registrations · last 7 days (UTC)','Регистрации · 7 дней (UTC)')));const max=Math.max(1,...data.registrations.map(d=>Number(d.count)||0));for(const day of data.registrations){const col=ppAdminEl('div','pp-admin-bar'),bar=ppAdminEl('i');bar.style.height=Math.max(2,Math.round((Number(day.count)||0)/max*52))+'px';bar.setAttribute('aria-hidden','true');col.append(ppAdminEl('strong','',ppAdminFmt(day.count)),bar,ppAdminEl('span','pp-admin-muted',String(day.day).slice(5)));bars.append(col);}chart.append(bars);panel.append(chart);}
 const toolbar=ppAdminEl('div','pp-admin-toolbar'),query=ppAdminEl('input');query.type='search';query.value=ppAdminState.query;query.placeholder=ppAdminTr('Search name or email…','Поиск по имени или email…');query.setAttribute('aria-label',query.placeholder);
 const status=ppAdminSelect([['all',ppAdminTr('All statuses','Все статусы')],...['active','new','paused','blocked'].map(s=>[s,ppAdminStatusLabel(s)])],ppAdminState.filter,v=>{ppAdminState.filter=v;renderRows();});status.setAttribute('aria-label',ppAdminTr('Account status','Статус аккаунта'));
 const sort=ppAdminSelect([['registered',ppAdminTr('Newest first','Сначала новые')],['activity',ppAdminTr('Recent activity','Последняя активность')],['name',ppAdminTr('Name','Имя')],['students',ppAdminTr('Students','Ученики')],['materials',ppAdminTr('Materials','Материалы')],['storage',ppAdminTr('Storage','Хранилище')]],ppAdminState.sort,v=>{ppAdminState.sort=v;renderRows();});sort.setAttribute('aria-label',ppAdminTr('Sort','Сортировка'));
 const csv=ppAdminButton(ppAdminTr('Export CSV','Экспорт CSV'),()=>ppAdminExport(ppAdminRows(rows,ppAdminState.query,ppAdminState.filter,ppAdminState.sort)));
 query.addEventListener('input',()=>{ppAdminState.query=query.value;renderRows();});toolbar.append(query,status,sort,csv);listBar.append(toolbar);panel.append(listBar);
 const wrap=ppAdminEl('div','pp-admin-table-wrap'),table=ppAdminEl('table','pp-admin-table'),head=ppAdminEl('thead'),tr=ppAdminEl('tr'),body=ppAdminEl('tbody');
 for(const label of [ppAdminTr('Teacher','Преподаватель'),ppAdminTr('Registered','Регистрация'),ppAdminTr('Students','Ученики'),ppAdminTr('Materials','Материалы'),ppAdminTr('Files','Размер файлов'),ppAdminTr('Last seen','Активность'),ppAdminTr('Status','Статус'),'']){const th=ppAdminEl('th','',label);th.scope='col';tr.append(th);}head.append(tr);table.append(head,body);wrap.append(table);panel.append(wrap);
 const count=ppAdminEl('p','pp-admin-muted');panel.append(count);
 function renderRows(){const filtered=ppAdminRows(rows,ppAdminState.query,ppAdminState.filter,ppAdminState.sort);body.replaceChildren();count.textContent=ppAdminFmt(filtered.length)+' / '+ppAdminFmt(rows.length);for(const t of filtered){const row=ppAdminEl('tr'),identity=ppAdminEl('td');identity.append(ppAdminEl('span','pp-admin-name',t.name||t.email||t.id));if(t.name)identity.append(ppAdminEl('span','pp-admin-muted',t.email||'—'));if(t.email_confirmed===false)identity.append(ppAdminEl('div','pp-admin-muted',ppAdminTr('Email not confirmed','Email не подтверждён')));row.append(identity);for(const v of [ppAdminDate(t.registered_at),ppAdminFmt(t.students_count),ppAdminFmt(t.materials_count)])row.append(ppAdminEl('td','',v));const size=ppAdminEl('td','',ppAdminBytes(t.storage_bytes));if(ppAdminOverStorage(t)){const warn=ppAdminEl('div','pp-admin-muted',ppAdminTr('Above threshold','Выше порога'));size.append(warn);}row.append(size,ppAdminEl('td','',ppAdminDate(t.last_seen_at)));const st=ppAdminEl('td'),badge=ppAdminEl('span','pp-admin-status',full?ppAdminStatusLabel(ppAdminStatus(t)):'—');if(full)badge.dataset.status=ppAdminStatus(t);st.append(badge);row.append(st);const actions=ppAdminEl('td');actions.append(ppAdminButton(ppAdminTr('Details','Подробнее'),()=>ppAdminDetails(t,full)));row.append(actions);for(let column=1;column<7;column++)row.cells[column].dataset.label=tr.cells[column].textContent;body.append(row);}if(!filtered.length){const row=ppAdminEl('tr'),cell=ppAdminEl('td','pp-admin-muted',ppAdminTr('No teachers found','Преподаватели не найдены'));cell.colSpan=8;row.append(cell);body.append(row);}}renderRows();
}
function ppAdminRenderDirectory(panel,directory){
 if(!ppAdminAuthorized())return;
 if(!directory){panel.append(ppAdminEl('p','pp-admin-muted',ppAdminTr('Administrator list unavailable.','Список администраторов недоступен.')));return;}
 panel.append(ppAdminEl('p','pp-admin-muted',ppAdminTr('Read-only list. Administrator accounts are protected; role changes are not available here.','Список только для просмотра. Аккаунты администраторов защищены; изменение ролей здесь недоступно.')));
 const wrap=ppAdminEl('div','pp-admin-table-wrap'),table=ppAdminEl('table','pp-admin-table pp-admin-directory-table'),head=ppAdminEl('thead'),header=ppAdminEl('tr'),body=ppAdminEl('tbody');
 const labels=[ppAdminTr('Administrator','Администратор'),ppAdminTr('Administrator since','Администратор с'),ppAdminTr('Last seen','Активность'),ppAdminTr('Role','Роль')];
 for(const label of labels){const th=ppAdminEl('th','',label);th.scope='col';header.append(th);}
 head.append(header);
 for(const a of directory.administrators){
  const row=ppAdminEl('tr'),identity=ppAdminEl('td');identity.append(ppAdminEl('span','pp-admin-name',a.name||a.email||'—'));
  if(a.name)identity.append(ppAdminEl('span','pp-admin-muted',a.email||'—'));
  if(a.id===window.currentUser.id)identity.append(ppAdminEl('div','pp-admin-muted',ppAdminTr('You','Вы')));
  row.append(identity,ppAdminEl('td','',ppAdminDate(a.admin_since)),ppAdminEl('td','',ppAdminDate(a.last_seen_at)),ppAdminEl('td','',ppAdminTr('Administrator','Администратор')));
  for(let i=1;i<labels.length;i++)row.cells[i].dataset.label=labels[i];
  body.append(row);
 }
 if(!directory.administrators.length){const row=ppAdminEl('tr'),cell=ppAdminEl('td','pp-admin-muted',ppAdminTr('No administrators returned','Администраторы не найдены'));cell.colSpan=4;row.append(cell);body.append(row);}
 table.append(head,body);wrap.append(table);panel.append(wrap);
}
function ppAdminExport(rows){
 if(!ppAdminAuthorized())return;
 const columns=['name','email','registered_at','email_confirmed','last_seen_at','students_count','archived_students_count','materials_count','storage_bytes','conducted_lessons_count','homework_count','plan','access_status'];
 const csv='\uFEFF'+[columns,...rows.map(t=>columns.map(c=>t[c]))].map(row=>row.map(ppAdminCsvCell).join(',')).join('\r\n');
 const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'})),link=document.createElement('a');link.href=url;link.download='profiprofit-teachers-'+new Date().toISOString().slice(0,10)+'.csv';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function ppAdminDialog(title){
 ppAdminState.dialog?.remove();const dlg=ppAdminEl('dialog','pp-admin-dialog');dlg.setAttribute('data-classroom-root','');dlg.setAttribute('aria-labelledby','pp-admin-dialog-title');const header=ppAdminEl('div','pp-admin-heading'),h=ppAdminEl('h2','',title);h.id='pp-admin-dialog-title';const close=ppAdminButton('×',()=>{if(dlg.dataset.busy!=='true')dlg.close();});close.setAttribute('aria-label',ppAdminTr('Close','Закрыть'));header.append(h,close);dlg.append(header);const opener=document.activeElement;dlg.addEventListener('cancel',e=>{if(dlg.dataset.busy==='true')e.preventDefault();});dlg.addEventListener('close',()=>{if(ppAdminState.dialog===dlg)ppAdminState.dialog=null;dlg.remove();if(opener?.isConnected)opener.focus();});document.body.append(dlg);ppAdminState.dialog=dlg;return dlg;
}
function ppAdminInput(type,value='',opts={}){const input=ppAdminEl('input');input.type=type;input.value=value;for(const [k,v] of Object.entries(opts))input[k]=v;return input;}
function ppAdminDetails(t,full){
 if(!ppAdminAuthorized())return;const dlg=ppAdminDialog(t.name||t.email||ppAdminTr('Teacher','Преподаватель'));dlg.append(ppAdminEl('p','pp-admin-muted',t.email||'—'));
 const details=ppAdminEl('div','pp-admin-detail-grid');
 const confirmed=t.email_confirmed===true?ppAdminTr('Yes','Да'):t.email_confirmed===false?ppAdminTr('No','Нет'):'—';
 for(const [label,val] of [[ppAdminTr('Registered','Регистрация'),ppAdminDate(t.registered_at)],[ppAdminTr('Email confirmed','Email подтверждён'),confirmed],[ppAdminTr('Last activity','Последняя активность'),ppAdminDate(t.last_seen_at)],[ppAdminTr('Students · active / archived','Ученики · активные / архив'),ppAdminFmt(t.students_count)+' / '+ppAdminFmt(t.archived_students_count)],[ppAdminTr('Materials','Материалы'),ppAdminFmt(t.materials_count)],[ppAdminTr('Lessons completed','Проведено занятий'),ppAdminFmt(t.conducted_lessons_count)],[ppAdminTr('Homework assignments','Домашние задания'),ppAdminFmt(t.homework_count)],[ppAdminTr('Images','Изображения'),ppAdminBytes(t.image_bytes)],[ppAdminTr('Audio and video','Аудио и видео'),ppAdminBytes(t.media_bytes)],[ppAdminTr('Stored files · size','Загруженные файлы · объём'),ppAdminBytes(t.storage_bytes)],[ppAdminTr('Material text/JSON · size','Материалы · размер JSON'),ppAdminBytes(t.material_body_bytes)],[ppAdminTr('File count','Количество файлов'),ppAdminFmt(t.file_count)]]){const cell=ppAdminEl('div');cell.append(ppAdminEl('span','pp-admin-muted',label),ppAdminEl('strong','',val));details.append(cell);}dlg.append(details);
 if(!full){dlg.append(ppAdminEl('p','pp-admin-notice',ppAdminTr('Account controls are not installed yet.','Управление аккаунтами ещё не установлено на сервере.')));dlg.showModal();return;}
 const form=ppAdminEl('form'),oldStatus=t.access_status||'active';
 const access=ppAdminField(form,ppAdminTr('Access','Доступ'),ppAdminSelect(['active','paused','blocked'].map(s=>[s,ppAdminStatusLabel(s)]),oldStatus));
 const pause=ppAdminField(form,ppAdminTr('Pause until (optional)','Пауза до (необязательно)'),ppAdminInput('datetime-local',t.pause_until?ppAdminLocalDate(t.pause_until):''));
 const reason=ppAdminField(form,ppAdminTr('Reason for restriction / change','Причина ограничения / изменения'),ppAdminInput('text',t.access_reason||'',{maxLength:500}));
 const plans=[['free','Free'],['beta','Beta'],['custom','Custom']];
 if(Object.hasOwn(t,'storage_alert_default'))plans.push(['demo',window.ppSharedMessage('teacherIntro.demo')],['paid',window.ppSharedMessage('teacherIntro.paid')]);
 const plan=ppAdminField(form,ppAdminTr('Plan label (no billing)','Тариф (без биллинга)'),ppAdminSelect(plans,t.plan||'free'));
 const trial=Object.hasOwn(t,'trial_ends_on')?ppAdminField(form,window.ppSharedMessage('admin.trialUntil'),ppAdminInput('date',t.trial_ends_on||'',{name:'trial_ends_on'})):null;
 const students=ppAdminField(form,ppAdminTr('Active student limit','Лимит активных учеников'),ppAdminInput('number',String(t.student_limit??10),{min:0,max:100000,step:1,required:true}));
 const materials=ppAdminField(form,ppAdminTr('Material limit (empty = unlimited)','Лимит материалов (пусто — без лимита)'),ppAdminInput('number',t.material_limit??'',{min:0,max:100000,step:1}));
 // Preserve an existing sub-MB threshold when saving an unrelated field.
 const fractionalThreshold=t.storage_alert_bytes%1048576!==0;
 const storage=ppAdminField(form,ppAdminTr('Storage alert threshold, MB (monitoring only)','Порог хранилища, МБ (только мониторинг)'),ppAdminInput('number',t.storage_alert_bytes==null?'':String(Number(t.storage_alert_bytes)/1048576),{min:fractionalThreshold?1/1048576:1,max:1000000,step:fractionalThreshold?'any':1}));
 // Defaults are shown in MB. An explicit higher threshold survives an upgrade.
 const suggested=()=>plan.value==='paid'?'10240':plan.value==='demo'||trial?.value?'500':'';
 let manual=t.storage_alert_default===true?'':storage.value;
 let automatic;
 function syncPlan(){
   if(!Object.hasOwn(t,'storage_alert_default'))return;
   automatic=!manual||(plan.value==='paid'&&t.plan!=='paid'&&Number(manual)<10240);
   storage.value=automatic?suggested():manual;
   trial.disabled=plan.value==='paid';
 }
 plan.addEventListener('change',syncPlan);
 trial?.addEventListener('input',syncPlan);
 storage.addEventListener('input',()=>{manual=storage.value;automatic=!manual;});
 syncPlan();
 const notes=ppAdminField(form,ppAdminTr('Private admin note','Заметка администратора'),ppAdminEl('textarea'));notes.value=t.admin_note||'';notes.maxLength=4000;
 const explanation=ppAdminEl('p','pp-admin-muted',ppAdminTr('Pause: read-only. Block: no teacher access. Existing data and student portals are not deleted.','Пауза: только чтение. Блокировка: нет доступа преподавателя. Данные и кабинеты учеников не удаляются.'));form.append(explanation);
 const error=ppAdminEl('p','pp-admin-error');error.setAttribute('role','alert');form.append(error);const controls=ppAdminEl('div','pp-admin-actions'),save=ppAdminButton(ppAdminTr('Save changes','Сохранить изменения'),()=>{},'primary');save.type='submit';controls.append(ppAdminButton(ppAdminTr('Cancel','Отмена'),()=>{if(dlg.dataset.busy!=='true')dlg.close();}),save);form.append(controls);dlg.append(form);
 const journal=ppAdminEl('div','pp-admin-muted',ppAdminTr('Loading audit history…','Загрузка истории действий…'));dlg.append(journal);
 if(t.email_confirmed===false&&t.email)dlg.append(ppAdminButton(ppAdminTr('Reissue expired invitation','Переоформить истёкшее приглашение'),()=>{if(dlg.dataset.busy!=='true')ppAdminInvite(t);}));
 const change=()=>{pause.disabled=access.value!=='paused';reason.required=access.value!==oldStatus||access.value!=='active';};access.addEventListener('change',change);change();
 form.addEventListener('submit',async e=>{e.preventDefault();if(!ppAdminAuthorized()||dlg.dataset.busy==='true')return;error.textContent='';if(access.value!==oldStatus&&!reason.value.trim()){error.textContent=ppAdminTr('Specify a reason for changing access.','Укажите причину изменения доступа.');return;}const until=access.value==='paused'&&pause.value?new Date(pause.value).toISOString():null;if(until&&Date.parse(until)<=Date.now()){error.textContent=ppAdminTr('Pause end must be in the future.','Дата окончания паузы должна быть в будущем.');return;}dlg.dataset.busy='true';save.disabled=true;try{
 const {error:err}=await supabaseClient.rpc('platform_admin_update_teacher',{p_teacher_id:t.id,p_access_status:access.value,p_pause_until:until,p_reason:reason.value.trim(),p_plan:plan.value,...(trial?{p_trial_ends_on:trial.disabled?null:trial.value||null}:{}),p_student_limit:Number(students.value),p_material_limit:materials.value===''?null:Number(materials.value),p_storage_alert_bytes:automatic||storage.value===''?null:Math.round(Number(storage.value)*1048576),p_admin_note:notes.value});
 if(err)throw err;ppAdminState.notice=ppAdminTr('Account settings saved.','Настройки аккаунта сохранены.');dlg.close();await ppAdminLoad();
 }catch(err){error.textContent=ppAdminTr('Unable to save. Check the entered values and server access.','Не удалось сохранить. Проверьте значения и доступ к серверу.');console.warn('Admin update failed',err?.code||'unknown');}finally{delete dlg.dataset.busy;save.disabled=false;}});
 dlg.showModal();void (async()=>{try{const {data,error}=await supabaseClient.rpc('platform_admin_teacher_history',{p_teacher_id:t.id});if(error)throw error;if(!dlg.isConnected||!ppAdminAuthorized())return;journal.replaceChildren(ppAdminEl('strong','',ppAdminTr('Audit history','История действий')));for(const item of Array.isArray(data)?data:[]){const row=ppAdminEl('p','',ppAdminDate(item.created_at)+' · '+String(item.action||'')+(item.reason?' · '+item.reason:''));journal.append(row);}if(!data?.length)journal.append(ppAdminEl('p','',ppAdminTr('No actions yet','Пока нет действий')));}catch{if(dlg.isConnected)journal.textContent=ppAdminTr('Audit history unavailable','История действий недоступна');}})();
}
function ppAdminLocalDate(value){const d=new Date(value);return Number.isNaN(d.getTime())?'':new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);}
function ppInviteErrorMessage(code){
 switch(code){
 case 'account_exists':return ppAdminTr('An account already exists for this email.','На этот адрес уже зарегистрирован аккаунт.');
 case 'reserved_or_sent':return ppAdminTr('An invitation is already pending or was sent.','Приглашение уже обрабатывается или было отправлено.');
 case 'reissue_unavailable':return ppAdminTr('There is no eligible expired invitation for this recipient.','Для этого получателя нет истёкшего приглашения, которое можно переоформить.');
 case 'reissue_disabled':return ppAdminTr('Invitation expiry has not been verified by the operator.','Оператор ещё не подтвердил срок действия приглашений.');
 case 'reservation_failed':return ppAdminTr('The request could not be recorded. Check the invitation status before trying again.','Не удалось подтвердить запись запроса. Проверьте статус приглашения перед повторной попыткой.');
 default:return ppAdminTr('Delivery or audit could not be confirmed. Check the invitation history before retrying.','Не удалось подтвердить доставку или запись в журнале. Проверьте историю перед повторной попыткой.');
 }
}
function ppAdminInvite(recipient){
 if(!ppAdminAuthorized()||Number(ppAdminState.data?.version)<2)return;
 const dlg=ppAdminDialog(recipient?ppAdminTr('Reissue expired invitation','Переоформить истёкшее приглашение'):ppAdminTr('Add teacher','Добавить преподавателя')),form=ppAdminEl('form');
 dlg.append(ppAdminEl('p','pp-admin-muted',recipient?ppAdminTr('Confirm the original recipient by typing their email address.','Для подтверждения получателя введите исходный адрес электронной почты.'):ppAdminTr('The teacher receives a link to set their own password.','Преподаватель получит ссылку для установки пароля.')));
 const name=ppAdminField(form,ppAdminTr('Name','Имя'),ppAdminInput('text',recipient?.name||'',{required:true,maxLength:160,autocomplete:'name'})),email=ppAdminField(form,'Email',ppAdminInput('email','',{required:true,maxLength:254,autocomplete:'email'}));
 const error=ppAdminEl('p','pp-admin-error');error.setAttribute('role','alert');form.append(error);const row=ppAdminEl('div','pp-admin-actions'),submit=ppAdminButton(ppAdminTr('Send invitation','Отправить приглашение'),()=>{},'primary');submit.type='submit';row.append(ppAdminButton(ppAdminTr('Cancel','Отмена'),()=>{if(dlg.dataset.busy!=='true')dlg.close();}),submit);form.append(row);dlg.append(form);
 form.addEventListener('submit',async e=>{
  e.preventDefault();if(!ppAdminAuthorized()||dlg.dataset.busy==='true')return;
  dlg.dataset.busy='true';submit.disabled=true;error.textContent='';
  try{
   const address=email.value.trim().toLowerCase();
   if(recipient&&recipient.email.toLowerCase()!==address){
    error.textContent=ppAdminTr('Enter the original recipient’s email address.','Введите исходный адрес получателя.');
    return;
   }
   const {data,error:err}=await supabaseClient.functions.invoke('platform-admin-invite',{body:{name:name.value.trim(),email:address,...(recipient?{reissueTeacherId:recipient.id}:{})}});
   if(err||!data?.ok){
    let failure=data;try{failure=await err?.context?.json()||failure;}catch{}
    error.textContent=ppInviteErrorMessage(failure?.code);
    return;
   }
   ppAdminState.notice=ppAdminTr('Invitation sent to ','Приглашение отправлено на ')+email.value;
   dlg.close();await ppAdminLoad();
  }catch{error.textContent=ppInviteErrorMessage();}
  finally{delete dlg.dataset.busy;submit.disabled=false;}
 });
 dlg.showModal();name.focus();
}
/* Invite links are restricted to the designated callback URL. The authenticated
 * session, not a query parameter or client-supplied identity, sets the password. */
async function ppTeacherInviteSetupLoaded(session){
 if(new URLSearchParams(location.search).get('teacher-invite')!=='1')return false;
 let verified=false;try{const token=ppInviteArrival?.get('access_token');verified=!ppInviteArrival?.has('error')&&!ppInviteArrival?.has('error_code')&&!!session?.user?.id&&((!!token&&ppInviteArrival?.get('type')==='invite'&&token===session.access_token)||(!token&&sessionStorage.getItem(ppInviteSetupKey)===session.user.id));if(verified)sessionStorage.setItem(ppInviteSetupKey,session.user.id);}catch{}
 if(!verified||!session?.user?.user_metadata?.platform_invited){showTeacherLanding();void ppNotify(ppAdminTr('The invitation link is invalid or expired. Ask the administrator for a new invitation.','Ссылка приглашения недействительна или истекла. Обратитесь к администратору.'));return true;}
 const dlg=ppAdminDialog(ppAdminTr('Set your password','Установите пароль'));const form=ppAdminEl('form');dlg.append(ppAdminEl('p','pp-admin-muted',session.user.email||''));
 const pass=ppAdminField(form,ppAdminTr('New password','Новый пароль'),ppAdminInput('password','',{required:true,minLength:8,autocomplete:'new-password'}));
 const again=ppAdminField(form,ppAdminTr('Confirm password','Повторите пароль'),ppAdminInput('password','',{required:true,minLength:8,autocomplete:'new-password'}));const error=ppAdminEl('p','pp-admin-error');error.setAttribute('role','alert');form.append(error);
 const submit=ppAdminButton(ppAdminTr('Set password and continue','Установить пароль и продолжить'),()=>{},'primary');submit.type='submit';form.append(submit);dlg.append(form);dlg.addEventListener('close',()=>{if(dlg.dataset.done!=='true'){try{sessionStorage.removeItem(ppInviteSetupKey);}catch{}void supabaseClient.auth.signOut({scope:'local'}).finally(()=>location.replace('/'));}});form.addEventListener('submit',async e=>{e.preventDefault();if(dlg.dataset.busy==='true')return;if(pass.value!==again.value){error.textContent=ppAdminTr('Passwords do not match.','Пароли не совпадают.');return;}dlg.dataset.busy='true';submit.disabled=true;try{const {data:{user},error:authError}=await supabaseClient.auth.getUser();if(authError||user?.id!==session.user.id)throw Error('Invalid invitation session');const {error:err}=await supabaseClient.auth.updateUser({password:pass.value});if(err)throw err;dlg.dataset.done='true';try{sessionStorage.removeItem(ppInviteSetupKey);}catch{}location.replace('/dashboard');}catch{error.textContent=ppAdminTr('Unable to set password. Check the invitation and password requirements.','Не удалось установить пароль. Проверьте приглашение и требования к паролю.');}finally{delete dlg.dataset.busy;submit.disabled=false;}});dlg.showModal();pass.focus();return true;
}
