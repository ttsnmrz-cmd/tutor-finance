// The history amount and student balance must use the same charging rules.
function studentLessonChargedAmount(l,s){
  if(!charge.has(l.status))return 0;
  if(!l.group_id)return Number(l.price||0);
  const member=lessonMembers.find(m=>String(m.lesson_id)===String(l.id)&&String(m.student_id)===String(s.id));
  return member&&member.charged!==false?Number(member.price??s.price??0):0;
}

function studentLessonHistoryAmount(l,s){
  const amount=studentLessonChargedAmount(l,s);
  const member=l.group_id?lessonMembers.find(m=>String(m.lesson_id)===String(l.id)&&String(m.student_id)===String(s.id)):null;
  const price=l.group_id?Number(member?.price??s.price??0):Number(l.price||0);
  const en=window.getLanguage?.()==='en';
  const label=charge.has(l.status)&&(!l.group_id||member&&member.charged!==false)?(window.ppSharedMessage?.('students.amountCharged')??(en?'Amount charged':'Списано')):(window.ppSharedMessage?.('students.notCharged')??(en?'Not charged':'Не списано'));
  const planned=['pending','scheduled'].includes(l.status);
  const currency=member?.currency??l.currency??s.currency;
  const title=label+(planned?' · '+((window.ppSharedMessage?.('students.plannedPrice')??(en?'Planned lesson price:':'Плановая стоимость занятия:'))+' ')+money(price,currency):'');
  return '<strong title="'+esc(title)+'" aria-label="'+esc(label+': '+money(amount,currency))+'">'+esc(money(amount,currency))+'</strong>';
}

function countConductedStudentLessons(ls,now=Date.now()){
  return ls.filter(l=>{
    if(l.status!=='conducted')return false;
    const end=lessonEndTimestamp(l);
    return Number.isFinite(end)&&end<=now;
  }).length;
}

function studentStats(s){
  const groupLessonIds=new Set(
    lessonMembers
      .filter(m=>String(m.student_id)===String(s.id))
      .map(m=>String(m.lesson_id))
  );

  const ls=lessons.filter(
    l=>(!l.group_id&&String(l.student_id||'')===String(s.id))||groupLessonIds.has(String(l.id))
  );

  const income=payments
    .filter(p=>String(p.student_id||'')===String(s.id))
    .reduce((a,p)=>a+Number(p.amount||0),0);

  const expenses=ls.reduce((sum,l)=>sum+studentLessonChargedAmount(l,s),0);

  return{
    ls,
    income,
    expenses,
    bal:income-expenses
  };
}

function studentGroup(id){
  const s=students.find(x=>String(x.id)===String(id));
  return groups.find(g=>String(g.id)===String(s?.group_id));
}

function balanceClass(b){
  return b>50
    ?'balance-green'
    :b>0
      ?'balance-orange'
      :b<0
        ?'balance-red'
        :'bg-slate-50';
}

let studentSort=localStorage.getItem('student_sort')||'new';

let studentArchiveFilter='active';
function setStudentArchiveFilter(mode){studentArchiveFilter=mode;document.getElementById('student-sort-menu')?.classList.add('hidden');renderStudents();}
function toggleStudentSort(){
  const menu=document.getElementById('student-sort-menu');
  if(menu){
    menu.querySelector('[data-archive-filter]')?.remove();
    const box=document.createElement('div');box.dataset.archiveFilter='1';box.style.cssText='border-top:1px solid #827a9066;padding-top:6px;margin-top:6px';
    const ru=document.documentElement.lang==='ru';
    for(const [mode,en,label] of [['active','Active students','Активные'],['archived','Archived students','Архив'],['all','All students','Все ученики']]){
      const b=document.createElement('button');b.type='button';b.className='block w-full text-left px-3 py-2 rounded-lg';b.textContent=(studentArchiveFilter===mode?'✓ ':'')+(window.ppSharedMessage?.({active:'students.active',archived:'students.archived',all:'students.all'}[mode])??(ru?label:en));b.onclick=()=>setStudentArchiveFilter(mode);box.append(b);
    }menu.append(box);
  }
  menu?.classList.toggle('hidden');
}

function setStudentSort(mode){
  studentSort=mode;
  localStorage.setItem('student_sort',mode);
  document.getElementById('student-sort-menu')?.classList.add('hidden');
  renderStudents();
}

function sortedActiveStudents(){
  const active=students.filter(s=>studentArchiveFilter==='all'||(studentArchiveFilter==='archived'?!!s.archived:!s.archived));

  if(studentSort==='name_asc'){
    active.sort((a,b)=>String(a.name||'').localeCompare(
      String(b.name||''),
      'ru',
      {sensitivity:'base'}
    ));
  }

  if(studentSort==='name_desc'){
    active.sort((a,b)=>String(b.name||'').localeCompare(
      String(a.name||''),
      'ru',
      {sensitivity:'base'}
    ));
  }

  if(studentSort==='new'||studentSort==='old'){
    active.sort((a,b)=>{
      const ai=students.indexOf(a);
      const bi=students.indexOf(b);

      return studentSort==='new'?bi-ai:ai-bi;
    });
  }

  return active;
}

let nativeStudentListMode='students';
let nativeSelectedGroupId=null;
function sizeNativeStudentsWorkspace(){
 const section=document.getElementById('tab-students'),grid=section?.querySelector('.native-students-grid');
 if(!grid||section.classList.contains('hidden')||!grid.getClientRects().length)return;
 if(window.innerWidth<=950){grid.style.removeProperty('--pp-students-min-height');return;}
 const paddingBottom=element=>element?parseFloat(getComputedStyle(element).paddingBottom)||0:0;
 const top=grid.getBoundingClientRect().top+window.scrollY;
 const bottom=paddingBottom(section)+paddingBottom(section.closest('.native-layout'))+paddingBottom(section.closest('.native-workspace'))+4;
 grid.style.setProperty('--pp-students-min-height',Math.max(0,Math.floor(window.innerHeight-top-bottom))+'px');
}
function queueNativeStudentsWorkspaceSize(){if(typeof requestAnimationFrame==='function')requestAnimationFrame(sizeNativeStudentsWorkspace);}
window.addEventListener('resize',queueNativeStudentsWorkspaceSize);
function openStudentListAdd(){openAdd(nativeStudentListMode==='groups'?'group':'student');}
function switchNativeListTab(mode){
  nativeStudentListMode=mode==='groups'?'groups':'students';
  const studentsPanel=document.querySelector('#tab-students .native-students-panel');
  const groupsPanel=document.querySelector('#tab-students .native-groups-panel');
  studentsPanel?.classList.toggle('native-show-groups',nativeStudentListMode==='groups');
  groupsPanel?.classList.toggle('hidden',nativeStudentListMode!=='groups');
  document.getElementById('students-list')?.classList.toggle('hidden',nativeStudentListMode==='groups');
  const sort=document.querySelector('#tab-students .student-sort-wrap');
  sort?.classList.toggle('hidden',nativeStudentListMode==='groups');
  document.getElementById('native-tab-individual')?.classList.toggle('is-active',nativeStudentListMode==='students');
  document.getElementById('native-tab-groups')?.classList.toggle('is-active',nativeStudentListMode==='groups');
  const add=document.querySelector('#tab-students .student-create');
  if(add){add.title=window.ppSharedMessage?.(nativeStudentListMode==='groups'?'students.addGroup':'students.addStudent')??'Add';add.setAttribute('aria-label',add.title);}
  if(nativeStudentListMode==='groups')renderNativeGroupDetail();else renderNativeStudentDetail();
  queueNativeStudentsWorkspaceSize();
}
let nativeSelectedStudentId=null;
function renderStudents(){
  const add=document.querySelector('#tab-students .student-create');
  if(add){
    add.title=window.ppSharedMessage?.('common.add')??'Add';
    add.setAttribute('aria-label',add.title);
  }
  renderGroups();

  const show=false;
  const active=show?students.slice():sortedActiveStudents();

  if(show){
    if(studentSort==='name_asc'){
      active.sort((a,b)=>String(a.name||'').localeCompare(
        String(b.name||''),
        'ru',
        {sensitivity:'base'}
      ));
    }

    if(studentSort==='name_desc'){
      active.sort((a,b)=>String(b.name||'').localeCompare(
        String(a.name||''),
        'ru',
        {sensitivity:'base'}
      ));
    }

    if(studentSort==='new'||studentSort==='old'){
      active.sort((a,b)=>{
        const ai=students.indexOf(a);
        const bi=students.indexOf(b);

        return studentSort==='new'?bi-ai:ai-bi;
      });
    }
  }

  const c=document.getElementById('students-list');

  c.classList.add('native-divided-list');
  c.innerHTML=active.length
    ?active.map(s=>studentRow(s)).join('')
    :'<div class="py-8 text-center text-slate-400"><span data-student-message="students.empty">Учеников нет</span></div>';
  if(!active.some(s=>String(s.id)===String(nativeSelectedStudentId)))nativeSelectedStudentId=active[0]?.id||null;
  switchNativeListTab(nativeStudentListMode);
}

function studentRow(s){
  const st=studentStats(s);
  const isArchived=!!s.archived;
  const id=String(s.id);
  const selected=String(nativeSelectedStudentId)===id;
  const archiveLabel=window.ppSharedMessage?.('students.archived')??'Архив';
  return `<div class="native-student-row border rounded-2xl overflow-hidden ${isArchived?'opacity-60':''} ${selected?'is-selected':''}" data-student-id="${esc(id)}">
    <button type="button" aria-pressed="${selected}" onclick="toggleStudentDetail('${esc(id)}')" class="native-student-row-action flex cursor-pointer">
      <span class="native-student-row-name font-semibold" title="${esc(s.name)}">${esc(s.name)}</span>
      ${isArchived?`<span class="native-student-row-archive">${esc(archiveLabel)}</span>`:''}
      <span class="native-student-row-balance rounded-xl font-bold ${balanceClass(st.bal)}">${money(st.bal,s.currency)}</span>
    </button>
  </div>`;
}
function studentLessonAttendance(l,s){
  if(l.group_id){
    const m=lessonMembers.find(
      x=>String(x.lesson_id)===String(l.id)&&
      String(x.student_id)===String(s.id)
    );
    return m?.attendance_status||null;
  }

  return l.status==='cancelled_charge'
    ?'cancelled_charge'
    :l.status==='cancelled_free'
      ?'cancelled_free'
      :null;
}

function studentLessonStatusText(l,s){
  const a=studentLessonAttendance(l,s);
  const now=dateTimePartsInTimezone(new Date(),getTeacherTimezone());
  const lessonDate=String(l.date||'');
  const lessonTime=String(l.time||'23:59').slice(0,5);
  const isFuture=lessonDate>now.date||(lessonDate===now.date&&lessonTime>=now.time);

  if(a==='cancelled_charge')return isFuture?(window.ppSharedMessage?.('lessonStatus.cancelledCharge')??'Отменено — списать'):(window.ppSharedMessage?.('students.absentCharged')??'Не посетил, списать оплату');
  if(a==='cancelled_free')return isFuture?(window.ppSharedMessage?.('lessonStatus.cancelledFree')??'Отменено — не списывать'):(window.ppSharedMessage?.('students.absentFree')??'Не посетил, не списывать оплату');
  return statusLabels[l.status]||l.status;
}

function studentLessonStatusClass(l,s){
  const a=studentLessonAttendance(l,s);

  return statusClass[a]||
    statusClass[l.status]||
    'bg-slate-100 text-slate-700';
}

function toggleStudentAttendanceMenu(id){
  document.querySelectorAll('.student-attendance-menu').forEach(x=>{
    if(x.id!=='student-attendance-menu-'+id){
      x.classList.add('hidden');
    }
  });

  document
    .getElementById('student-attendance-menu-'+id)
    ?.classList.toggle('hidden');
}

async function setStudentAttendance(lessonId,studentId,status){
  try{
    const l=lessons.find(
      x=>String(x.id)===String(lessonId)
    );

    const s=students.find(
      x=>String(x.id)===String(studentId)
    );

    if(!l||!s)return;

    if(l.group_id){
      const m=lessonMembers.find(
        x=>String(x.lesson_id)===String(l.id)&&
        String(x.student_id)===String(s.id)
      );

      if(!m){
        throw new Error(
          'Ученик не добавлен в это групповое занятие'
        );
      }

      await db(
        '/lesson_members?id=eq.'+
        encodeURIComponent(m.id),
        {
          method:'PATCH',
          headers:{
            ...headers,
            Prefer:'return=minimal'
          },
          body:JSON.stringify({
            attendance_status:
              status==='conducted'?null:status,
            charged:status!=='cancelled_free'
          })
        }
      );
    }else{
      await db(
        '/lessons?id=eq.'+
        encodeURIComponent(l.id),
        {
          method:'PATCH',
          headers:{
            ...headers,
            Prefer:'return=minimal'
          },
          body:JSON.stringify({
            status:
              status==='conducted'
                ?'conducted'
                :status
          })
        }
      );
    }

    await loadData();
    renderStudents();
    renderWeek();
    renderDay();

    document
      .getElementById('detail-'+studentId)
      ?.classList.remove('hidden');

    requestAnimationFrame(
      ()=>scrollStudentLessonsToNearest(studentId)
    );

  }catch(e){
    showError(e);
  }
}

