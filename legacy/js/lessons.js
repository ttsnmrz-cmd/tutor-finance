function lessonMembersFor(l){
  return lessonMembers.filter(
    m=>String(m.lesson_id)===String(l.id)
  );
}

function studentsForLesson(l){
  return lessonMembersFor(l)
    .map(m=>students.find(
      s=>String(s.id)===String(m.student_id)
    ))
    .filter(Boolean);
}

function lessonTitle(l){
  if(l.group_id){
    const g=groups.find(
      x=>String(x.id)===String(l.group_id)
    );

    const names=studentsForLesson(l)
      .map(s=>s.name);

    return g
      ?g.name+(names.length?' ('+names.join(', ')+')':'')
      :names.join(', ');
  }

  return l.student;
}

function lessonPriceTotal(l){
  if(l.group_id){
    const members=lessonMembersFor(l);

    if(members.length){
      return members.reduce(
        (a,m)=>{
          if(m.charged===false){
            return a;
          }

          return a+
            Number(
              m.price??
              students.find(
                s=>String(s.id)===String(m.student_id)
              )?.price??
              0
            );
        },
        0
      );
    }

    return students
      .filter(
        s=>
          !s.archived&&
          String(s.group_id)===String(l.group_id)
      )
      .reduce(
        (a,s)=>a+Number(s.price??0),
        0
      );
  }

  return Number(l.price||0);
}
// Keep the original lesson tariff; cancellation changes the effective charge, not the tariff.
function syncLessonPriceStatus(){
  const price=document.getElementById('edit-price'),status=document.getElementById('edit-status'),student=document.getElementById('edit-student');
  if(!price||!status||!student)return;
  const free=status.value==='cancelled_free',group=student.value.startsWith('group:');
  if(free){
    if(price.dataset.noCharge!=='true')price.dataset.originalPrice=price.value;
    price.value='0';price.dataset.noCharge='true';price.disabled=true;
  }else{
    if(price.dataset.noCharge==='true')price.value=price.dataset.originalPrice??'';
    delete price.dataset.noCharge;delete price.dataset.originalPrice;
    price.disabled=group;
  }
  const breakdown=document.getElementById('group-price-breakdown');
  const label=document.getElementById('edit-price-currency');
  const [kind,id]=student.value.split(':');
  if(kind==='group'){
    const existing=lessons.find(l=>String(l.id)===document.getElementById('edit-id').value);
    const parts=existing?lessonCurrencyParts(existing,free):students.filter(s=>!s.archived&&String(s.group_id)===id).map(s=>({amount:free?0:s.price,currency:s.currency,name:s.name}));
    const currencies=new Set(parts.map(p=>currencyCode(p.currency)));
    const mixed=currencies.size>1;
    price.hidden=mixed;
    if(label)label.textContent=mixed?'':currencies.size?' ('+[...currencies][0]+')':'';
    if(breakdown){const detail=parts.map(p=>(p.name?p.name+': ':'')+money(p.amount,p.currency)).join(' · ');breakdown.textContent=parts.length?detail+(parts.length>currencies.size?' = '+moneyTotals(parts):''):calendarText('emptyGroup');breakdown.classList.remove('hidden');}
  }else{
    price.hidden=false;
    if(label)label.textContent=id?' ('+currencyCode(studentById(id)?.currency)+')':'';
    breakdown?.classList.add('hidden');
  }
  if(breakdown)breakdown.classList.toggle('pp-no-charge-breakdown',free);
}
function initLessonPriceStatus(value){
  const price=document.getElementById('edit-price'),status=document.getElementById('edit-status');
  delete price.dataset.noCharge;delete price.dataset.originalPrice;
  price.value=String(value??'');
  status.onchange=syncLessonPriceStatus;
  syncLessonPriceStatus();
}
function updateNewLessonPrice(value){
  const price=document.getElementById('edit-price');
  if(price.dataset.noCharge==='true')price.dataset.originalPrice=String(value??'');
  else price.value=String(value??'');
  syncLessonPriceStatus();
}
function lessonPriceForSave(){
  const price=document.getElementById('edit-price');
  return Number(price.dataset.noCharge==='true'?price.dataset.originalPrice??0:price.value);
}
let lessonDatePickerMonth=null;
function lessonWeekdays(){
  const fmt=new Intl.DateTimeFormat(lessonDateLocale(),{weekday:'short'});
  return Array.from({length:7},(_,i)=>fmt.format(new Date(2024,0,1+i)));
}
function localizeLessonEditor(){
  const modal=document.getElementById('lesson-modal');
  if(!modal)return;
  const editing=!!document.getElementById('edit-id')?.value;
  const title=modal.querySelector('#lesson-modal-title');
  if(title)title.textContent=calendarText(editing?'editLesson':'new');
  const save=modal.querySelector('#save-lesson-btn');
  if(save&&!save.disabled)save.textContent=calendarText('save')+(editing?' ▾':'');
  const comment=modal.querySelector('#edit-comment');
  if(comment)comment.placeholder=calendarText('example');
  modal.querySelector('[onclick="closeLessonModal()"]')?.setAttribute('aria-label',calendarText('close'));
  const days=lessonWeekdays();
  modal.querySelectorAll('.rec-day').forEach(el=>el.nextSibling.textContent=' '+days[(Number(el.value)+6)%7]);
  modal.querySelectorAll('#edit-status option').forEach(el=>{
    const key={cancelled_free:'cancelledFree',cancelled_charge:'cancelledCharge'}[el.value]||el.value;
    el.textContent=calendarText(key);
  });
}
window.addEventListener('profiprofit:language',localizeLessonEditor);
function lessonDateParts(v){const [y,m,d]=String(v||'').split('-').map(Number);return {y,m,d};}
function lessonDateISO(y,m,d){return String(y).padStart(4,'0')+'-'+String(m).padStart(2,'0')+'-'+String(d).padStart(2,'0');}
function lessonDateLocale(){return ({en:'en-US',pl:'pl-PL'})[window.getLanguage?.()]||'ru-RU';}
function setLessonDate(v){const input=document.getElementById('edit-date');if(!input)return;input.value=v||'';const p=lessonDateParts(input.value),label=document.getElementById('lesson-date-label');if(label)label.textContent=p.y&&p.m&&p.d?String(p.d).padStart(2,'0')+'.'+String(p.m).padStart(2,'0')+'.'+p.y:calendarText('date');if(input.value)lessonDatePickerMonth=new Date(p.y,p.m-1,1);renderLessonDatePicker();}
function toggleLessonDatePicker(){const box=document.getElementById('lesson-date-picker');if(!box)return;if(box.classList.contains('hidden')){const p=lessonDateParts(document.getElementById('edit-date').value);if(!lessonDatePickerMonth)lessonDatePickerMonth=new Date(p.y||new Date().getFullYear(),(p.m||new Date().getMonth()+1)-1,1);renderLessonDatePicker();box.classList.remove('hidden');}else box.classList.add('hidden');}
function closeLessonDatePicker(){document.getElementById('lesson-date-picker')?.classList.add('hidden');}
function changeLessonDateMonth(n){if(!lessonDatePickerMonth)lessonDatePickerMonth=new Date();lessonDatePickerMonth.setMonth(lessonDatePickerMonth.getMonth()+n);renderLessonDatePicker();}
function chooseLessonDate(v){setLessonDate(v);clearCorrectedLessonField('lesson-date-display');closeLessonDatePicker();}
function selectLessonDateToday(){const n=new Date();chooseLessonDate(lessonDateISO(n.getFullYear(),n.getMonth()+1,n.getDate()));}
function renderLessonDatePicker(){const me=document.getElementById('lesson-date-month'),de=document.getElementById('lesson-date-days'),we=document.getElementById('lesson-date-weekdays');if(!me||!de||!we||!lessonDatePickerMonth)return;const lang=lessonDateLocale(),y=lessonDatePickerMonth.getFullYear(),m=lessonDatePickerMonth.getMonth();me.textContent=lessonDatePickerMonth.toLocaleDateString(lang,{month:'long',year:'numeric'});we.innerHTML=lessonWeekdays().map(x=>'<span>'+x+'</span>').join('');const off=(new Date(y,m,1).getDay()+6)%7,cnt=new Date(y,m+1,0).getDate(),prev=new Date(y,m,0).getDate(),sel=document.getElementById('edit-date').value,now=new Date();let out='';for(let i=0;i<42;i++){let d,mm,yy,other=false;if(i<off){d=prev-off+i+1;mm=m===0?12:m;yy=m===0?y-1:y;other=true;}else if(i>=off+cnt){d=i-off-cnt+1;mm=m===11?1:m+2;yy=m===11?y+1:y;other=true;}else{d=i-off+1;mm=m+1;yy=y;}const key=lessonDateISO(yy,mm,d),today=yy===now.getFullYear()&&mm===now.getMonth()+1&&d===now.getDate();out+='<button type="button" class="lesson-date-cell'+(other?' is-outside':'')+(key===sel?' is-selected':'')+(today?' is-today':'')+'" onclick="chooseLessonDate(\''+key+'\')">'+d+'</button>';}de.innerHTML=out;document.getElementById('lesson-date-today').textContent=calendarText('today');document.getElementById('lesson-date-close').textContent=calendarText('done');}
function openNewLessonForDate(date,time='11:00'){
  fillStudentSelects();

  document
    .getElementById('edit-student')
    ?.removeEventListener(
      'change',
      updateLessonGroupButton
    );

  document
    .getElementById('edit-student')
    ?.addEventListener(
      'change',
      updateLessonGroupButton
    );

  timeOptions();

  document.getElementById('edit-id').value='';
  document.getElementById('calendar-live-open')?.classList.add('hidden');
  setLessonDate(date||selectedDate);
  document.getElementById('edit-duration').value=String(getTeacherLessonDuration());

  setTime(time);

  document.getElementById('edit-status').innerHTML=
    Object.entries(statusLabels)
      .map(
        ([k,v])=>
          '<option value="'+k+'">'+v+'</option>'
      )
      .join('');

  document.getElementById(
    'edit-status'
  ).value='pending';

  const select=document.getElementById('edit-student');
  select.prepend(new Option(calendarText('studentPlaceholder'),''));
  select.value='';
  initLessonPriceStatus('');
  select.onchange=()=>{if(document.getElementById('edit-id').value)return;const [kind,id]=select.value.split(':');const price=kind==='student'?students.find(s=>String(s.id)===id)?.price:kind==='group'?students.filter(s=>!s.archived&&String(s.group_id)===id).reduce((sum,s)=>sum+Number(s.price||0),0):null;updateNewLessonPrice(price);};

  document.getElementById(
    'edit-comment'
  ).value='';

  updateLessonGroupButton();

  document.getElementById(
    'recurring-box'
  ).classList.remove('hidden');

  document.getElementById(
    'edit-recurring'
  ).checked=false;

  toggleRecurring();

  document
    .querySelectorAll('.rec-day')
    .forEach(x=>x.checked=false);

  document.getElementById(
    'lesson-modal-title'
  ).textContent=calendarText('new');

  const saveButton=document.getElementById('save-lesson-btn');
  if(saveButton){
    saveButton.onclick=()=>saveLesson('one');
    saveButton.textContent=calendarText('save');
  }
  closeLessonSaveMenu();

  document.getElementById(
    'lesson-delete-menu'
  )?.classList.add('hidden');

  document.getElementById(
    'lesson-delete-dropdown'
  )?.classList.add('hidden');

  document.getElementById(
    'lesson-group-members'
  )?.classList.add('hidden');

  resetLessonValidation();
  localizeLessonEditor();
  showModal('lesson-modal');
}
function openEditLesson(id){
  const l=lessons.find(
    x=>String(x.id)===String(id)
  );

  if(!l)return;

  fillStudentSelects();

  document
    .getElementById('edit-student')
    ?.removeEventListener(
      'change',
      updateLessonGroupButton
    );

  document
    .getElementById('edit-student')
    ?.addEventListener(
      'change',
      updateLessonGroupButton
    );

  timeOptions();

  document.getElementById('edit-id').value=l.id;
  document.getElementById('calendar-live-open')?.classList.remove('hidden');

  document.getElementById('delete-follow-btn')?.classList.toggle('hidden',!!l.group_id||l.type==='group');
  const linkedStudent=l.student_id?students.find(x=>String(x.id)===String(l.student_id)):null;
  const legacyMatches=students.filter(x=>x.name===l.student);
  document.getElementById('edit-student').value=
    l.group_id?'group:'+l.group_id:
    linkedStudent?'student:'+linkedStudent.id:
    !l.student_id&&legacyMatches.length===1?'student:'+legacyMatches[0].id:
    '';

  const displayDateTime=lessonDateTimeInTimezone(l,getTeacherTimezone());
  setLessonDate(displayDateTime.date);

  document.getElementById(
    'edit-duration'
  ).value=String(l.duration||60);

  setTime(displayDateTime.time||'11:00');

  const priceEl=document.getElementById(
    'edit-price'
  );

  priceEl.value=
    String(
      l.group_id
        ?lessonPriceTotal(l)
        :l.price??40
    );

  priceEl.disabled=!!l.group_id;

  document.getElementById(
    'edit-status'
  ).innerHTML=
    Object.entries(statusLabels)
      .map(
        ([k,v])=>
          '<option value="'+k+'">'+v+'</option>'
      )
      .join('');

  document.getElementById(
    'edit-status'
  ).value=l.status||'pending';
  initLessonPriceStatus(priceEl.value);
  document.getElementById('edit-student').onchange=syncLessonPriceStatus;

  document.getElementById(
    'edit-comment'
  ).value=l.comment||'';

  updateLessonGroupButton();

  document.getElementById(
    'recurring-box'
  ).classList.remove('hidden');

  document.getElementById('edit-recurring').checked=false;
  document.querySelectorAll('.rec-day').forEach(x=>x.checked=false);
  toggleRecurring();

  const saveButton=document.getElementById('save-lesson-btn');
  if(saveButton){
    saveButton.onclick=toggleLessonSaveMenu;
    saveButton.textContent=calendarText('save')+' ▾';
  }
  closeLessonSaveMenu();

  document.getElementById(
    'lesson-delete-menu'
  )?.classList.remove('hidden');

  document.getElementById(
    'lesson-delete-dropdown'
  )?.classList.add('hidden');

  document.getElementById(
    'lesson-modal-title'
  ).textContent=calendarText('editLesson');

  resetLessonValidation();
  localizeLessonEditor();
  showModal('lesson-modal');
}
function priceOptions(value){
  return String(value??40);
}

