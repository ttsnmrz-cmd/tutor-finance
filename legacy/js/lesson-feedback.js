/* Teacher-only methodical feedback. Never read or write via student RPCs. */
const feedbackTr=(en,ru)=>homeworkText(en,ru);
const feedbackOutcomes=()=>[
 ['completed_as_planned',feedbackTr('Completed as planned','Проведён по плану')],
 ['partially_completed',feedbackTr('Partially completed','Частично выполнен')],
 ['changed_lesson_plan',feedbackTr('Changed the lesson plan','План урока изменён')]
];
function openFeedbackHistorySummary(row){
 const badge=row.querySelector('[data-feedback-lesson]');
 openCalendarLessonSummary(row.dataset.lessonId,{studentId:badge.dataset.feedbackStudent,saved:badge.dataset.saved===undefined?undefined:badge.dataset.saved==='true',trigger:row.querySelector('.pp-feedback-date>button')});
}
function lessonFeedbackRow(l,s,date,tail){
 const label=feedbackTr('Add feedback','Добавить отзыв');
 return '<div class="native-history-row pp-feedback-row" data-lesson-id="'+esc(l.id)+'" onclick="openFeedbackHistorySummary(this)"><span class="pp-feedback-date"><button type="button" title="'+date+'" onclick="event.stopPropagation();openFeedbackHistorySummary(this.closest(\'[data-lesson-id]\'))">'+date+'</button><button type="button" class="pp-feedback-trigger" disabled data-feedback-lesson="'+esc(l.id)+'" data-feedback-student="'+esc(s.id)+'" aria-label="'+esc(label)+'" title="'+esc(label)+'" onclick="event.stopPropagation();void openLessonFeedback(this.dataset.feedbackLesson,this.dataset.feedbackStudent,this)"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4h14v13H9l-4 4z"/><path d="M9 10h6m-3-3v6"/></svg></button></span>'+tail+'</div>';
}
function setLessonFeedbackBadge(button,saved){
 const label=saved?feedbackTr('Edit feedback','Редактировать отзыв'):feedbackTr('Add feedback','Добавить отзыв');
 button.dataset.saved=String(saved);button.title=label;button.setAttribute('aria-label',label);
 const path=button.querySelector('svg path:last-child');if(path)path.setAttribute('d',saved?'m8 10 3 3 5-6':'M9 10h6m-3-3v6');
 button.disabled=false;
}
async function getEligibleFeedbackIds(ids){
 const {data,error}=await supabaseClient.rpc('get_lesson_feedback_eligible_ids',{p_lesson_ids:ids.map(String)});
 if(error)throw error;
 if(!Array.isArray(data))throw Error('Invalid feedback eligibility response');
 return new Set(data.map(String));
}
function disableUnfinishedFeedback(button){
 button.disabled=true;button.title=feedbackTr('Finish the live lesson before adding feedback','Сначала завершите онлайн-занятие');
 button.setAttribute('aria-label',button.title);
}
async function loadLessonFeedbackBadges(root,studentId){
 if(!root)return;
 const buttons=[...root.querySelectorAll('[data-feedback-lesson]')];if(!buttons.length)return;
 try{
  const {data:auth,error:authError}=await supabaseClient.auth.getUser();if(authError||!auth?.user)throw authError||Error('Not signed in');
  const found=new Set(),eligible=new Set();
  for(let i=0;i<buttons.length;i+=100){
   const ids=buttons.slice(i,i+100).map(b=>b.dataset.feedbackLesson);
   for(const id of await getEligibleFeedbackIds(ids))eligible.add(id);
   const {data,error}=await supabaseClient.from('lesson_feedback').select('lesson_id').eq('teacher_id',auth.user.id).in('lesson_id',ids);
   if(error)throw error;for(const row of data||[])found.add(String(row.lesson_id));
   if(!root.isConnected||String(nativeSelectedStudentId)!==String(studentId))return;
  }
  for(const button of buttons){if(eligible.has(button.dataset.feedbackLesson))setLessonFeedbackBadge(button,found.has(button.dataset.feedbackLesson));else disableUnfinishedFeedback(button);}
 }catch(e){
  if(!root.isConnected)return;
  for(const button of buttons){button.title=feedbackTr('Could not load feedback','Не удалось загрузить отзыв');button.setAttribute('aria-label',button.title);}
  const status=document.createElement('p');status.className='pp-feedback-status';status.setAttribute('role','status');status.textContent=feedbackTr('Could not load lesson feedback. Reload to retry.','Не удалось загрузить отзывы. Обновите страницу для повторной попытки.');root.prepend(status);
  console.warn('Lesson feedback list:',e?.message||e);
 }
}
function lessonFeedbackPlain({student,date,time,title,outcome,notes,feedback}){
 return [feedbackTr('Student','Ученик')+': '+student,feedbackTr('Date','Дата')+': '+date+' '+time,...(title?[feedbackTr('Lesson','Урок')+': '+title]:[]),feedbackTr('Lesson outcome','Результат занятия')+': '+outcome,'',feedbackTr('Lesson notes','Заметки урока')+':',notes||feedbackTr('No lesson notes','Нет заметок к уроку'),'',feedbackTr('Teacher feedback','Отзыв преподавателя')+':',feedback].join('\n');
}
const contextText=key=>window.ppSharedMessage('feedback.context.'+key);
function lessonContextMarkdown(material,outcome,notes,comment){
 const heading=key=>'## '+contextText(key);
 const label={completed_as_planned:'completedAsPlanned',partially_completed:'partiallyCompleted',changed_lesson_plan:'changedLessonPlan'}[outcome];
 const plan=[material?.title,material?.level,material?.goal].filter(Boolean).join(' · ');
 const covered=material?.completed?.map(title=>'- '+title).join('\n');
 return [
  '**'+contextText('status')+'** — '+contextText(label),
  heading('plan')+'\n'+(plan||'…'),
  heading('covered')+'\n'+(covered||'- ['+contextText('manual')+']'),
  [heading('attention'),notes&&'**'+contextText('notes')+'**\n'+notes,
   comment&&'**'+contextText('comment')+'**\n'+comment].filter(Boolean).join('\n\n'),
  heading('next')+'\n- '
 ].join('\n\n');
}
async function openLessonFeedback(lessonId,studentId,trigger,options={}){
 if(document.querySelector('dialog.pp-lesson-feedback[open]'))return;
 const student=students.find(s=>String(s.id)===String(studentId));
 const lesson=student&&(options.lesson||studentStats(student).ls.find(l=>String(l.id)===String(lessonId)&&l.status==='conducted'));
 if(!lesson||String(lesson.id)!==String(lessonId)||lesson.status!=='conducted')return;
 const postFinish=typeof options.onExit==='function';
 const laterLabel=({en:'Write later',ru:'Напишу позже',pl:'Napiszę później'})[window.getLanguage?.()||document.documentElement.lang]||'Write later';
 const d=document.createElement('dialog');d.className='pp-app-dialog mb-dialog pp-lesson-feedback';
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const h=el('h2',feedbackTr('Lesson feedback','Отзыв о занятии'));h.id='pp-feedback-heading';d.setAttribute('aria-labelledby',h.id);
 const studentLabel=lesson.group_id?lessonTitle(lesson):student.name;
 const meta=el('p',studentLabel+' · '+historyDateLabel(lesson.date)+' · '+displayTime(lesson.time||''),'pp-feedback-meta');
 const titleLine=el('div','','pp-feedback-meta');titleLine.hidden=true;
 const outcomeLabel=el('label',feedbackTr('Lesson outcome','Результат занятия'));outcomeLabel.htmlFor='pp-feedback-outcome';
 const outcome=el('select');outcome.id='pp-feedback-outcome';outcome.required=true;outcome.setAttribute('aria-describedby','pp-feedback-validation');outcome.append(new Option(feedbackTr('Select outcome','Выберите результат'),''));
 for(const [key,label] of feedbackOutcomes())outcome.append(new Option(label,key));
 const notesHeading=el('h3',feedbackTr('Lesson notes','Заметки урока'));
 const notes=el('div',feedbackTr('Loading notes…','Загрузка заметок…'),'pp-feedback-notes');notes.setAttribute('aria-live','polite');
 const teacherLabel=el('label',feedbackTr('Teacher feedback (optional)','Отзыв преподавателя (необязательно)'));teacherLabel.htmlFor='pp-feedback-text';
 const input=el('textarea');input.id='pp-feedback-text';input.rows=5;input.placeholder=feedbackTr('What worked, difficulties, pace, ideas for next time…','Что получилось, трудности, темп, идеи для следующего урока…');
 const status=el('p','','pp-feedback-status');status.id='pp-feedback-validation';status.setAttribute('role','status');status.setAttribute('aria-live','polite');status.style.minHeight='1.4em';
 const actions=el('div',undefined,'mb-dialog-actions');
 const btn=(label,primary=false)=>{const b=el('button',label,primary?'primary':undefined);b.type='button';return b;};
 const copy=btn(feedbackTr('Copy feedback','Копировать отзыв')),cancel=btn(postFinish?laterLabel:feedbackTr('Cancel','Отмена')),save=btn(feedbackTr('Save feedback','Сохранить отзыв'),true),retry=btn(feedbackTr('Retry notes','Повторить загрузку заметок'));
 const context=btn(contextText('open'));
 context.setAttribute('aria-haspopup','dialog');
 retry.hidden=true;actions.append(retry,copy,context,cancel,save);d.append(h,meta,titleLine,outcomeLabel,outcome,notesHeading,notes,teacherLabel,input,status,actions);document.body.append(d);
 let teacherId=null,initial=null,loaded=false,busy=false,notesBusy=false,notesOk=false,notePlain='',materialTitle='',discard=false,closed=false;
 const dirty=()=>loaded&&initial&&(outcome.value!==initial.outcome||input.value!==initial.teacher_feedback);
 const beforeUnload=e=>{if(dirty()||busy){e.preventDefault();e.returnValue='';}};
 const controls=()=>{outcome.disabled=!loaded||busy;input.disabled=!loaded||busy;save.disabled=!loaded||busy;context.disabled=copy.disabled=!loaded||busy||notesBusy;cancel.disabled=busy;retry.disabled=notesBusy||busy;};
 const message=(text,error=false)=>{status.textContent=text;if(error)status.dataset.error='true';else delete status.dataset.error;};
 function validateOutcome(){
  if(feedbackOutcomes().some(([key])=>key===outcome.value)){outcome.removeAttribute('aria-invalid');return true;}
  outcome.setAttribute('aria-invalid','true');
  message(window.ppSharedMessage?.('feedback.outcomeRequired')??feedbackTr('Select a lesson outcome first.','Выберите результат занятия.'),true);
  outcome.focus();return false;
 }
 function finishDialogExit(){
  if(closed)return;closed=true;window.removeEventListener('beforeunload',beforeUnload);d.remove();if(postFinish)options.onExit();else trigger?.focus();
 }
 function closeFeedback(){d.close();if(postFinish)finishDialogExit();}
 function closeRequested(){
  if(busy)return;
  if(postFinish){closeFeedback();return;}
  if(dirty()&&!discard){discard=true;message(feedbackTr('Unsaved changes. Select Discard changes to close, or continue editing.','Есть несохранённые изменения. Нажмите «Не сохранять», чтобы закрыть, или продолжите редактирование.'));cancel.textContent=feedbackTr('Discard changes','Не сохранять');return;}
  d.close();
 }
 d.addEventListener('cancel',e=>{e.preventDefault();closeRequested();});
 d.addEventListener('close',finishDialogExit,{once:true});
 const changed=()=>{discard=false;cancel.textContent=postFinish?laterLabel:feedbackTr('Cancel','Отмена');if(outcome.value)outcome.removeAttribute('aria-invalid');if(outcome.getAttribute('aria-invalid')!=='true')message('');controls();};
 outcome.onchange=changed;input.oninput=changed;cancel.onclick=closeRequested;
 window.addEventListener('beforeunload',beforeUnload);controls();
 try{d.showModal();}catch(e){window.removeEventListener('beforeunload',beforeUnload);d.remove();return;}
 async function refreshNotes({quiet=false}={}){
  if(notesBusy||!teacherId||closed)return false;notesBusy=true;notesOk=false;controls();retry.hidden=true;
  if(!quiet)notes.textContent=feedbackTr('Loading notes…','Загрузка заметок…');
  try{
   const {data,error}=await supabaseClient.from('calendar_live_notes').select('plain,html,title').eq('teacher_id',teacherId).eq('lesson_id',lessonId).maybeSingle();
   if(error)throw error;if(closed)return false;
   let nextTitle=historyMaterialTitle(data?.title);
   if(!nextTitle){
    const result=await supabaseClient.rpc('get_lesson_feedback_material_title',{p_lesson_id:lessonId});
    if(!result.error)nextTitle=historyMaterialTitle(result.data);
   }
   if(closed)return false;
   const scrollTop=notes.scrollTop;
   notes.replaceChildren();
   if(data&&(String(data.plain||'').trim()||String(data.html||'').trim()))renderSharedLessonNotes(notes,data);
   notePlain=String(data?.plain||notes.innerText||notes.textContent||'').trim();
   if(!notePlain){notes.textContent=feedbackTr('No lesson notes','Нет заметок к уроку');}
   notes.scrollTop=scrollTop;
   materialTitle=nextTitle;titleLine.hidden=!materialTitle;titleLine.textContent=materialTitle;notesOk=true;return true;
  }catch(e){if(!closed){if(!quiet)notes.textContent=feedbackTr('Could not load lesson notes.','Не удалось загрузить заметки урока.');retry.hidden=false;notePlain='';}return false;}
  finally{notesBusy=false;if(!closed)controls();}
 }
 retry.onclick=()=>void refreshNotes();
 save.onclick=async()=>{
  if(!loaded||busy||!validateOutcome())return;busy=true;controls();message(feedbackTr('Saving…','Сохранение…'));
  try{
   const values={teacher_id:teacherId,lesson_id:lessonId,outcome:outcome.value,teacher_feedback:input.value};
   const {error}=await supabaseClient.from('lesson_feedback').upsert(values,{onConflict:'lesson_id'});if(error)throw error;
   initial={outcome:values.outcome,teacher_feedback:values.teacher_feedback};busy=false;
   for(const b of document.querySelectorAll('[data-feedback-lesson]'))if(b.dataset.feedbackLesson===String(lessonId))setLessonFeedbackBadge(b,true);
   closeFeedback();
  }catch(e){message(feedbackTr('Could not save feedback. Your text is retained. ','Не удалось сохранить отзыв. Ваш текст сохранён в поле. ')+(e?.message||''),true);}
  finally{busy=false;if(!closed)controls();}
 };
 context.onclick=async()=>{
  if(!loaded||busy||notesBusy||!validateOutcome())return;
  if(!notesOk){message(window.ppSharedMessage('feedback.notesRequiredForCopy'),true);return;}
  busy=true;controls();message('');
  try{
   const {data,error}=await supabaseClient.rpc('get_lesson_feedback_context',{p_lesson_id:lessonId});
   if(closed||!d.open)return;
   if(error)throw error;
   const preview=el('dialog',undefined,d.className+' pp-context-preview');
   const heading=el('h2',contextText('preview'));heading.id='pp-context-heading';
   preview.setAttribute('aria-labelledby',heading.id);
   const hint=el('p',contextText('hint'),'pp-feedback-meta');hint.id='pp-context-hint';
   const draft=el('textarea');draft.rows=16;draft.autofocus=true;
   draft.setAttribute('aria-labelledby',heading.id);draft.setAttribute('aria-describedby',hint.id);
   draft.value=lessonContextMarkdown(data,outcome.value,notePlain,input.value.trim());
   const info=el('p','','pp-feedback-status');info.setAttribute('role','status');
   const bar=el('div',undefined,'mb-dialog-actions');
   const back=btn(contextText('back')),confirmCopy=btn(contextText('copy'),true);
   bar.append(back,confirmCopy);preview.append(heading,hint,draft,info,bar);
   back.onclick=()=>preview.close();
   draft.oninput=()=>{info.textContent='';confirmCopy.disabled=!draft.value.trim();};
   confirmCopy.onclick=async()=>{
    try{await navigator.clipboard.writeText(draft.value);info.textContent=contextText('success');}
    catch{info.textContent=contextText('fallback');draft.focus();draft.select();}
   };
   preview.addEventListener('close',()=>{preview.remove();context.focus();},{once:true});
   document.body.append(preview);preview.showModal();draft.setSelectionRange(0,0);
  }catch{message(contextText('error'),true);}
  finally{busy=false;controls();}
 };
 copy.onclick=async()=>{
  if(!loaded||busy||notesBusy||!validateOutcome())return;
  if(!notesOk){message(window.ppSharedMessage?.('feedback.notesRequiredForCopy')??feedbackTr('Lesson notes are unavailable. Select Retry notes, then copy again.','Заметки урока недоступны. Повторите загрузку заметок, затем копирование.'),true);return;}
  if(!await refreshNotes({quiet:true})||!notesOk||closed){if(!closed)message(feedbackTr('Cannot copy until lesson notes are loaded.','Для копирования необходимо загрузить заметки урока.'),true);return;}
  const values={student:studentLabel,date:lesson.date,time:displayTime(lesson.time||''),title:materialTitle,outcome:outcome.selectedOptions[0].textContent,notes:notePlain,feedback:input.value};
  const plain=lessonFeedbackPlain(values);
  try{
   await navigator.clipboard.writeText(plain);
   message(feedbackTr('Copied to clipboard.','Скопировано в буфер обмена.'));
  }catch{const manual=el('textarea');manual.readOnly=true;manual.value=plain;manual.setAttribute('aria-label',feedbackTr('Copy manually','Скопировать вручную'));status.replaceChildren(el('span',feedbackTr('Clipboard unavailable. Copy the text below.','Буфер обмена недоступен. Скопируйте текст ниже.')),manual);manual.select();}
 };
 try{
  const {data:auth,error:authError}=await supabaseClient.auth.getUser();if(authError||!auth?.user)throw authError||Error('Not signed in');
  teacherId=auth.user.id;if(closed)return;
  const eligible=await getEligibleFeedbackIds([lessonId]);if(closed)return;
  if(!eligible.has(String(lessonId))){notes.textContent=feedbackTr('Finish the live lesson before adding feedback','Сначала завершите онлайн-занятие');return;}
  const {data,error}=await supabaseClient.from('lesson_feedback').select('outcome,teacher_feedback').eq('teacher_id',teacherId).eq('lesson_id',lessonId).maybeSingle();
  if(error)throw error;if(closed)return;
  initial={outcome:data?.outcome||'',teacher_feedback:data?.teacher_feedback||''};outcome.value=initial.outcome;input.value=initial.teacher_feedback;loaded=true;controls();
  await refreshNotes();
 }catch(e){if(!closed){notes.textContent=feedbackTr('Feedback could not be loaded.','Не удалось загрузить отзыв.');message(feedbackTr('Close and reopen to retry.','Закройте и откройте окно повторно.'));}}
}