function scrollStudentLessonsToNearest(studentId){
  const box=document.getElementById(
    'student-lessons-'+studentId
  );

  if(!box)return;

  const rows=[
    ...box.querySelectorAll('[data-lesson-date]')
  ];

  if(!rows.length)return;

  const now=new Date();
  const today=localISO(now);

  const nowTime=
    String(now.getHours()).padStart(2,'0')+
    ':'+
    String(now.getMinutes()).padStart(2,'0');

  let target=rows.find(
    r=>
      r.dataset.lessonDate>today||
      (
        r.dataset.lessonDate===today&&
        (r.dataset.lessonTime||'23:59')>=nowTime
      )
  );

  if(!target){
    target=rows[rows.length-1];
  }

  box.scrollTop=Math.max(
    0,
    target.offsetTop-
    box.offsetTop-
    box.clientHeight/2+
    target.offsetHeight/2
  );
}
function studentDetail(s){
  const st=studentStats(s);
  const today=localISO(new Date());

  const lessonKey=l=>
    String(l.date)+
    (l.time
      ?'T'+String(l.time).slice(0,5)
      :'T23:59');

  const allLessons=st.ls.slice().sort(
    (a,b)=>lessonKey(a).localeCompare(lessonKey(b))
  );

  const topups=payments
    .filter(p=>String(p.student_id||'')===String(s.id))
    .sort(
      (a,b)=>String(a.date).localeCompare(String(b.date))
    );

  const lessonsHtml=allLessons.length
    ?allLessons.map(l=>{
      const now=new Date();

      const past=
        String(l.date)<today||
        (
          String(l.date)===today&&
          String(l.time||'23:59').slice(0,5)<
          String(now.getHours()).padStart(2,'0')+
          ':'+
          String(now.getMinutes()).padStart(2,'0')
        );

      const statusText=
        studentLessonStatusText(l,s);

      const statusCls=
        studentLessonStatusClass(l,s);

      return '<div class="flex justify-between items-center gap-3 border-b border-slate-200 py-2 '+
        (
          [
            'rescheduled',
            'cancelled_charge',
            'cancelled_free'
          ].includes(l.status)
            ?'line-through opacity-60'
            :''
        )+
        '" data-lesson-date="'+esc(l.date)+
        '" data-lesson-time="'+
        esc(String(l.time||'23:59').slice(0,5))+
        '"><div><span>'+
        esc(l.date)+
        (
          l.time
            ?' · '+esc(displayTime(l.time))
            :''
        )+
        '</span>'+
        (
          l.comment
            ?'<div class="text-xs text-slate-500 mt-1 no-underline" style="text-decoration:none">'+
              esc(l.comment)+
              '</div>'
            :''
        )+
        '</div><div class="relative shrink-0">'+

        (
          past
            ?'<button type="button" onclick="event.stopPropagation();toggleStudentAttendanceMenu(\''+
              esc(l.id)+'-'+esc(s.id)+
              '\')" class="status '+statusCls+
              ' cursor-pointer hover:opacity-80">'+
              esc(statusText)+
              '</button>'+

              '<div id="student-attendance-menu-'+
              esc(l.id)+'-'+esc(s.id)+
              '" class="student-attendance-menu hidden absolute right-0 top-full mt-1 z-30 bg-white border rounded-xl shadow-xl p-1 w-64">'+

              '<button type="button" class="block w-full text-left px-3 py-2 rounded-lg hover:bg-slate-100 text-xs" onclick="setStudentAttendance(\''+
              esc(l.id)+'\',\''+
              esc(s.id)+
              '\',\'conducted\')">Проведено</button>'+

              '<button type="button" class="block w-full text-left px-3 py-2 rounded-lg hover:bg-slate-100 text-xs" onclick="setStudentAttendance(\''+
              esc(l.id)+'\',\''+
              esc(s.id)+
              '\',\'cancelled_charge\')">Не посетил, списать оплату</button>'+

              '<button type="button" class="block w-full text-left px-3 py-2 rounded-lg hover:bg-slate-100 text-xs" onclick="setStudentAttendance(\''+
              esc(l.id)+'\',\''+
              esc(s.id)+
              '\',\'cancelled_free\')">Не посетил, не списывать оплату</button>'+

              '</div>'

            :'<button type="button" onclick="openEditLesson(\''+
              esc(l.id)+
              '\')" class="status '+statusCls+
              ' cursor-pointer hover:opacity-80" title="Редактировать занятие">'+
              esc(statusText)+
              '</button>'
        )+
        '</div></div>';

    }).join('')

    :'<span class="text-slate-400"><span data-student-message="students.noLessons">Занятий нет</span></span>';

  return '<div class="space-y-2 text-sm mb-4">'+

    '<div><span class="text-slate-400">Внесено</span><br><b>'+
    money(st.income,s.currency)+
    '</b></div>'+

    '<div><span class="text-slate-400">Списано</span><br><b>'+
    money(st.expenses,s.currency)+
    '</b></div>'+

    '<div><span class="text-slate-400">Баланс</span><br><b>'+
    money(st.bal,s.currency)+
    '</b></div>'+

    '</div>'+

    '<div class="grid grid-cols-2 gap-2 text-sm mb-4">'+

    '<div><span class="text-slate-400">Проведенных занятий</span><br><b>'+
    countConductedStudentLessons(st.ls)+
    '</b></div>'+

    '<div><span class="text-slate-400">Стоимость за занятие</span><br><b>'+
    money(s.price||0,s.currency)+
    '</b></div>'+

    '</div>'+

    '<div class="grid grid-cols-1 md:grid-cols-2 gap-4">'+

    '<div>'+

    '<div class="flex items-center justify-between mb-2">'+
    '<h4 class="font-semibold">Пополнения</h4>'+

    '<button type="button" onclick="openStudentPayment(\''+
    esc(s.id)+
    '\')" class="primary-btn inline-flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold shadow-sm hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"><span aria-hidden="true" class="text-base leading-none">＋</span><span>Внести оплату</span></button>'+

    '</div>'+

    '<div class="teacher-detail-list space-y-1 text-sm">'+

    (
      topups.map(p=>
        '<div class="flex justify-between border-b border-slate-200 py-1">'+
        '<span>'+
        esc(p.date)+
        '</span>'+

        '<b class="text-emerald-600">+'+
        money(p.amount,p.currency??s.currency)+
        '</b>'+

        '</div>'
      ).join('')||

      '<span class="text-slate-400">Пополнений нет</span>'
    )+

    '</div>'+

    '</div>'+

    '</div>'+

    '<div class="mt-5">'+
    '<h4 class="font-semibold mb-2">Все занятия</h4>'+

    '<div id="student-lessons-'+
    esc(s.id)+
    '" class="student-lessons-scroll teacher-detail-list space-y-1 text-sm border-t border-slate-200 pt-2">'+
    lessonsHtml+
    '</div>'+

    '</div>'+

    '</div>';
}