function timeOptions(){
  document.getElementById('edit-hour').innerHTML=
    Array.from(
      {length:17},
      (_,i)=>{
        const h=i+7;

        return `<option value="${String(h).padStart(2,'0')}">${String(h).padStart(2,'0')}</option>`;
      }
    ).join('');

  document.getElementById('edit-minute').innerHTML=
    Array.from(
      {length:12},
      (_,i)=>{
        const m=i*5;

        return `<option value="${String(m).padStart(2,'0')}">${String(m).padStart(2,'0')}</option>`;
      }
    ).join('');
}

function setTime(v){
  let x=String(v||'11:00')
    .replace('.',':')
    .split(':');

  document.getElementById('edit-hour').value=
    String(Number(x[0]||11)).padStart(2,'0');

  document.getElementById('edit-minute').value=
    String(x[1]||'00').padStart(2,'0');
}

function getTime(){
  return document.getElementById('edit-hour').value+
    ':'+
    document.getElementById('edit-minute').value;
}
function toggleRecurring(){
  document.getElementById(
    'recurring-days'
  ).classList.toggle(
    'hidden',
    !document.getElementById(
      'edit-recurring'
    ).checked
  );
}

function toggleLessonSaveMenu(){
  document.getElementById('lesson-save-dropdown')?.classList.toggle('hidden');
}
function closeLessonSaveMenu(){
  document.getElementById('lesson-save-dropdown')?.classList.add('hidden');
}