// Called only after the teacher's explicit, confirmed Classroom completion.
// Resolve the real calendar lesson; never guess by date or material title.
function returnToCalendarAfterLesson(){
 switchTab('calendar');
 void loadData().then(()=>{renderDashboard();renderWeek();renderDay();renderStudents();}).catch(error=>console.warn('Calendar refresh after lesson:',error));
}
async function openFinishedLessonFeedback(sessionId,studentId){
 const {data:session,error}=await supabaseClient.from('live_sessions').select('calendar_lesson_id,status').eq('id',sessionId).single();
 if(error)throw error;
 if(session?.status!=='completed'||session.calendar_lesson_id==null){console.warn('Feedback unavailable: session not completed or no calendar link');return false;}
 const {data:lesson,error:lessonError}=await supabaseClient.from('lessons').select('id,student_id,group_id,date,time,status').eq('id',session.calendar_lesson_id).single();
 if(lessonError)throw lessonError;
 if(lesson?.status!=='conducted'||!students.some(s=>String(s.id)===String(studentId))){console.warn('Feedback unavailable: calendar status or student unavailable',lesson?.status);return false;}
 // The existing dialog is shown synchronously before its first network await.
 void openLessonFeedback(String(lesson.id),studentId,null,{lesson,onExit:returnToCalendarAfterLesson});
 return !!document.querySelector('dialog.pp-lesson-feedback[open]');
}
