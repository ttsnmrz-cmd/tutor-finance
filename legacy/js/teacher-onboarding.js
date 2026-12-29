// The teacher shell owns the tour. The library owns all draft and import actions.
window.ppOnboarding = (() => {
  const memory = new Set();
  let dialog, pending;
  const owner = () => window.currentUser?.id;
  const key = (part) => 'pp:teacher-tour:v1:' + owner() + ':' + part;
  function seen(part) {
    try { return memory.has(key(part)) || localStorage.getItem(key(part)) === '1'; }
    catch { return memory.has(key(part)); }
  }
  function mark(part) {
    memory.add(key(part));
    try { localStorage.setItem(key(part), '1'); } catch { /* session only */ }
  }
  const msg = id => window.ppSharedMessage(id.includes('.') ? id : 'onboarding.' + id);
  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
  };
  const button = (label, run, cls='') => {
    const node = el('button',cls,label);
    node.type = 'button';
    node.addEventListener('click',run);
    return node;
  };
  const para = id => el('p','',msg(id));
  function shot(name) {
    const crop = el('div','shot '+name);
    const img = el('img');
    img.alt = '';
    img.src = window.ppTourArt[name];
    crop.append(img);
    return crop;
  }
  function close() {
    if (!dialog) return;
    dialog.close();
    dialog.remove();
    dialog = null;
  }
  function open(title) {
    close();
    const id = owner();
    const d = dialog = el('dialog','pp-onboard');
    d.setAttribute('aria-labelledby','pp-tour-title');
    const heading = el('h2','',msg(title));
    heading.id = 'pp-tour-title';
    const dismiss = button('×',close,'dismiss');
    dismiss.setAttribute('aria-label',msg('guide.closeLabel'));
    const top = el('div','top');
    top.append(heading,dismiss);
    d.append(top);
    d.addEventListener('cancel',e=>{ e.preventDefault(); close(); });
    d.addEventListener('keydown',e=>{ if(e.key==='Escape') e.stopPropagation(); });
    d.addEventListener('click',e=>{ if(owner()!==id){e.stopImmediatePropagation();close();} },true);
    document.body.append(d);
    return d;
  }
  function library(action) {
    close();
    const host = document.getElementById('classroom-materials-root');
    if (!host) return;
    pending = {id:owner(), action};
    host.dataset.tourOwner=owner();
    switchTab('materials');
    host.dispatchEvent(new Event('profiprofit:tour-library'));
  }
  function cancelNavigation() {
    pending=null;
    const host=document.getElementById("classroom-materials-root");
    if(host)delete host.dataset.tourOwner;
  }
  function take(id) {
    if (!pending || pending.id!==id || owner()!==id || getTabFromPath()!=='materials') return;
    const action = pending.action;
    cancelNavigation();
    return action;
  }
  const addStudent = () => { close(); openAdd('student'); };
  const addLesson = () => { close(); openNewLessonForDate(selectedDate); };
  function methods(body) {
    const bar = el('div','methods');
    const note = el('p','explain');
    note.setAttribute('aria-live','polite');
    const descriptions = ['ppp','ttt','tbl','discovery'];
    function choose(index) {
      [...bar.children].forEach((item,i)=>item.setAttribute('aria-pressed',String(index===i)));
      note.textContent = msg(descriptions[index]);
    }
    ['PPP','TTT','TBL','Guided Discovery'].forEach((name,i)=>bar.append(button(name,()=>choose(i))));
    choose(0);
    body.append(bar,note);
  }
  function scene(body,student) {
    const card = el('div','scene');
    card.append(el('strong','',msg('demo')+' · Alex · A2'));
    const rows = student ? [['conducted','charged'],['hw','assigned'],['note','questions']] :
      [['09:00',''],['10:00','Alex · At the airport'],['11:00','']];
    for (const [a,b] of rows) {
      const row = el('div');
      row.append(el('span','',student?msg(a):a),el('b','',student?msg(b):b));
      card.append(row);
    }
    body.append(card);
  }
  function welcome(index=0) {
    if (!owner() || !window.ppTourArt || !window.ppSharedMessage) return;
    closeHelp();
    const d = open('welcome');
    const main = el('div','tour'), rail = el('div','rail'), body = el('div','panel');
    const footer = el('div','bottom');
    footer.append(button(msg('later'),close));
    d.append(main,footer);
    main.append(rail,body);
    function select(i) {
      main.scrollTop = 0;
      body.replaceChildren();
      rail.querySelector('.examples')?.remove();
      [...rail.children].forEach((node,j)=>node.setAttribute('aria-pressed',String(i===j)));
      body.append(el('h3','',msg(['how','students','calendar'][i])));
      if (i===0) {
        const examples = el('div','examples');
        examples.append(shot('builder'),para('examples'));
        for (const [label,target] of [['materials.lessons','lessons'],['materials.vocabularySets','vocabulary'],['materials.diagnostics','diagnostics']]) {
          examples.append(button(msg(label),()=>library(target)));
        }
        rail.append(examples);
        body.append(el('b','',msg('manual')),para('manualBody'));
        methods(body);
        body.append(button(msg('create'),()=>library('create'),'action route'),el('hr'),el('b','',msg('ai')),para('aiBody'),
          button(msg('import'),()=>library('import'),'action route'));
      } else {
        scene(body,i===1);
        const actions = el('div','actions');
        if (i===1) {
          body.append(el('b','',msg('balance')),para('balanceBody'),para('changes'),para('addBody'));
          actions.append(button(msg('add'),addStudent,'action'),button(msg('calendar.title'),()=>{select(2);rail.children[2].focus();},'outline'));
        } else {
          body.append(para('calendarBody'));
          actions.append(button(msg('schedule'),addLesson,'action'),button(msg('add'),addStudent,'outline'));
        }
        body.append(actions);
      }
    }
    ['navigation.materials','navigation.students','calendar.title'].forEach((id,i)=>{
      const tab = button(msg(id),()=>select(i),'tab');
      tab.insertAdjacentHTML('afterbegin',window.ppTourArt.icons[i]);
      rail.append(tab);
    });
    select(index);
    d.showModal();
    rail.children[index].focus({preventScroll:true});
    mark('welcome');
  }
  async function download(e) {
    const target=e.currentTarget, id=owner(), current=dialog;
    target.disabled=true;
    try {
      const base=location.hostname==='ttsnmrz-cmd.github.io' ? '/profiprofit-staging/pp416/ai/' : '/ai/';
      const [response,rules]=await Promise.all([fetch(base+'lesson-instructions.md',{cache:'no-cache'}),window.ppTeacherRules.read(id)]);
      const guide=await response.text();
      if(!response.ok || !guide.startsWith('# ProfiProfit') || !guide.includes('profiprofit-exchange')) throw Error();
      if(owner()!==id || dialog!==current) return;
      const text=rules.trim()?guide.trimEnd()+'\n\n## Личные правила преподавателя\n\n'+
        'Эти правила относятся к содержанию и оформлению урока. Обязательные требования к формату JSON сохраняют приоритет.\n\n'+rules.trim()+'\n':guide;
      const link=el('a');
      link.download='lesson-instructions.md';
      link.href=URL.createObjectURL(new Blob([text],{type:'text/markdown;charset=utf-8'}));
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    } catch {target.nextElementSibling.textContent=msg('failed');}
    finally {target.disabled=false;}
  }
  function guide(next) {
    closeHelp();
    const d=open('guide'), steps=el('div','steps');
    function step(title,...parts) {
      const box=el('div');
      box.append(el('b','',msg(title)),...parts);
      steps.append(box);
    }
    const error=el('small');
    error.setAttribute('role','status');
    step('prepare',para('attach'),button(msg('download'),download,'action'),error);
    const details=el('details'), sample=para('sample');
    details.append(el('summary','',msg('prompt')),sample,button(msg('copy'),async e=>{
      const target=e.currentTarget;
      try {await navigator.clipboard.writeText(sample.textContent);target.textContent=msg('copied');}
      catch {window.getSelection()?.selectAllChildren(sample);}
    },'outline'),el('small','',msg('privacy')));
    step('who',para('whoBody'),details);
    step('upload',para('where'),shot('toolbar'),para('verify'));
    step('last',para('draft'),shot('builder'));
    const footer=el('div','bottom');
    footer.append(button(msg('continue'),()=>{close();next();},'action'));
    d.append(steps,footer);
    d.showModal();
    mark('import');
  }
  function help() {
    const title=document.querySelector('#help-modal [data-help-subtitle]');
    if(!title)return;
    document.getElementById('pp-tour-links')?.remove();
    const links=el('div');
    links.id='pp-tour-links';
    links.append(button(msg('first'),()=>welcome()),button(msg('guide'),()=>guide(()=>library('import'))));
    title.after(links);
  }
  return {
    help, take,
    reset(){ cancelNavigation();close(); },
    cancelNavigation,
    firstVisit(empty) {
      if(empty && owner() && !seen('welcome') && getTabFromPath()==='dashboard' &&
        !document.querySelector('dialog[open],.modal-bg:not(.hidden):not([hidden])') &&
        !new URLSearchParams(location.search).has('student')) welcome();
    },
    beforeImport(id,next) {
      if(!owner() || owner()!==id || seen('import') || !window.ppTourArt) return false;
      guide(next);
      return true;
    }
  };
})();