let pendingEmptyGroupLesson=null;

async function createOneGroupLesson(
  groupId,
  date,
  time,
  duration,
  status,
  targets,
  comment=null,
  teacherId=null,
  seriesId=null
){
  if(!teacherId){
    const {data:{user},error:userError}=await supabaseClient.auth.getUser();
    if(userError||!user)throw new Error('Пользователь не авторизован');
    teacherId=user.id;
  }

  const group=groups.find(
    g=>String(g.id)===String(groupId)
  );

  const total=groupLegacyPrice(targets.map(s=>({amount:s.price,currency:s.currency})));

  const data=await db(
    '/lessons',
    {
      method:'POST',
      headers:{
        ...headers,
        Prefer:'return=representation'
      },
      body:JSON.stringify({
        student:group?.name||'',
        group_id:groupId,
        series_id:seriesId,
        date,
        time,
        timezone:getTeacherTimezone(),
        price:total,
        status,
        duration,
        comment,
        teacher_id:teacherId
      })
    }
  );

  const lesson=data?.[0];

  if(!lesson){
    throw new Error(
      'Не удалось создать групповое занятие'
    );
  }

  for(const st of targets){
    await db(
      '/lesson_members',
      {
        method:'POST',
        headers:{
          ...headers,
          Prefer:'return=minimal'
        },
        body:JSON.stringify({
          lesson_id:lesson.id,
          student_id:st.id,
          price:Number(st.price??0),
          charged:true,
          teacher_id:teacherId
        })
      }
    );
  }

  return lesson;
}
async function renderGroupChargeExceptions(l){
  const box=document.getElementById(
    'group-charge-exceptions'
  );

  const list=document.getElementById(
    'group-charge-exceptions-list'
  );

  if(!box||!list)return;

  if(!l||!l.group_id){
    box.classList.add('hidden');
    list.innerHTML='';
    return;
  }

  const members=lessonMembersFor(l);

  if(!members.length){
    box.classList.add('hidden');
    list.innerHTML='';
    return;
  }

  box.classList.remove('hidden');

  list.innerHTML=members.map(m=>{
    const s=students.find(
      x=>String(x.id)===String(m.student_id)
    );

    if(!s)return '';

    const checked=m.charged!==false;

    return '<label class="flex items-center justify-between gap-3 py-2 cursor-pointer">'+
      '<span>'+
      esc(s.name)+
      ' <span class="text-xs text-slate-500">'+
      money(m.price??s.price??0,m.currency??s.currency)+
      '</span></span>'+
      '<input type="checkbox" class="group-charge-checkbox w-4 h-4" data-member-id="'+
      esc(m.id)+
      '" '+
      (checked?'checked':'')+
      '>'+
      '</label>';
  }).join('');
}