let nativeStudentDetailTab='homework';
let nativeLessonDateFilter='all';
let nativeLessonStatusFilter='all';
function nativeStudentLessonRows(s,limit=Infinity,applyFilters=true){
  const st=studentStats(s);
  const sorted=st.ls.slice().sort((a,b)=>(String(b.date||'')+' '+String(b.time||'')).localeCompare(String(a.date||'')+' '+String(a.time||'')));
  const today=localISO(new Date());
  const filtered=sorted.filter(l=>{
    if(!applyFilters)return String(l.date||'')<=today;
    if(nativeLessonDateFilter==='past'&&String(l.date)>today)return false;
    if(nativeLessonDateFilter==='upcoming'&&String(l.date)<today)return false;
    if(nativeLessonStatusFilter!=='all'&&l.status!==nativeLessonStatusFilter)return false;
    return true;
  });
    return filtered.slice(0,limit).map(l=>{
      const date=esc(l.date)+' · '+esc(displayTime(l.time||''));
      const tail='<span>'+esc(l.comment||'—')+'</span><span class="native-history-status '+esc(studentLessonStatusClass(l,s))+'">'+esc(studentLessonStatusText(l,s))+'</span>'+studentLessonHistoryAmount(l,s);
      if(nativeStudentDetailTab==='lessons'&&l.status==='conducted'&&typeof lessonFeedbackRow==='function')return lessonFeedbackRow(l,s,date,tail);
      return '<button type="button" data-lesson-id="'+esc(l.id)+'" data-history-student="'+esc(s.id)+'" class="native-history-row" onclick="openCalendarLessonSummary(this.dataset.lessonId,{studentId:this.dataset.historyStudent,trigger:this})"><span>'+date+'</span>'+tail+'</button>';
    }).join('')||'<p class="native-history-empty"><span data-student-message="students.noLessons">Занятий нет</span></p>';
}
function nativeStudentPaymentRows(s,limit=Infinity){
  const items=payments.filter(p=>String(p.student_id||'')===String(s.id)).slice().sort((a,b)=>String(b.date||'').localeCompare(String(a.date||'')));
  return items.slice(0,limit).map(p=>'<div class="native-history-row"><span>'+esc(p.date)+'</span><span></span><span></span><strong class="text-emerald-600">+'+money(p.amount,p.currency??s.currency)+'</strong></div>').join('')||'<p class="native-history-empty"><span data-student-message="students.noPayments">Платежей нет</span></p>';
}
let nativeDiagnosticProgressCleanup=null;
function renderNativeStudentDetail({lessonFilterFocus=null}={}){
  if(nativeStudentListMode==='groups')return renderNativeGroupDetail();
  nativeDiagnosticProgressCleanup?.();
  nativeDiagnosticProgressCleanup=null;
  const panel=document.getElementById('native-student-detail');
  if(!panel)return;
  const s=students.find(x=>String(x.id)===String(nativeSelectedStudentId));
  document.querySelectorAll('.native-student-row[data-student-id]').forEach(row=>{
    const selected=row.dataset.studentId===String(nativeSelectedStudentId);
    row.classList.toggle('is-selected',selected);
    row.querySelector('.native-student-row-action')?.setAttribute('aria-pressed',String(selected));
  });
  if(!s){panel.innerHTML='<div class="native-student-empty"><span data-student-message="students.select">Выберите ученика</span></div>';return;}
  const st=studentStats(s);
  const id=esc(s.id);
  const tabs=[['homework','Homework','students.homework'],['lessons','Lessons','students.lessons'],['payments','Payments','students.payments'],['notes','Notes','students.notes'],['progress','Learning progress','diagnostic.progress']];
  const lastLesson=st.ls.filter(l=>l.status==='conducted').reduce((latest,l)=>
    !latest||String(l.date)+' '+String(l.time||'')>String(latest.date)+' '+String(latest.time||'')?l:latest,null);
  const lastLessonReport=lastLesson&&typeof openLessonFeedback==='function'?
    '<button type="button" class="native-quick-report" data-quick-report>'+
    '<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M5 2h9l5 5v15H5zM14 2v6h5M8 12h8M8 16h8"/></svg>'+
    '<span data-student-message="students.lastLessonReport">Last lesson report</span> <time>'+esc(lastLesson.date)+'</time></button>':'';
  const head='<div class="native-selected-heading"><div class="native-student-identity"><span class="native-student-avatar">'+esc((s.name||'?').charAt(0).toUpperCase())+'</span><div><h2>'+esc(s.name)+'</h2><p>'+esc(studentGroup(s.id)?.name||(window.ppSharedMessage?.('students.individual')??'Individual student'))+'</p><p class="native-student-balance '+balanceClass(st.bal)+'"><span class="student-sr" data-student-message="students.balance">Balance</span> <strong>'+money(st.bal,s.currency)+'</strong></p></div></div><div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><button type="button" class="native-add-button" onclick="copyStudentLink(\''+id+'\',this)" title="Copy student cabinet link" data-student-label="students.copyPortalLink"><span aria-hidden="true">⧉</span> <span data-student-message="students.portalLink">'+esc(studentPortalMessage('portalLink','Student link'))+'</span></button><div class="student-menu-wrap relative"><button type="button" class="native-student-edit" onclick="event.stopPropagation();toggleStudentMenu(\''+id+'\')" title="Student actions" aria-label="Student actions">✎</button><div id="menu-'+id+'" class="hidden absolute right-0 top-full z-30 bg-white border rounded-2xl shadow-xl p-2 w-56" style="min-width:220px"><button class="block w-full text-left px-3 py-2 rounded-xl hover:bg-slate-100" onclick="openStudentEdit(\''+id+'\',\'general\')">Edit student&#39;s info</button><button class="block w-full text-left px-3 py-2 rounded-xl hover:bg-slate-100" onclick="this.parentElement.classList.add(\'hidden\');addToGroup(\''+id+'\')"> <span data-student-message="students.changeGroup">Изменить группу</span></button><button class="block w-full text-left px-3 py-2 rounded-xl hover:bg-slate-100" onclick="this.parentElement.classList.add(\'hidden\');toggleArchive(\''+id+'\')">'+(s.archived?'Restore from archive':'Archive')+'</button><button class="block w-full text-left px-3 py-2 rounded-xl hover:bg-red-50 text-red-600" onclick="this.parentElement.classList.add(\'hidden\');removeStudent(\''+id+'\')">Delete student</button></div></div></div></div>';
  const nav='<div class="native-detail-tabs">'+tabs.map(([key,label,messageId])=>'<button type="button" class="'+(nativeStudentDetailTab===key?'is-active':'')+'" onclick="switchNativeStudentTab(\''+key+'\',this)">'+ '<span data-student-message="'+messageId+'">'+label+'</span></button>').join('')+'</div>';
  let content='';
  if(nativeStudentDetailTab==='lessons'){
    const filterCount=Number(nativeLessonDateFilter!=='all')+Number(nativeLessonStatusFilter!=='all');
    const filterLabel=esc(window.ppSharedMessage?.('students.lessonFilters')??homeworkText('Lesson filters','Фильтры занятий'));
    content='<div class="native-lesson-toolbar"><p class="native-student-completed"><span data-student-message="students.completed">Completed lessons</span>: <strong>'+countConductedStudentLessons(st.ls)+'</strong></p>'+lastLessonReport+
      '<details class="native-lesson-filter-wrap"'+(lessonFilterFocus?' open':'')+'><summary class="native-student-edit native-lesson-filter-toggle" title="'+filterLabel+'" aria-label="'+filterLabel+'" data-student-label="students.lessonFilters">'+
      '<svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h9m5 0h4M3 12h4m5 0h9M3 18h10m5 0h3M12 4v4M8 10v4m6 2v4"></path></svg>'+
      (filterCount?'<span class="native-lesson-filter-count" aria-hidden="true">'+filterCount+'</span>':'')+
      '</summary><div class="native-lesson-filters"><label><span data-student-message="students.filterDates">Dates</span><select data-lesson-filter="date" aria-label="Filter lesson dates" data-student-label="students.filterDates"><option value="all" '+(nativeLessonDateFilter==='all'?'selected':'')+' data-student-message="students.allDates">All dates</option><option value="past" '+(nativeLessonDateFilter==='past'?'selected':'')+' data-student-message="students.past">Past</option><option value="upcoming" '+(nativeLessonDateFilter==='upcoming'?'selected':'')+' data-student-message="students.upcoming">Upcoming</option></select></label><label><span data-student-message="students.filterStatus">Status</span><select data-lesson-filter="status" aria-label="Filter lesson status" data-student-label="students.filterStatus">'+[['all','All statuses','students.allStatuses'],['scheduled','Scheduled','lessonStatus.pending'],['conducted','Completed','lessonStatus.conducted'],['rescheduled','Rescheduled','lessonStatus.rescheduled'],['cancelled_charge','Cancelled · charged','students.cancelledCharged'],['cancelled_free','Cancelled · free','students.cancelledFree']].map(([v,t,key])=>'<option value="'+v+'" '+(nativeLessonStatusFilter===v?'selected':'')+'>'+(window.ppSharedMessage?.(key)??t)+'</option>').join('')+'</select></label></div></details></div><div class="native-history-scroll native-divided-list">'+
      '<div class="student-lesson-columns"><span>'+esc(window.ppSharedMessage?.('calendar.date')??'Date')+' · '+esc(window.ppSharedMessage?.('calendar.time')??'Time')+'</span>'+
      '<span>'+esc(window.ppSharedMessage?.('diagnostic.topic')??'Topic')+'</span><span>'+esc(window.ppSharedMessage?.('calendar.status')??'Status')+'</span><span data-student-message="students.paymentAmount">Amount</span></div>'+
      nativeStudentLessonRows(s)+'</div>';
  }else if(nativeStudentDetailTab==='homework'){
    content='<div id="native-homework-panel" data-homework-student="'+id+'" data-homework-pending="'+id+'"></div>';
  }else if(nativeStudentDetailTab==='progress'){
    content='<div id="native-diagnostic-progress"></div>';
  }else if(nativeStudentDetailTab==='notes'){
    content='<div id="native-live-notes"></div>';
  }else{
    content='<div class="native-student-stats native-payment-stats"><div><span data-student-message="students.received">Payments received</span><strong>'+money(st.income,s.currency)+'</strong></div><div><span data-student-message="students.amountCharged">Amount charged</span><strong>'+money(st.expenses,s.currency)+'</strong></div></div>'+
      '<form class="native-inline-payment" id="inline-payment-form"><input type="hidden" id="inline-payment-id" value="'+id+'">'+
      '<label><span><span data-student-message="students.paymentAmount" style="display:inline">Amount</span> <span style="display:inline">('+esc(currencyCode(s.currency))+')</span></span><input id="inline-payment-amount" class="soft-input" type="number" step="0.01" inputmode="decimal" required></label>'+
      '<label><span data-student-message="students.paymentDate">Date</span><input id="inline-payment-date" class="soft-input" type="date" value="'+esc(localISO(new Date()))+'" required></label>'+
      '<button type="submit" class="native-add-button" id="inline-payment-submit"><span data-student-message="students.addPayment">Add payment</span></button></form>'+
      '<div class="native-history-scroll native-divided-list">'+nativeStudentPaymentRows(s)+'</div>';
  }
  const previousScroll=panel.querySelector('.native-detail-tabs')?.scrollLeft||0;
  const tabRow=nativeStudentDetailTab==='progress'
    ? '<div class="pp-progress-tab-row">'+nav+'<div class="pp-progress-filter-slot"></div></div>'
    : nav;
  panel.innerHTML=head+tabRow+'<div class="native-detail-body">'+content+'</div>';
  const tabBar=panel.querySelector('.native-detail-tabs');
  requestAnimationFrame(()=>{
    if(!tabBar?.isConnected||tabBar.scrollWidth<=tabBar.clientWidth)return;
    const active=tabBar.querySelector('.is-active');
    if(!active)return;
    const left=active.getBoundingClientRect().left-tabBar.getBoundingClientRect().left+tabBar.scrollLeft;
    tabBar.scrollLeft=Math.min(left,Math.max(previousScroll,left+active.offsetWidth-tabBar.clientWidth));
  });
  const paymentForm=panel.querySelector('#inline-payment-form');
  if(paymentForm){
    paymentForm.onsubmit=event=>{event.preventDefault();if(paymentForm.isConnected)void saveInlinePayment();};
    paymentBusy('inline',false);
  }
  const report=panel.querySelector('[data-quick-report]');
  if(report)report.onclick=()=>void openLessonFeedback(String(lastLesson.id),s.id,report);
  const filters=panel.querySelector('.native-lesson-filter-wrap');
  if(filters){
    const summary=filters.querySelector('summary');
    filters.addEventListener('keydown',event=>{
      if(event.key!=='Escape'||!filters.open||event.defaultPrevented)return;
      filters.open=false;
      event.stopPropagation();
      summary.focus();
    });
    for(const select of filters.querySelectorAll('[data-lesson-filter]')){
      const filter=select.dataset.lessonFilter;
      select.onchange=()=>{
        if(filter==='date')nativeLessonDateFilter=select.value;
        else nativeLessonStatusFilter=select.value;
        renderNativeStudentDetail({lessonFilterFocus:filter});
      };
      if(lessonFilterFocus===filter)select.focus({preventScroll:true});
    }
  }
  if(nativeStudentDetailTab==='lessons'&&nativeLessonDateFilter==='all'&&nativeLessonStatusFilter==='all'){
    const today=localISO(new Date());
    const last=st.ls.filter(l=>String(l.date||'')<=today&&['conducted','completed','cancelled_charge','cancelled_free'].includes(String(l.status||'').toLowerCase())).sort((a,b)=>(String(b.date||'')+' '+String(b.time||'')).localeCompare(String(a.date||'')+' '+String(a.time||'')))[0];
    const scroller=panel.querySelector('.native-history-scroll');
    const row=last&&Array.from(scroller?.querySelectorAll('[data-lesson-id]')||[]).find(el=>el.dataset.lessonId===String(last.id));
    if(row&&scroller)scroller.scrollTop=Math.max(0,row.offsetTop-scroller.offsetTop-(scroller.querySelector('.student-lesson-columns')?.offsetHeight||0));
  }
  if(nativeStudentDetailTab==='lessons'&&typeof loadLessonFeedbackBadges==='function')void loadLessonFeedbackBadges(panel.querySelector('.native-detail-body'),s.id);
  if(nativeStudentDetailTab==='homework')loadVisibleNativeStudentHomework();
  if(nativeStudentDetailTab==='progress'){
    const target=panel.querySelector('#native-diagnostic-progress');
    if(typeof window.mountProfiProfitDiagnosticProgress==='function'){
      nativeDiagnosticProgressCleanup=window.mountProfiProfitDiagnosticProgress(target,String(s.id),supabaseClient);
    }else{
      target.textContent=window.ppSharedMessage?.('diagnostic.studentFailed')??'The request could not be completed. Try again.';
    }
  }
  if(nativeStudentDetailTab==='notes'&&typeof renderNativeLessonNotes==='function')renderNativeLessonNotes(s);
}
function switchNativeStudentTab(tab){
  nativeStudentDetailTab=['homework','lessons','payments','notes','progress'].includes(tab)?tab:'homework';
  renderNativeStudentDetail();
}
function toggleStudentDetail(id){
  nativeSelectedStudentId=id;
  nativeStudentDetailTab='homework';
  if(nativeStudentListMode==='groups')switchNativeListTab('students');else renderNativeStudentDetail();
}

// Close student/group action menus when clicking anywhere outside them.
if(!window.__profiActionMenuOutsideHandler){
  window.__profiActionMenuOutsideHandler=true;
  document.addEventListener('click',event=>{
    const filters=document.querySelector('.native-lesson-filter-wrap[open]');
    if(filters&&!filters.contains(event.target))filters.open=false;
    if(event.target.closest('.student-menu-wrap, .group-menu-wrap, .student-sort-wrap'))return;
    document.querySelectorAll('[id^="menu-"], [id^="group-menu-"]').forEach(menu=>menu.classList.add('hidden'));
    document.getElementById('student-sort-menu')?.classList.add('hidden');
    document.querySelectorAll('.group-card').forEach(card=>card.classList.remove('z-40'));
  });
}

function toggleStudentMenu(id){
  document.querySelectorAll('[id^="menu-"]').forEach(x=>{
    if(x.id!=='menu-'+id){
      x.classList.add('hidden');
    }
  });

  document
    .getElementById('menu-'+id)
    ?.classList.toggle('hidden');
}