async function saveGroupChargeExceptions(l){
  if(!l?.group_id)return;

  const boxes=[
    ...document.querySelectorAll(
      '.group-charge-checkbox'
    )
  ];

  for(const box of boxes){
    await db(
      '/lesson_members?id=eq.'+
      encodeURIComponent(
        box.dataset.memberId
      ),
      {
        method:'PATCH',
        headers:{
          ...headers,
          Prefer:'return=minimal'
        },
        body:JSON.stringify({
          charged:box.checked
        })
      }
    );
  }
}

function lessonValidationFields(){
 const lang=(typeof getLanguage==='function'?getLanguage():document.documentElement.lang)||'ru';
 const msg=(en,ru,pl)=>lang==='en'?en:lang==='pl'?pl:ru;
 const fields=[
  {id:'edit-student',valid:el=>!!el.value,message:msg('Select a student or group.','Выберите ученика или группу.','Wybierz ucznia lub grupę.')},
  {id:'lesson-date-display',valid:()=>!!document.getElementById('edit-date')?.value,message:msg('Select a date.','Выберите дату.','Wybierz datę.')},
  {id:'edit-duration',valid:el=>Number.isFinite(Number(el.value))&&Number(el.value)>0,message:msg('Enter a duration greater than zero.','Укажите длительность больше нуля.','Wpisz czas trwania większy od zera.')}
 ];
 return fields.map(field=>({...field,el:document.getElementById(field.id)})).filter(field=>field.el);
}
function setLessonFieldError(field,visible){
 const el=field.el,id=field.id+'-validation';
 let note=document.getElementById(id);
 const described=(el.getAttribute('aria-describedby')||'').split(/\s+/).filter(x=>x&&x!==id);
 if(visible){
  if(!note){note=document.createElement('span');note.id=id;note.className='pp-lesson-field-error';note.setAttribute('role','alert');(field.id==='edit-duration'?el.parentElement:el).insertAdjacentElement('afterend',note);}
  note.textContent=field.message;el.setAttribute('aria-invalid','true');described.push(id);
 }else{note?.remove();el.removeAttribute('aria-invalid');}
 if(described.length)el.setAttribute('aria-describedby',described.join(' '));else el.removeAttribute('aria-describedby');
}
function resetLessonValidation(){for(const field of lessonValidationFields())setLessonFieldError(field,false);}
function clearCorrectedLessonField(id){const field=lessonValidationFields().find(x=>x.id===id);if(field&&field.el.getAttribute('aria-invalid')==='true'&&field.valid(field.el))setLessonFieldError(field,false);}
function validateLessonForm(){
 let first=null;
 for(const field of lessonValidationFields()){const invalid=!field.valid(field.el);setLessonFieldError(field,invalid);if(invalid&&!first)first=field.el;}
 if(first){first.focus();return false;}return true;
}
document.addEventListener('input',event=>{if(event.target?.closest?.('#lesson-modal'))clearCorrectedLessonField(event.target.id);});
document.addEventListener('change',event=>{if(event.target?.closest?.('#lesson-modal'))clearCorrectedLessonField(event.target.id);});

let lessonSaveInProgress=false;

async function saveLesson(scope='one'){
  if(lessonSaveInProgress||!validateLessonForm())return;
  lessonSaveInProgress=true;
  const saveButton=document.getElementById('save-lesson-btn');
  const originalButtonText=saveButton?.textContent||calendarText('save');
  if(saveButton){
    saveButton.disabled=true;
    saveButton.textContent=calendarText('saving');
    saveButton.classList.add('opacity-60','cursor-not-allowed');
  }
  const fail=key=>{throw Object.assign(new Error(key),{calendarKey:key});};
  try{
    const notificationLessonIds=[];
    let notificationEvent=null;
    const id=document.getElementById('edit-id').value;
    const studentValue=document.getElementById('edit-student').value;
    const date=document.getElementById('edit-date').value;
    const time=getTime();

    const duration=Number(
      document.getElementById('edit-duration').value
    );

    const price=lessonPriceForSave();

    const status=document.getElementById('edit-status').value;

    const comment=
      document.getElementById('edit-comment').value.trim()||null;

    if(!studentValue||!date||!Number.isFinite(duration)||duration<=0)return;

    const {data:userData,error:userError}=
      await supabaseClient.auth.getUser();

    if(userError||!userData?.user?.id){
      fail('session');
    }

    const teacherId=userData.user.id;

    if(id){
      const l=lessons.find(
        x=>String(x.id)===String(id)
      );

      const groupId=l?.group_id||null;
      const originalDate=l?.date;
      const originalTime=l?.time;
      const originalStatus=l?.status;
      const isCancellation=status==='cancelled_charge'||status==='cancelled_free';
      const scheduleChanged=!!l&&(String(originalDate)!==String(date)||String(originalTime).slice(0,5)!==String(time).slice(0,5)||((isCancellation||status==='rescheduled')&&originalStatus!==status));
      if(scheduleChanged){
        notificationEvent=isCancellation?'cancelled':status==='rescheduled'?'rescheduled':'updated';
        notificationLessonIds.push(String(id));
      }
      const repeatEnabled=document.getElementById('edit-recurring')?.checked;
      const selectedRepeatDays=[...document.querySelectorAll('.rec-day:checked')].map(x=>Number(x.value));
      if(scope==='following'&&!l?.series_id){
        fail('noSeries');
      }
      if(repeatEnabled&&!selectedRepeatDays.length){
        fail('weekday');
      }
      const following=scope==='following'
        ?lessons.filter(x=>{
            if(String(x.id)===String(id)||x.date<l.date)return false;
            if(!l.series_id||String(x.series_id)!==String(l.series_id))return false;
            if(!repeatEnabled)return true;
            const parts=String(x.date).split('-').map(Number);
            const weekday=new Date(parts[0],parts[1]-1,parts[2]).getDay();
            return selectedRepeatDays.includes(weekday);
          })
        :[];

      if(scope==='following'&&!await calendarConfirm(calendarText('saveMany',{count:following.length})))return;

      if(scope==='following'&&scheduleChanged){
        following.forEach(x=>notificationLessonIds.push(String(x.id)));
      }
      if(groupId){
        await db(
          '/lessons?id=eq.'+
          encodeURIComponent(id),
          {
            method:'PATCH',
            headers:{
              ...headers,
              Prefer:'return=minimal'
            },
            body:JSON.stringify({
              student:
                groups.find(
                  g=>String(g.id)===String(groupId)
                )?.name||l.student,
              date,
              time,
              timezone:getTeacherTimezone(),
              price:l.price,
              status,
              duration,
              comment
            })
          }
        );

        await saveGroupChargeExceptions(l);

        await Promise.all(following.map(future=>
          db('/lessons?id=eq.'+encodeURIComponent(future.id),{
            method:'PATCH',
            headers:{...headers,Prefer:'return=minimal'},
            body:JSON.stringify({time,timezone:getTeacherTimezone(),duration,comment})
          })
        ));
      }else{
        const individualStudentId=studentValue.startsWith('student:')?studentValue.slice(8):'';
        const individualStudent=students.find(s=>String(s.id)===String(individualStudentId));
        if(!individualStudent)fail('chooseStudent');
        if(l.student_id&&String(l.student_id)!==String(individualStudent.id)&&
          (l.currency??studentById(l.student_id)?.currency??null)!==(individualStudent.currency??null)){
          throw new Error(window.ppSharedMessage?.('students.currencyReassign')??'Create a new lesson when changing to a student with a different currency.');
        }
        await db(
          '/lessons?id=eq.'+
          encodeURIComponent(id),
          {
            method:'PATCH',
            headers:{
              ...headers,
              Prefer:'return=minimal'
            },
            body:JSON.stringify({
              student:individualStudent.name,
              student_id:individualStudent.id,
              date,
              time,
              timezone:getTeacherTimezone(),
              price,
              status,
              duration,
              comment
            })
          }
        );

        await Promise.all(following.map(future=>
          db('/lessons?id=eq.'+encodeURIComponent(future.id),{
            method:'PATCH',
            headers:{...headers,Prefer:'return=minimal'},
            body:JSON.stringify({student:individualStudent.name,student_id:individualStudent.id,time,timezone:getTeacherTimezone(),price,duration,comment})
          })
        ));
      }
    }else{
      const groupId=
        studentValue.startsWith('group:')
          ?studentValue.slice(6)
          :null;
      const individualStudentId=studentValue.startsWith('student:')?studentValue.slice(8):'';
      const individualStudent=students.find(s=>String(s.id)===String(individualStudentId));
      if(!groupId&&!individualStudent)fail('chooseStudent');

      const group=groupId
        ?groups.find(
          g=>String(g.id)===String(groupId)
        )
        :null;

      const targets=group
        ?students.filter(
          s=>
            !s.archived&&
            String(s.group_id)===String(groupId)
        )
        :[];

      if(group&&!targets.length){
        const recurring=document.getElementById('edit-recurring').checked;
        const seriesId=recurring?crypto.randomUUID():null;
        pendingEmptyGroupLesson={
          groupId,
          date,
          time,
          duration,
          status,
          comment,
          seriesId,
          recurring,
          days:[
            ...document.querySelectorAll(
              '.rec-day:checked'
            )
          ].map(x=>Number(x.value))
        };

        closeLessonModal();
        openEmptyGroupMembersPicker(groupId);
        return;
      }

      if(group){
        const recurring=document.getElementById('edit-recurring').checked;
        const seriesId=recurring?crypto.randomUUID():null;
        if(recurring){
          let days=[
            ...document.querySelectorAll(
              '.rec-day:checked'
            )
          ].map(x=>Number(x.value));

          if(!days.length){
            days=[
              new Date(
                date+'T00:00:00'
              ).getDay()
            ];
          }

          let cur=new Date(
            date+'T00:00:00'
          );

          for(let i=0;i<90;i++){
            if(days.includes(cur.getDay())){
              const createdLesson=await createOneGroupLesson(
                groupId,
                localISO(cur),
                time,
                duration,
                'pending',
                targets,
                comment,
                teacherId,
                seriesId
              );
              if(createdLesson?.id)notificationLessonIds.push(String(createdLesson.id));
            }

            cur.setDate(
              cur.getDate()+1
            );
          }
        }else{
          const createdLesson=await createOneGroupLesson(
            groupId,
            date,
            time,
            duration,
            status,
            targets,
            comment,
            teacherId,
            null
          );
          if(createdLesson?.id)notificationLessonIds.push(String(createdLesson.id));
        }
      }else{
        const recurring=document.getElementById('edit-recurring').checked;
        const seriesId=recurring?crypto.randomUUID():null;
        if(recurring){
          const days=[...document.querySelectorAll('.rec-day:checked')].map(x=>Number(x.value));
          const selectedDays=days.length?days:[new Date(date+'T00:00:00').getDay()];
          const cur=new Date(date+'T00:00:00');
          for(let i=0;i<90;i++){
            if(selectedDays.includes(cur.getDay())){
              const created=await db('/lessons',{
                method:'POST',
                headers:{...headers,Prefer:'return=representation'},
                body:JSON.stringify({student:individualStudent.name,student_id:individualStudent.id,series_id:seriesId,date:localISO(cur),time,timezone:getTeacherTimezone(),price,status:'pending',duration,comment,teacher_id:teacherId})
              });
              if(created?.[0]?.id)notificationLessonIds.push(String(created[0].id));
            }
            cur.setDate(cur.getDate()+1);
          }
        }else{
          const created=await db('/lessons',{
            method:'POST',
            headers:{...headers,Prefer:'return=representation'},
            body:JSON.stringify({student:individualStudent.name,student_id:individualStudent.id,date,time,timezone:getTeacherTimezone(),price,status,duration,comment,teacher_id:teacherId})
          });
          if(created?.[0]?.id)notificationLessonIds.push(String(created[0].id));
        }
      }
    }

    // For a newly created recurring series, notify only about the first lesson.
    // Sending one Telegram message for every generated occurrence would spam students.
    if(!id&&document.getElementById('edit-recurring')?.checked&&notificationLessonIds.length>1){
      notificationLessonIds.splice(1);
    }

    closeLessonModal();

    // Resolve recipients from the saved lessons and their actual membership.
    await loadData();
    await notifyEligibleLessonChanges(notificationLessonIds,notificationEvent||'created');

    // Rebuild the embedded Students > Lessons history after a status/price edit.
    // Calendar repaint alone leaves the previous badge and charged amount visible.
    renderStudents();
    renderWeek();
    renderDay();

  }catch(e){
    calendarError(e.calendarKey||'saveError');
  }finally{
    lessonSaveInProgress=false;
    if(saveButton){
      saveButton.disabled=false;
      saveButton.textContent=originalButtonText;
      saveButton.classList.remove('opacity-60','cursor-not-allowed');
    }
  }
}