function ensureStudentMeetField(){
 if(document.getElementById('student-edit-meet'))return;
 const price=document.getElementById('student-edit-price');
 if(!price)return;
 const label=document.createElement('label');label.className='text-sm font-semibold';label.textContent='Google Meet';
 const input=document.createElement('input');input.id='student-edit-meet';input.type='url';input.className='soft-input mt-1 w-full rounded-xl px-3 py-2';input.placeholder='https://meet.google.com/abc-defg-hij';
 label.append(input);price.closest('label').after(label);
}
function studentNativeLanguageField(id,value=''){
 const notifications=id.endsWith('-notification-language');
 const learning=id.endsWith('-learning-language');
 const label=document.createElement('label');label.className='text-sm font-semibold';label.textContent=window.ppSharedMessage(notifications?'students.notificationLanguage':learning?'students.learningLanguage':'students.nativeLanguage');
 const select=document.createElement('select');select.id=id;select.className='soft-input mt-1 w-full rounded-xl px-3 py-2';
 if(notifications){
   label.style.gridColumn='1 / -1';
   if(!['ru','en','pl'].includes(value))value='';
 }
 for(const [code,key] of [['',notifications?'students.chooseNotificationLanguage':'students.nativeLanguageUnset'],['en','students.nativeLanguageEn'],['pl','students.nativeLanguagePl'],['ru','students.nativeLanguageRu']]){
  const option=document.createElement('option');if(learning&&(code==='ru'||(!code&&value)))continue;
  option.value=code;option.textContent=window.ppSharedMessage(key);select.append(option);
 }
 if(value&&![...select.options].some(o=>o.value===value))select.add(new Option(value.toUpperCase(),value));
 select.value=value||'';label.append(select);return label;
}
function studentHasFinancialRecords(s){
  const id=String(s.id);
  return lessons.some(l=>String(l.student_id||'')===id)||lessonMembers.some(m=>String(m.student_id)===id)||payments.some(p=>String(p.student_id||'')===id);
}
function studentGroupOptions(selected){
 return '<option value="">'+esc(window.ppSharedMessage?.('students.noGroup')??'No group')+'</option>'+groups.map(g=>'<option value="'+esc(g.id)+'"'+(String(g.id)===String(selected)?' selected':'')+'>'+esc(g.name)+'</option>').join('');
}
function studentCurrencyOptions(selected){
  return (selected?'':'<option value="" disabled selected>'+esc(window.ppSharedMessage?.('students.chooseCurrency')??'Choose currency')+'</option>')+Object.keys(CURRENCY_SYMBOLS).map(code=>'<option value="'+code+'"'+(code===selected?' selected':'')+'>'+code+'</option>').join('');
}
function studentCurrencyPriceFields(priceId,currencyId,price,selected){
  return '<div class="student-price-currency-fields grid gap-3 items-end" style="grid-template-columns:repeat(2,minmax(0,1fr))">'+
    '<label class="text-sm font-semibold"><span data-student-message="students.lessonPrice">'+esc(window.ppSharedMessage?.('students.lessonPrice')??'Lesson price')+'</span><input id="'+priceId+'" type="number" min="0" step="0.01" value="'+esc(price)+'" class="soft-input mt-1 w-full rounded-xl px-3 py-2" required></label>'+
    '<label class="text-sm font-semibold"><span data-student-message="students.currency">'+esc(window.ppSharedMessage?.('students.currency')??'Currency')+'</span><select id="'+currencyId+'" class="soft-input mt-1 w-full rounded-xl px-3 py-2" required>'+studentCurrencyOptions(selected)+'</select></label></div>';
}
function setStudentCurrencyControls(s){
 const price=document.getElementById('student-edit-price');
 const old=document.getElementById('student-edit-price-fields');
 const node=document.createElement('div');node.id='student-edit-price-fields';
 node.innerHTML=studentCurrencyPriceFields('student-edit-price','student-edit-currency',s.price??40,currencyCode(s.currency));
 (old||price.closest('label')).replaceWith(node);
 const select=node.querySelector('select');
 if(studentHasFinancialRecords(s)){
   select.disabled=true;
   const note=document.createElement('p');note.className='text-xs text-slate-500 mt-1';
   note.textContent=window.ppSharedMessage?.('students.currencyLocked')??'Currency is fixed once lessons or payments exist.';
   node.append(note);
 }else select.addEventListener('change',()=>{node.querySelector('input').value='';node.querySelector('input').focus();});
 return node;
}
function updateStudentTelegramConnection(s){
 const connected=!!s.telegram_chat_id;
 const label=window.ppSharedMessage(connected?'students.telegramConnected':'students.telegramDisconnected');
 document.getElementById('student-notification-settings')?.classList.toggle('hidden',!connected);
 const tabStatus=document.getElementById('student-telegram-tab-status');
 if(tabStatus){tabStatus.textContent=label;tabStatus.dataset.connected=String(connected);}
 document.getElementById('student-telegram-link-hint')?.classList.toggle('hidden',connected);
 document.getElementById('student-telegram-check')?.classList.toggle('hidden',connected);
}
async function checkStudentTelegramConnection(){
 const id=document.getElementById('student-edit-id')?.value;
 const s=students.find(x=>String(x.id)===id);
 const button=document.getElementById('student-telegram-check');
 if(!s||!button||button.disabled)return;
 button.disabled=true;
 try{
  const result=await db('/students?select=telegram_chat_id,telegram_link_token&id=eq.'+encodeURIComponent(id));
  if(!result?.[0]||document.getElementById('student-edit-id')?.value!==id)return;
  s.telegram_chat_id=result[0].telegram_chat_id;s.telegram_link_token=result[0].telegram_link_token;
  updateStudentTelegramConnection(s);
  const linkButton=document.getElementById('student-telegram-link-button');
  linkButton.disabled=!s.telegram_link_token;linkButton.classList.toggle('opacity-50',!s.telegram_link_token);
 }catch(e){showError(e);}finally{button.disabled=false;}
}
async function openStudentEdit(id,tab='general'){
  const s=students.find(
    x=>String(x.id)===String(id)
  );

  if(!s)return;

  document.getElementById('student-edit-id').value=id;
  document.getElementById('student-edit-name').value=s.name;
  document.getElementById('student-edit-email').closest('label').style.display='none';
  ensureStudentMeetField();
  const languages=document.getElementById('student-edit-languages')||document.createElement('div');
  languages.id='student-edit-languages';
  languages.style.cssText='display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;align-items:end';
  document.getElementById('student-edit-notification-language')?.closest('label')?.remove();
  languages.replaceChildren(
    studentNativeLanguageField('student-edit-native-language',s.native_language),
    studentNativeLanguageField('student-edit-learning-language',s.learning_language)
  );
  const notificationField=studentNativeLanguageField('student-edit-notification-language',s.notification_language);
  const notificationSettings=document.getElementById('student-notification-settings');
  notificationSettings.prepend(notificationField);
  const notificationSelect=notificationField.querySelector('select');
  const refreshLanguageHint=()=>document.getElementById('student-notification-language-hint').classList.toggle('hidden',!!notificationSelect.value);
  notificationSelect.addEventListener('change',refreshLanguageHint);refreshLanguageHint();
  setStudentCurrencyControls(s).after(languages);
  document.getElementById('student-edit-meet').value=s.google_meet_url||'';
  document.getElementById('student-edit-telegram').value=s.telegram||'';
  document.getElementById('student-edit-price').value=
    String(s.price??40);
  const timezoneSelect=document.getElementById('student-edit-timezone');
  populateTimezoneSelect(timezoneSelect,s.timezone||'Europe/Minsk');
  const groupSelect=document.getElementById('student-edit-group');
  groupSelect.innerHTML=studentGroupOptions(s.group_id);groupSelect.value=String(s.group_id??'');

  document.getElementById('student-notify-1h').checked=s.telegram_notify_1h!==false;
  document.getElementById('student-notify-10m').checked=s.telegram_notify_10m!==false;
  document.getElementById('student-notify-changes').checked=s.telegram_notify_changes===true;
  document.getElementById('student-notify-payments').checked=s.telegram_notify_payments===true;
  const notifyHomework=document.getElementById('student-notify-homework');
  if(notifyHomework)notifyHomework.checked=s.telegram_notify_homework===true;
  document.getElementById('student-notify-balance').checked=s.telegram_notify_balance!==false;

  updateStudentTelegramConnection(s);

  const linkButton=document.getElementById('student-telegram-link-button');
  if(linkButton){
    linkButton.disabled=!s.telegram_link_token;
    linkButton.classList.toggle('opacity-50',!s.telegram_link_token);
  }

  switchStudentSettingsTab(tab);
  const modal=document.getElementById('student-modal');
  modal?.querySelectorAll('[data-student-settings-tab]').forEach(button=>button.style.removeProperty('display'));
  const heading=modal?.querySelector('h2,h3');if(heading)heading.textContent=window.ppSharedMessage('students.editStudentSettings');
  document.querySelectorAll('[id^="menu-"]').forEach(m=>m.classList.add('hidden'));
  showModal('student-modal');
  modal?.querySelector('.app-card')?.scrollTo(0,0);
  if(tab==='telegram')void checkStudentTelegramConnection();
}

async function saveStudent(){
  try{
    const id=
      document.getElementById('student-edit-id').value;

    const s=students.find(
      x=>String(x.id)===String(id)
    );

    const name=
      document.getElementById('student-edit-name')
      .value.trim();

    const telegram=
      document.getElementById('student-edit-telegram')
      .value.trim()||null;

    const price=
      Number(
        document.getElementById('student-edit-price').value
      );
    const timezone=document.getElementById('student-edit-timezone')?.value||'Europe/Minsk';
    const groupField=document.getElementById('student-edit-group');
    const groupId=groupField?(groupField.value||null):(s?.group_id??null);
    if(groupId&&!groups.some(g=>String(g.id)===String(groupId)))return showError(new Error(window.ppSharedMessage('students.groupChanged')));

    const telegram_notify_1h=document.getElementById('student-notify-1h').checked;
    const telegram_notify_10m=document.getElementById('student-notify-10m').checked;
    const telegram_notify_changes=document.getElementById('student-notify-changes').checked;
    const telegram_notify_payments=document.getElementById('student-notify-payments').checked;
    const telegram_notify_homework=document.getElementById('student-notify-homework')?.checked;
    const telegram_notify_balance=document.getElementById('student-notify-balance').checked;

    if(!s||!name)return;

    const google_meet_url=document.getElementById('student-edit-meet').value.trim()||null;
    if(google_meet_url&&!/^https:\/\/meet\.google\.com\/[a-zA-Z0-9_-]+(?:\?[^\s#]*)?$/.test(google_meet_url)){switchStudentSettingsTab('general');alert(document.documentElement.lang==='en'?'Enter a valid Google Meet link.':'Введите корректную ссылку Google Meet.');return;}
    const currencySelect=document.getElementById('student-edit-currency');
    const currency=currencySelect&&!currencySelect.disabled&&currencySelect.value!==currencyCode(s.currency)?currencySelect.value:s.currency;
    if(document.getElementById('student-edit-price').value.trim()===''||!Number.isFinite(price)||price<0||currency!=null&&!isCurrencyCode(currency)){
      document.getElementById('student-edit-price').reportValidity();return;
    }
    const oldPrice=Number(s.price??40);
    const priceChanged=Number.isFinite(price)&&price!==oldPrice;
    let updateFuturePrices=false;
    if(priceChanged){
      const choice=await ppAskDialog(
        homeworkText('Lesson price changed','Изменение стоимости занятия'),
        homeworkText('Lesson price: ','Стоимость занятия: ')+money(oldPrice,s.currency)+' → '+money(price,currency)+'.\n\n'+homeworkText('Where should the new price apply?','К каким занятиям применить новую стоимость?'),
        [{value:'cancel',label:homeworkText('Cancel','Отмена')},{value:'new',label:homeworkText('New lessons only','Только новые занятия')},{value:'future',label:homeworkText('Include scheduled lessons','Включая запланированные'),primary:true}]
      );
      if(choice!=='new'&&choice!=='future')return;
      updateFuturePrices=choice==='future';
    }

    const old=s.name;

    if(old!==name){
      // Update display snapshots only for records linked to this exact student ID.
      await db('/lessons?student_id=eq.'+encodeURIComponent(id),{
        method:'PATCH',headers:{...headers,Prefer:'return=minimal'},
        body:JSON.stringify({student:name})
      });
      await db('/payments?student_id=eq.'+encodeURIComponent(id),{
        method:'PATCH',headers:{...headers,Prefer:'return=minimal'},
        body:JSON.stringify({student:name})
      });
    }

    await db(
      '/students?id=eq.'+
      encodeURIComponent(id),
      {
        method:'PATCH',
        headers:{
          ...headers,
          Prefer:'return=minimal'
        },
        body:JSON.stringify({
          name,
          price,
          ...(currency!==s.currency?{currency}:{}),
          ...(String(groupId??'')!==String(s.group_id??'')?{group_id:groupId}:{}),
          telegram,
          google_meet_url,
          native_language:document.getElementById('student-edit-native-language')?.value||null,
          learning_language:document.getElementById('student-edit-learning-language').value||null,
          english_variant:document.getElementById('student-edit-learning-language').value==='en'?(s.english_variant||'UK'):null,
          ...(s.telegram_chat_id?{notification_language:document.getElementById('student-edit-notification-language').value||null,telegram_notify_1h,telegram_notify_10m,telegram_notify_changes,telegram_notify_payments,telegram_notify_homework,telegram_notify_balance}:{}),
          timezone
        })
      }
    );

    if(updateFuturePrices){
      const today=localISO(new Date());
      const futureLessons=lessons.filter(l=>String(l.date||'')>=today);

      // Update individual lessons belonging to this student.
      const individualLessons=futureLessons.filter(l=>
        !l.group_id&&String(l.student_id)===String(id)
      );
      for(const lesson of individualLessons){
        await db('/lessons?id=eq.'+encodeURIComponent(lesson.id),{
          method:'PATCH',
          headers:{...headers,Prefer:'return=minimal'},
          body:JSON.stringify({price})
        });
      }

      // Update only this student's price snapshot in future group lessons,
      // then recalculate each group total from all member snapshots.
      const memberRows=lessonMembersForStudent(id);
      const futureGroupIds=new Set(futureLessons.filter(l=>l.group_id).map(l=>String(l.id)));
      const futureMemberships=memberRows.filter(m=>futureGroupIds.has(String(m.lesson_id)));
      const affectedGroupLessonIds=new Set();
      for(const member of futureMemberships){
        await db('/lesson_members?id=eq.'+encodeURIComponent(member.id),{
          method:'PATCH',
          headers:{...headers,Prefer:'return=minimal'},
          body:JSON.stringify({price})
        });
        affectedGroupLessonIds.add(String(member.lesson_id));
      }
      for(const lessonId of affectedGroupLessonIds){
        await updateGroupLessonPrice(lessonId);
      }
    }

    closeModal('student-modal');

    await loadData();
    renderStudents();

  }catch(e){
    showError(e);
  }
}

async function copyTelegramStudentLink(id){
  const s=students.find(x=>String(x.id)===String(id));
  if(!s)return;

  if(!s.telegram_link_token){
    alert('Для ученика ещё не создан код подключения Telegram.');
    return;
  }

  const url='https://t.me/ProfiProfitMonitorBot?start='+encodeURIComponent(s.telegram_link_token);
  try{
    await navigator.clipboard.writeText(url);
    alert('Персональная ссылка на подключение Telegram скопирована. Отправь её ученику.');
  }catch(e){
    prompt('Скопируй персональную ссылку на Telegram:',url);
  }
}

function studentPortalMessage(key,fallback){return window.ppSharedMessage?.('students.'+key)??fallback;}

async function ensureStudentPortalToken(id){
  const {data,error}=await supabaseClient.rpc('issue_student_portal_token',{p_student_id:id,p_rotate:false});
  if(error||typeof data!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(data)){
    throw new Error(studentPortalMessage('portalLinkError','Could not get the secure student link. Try again.'));
  }
  return data;
}

async function copyStudentLink(id,button){
  if(button?.disabled)return;
  const old=button?.innerHTML;
  let copied=false;
  if(button)button.disabled=true;
  try{
    const token=await ensureStudentPortalToken(id);
    const url=new URL('/',location.origin);
    url.searchParams.set('token',token);
    const value=url.toString();
    try{if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(value);copied=true;}}catch{}
    if(!copied){
      const field=document.createElement('textarea');
      field.value=value;
      field.style.cssText='position:fixed;left:0;top:0;opacity:0;pointer-events:none';
      document.body.append(field);
      try{field.focus();field.select();copied=document.execCommand('copy');}
      catch{}finally{field.remove();button?.focus();}
    }
    if(!copied){prompt(studentPortalMessage('portalLinkManual','Copy the secure student link:'),value);return;}
    if(button)button.innerHTML='<span aria-hidden="true">✓</span> <span data-student-message="students.portalLinkCopied">'+esc(studentPortalMessage('portalLinkCopied','Copied'))+'</span>';
    else alert(studentPortalMessage('portalLinkCopiedNotice','Student link copied.'));
  }catch{
    showError(new Error(studentPortalMessage('portalLinkError','Could not get the secure student link. Try again.')));
  }finally{
    if(button){
      const reset=()=>{button.innerHTML=old;button.disabled=false;};
      if(copied)setTimeout(reset,1800);
      else reset();
    }
  }
}
window.copyStudentLink=copyStudentLink;

async function toggleArchive(id){
  const s=students.find(x=>String(x.id)===String(id));
  if(!s)return;
  if(!s.archived&&!confirm(document.documentElement.lang==='ru'?'Архивировать ученика '+s.name+'? Занятия и платежи сохранятся.':'Archive '+s.name+'? Lessons and payments will be retained.'))return;

  try{
    await db(
      '/students?id=eq.'+encodeURIComponent(id),
      {
        method:'PATCH',
        headers:{...headers,Prefer:'return=minimal'},
        body:JSON.stringify({archived:!s.archived})
      }
    );

    await loadData();
    renderStudents();
  }catch(e){
    showError(e);
  }
}

async function removeStudent(id){
  const s=students.find(x=>String(x.id)===String(id));
  if(!s)return;

  const unlinkedLessons=lessons.filter(x=>!x.group_id&&!x.student_id&&x.student===s.name).length;
  const unlinkedPayments=payments.filter(x=>!x.student_id&&x.student===s.name).length;
  const legacyWarning=unlinkedLessons||unlinkedPayments
    ?'\n\nЕсть старые записи с таким же именем, но без ID ('+
      unlinkedLessons+' занятий, '+unlinkedPayments+' платежей). Они останутся без изменений, чтобы случайно не удалить чужие данные.'
    :'';
  const ok=confirm(
    'Вы уверены, что хотите удалить ученика '+s.name+
    '? Связанные по ID индивидуальные занятия и платежи будут удалены.'+
    legacyWarning
  );

  if(!ok)return;

  try{
    for(const l of lessons.filter(x=>!x.group_id&&String(x.student_id||'')===String(s.id))){
      await db(
        '/lessons?id=eq.'+encodeURIComponent(l.id),
        {
          method:'DELETE',
          headers
        }
      );
    }

    for(const p of payments.filter(x=>String(x.student_id||'')===String(s.id))){
      await db(
        '/payments?id=eq.'+encodeURIComponent(p.id),
        {
          method:'DELETE',
          headers
        }
      );
    }

    await db(
      '/students?id=eq.'+encodeURIComponent(id),
      {
        method:'DELETE',
        headers
      }
    );

    await loadData();
    renderStudents();
  }catch(e){
    showError(e);
  }
}

function currentGroupMembers(groupId){
 return students.filter(s=>!s.archived&&String(s.group_id)===String(groupId));
}
function groupText(key){return window.ppSharedMessage('students.'+key);}
function groupCountText(count){return groupText('groupMembers')+': '+count;}
function renderGroups(){
 const list=document.getElementById('groups-list');if(!list)return;
 if(!groups.some(g=>String(g.id)===String(nativeSelectedGroupId)))nativeSelectedGroupId=groups[0]?.id??null;
 list.classList.add('native-divided-list');
 list.innerHTML=groups.length?groups.map(g=>{
   const selected=String(g.id)===String(nativeSelectedGroupId),id=esc(g.id);
   const count=currentGroupMembers(g.id).length;
   return '<div class="native-student-row native-group-row '+(selected?'is-selected':'')+'" data-group-id="'+id+'"><button type="button" class="native-student-row-action" aria-pressed="'+selected+'" onclick="selectNativeGroup(\''+id+'\')"><span class="native-student-row-name font-semibold" title="'+esc(g.name)+'">'+esc(g.name)+'</span><span class="native-group-count" aria-label="'+esc(groupCountText(count))+'">'+count+'</span></button></div>';
 }).join(''):'<div class="py-8 text-center text-slate-400">'+esc(groupText('noGroups'))+'</div>';
}
function selectNativeGroup(id){
 nativeSelectedGroupId=id;
 renderNativeGroupDetail();
}
function renderNativeGroupDetail(){
 nativeDiagnosticProgressCleanup?.();nativeDiagnosticProgressCleanup=null;
 const panel=document.getElementById('native-student-detail');if(!panel)return;
 const g=groups.find(row=>String(row.id)===String(nativeSelectedGroupId));
 document.querySelectorAll('.native-group-row').forEach(row=>{
   const selected=String(row.dataset.groupId)===String(nativeSelectedGroupId);
   row.classList.toggle('is-selected',selected);row.querySelector('button')?.setAttribute('aria-pressed',String(selected));
 });
 if(!g){panel.innerHTML='<div class="native-student-empty">'+esc(groupText('noGroups'))+' <button type="button" class="native-add-button" onclick="openAdd(\'group\')">'+esc(groupText('addGroup'))+'</button></div>';return;}
 const id=esc(g.id),members=currentGroupMembers(g.id);
 const add=esc(groupText('addGroupMember')),rename=esc(groupText('renameGroup')),remove=esc(groupText('deleteGroup'));
 const total=members.length?moneyTotals(members.map(s=>({amount:s.price,currency:s.currency}))):'—';
 const heading='<div class="native-selected-heading"><div class="native-student-identity"><span class="native-student-avatar native-group-avatar" aria-hidden="true"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-3.9M15 3.2a4 4 0 0 1 0 7.6"/><circle cx="9" cy="7" r="4"/></svg></span><div><h2>'+esc(g.name)+'</h2><p>'+esc(groupCountText(members.length))+'</p></div></div><div class="native-group-actions"><button type="button" class="native-add-button" onclick="addStudentToGroup(\''+id+'\')">+ '+add+'</button><button type="button" class="native-student-edit" onclick="editGroup(\''+id+'\')" title="'+rename+'" aria-label="'+rename+'">✎</button><button type="button" class="native-student-edit native-group-delete" title="'+remove+'" aria-label="'+remove+'" onclick="deleteGroup(\''+id+'\')"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18m-2 0-1 14H6L5 6m4 0V3h6v3m-5 4v6m4-6v6"/></svg></button></div></div>';
 const roster=members.length?'<div class="native-group-roster native-divided-list"><div class="native-group-roster-head" aria-hidden="true"><span>'+esc(groupText('groupMemberName'))+'</span><span>'+esc(groupText('lessonPrice'))+'</span><span>'+esc(groupText('balance'))+'</span><span></span></div>'+members.map(s=>{
   const st=studentStats(s),sid=esc(s.id),removeLabel=esc(groupText('removeGroupMember')+' · '+s.name);
   return '<div class="native-group-member"><button type="button" class="native-group-member-name" onclick="toggleStudentDetail(\''+sid+'\')">'+esc(s.name)+'</button><span class="native-group-member-price"><small>'+esc(groupText('lessonPrice'))+'</small><strong>'+esc(money(s.price??40,s.currency))+'</strong></span><span class="native-group-member-balance"><small>'+esc(groupText('balance'))+'</small><strong class="'+balanceClass(st.bal)+'">'+esc(money(st.bal,s.currency))+'</strong></span><button type="button" class="native-group-member-remove" aria-label="'+removeLabel+'" title="'+removeLabel+'" onclick="removeFromGroup(\''+id+'\',\''+sid+'\')">'+esc(groupText('removeGroupMember'))+'</button></div>';
 }).join('')+'</div>':'<div class="native-history-empty">'+esc(groupText('noGroupMembers'))+'</div>';
 panel.innerHTML=heading+'<div class="native-group-summary"><small>'+esc(groupText('expectedGroupPayment'))+'</small> <strong>'+esc(total)+'</strong></div><div class="native-group-detail-title"><h3>'+esc(groupText('groupMembers'))+'</h3><span>'+esc(groupText('newGroupLessonsOnly'))+'</span></div>'+roster;
}
function groupChoice(title,contents){
 const modal=document.getElementById('group-choice-modal');modal.querySelector('h2').textContent=title;
 document.getElementById('group-choice-form').innerHTML=contents;
 showModal('group-choice-modal');
}
function addStudentToGroup(groupId){
 const group=groups.find(g=>String(g.id)===String(groupId));if(!group)return;
 const available=students.filter(s=>!s.archived&&String(s.group_id)!==String(groupId)).sort((a,b)=>String(a.name||'').localeCompare(String(b.name||''),document.documentElement.lang,{sensitivity:'base'}));
 const list=available.length?'<div class="native-group-picker">'+available.map(s=>{
   const current=studentGroup(s.id),action=groupText(current?'moveGroupMember':'addGroupMember');
   return '<button type="button" class="native-group-picker-row" onclick="confirmStudentToGroup(\''+esc(groupId)+'\',\''+esc(s.id)+'\')"><span><strong>'+esc(s.name)+'</strong><small>'+esc(current?.name??groupText('noGroup'))+'</small></span><span>'+esc(action)+'</span></button>';
 }).join('')+'</div>':'<div class="native-history-empty">'+esc(groupText('noAvailableGroupMembers'))+'</div>';
 groupChoice(groupText('addGroupMember'),'<p class="text-sm text-slate-500">'+esc(group.name)+'</p>'+list);
}
let nativeGroupMembershipBusy=false;
async function patchStudentGroupMembership(s,groupId){
 const previous=s.group_id??null;
 if(String(previous??'')===String(groupId??''))return;
 if(groupId&&!groups.some(g=>String(g.id)===String(groupId)))throw new Error(groupText('groupChanged'));
 const filter=previous==null?'is.null':'eq.'+encodeURIComponent(previous);
 const result=await db('/students?id=eq.'+encodeURIComponent(s.id)+'&group_id='+filter,{
   method:'PATCH',headers:{...headers,Prefer:'return=representation'},body:JSON.stringify({group_id:groupId})
 });
 if(!Array.isArray(result)||!result.length)throw new Error(groupText('groupChanged'));
}
async function confirmStudentToGroup(groupId,studentId){
 if(nativeGroupMembershipBusy)return;
 const s=students.find(x=>String(x.id)===String(studentId)&&!x.archived);
 const target=groups.find(g=>String(g.id)===String(groupId));
 if(!s||!target||String(s.group_id)===String(groupId))return;
 nativeGroupMembershipBusy=true;
 try{
  const previous=studentGroup(s.id);
  if(previous){
   const answer=await ppAskDialog(groupText('moveGroupMember'),s.name+': '+previous.name+' → '+target.name+'. '+groupText('newGroupLessonsOnly'),[{value:'cancel',label:window.ppSharedMessage('common.cancel')},{value:'move',label:groupText('moveGroupMember'),primary:true}]);
   if(answer!=='move')return;
  }
  await patchStudentGroupMembership(s,groupId);
  closeModal('group-choice-modal');await loadData();renderStudents();
 }catch(e){showError(e);}finally{nativeGroupMembershipBusy=false;}
}
function editGroup(id){
 const group=groups.find(g=>String(g.id)===String(id));if(!group)return;
 groupChoice(groupText('renameGroup'),'<label class="text-sm font-semibold">'+esc(groupText('groupName'))+'<input id="edit-group-name" class="soft-input mt-1 w-full rounded-xl px-3 py-2" value="'+esc(group.name)+'" required></label><div class="flex gap-2 mt-4"><button type="button" onclick="closeModal(\'group-choice-modal\')" class="flex-1 rounded-xl py-2 bg-slate-100">'+esc(window.ppSharedMessage('common.cancel'))+'</button><button type="button" onclick="saveGroupName(\''+esc(id)+'\')" class="flex-1 primary-btn rounded-xl py-2 font-semibold">'+esc(window.ppSharedMessage('settings.save'))+'</button></div>');
 document.getElementById('edit-group-name')?.focus();
}
async function saveGroupName(id){
 const input=document.getElementById('edit-group-name'),name=input?.value.trim();
 if(!name){input?.setCustomValidity(groupText('groupName'));input?.reportValidity();input?.addEventListener('input',()=>input.setCustomValidity(''),{once:true});return;}
 try{await db('/groups?id=eq.'+encodeURIComponent(id),{method:'PATCH',headers:{...headers,Prefer:'return=minimal'},body:JSON.stringify({name})});closeModal('group-choice-modal');await loadData();renderStudents();}catch(e){showError(e);}
}
function openAdd(type){
  if(type==='payment'&&Object.values(paymentSubmissions).some(state=>state.busy))return;
  showModal('add-modal');
  showAddForm(type||'student');
}

function setAddTab(type){
  const modal=document.getElementById('add-modal');if(modal)modal.dataset.activeTab=type;
  document.querySelectorAll('.add-tab').forEach(btn=>{
    btn.classList.remove('bg-indigo-600','text-white','shadow-sm');
    btn.classList.add('bg-slate-100','text-slate-600');
  });
  const active=document.getElementById('add-tab-'+type);
  if(active){
    active.classList.remove('bg-slate-100','text-slate-600');
    active.classList.add('bg-indigo-600','text-white','shadow-sm');
  }
}

function showAddForm(type){
  if(paymentSubmissions.add.busy)return;
  if(type==='payment'&&!beginPaymentForm('add'))return;
  setAddTab(type);
  const c=document.getElementById('add-form');

  if(type==='student'){
    c.innerHTML=`<div class="grid gap-3">
      <input id="add-student-name" class="soft-input w-full rounded-xl px-3 py-2" placeholder="Имя">
      ${studentCurrencyPriceFields('add-student-price','add-student-currency','','')}

      <input id="add-student-email" type="email" class="soft-input w-full rounded-xl px-3 py-2" placeholder="Email (необязательно)">

      <label class="text-sm font-semibold"><span class="flex justify-between gap-2 items-baseline"><span>Telegram</span><span class="text-xs font-normal text-slate-500" data-student-message="students.telegramAfterSave">${esc(window.ppSharedMessage('students.telegramAfterSave'))}</span></span><input id="add-student-telegram" class="soft-input mt-1 w-full rounded-xl px-3 py-2" placeholder="Telegram username (необязательно)"></label>

      <div class="grid gap-3 items-end" style="grid-template-columns:repeat(2,minmax(0,1fr))"><label class="text-sm font-semibold"><span>${esc(groupText('group'))}</span>
        <select id="add-student-group" class="soft-input mt-1 w-full rounded-xl px-3 py-2">${studentGroupOptions('')}</select>
      </label><label class="text-sm font-semibold"><span data-student-message="students.timeZone">${esc(window.ppSharedMessage?.('students.timeZone')??'Time zone')}</span><select id="add-student-timezone" class="soft-input mt-1 w-full rounded-xl px-3 py-2" required></select></label></div>

      <button onclick="addStudent()" class="primary-btn w-full rounded-xl py-2 font-semibold">
        Добавить
      </button>
    </div>`;
    document.getElementById('add-student-currency').addEventListener('change',()=>{const price=document.getElementById('add-student-price');price.value='';price.focus();});
    populateTimezoneSelect(document.getElementById('add-student-timezone'),getTeacherTimezone());
    const languages=document.createElement('div');languages.className='grid gap-3 items-end';languages.style.gridTemplateColumns='repeat(2,minmax(0,1fr))';
    languages.append(studentNativeLanguageField('add-student-native-language'),studentNativeLanguageField('add-student-learning-language'));
    c.querySelector('button[onclick="addStudent()"]').before(languages);
  }

  if(type==='group'){
    c.innerHTML=`<div class="space-y-3">
      <input id="add-group-name" class="soft-input w-full rounded-xl px-3 py-2" placeholder="${esc(groupText('groupName'))}">

      <button onclick="addGroup()" class="primary-btn w-full rounded-xl py-2 font-semibold">
        ${esc(groupText('addGroup'))}
      </button>
    </div>`;
  }

  if(type==='payment'){
    fillStudentSelects();

    c.innerHTML=`<div class="space-y-3">
      <select id="add-payment-student" required aria-label="Выберите ученика" onchange="paymentBusy('add',false);updatePaymentCurrency('add',this.value.replace(/^student:/,''))" class="soft-input w-full rounded-xl px-3 py-2"></select>

      <label class="text-sm font-semibold"><span data-student-message="students.paymentAmount">${esc(window.ppSharedMessage?.('students.paymentAmount')??'Amount')}</span><span id="add-payment-currency"></span><input id="add-payment-amount" type="number" step="0.01" class="soft-input mt-1 w-full rounded-xl px-3 py-2"></label>

      <input id="add-payment-date" type="date" value="${localISO(new Date())}" class="soft-input w-full rounded-xl px-3 py-2">

      <button id="add-payment-submit" disabled onclick="addPayment()" class="primary-btn w-full rounded-xl py-2 font-semibold">
        Внести платеж
      </button>
    </div>`;

    fillStudentSelects();
  }
}

async function addStudent(){
  try{
    const name=document
      .getElementById('add-student-name')
      .value.trim();

    const email=document
      .getElementById('add-student-email')
      ?.value.trim()||null;

    const telegram=document
      .getElementById('add-student-telegram')
      ?.value.trim()||null;

    const gid=document
      .getElementById('add-student-group')
      .value;

    if(!name){
      return showError(
        new Error('Введите имя')
      );
    }

    const priceField=document.getElementById('add-student-price');
    const currency=document.getElementById('add-student-currency')?.value;
    const price=Number(priceField?.value);
    const timezoneField=document.getElementById('add-student-timezone');
    const timezone=timezoneField?.value||getTeacherTimezone();
    if(!isCurrencyCode(currency)){document.getElementById('add-student-currency')?.reportValidity();return;}
    if(!priceField||priceField.value.trim()===''||!Number.isFinite(price)||price<0){priceField?.reportValidity();return;}
    if(!isValidTimezone(timezone)){timezoneField?.reportValidity();return;}

    const {
      data: { user },
      error: userError
    } = await supabaseClient.auth.getUser();

    if(userError || !user){
      throw new Error(
        'Пользователь не авторизован'
      );
    }

    // Free plan: up to 10 active students per teacher.
    const existingStudents=await db(
      '/students?select=id,archived&teacher_id=eq.'+
      encodeURIComponent(user.id)
    );
    const activeStudentCount=(existingStudents||[]).filter(
      student=>student.archived!==true
    ).length;
    if(activeStudentCount>=10){
      throw new Error(
        'В бесплатном тарифе можно добавить до 10 активных учеников. Для большего количества потребуется платный тариф.'
      );
    }

    const studentId=crypto.randomUUID();
    await db(
      '/students',
      {
        method:'POST',
        headers:{
          ...headers,
          Prefer:'return=minimal'
        },
        body:JSON.stringify({
          id:studentId,
          name,
          price,
          currency,
          timezone,
          group_id:gid||null,
          archived:false,
          notification_language:null,
          native_language:document.getElementById('add-student-native-language')?.value||null,
          learning_language:document.getElementById('add-student-learning-language').value||null,
          english_variant:document.getElementById('add-student-learning-language').value==='en'?'UK':null,
          email,
          telegram,
          teacher_id:user.id
        })
      }
    );

    closeModal('add-modal');

    try{await ensureStudentPortalToken(studentId);}
    catch{
      showError(new Error(studentPortalMessage('portalLinkRetry','Student created. Use Student link in the student card to retry issuing the link.')));
    }

    await loadData();
    renderStudents();

  }catch(e){
    showError(e);
  }
}

async function deleteGroup(id){
  const group=groups.find(g=>String(g.id)===String(id));
  if(!group)return;

  const members=students.filter(s=>String(s.group_id)===String(id));
  const answer=await ppAskDialog(groupText('deleteGroup'),group.name+' · '+groupText('deleteGroupExplanation'),[{value:'cancel',label:window.ppSharedMessage('common.cancel')},{value:'delete',label:groupText('deleteGroup'),primary:true}]);
  if(answer!=='delete')return;

  try{
    if(members.length){
      await db('/students?group_id=eq.'+encodeURIComponent(id),{
        method:'PATCH',
        headers:{...headers,Prefer:'return=minimal'},
        body:JSON.stringify({group_id:null})
      });
    }

    try{
      await db('/groups?id=eq.'+encodeURIComponent(id),{
        method:'DELETE',
        headers:{...headers,Prefer:'return=minimal'}
      });
    }catch(deleteError){
      // Restore memberships if deletion is blocked by a database relation.
      for(const student of members){
        await db('/students?id=eq.'+encodeURIComponent(student.id),{
          method:'PATCH',
          headers:{...headers,Prefer:'return=minimal'},
          body:JSON.stringify({group_id:id})
        });
      }
      throw deleteError;
    }

    await loadData();
    renderStudents();
  }catch(e){
    showError(e);
  }
}

async function addGroup(){
  const name=document
    .getElementById('add-group-name')
    .value.trim();

  if(!name)return;

  try{
    const {data:{session},error:sessionError}=await supabaseClient.auth.getSession();
    if(sessionError||!session?.user?.id||!session.access_token){
      throw new Error('Сессия истекла. Войдите в аккаунт снова.');
    }
    const user=session.user;
    headers.Authorization='Bearer '+session.access_token;

    const created=await db(
      '/groups',
      {
        method:'POST',
        headers:{
          ...headers,
          Prefer:'return=representation'
        },
        body:JSON.stringify({name,teacher_id:user.id})
      }
    );

    closeModal('add-modal');

    await loadData();
    if(created?.[0]?.id){nativeSelectedGroupId=created[0].id;nativeStudentListMode='groups';}
    renderStudents();
  }catch(e){
    showError(e);
  }
}

async function addToGroup(id){
 await openStudentEdit(id,'general');
 document.getElementById('student-edit-group')?.focus();
}
async function removeFromGroup(gid,sid){
 if(nativeGroupMembershipBusy)return;
 const s=students.find(x=>String(x.id)===String(sid)&&String(x.group_id)===String(gid));
 if(!s)return;
 nativeGroupMembershipBusy=true;
 try{await patchStudentGroupMembership(s,null);await loadData();renderStudents();}
 catch(e){showError(e);}finally{nativeGroupMembershipBusy=false;}
}

function openStudentPayment(id){
  if(!beginPaymentForm('student'))return;
  const s=students.find(
    x=>String(x.id)===String(id)
  );

  if(!s)return;

  document.getElementById(
    'student-payment-id'
  ).value=s.id;

  document.getElementById(
    'student-payment-name'
  ).textContent=s.name;

  document.getElementById(
    'student-payment-amount'
  ).value='';

  document.getElementById(
    'student-payment-date'
  ).value=localISO(new Date());

  updatePaymentCurrency('student',s.id);
  paymentBusy('student',false);
  showModal('student-payment-modal');

  setTimeout(
    ()=>document
      .getElementById('student-payment-amount')
      ?.focus(),
    50
  );
}

async function saveStudentPayment(){return submitPayment('student');}
async function saveInlinePayment(){return submitPayment('inline');}
async function addPayment(){return submitPayment('add');}

function switchStudentSettingsTab(tab){const modal=document.getElementById('student-modal');if(!modal)return;for(const name of ['general','telegram']){document.getElementById('student-settings-'+name)?.classList.toggle('hidden',name!==tab);modal.querySelector('[data-student-settings-tab="'+name+'"]')?.setAttribute('aria-pressed',String(name===tab));}modal.querySelector('.app-card')?.scrollTo(0,0);if(tab==='telegram'&&!modal.classList.contains('hidden'))void checkStudentTelegramConnection();}

function loadVisibleNativeStudentHomework(){
 const panel=document.querySelector('#tab-students:not(.hidden) #native-homework-panel[data-homework-pending]');
 if(!panel||typeof db!=='function')return;
 const studentId=panel.dataset.homeworkPending;
 delete panel.dataset.homeworkPending;
 void renderNativeHomework(studentId);
}
function homeworkListDateFormatter(){
 const locale=window.getLanguage?.()||document.documentElement.lang||'en';
 const zone=typeof getTeacherTimezone==='function'?getTeacherTimezone():undefined;
 const options={year:'numeric',month:'short',day:'numeric'};
 const local=new Intl.DateTimeFormat(locale,{...options,timeZone:zone});
 const calendar=new Intl.DateTimeFormat(locale,{...options,timeZone:'UTC'});
 const year=local.formatToParts(new Date()).find(part=>part.type==='year').value;
 return value=>{
  if(!value)return '—';
  const date=new Date(value);
  if(!Number.isFinite(date.getTime()))return '—';
  // Date-only values already represent calendar days. Timestamps use the teacher's zone.
  const formatter=String(value).length===10?calendar:local;
  const parts=Object.fromEntries(formatter.formatToParts(date).map(({type,value})=>[type,value]));
  return parts.day+' '+parts.month.replace(/\.$/,'')+(parts.year===year?'':' '+parts.year);
 };
}
function homeworkInterval(row){
 const elapsed=Date.parse(row.submitted_at)-Date.parse(row.first_in_progress_at);
 if(!Number.isFinite(elapsed)||elapsed<0)return '<span class="pp-homework-interval">—</span>';
 const msg=key=>window.ppSharedMessage('homework.interval.'+key);
 const minutes=Math.floor(elapsed/60000);
 const [amount,unit]=minutes>=1440?[Math.floor(minutes/1440),'day']:
  minutes>=60?[Math.floor(minutes/60),'hour']:[minutes||'< 1','minute'];
 const label=msg(unit),hint=msg('hint');
 const icon='<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="14" r="8"/><path d="M10 2h4M12 2v4M18 8l2-2M12 14V9"/></svg>';
 return '<span class="pp-homework-interval" role="img" title="'+esc(hint)+'" aria-label="'+esc(amount+' '+label+' · '+hint)+'"><bdi>'+icon+esc(amount)+'</bdi> '+esc(label)+'</span>';
}
async function renderNativeHomework(studentId){
 const panel=document.getElementById('native-homework-panel');if(!panel||panel.dataset.homeworkStudent!==String(studentId))return;
 const ru=document.documentElement.lang==='ru',tr=(en,rus)=>ru?rus:en;
 try{
  const rows=await db('/homework_assignments?select=id,title,status,assigned_at,first_in_progress_at,submitted_at,instructions,material_plan_id,section_id,material_snapshot&unassigned_at=is.null&student_id=eq.'+encodeURIComponent(studentId)+'&order=assigned_at.desc',{headers});
  if(!panel.isConnected)return;
  const formatDate=homeworkListDateFormatter();
  const statusColors={assigned:'#96701d',in_progress:'#7860ae',submitted:'#3978ad',reviewed:'#36834f',returned:'#bd6445'};
  const statusLabel=status=>window.ppSharedMessage?.('homework.'+(status==='in_progress'?'inProgress':status))??status;
  const statusLabels=esc(Object.keys(statusColors).map(statusLabel).join('\n'));
  const moreLabel=esc(window.ppSharedMessage?.('trash.more')??tr('More actions','Другие действия'));
  panel.innerHTML='<div class="native-section-heading"><h3>'+tr('Homework','Домашняя работа')+'</h3><button type="button" class="native-add-button" style="color:#fff!important" data-assign>+ '+tr('Assign homework','Назначить')+'</button></div><div class="native-history-scroll native-divided-list">'+(rows.map(r=>'<div class="pp-homework-list-row"><button type="button" data-homework-id="'+esc(r.id)+'" class="native-history-row pp-homework-row" data-status-labels="'+statusLabels+'"><strong class="pp-homework-title">'+esc(r.title)+'</strong>'+homeworkInterval(r)+'<span class="pp-homework-date">'+esc(formatDate(r.assigned_at))+'</span><span class="pp-homework-state" style="--hw-ink:'+(statusColors[r.status]||'var(--text-secondary)')+'">'+esc(statusLabel(r.status))+'</span></button><button type="button" class="native-history-more" data-manage="'+esc(r.id)+'" aria-label="'+moreLabel+' · '+esc(r.title)+'" title="'+moreLabel+'"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M5 12h.2M12 12h.2M19 12h.2"></path></svg></button></div>').join('')||'<p class="native-history-empty">'+tr('No homework assigned','Нет домашних заданий')+'</p>')+'</div>';
  panel.querySelector('[data-assign]').onclick=()=>openNativeHomeworkAssign(studentId);
  panel.querySelectorAll('[data-manage]').forEach(b=>b.onclick=()=>openHomeworkManage(studentId,rows.find(r=>r.id===b.dataset.manage))); 
  panel.querySelectorAll('[data-homework-id]').forEach(b=>b.onclick=()=>openNativeHomeworkReview(studentId,b.dataset.homeworkId));
 }catch{
  if(!panel.isConnected)return;
  const message=document.createElement('p');message.setAttribute('role','status');
  message.textContent=tr('Could not load homework.','Не удалось загрузить домашние задания.');
  const retry=document.createElement('button');retry.type='button';
  retry.className='native-add-button';
  retry.textContent=window.ppSharedMessage?.('common.retry')??tr('Retry','Повторить');
  retry.onclick=()=>void renderNativeHomework(studentId);
  panel.replaceChildren(message,retry);
 }
}
async function openNativeHomeworkAssign(studentId){
 const ru=document.documentElement.lang==='ru',tr=(en,rus)=>ru?rus:en;
 const d=document.createElement('dialog');d.className='app-card pp-homework-assign';d.style.cssText='margin:auto;box-sizing:border-box;max-height:90vh;overflow-y:auto;width:min(540px,92vw);padding:20px;border:1px solid var(--border-color);border-radius:18px;background:var(--card-bg);color:var(--text-color)';
 d.innerHTML='<style>.pp-homework-assign [data-exercises]{max-height: min(36vh,320px);overflow-y:auto;min-height:0}.pp-homework-assign [data-exercises] label{display:flex!important;flex-direction:row!important;align-items:flex-start!important;gap:10px!important;padding:5px 0!important;line-height:1.4!important}.pp-homework-assign input[type=checkbox]{appearance:auto!important;width:18px!important;height:18px!important;min-width:18px!important;min-height:18px!important;max-width:18px!important;max-height:18px!important;flex:0 0 18px!important;padding:0!important;margin:2px 0 0!important;accent-color:#7953a6!important}.pp-homework-assign h3,.pp-homework-assign [role=status]{margin:0}.pp-homework-assign [role=status]:empty{display:none}.pp-homework-assign textarea{min-height:64px;max-height:18vh;box-sizing:border-box}.pp-homework-assign [data-exercises]:empty{display:none}</style><form style="display:grid;gap:10px"><h3>'+tr('Assign homework','Назначить домашнюю работу')+'</h3><div><label for="pp-homework-section">'+(window.ppSharedMessage?.('homework.materialAndSection')??tr('Material and section','Материал и секция'))+'</label><select id="pp-homework-section" required style="display:block;width:100%" name="section"><option value="">'+tr('Loading…','Загрузка…')+'</option></select></div><div data-exercises></div><label>'+tr('Comment','Комментарий')+'<textarea style="display:block;width:100%" name="comment"></textarea></label><p role="status"></p><div style="display:flex;justify-content:space-between"><button type="button" data-cancel>'+tr('Cancel','Отмена')+'</button><button type="submit" class="native-add-button" disabled>'+tr('Assign','Назначить')+'</button></div></form>';
 document.body.append(d);d.addEventListener('close',()=>d.remove());d.showModal();
 const form=d.querySelector('form'),select=form.elements.section,submit=form.querySelector('[type=submit]'),status=form.querySelector('[role=status]');
 form.querySelector('[data-cancel]').onclick=()=>d.close();
 try{
 const {data:{user},error:authError}=await supabaseClient.auth.getUser();if(authError||!user)throw Error(authError?.message||tr('Sign in as a teacher.','Войдите в аккаунт преподавателя.'));
 const [planResult,folderResult,numberResult]=await Promise.all([
  supabaseClient.from('teaching_lesson_plans').select('id,body,section_id,updated_at').eq('teacher_id',user.id),
  supabaseClient.from('material_sections').select('id,title,parent_id,position').eq('teacher_id',user.id).order('position'),
  supabaseClient.from('teacher_material_numbers').select('material_id,number').eq('teacher_id',user.id)
 ]);
 for(const r of [planResult,folderResult,numberResult])if(r.error)throw r.error;
 if(!d.isConnected)return;
 const numbers=new Map((numberResult.data||[]).map(r=>[String(r.material_id),Number(r.number)]));
 const all=(planResult.data||[]).map(p=>({...p,library_number:numbers.get(String(p.id))}));
 const homeworkSections=new Map();
 select.replaceChildren(new Option(window.ppSharedMessage?.('homework.choose')??tr('Choose homework','Выберите задание'),''));
 for(const p of all){const eligible=(p.body?.stages||[]).filter(s=>s.homework&&(p.body.blocks||[]).some(b=>b.stage===s.id&&!b.hiddenFromStudent));if(eligible.length)homeworkSections.set(String(p.id),eligible);for(const s of eligible)select.add(new Option(p.body.title+' · '+s.name,JSON.stringify([p.id,s.id])));}
 const plans=all.filter(p=>homeworkSections.has(String(p.id)));
 if(plans.length)window.ppMaterialPicker.render(select,folderResult.data||[],plans,window.ppMaterialPicker.order(user.id,all),{homeworkSections});
 if(select.options.length===1)status.textContent=window.ppSharedMessage?.('homework.noEligibleMaterials')??tr('No saved Homework sections with exercises','Нет сохранённых секций Homework с упражнениями');
 select.onchange=async()=>{submit.disabled=true;const box=form.querySelector('[data-exercises]');box.replaceChildren();if(!select.value)return;const value=select.value,[plan,section]=JSON.parse(value);try{const assigned=await homeworkRpc('get_assigned_homework_exercises',{p_student_id:studentId,p_plan_id:plan});if(select.value!==value)return;for(const b of plans.find(p=>p.id===plan).body.blocks.filter(b=>b.stage===section&&!b.hiddenFromStudent)){const hits=assigned.filter(x=>x.exercise_id===b.id),locked=hits.some(x=>x.status!=='reviewed');const label=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.value=b.id;input.disabled=locked;input.checked=!hits.length;label.style.display='block';label.append(input,' '+(b.title||b.type||b.id)+(locked?' · '+tr('Already assigned','Уже назначено'):hits.length?' · '+tr('Reviewed','Проверено'):''));box.append(label);}const refresh=()=>submit.disabled=!box.querySelector('input:checked');box.onchange=refresh;refresh();}catch(e){status.textContent=String(e.message||e);}};
 }catch(e){status.textContent=String(e.message||e);}
 form.onsubmit=async e=>{e.preventDefault();if(!select.value||submit.disabled)return;submit.disabled=true;try{const [plan,section]=JSON.parse(select.value);await homeworkRpc('assign_homework_selected',{p_student_id:studentId,p_plan_id:plan,p_section_id:section,p_exercise_ids:[...form.querySelectorAll('[data-exercises] input:checked')].map(x=>x.value),p_instructions:form.elements.comment.value});d.close();if(String(nativeSelectedStudentId)===String(studentId)&&nativeStudentDetailTab==='homework')renderNativeHomework(studentId);}catch(err){status.textContent=String(err.message||err);submit.disabled=false;}};
}


async function homeworkRpc(name,args){return db('/rpc/'+name,{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(args)});}
async function openHomeworkManage(studentId,row){
 const msg=key=>window.ppSharedMessage('homework.manage.'+key);
 const d=document.createElement('dialog');
 d.className='app-card pp-homework-manage';
 d.setAttribute('aria-labelledby','pp-manage-title');
 const editable=['assigned','in_progress','returned'].includes(row.status);
 d.innerHTML=`
  <header>
   <h3 id="pp-manage-title">${esc(row.title)}</h3>
   <button type="button" class="pp-student-return" data-close aria-label="${esc(window.ppSharedMessage('cover.close'))}">
    <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
   </button>
  </header>
  <div class="pp-homework-manage-tools">
   <button type="button" class="pp-student-return" data-preview>${esc(msg('preview'))}</button>
   ${editable?'<button type="button" class="pp-student-return" data-edit>'+esc(msg('edit'))+'</button>':''}
  </div>
  ${editable?'<div data-blocks></div>':''}
  <label>${esc(window.ppSharedMessage('calendar.comment'))}<textarea rows="3"></textarea></label>
  <p role="status"></p>
  <footer>
   ${editable?'<button type="button" class="pp-student-return bg-red-50" data-variant="danger" data-unassign>'+esc(msg('unassign'))+'</button>':''}
   <button type="button" class="native-add-button" data-comment>${esc(msg('saveComment'))}</button>
  </footer>`;
 document.body.append(d);d.addEventListener('close',()=>d.remove());d.showModal();d.querySelector('textarea').value=row.instructions||'';
 const run=async(fn)=>{try{await fn();d.close();renderNativeHomework(studentId);}catch(e){d.querySelector('[role=status]').textContent=String(e.message||e);}};
 d.querySelector('[data-close]').onclick=()=>d.close();
 d.querySelector('[data-preview]').onclick=()=>{d.close();openNativeHomeworkReview(studentId,row.id);};
 d.querySelector('[data-comment]').onclick=()=>run(()=>homeworkRpc('manage_homework',{p_assignment_id:row.id,p_action:'edit_comment',p_instructions:d.querySelector('textarea').value}));
 if(!editable)return;
 d.querySelector('[data-unassign]').onclick=()=>{if(confirm(msg('unassignConfirm')))run(()=>homeworkRpc('manage_homework',{p_assignment_id:row.id,p_action:'unassign'}));};
 d.querySelector('[data-edit]').onclick=async()=>{const box=d.querySelector('[data-blocks]');box.replaceChildren();try{const plans=await db('/teaching_lesson_plans?select=id,body&id=eq.'+encodeURIComponent(row.material_plan_id),{headers});const assigned=await homeworkRpc('get_assigned_homework_exercises',{p_student_id:studentId,p_plan_id:row.material_plan_id});const original=row.material_snapshot.blocks||[],ids=new Set(original.map(b=>b.id));const candidates=[...original,...(plans[0]?.body?.blocks||[]).filter(b=>b.stage===row.section_id&&!b.hiddenFromStudent&&!ids.has(b.id))];for(const b of candidates){const label=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.value=b.id;input.checked=ids.has(b.id);input.disabled=!input.checked&&assigned.some(x=>x.exercise_id===b.id&&x.assignment_id!==row.id&&x.status!=='reviewed');label.append(input,' '+(b.title||b.type||b.id));box.append(label);}const save=document.createElement('button');save.className='native-add-button';save.textContent=msg('saveExercises');save.onclick=()=>{const selected=[...box.querySelectorAll('input:checked')].map(x=>x.value),removed=[...ids].filter(id=>!selected.includes(id));if(removed.length&&!confirm(msg('removeConfirm')))return;run(()=>homeworkRpc('edit_homework_exercises',{p_assignment_id:row.id,p_add_ids:selected.filter(id=>!ids.has(id)),p_remove_ids:removed}));};box.append(save);}catch(e){d.querySelector('[role=status]').textContent=String(e.message||e);}};
}
async function openNativeHomeworkReview(studentId,assignmentId){
 const tr=(en,ru)=>window.getLanguage?.()==='en'?en:ru;
 const d=document.createElement('dialog');d.className='app-card';d.style.width='calc(100vw - 24px)';
 const title=document.createElement('h2');title.textContent=tr('Homework review','Проверка домашней работы');
 const close=document.createElement('button');close.type='button';close.className='pp-student-return';close.textContent=tr('Close','Закрыть');close.onclick=()=>d.close();
 const host=document.createElement('div');host.className='pp-homework-content';
 const status=document.createElement('p');status.className='pp-homework-review-status';status.setAttribute('role','status');
 const msg=(id,en,ru)=>window.ppSharedMessage?.(id)??tr(en,ru);
 const message=document.createElement('p');message.setAttribute('role','status');
 const showMessage=(text,error=false)=>{message.hidden=false;message.setAttribute('role',error?'alert':'status');message.textContent=text;};
 const renderError=()=>showMessage(msg('homework.classroomUnavailable','Could not display homework. Refresh the page.','Не удалось показать задание. Обновите страницу.'),true);
 showMessage(msg('common.loading','Loading…','Загрузка…'));
 const actions=document.createElement('div');actions.className='pp-homework-review-actions';
 const accept=document.createElement('button'),sendBack=document.createElement('button');
 for(const b of [accept,sendBack]){b.type='button';b.className='native-add-button';b.disabled=true;}
 accept.textContent=msg('homework.markReviewed','Mark as reviewed','Принять работу');sendBack.textContent=msg('homework.returnCorrection','Return for correction','Вернуть на исправление');
 const header=document.createElement('header');header.style.cssText='display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px';title.style.cssText='margin:0;min-width:0;font-size:18px;font-weight:700';close.style.cssText='flex:none;margin:0';header.append(title,actions,status);
 const style=document.createElement('style');style.textContent='.pp-homework-review .mb-homework-readonly,.pp-homework-review .mb-preview-top{display:none!important}.pp-homework-review .mb-preview-workspace{padding-top:0!important;margin-top:0!important}.pp-homework-review .mb-student-preview{padding:0!important;min-height:0!important;gap:0!important}';
 d.classList.add('pp-homework-review');header.className='pp-homework-heading';actions.append(close,sendBack,accept);d.append(style,header,message,host);document.body.append(d);
 let cleanup,observer,waitTimer;d.addEventListener('close',()=>{clearTimeout(waitTimer);observer?.disconnect();cleanup?.();d.remove();},{once:true});d.showModal();
 try{
  const rows=await db('/homework_assignments?select=id,title,status,material_snapshot,answers,teacher_feedback,first_in_progress_at,submitted_at&student_id=eq.'+encodeURIComponent(studentId)+'&id=eq.'+encodeURIComponent(assignmentId),{headers});
  const row=rows?.[0];if(!row)throw Error(tr('Homework not found','Задание не найдено'));if(!d.open)return;
  title.textContent=row.title+' › '+tr('Homework review','Проверка домашней работы');
  const stamps=[
   [row.first_in_progress_at,msg('homework.inProgressSince','In progress since','В работе с')],
   [row.submitted_at,msg('homework.submittedAt','Submitted at','Сдана в')]
  ].filter(([value])=>value&&Number.isFinite(Date.parse(value)));
  if(stamps.length){
   const zone=typeof getTeacherTimezone==='function'?getTeacherTimezone():undefined;
   const locale=window.getLanguage?.()||'ru';
   const day=new Intl.DateTimeFormat(locale,{timeZone:zone,dateStyle:'short'});
   const clock=new Intl.DateTimeFormat(locale,{timeZone:zone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
   const showDate=new Set(stamps.map(([value])=>day.format(new Date(value)))).size>1;
   const times=document.createElement('small');
   times.className='pp-homework-review-times';
   times.style.cssText='display:block;font-size:14px;font-weight:400;line-height:1.5';
   for(const [value,label] of stamps){
    const time=document.createElement('time'),date=new Date(value);
    time.dateTime=value;time.title=day.format(date);
    time.textContent=label+' '+clock.format(date)+(showDate?' ('+time.title+')':'');
    if(times.childElementCount)times.append(' · ');
    times.append(time);
   }
   title.append(times);
  }
  const canAccept=row.status==='submitted',canReturn=['submitted','reviewed'].includes(row.status);
  accept.disabled=!canAccept;sendBack.disabled=!canReturn;accept.hidden=!canAccept;sendBack.hidden=!canReturn;
  const states={assigned:['homework.assigned','Assigned','Назначено'],in_progress:['homework.inProgress','In progress','В работе'],submitted:['homework.submitted','Submitted','Сдано']};
  const state=states[row.status];
  if(state){const badge=document.createElement('span');badge.className='pp-homework-review-state';badge.textContent=msg(...state);title.after(badge);}
  const snapshot=row.material_snapshot;
  const empty=()=>showMessage(msg('homework.reviewEmpty','This assignment has no exercises.','В задании нет упражнений.'));
  if(!Array.isArray(snapshot?.stages)){renderError();return;}
  if(snapshot.stages.length===0&&snapshot.blocks==null){empty();return;}
  if(!Array.isArray(snapshot.blocks)){renderError();return;}
  const plan={...snapshot,stages:snapshot.stages.map(stage=>({...stage,homework:false}))};
  const hasExercise=plan.blocks.some(block=>block&&!block.hiddenFromStudent&&
   (block.scope!=='homework'||plan.stages.some(stage=>stage.id===block.stage)));
  if(!hasExercise){empty();return;}
  let attempts=0;
  function mount(){
   if(!d.open)return;
   if(typeof window.mountProfiProfitHomework!=='function'){
    if(++attempts<30)waitTimer=setTimeout(mount,300);
    else renderError();
    return;
   }
   observer=new MutationObserver(()=>{
    if(host.querySelector('[data-preview-element]')){
     clearTimeout(waitTimer);
     message.hidden=true;
    }else{
     clearTimeout(waitTimer);
     waitTimer=setTimeout(renderError,3000);
    }
   });
   observer.observe(host,{childList:true,subtree:true});
   waitTimer=setTimeout(renderError,3000);
   try{
    cleanup=window.mountProfiProfitHomework(host,plan,supabaseClient,{id:'review:'+row.id,answers:row.answers||{},readOnly:true,onChange:()=>{}});
   }catch(error){
    clearTimeout(waitTimer);
    observer.disconnect();
    console.error('Homework review could not render',error);
    renderError();
   }
  }
  mount();
  let busy=false;
  d.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
  async function review(returned,feedback=''){
   if(busy||!d.open||(returned?!canReturn:!canAccept))return false;
   busy=true;status.textContent='';accept.disabled=sendBack.disabled=close.disabled=true;
   try{await db('/rpc/review_homework',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({p_assignment_id:row.id,p_feedback:feedback,p_return:returned})});return true;}
   finally{busy=false;accept.disabled=!canAccept;sendBack.disabled=!canReturn;close.disabled=false;}
  }
  function finishReview(){d.close();if(String(nativeSelectedStudentId)===String(studentId)&&nativeStudentDetailTab==='homework')void renderNativeHomework(studentId);}
  accept.onclick=async()=>{try{if(await review(false,row.teacher_feedback||''))finishReview();}catch(e){status.textContent=String(e.message||e);}};
  sendBack.onclick=()=>{
   if(busy||!canReturn)return;
   const popup=document.createElement('dialog');popup.className='app-card pp-homework-return-dialog';
   const heading=document.createElement('h3');heading.textContent=msg('homework.returnCorrection','Return for correction','Вернуть на исправление');
   const label=document.createElement('label');label.textContent=msg('homework.feedback','Teacher feedback','Комментарий преподавателя');
   const input=document.createElement('textarea');input.rows=4;input.placeholder=msg('homework.optionalComment','Optional comment','Необязательный комментарий');label.append(input);
   const error=document.createElement('p');error.setAttribute('role','status');
   const buttons=document.createElement('div');buttons.className='pp-homework-return-actions';
   const cancel=document.createElement('button'),without=document.createElement('button'),send=document.createElement('button');
   for(const b of [cancel,without,send])b.type='button';
   cancel.className='pp-student-return';without.className=send.className='native-add-button';
   cancel.textContent=msg('common.cancel','Cancel','Отмена');
   without.textContent=msg('homework.returnWithoutComment','Return without comment','Вернуть без комментария');
   send.textContent=msg('homework.saveAndSend','Save and send','Сохранить и отправить');
   function sync(){const has=!!input.value.trim();without.hidden=has;send.hidden=!has;}
   input.oninput=sync;sync();buttons.append(cancel,without,send);popup.append(heading,label,error,buttons);document.body.append(popup);
   popup.addEventListener('close',()=>popup.remove(),{once:true});
   popup.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
   cancel.onclick=()=>{if(!busy)popup.close();};
   async function submit(comment){
    if(busy)return;
    cancel.disabled=without.disabled=send.disabled=input.disabled=true;error.textContent='';
    try{if(await review(true,comment)){popup.close();finishReview();}}
    catch(e){error.textContent=String(e.message||e);}
    finally{cancel.disabled=without.disabled=send.disabled=input.disabled=false;}
   }
   without.onclick=()=>{if(!input.value.trim())void submit('');};
   send.onclick=()=>{if(input.value.trim())void submit(input.value.trim());};
   popup.showModal();input.focus();
  };
 }catch(e){showMessage(String(e.message||e),true);}
}
