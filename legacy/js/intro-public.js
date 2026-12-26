(() => {
  'use strict';
  const root=document.documentElement;
  const main=document.querySelector('main');
  const language=document.querySelector('select');
  const theme=document.querySelector('button');
  let request, profile, state;
  const locale=navigator.language.split('-')[0];
  language.value=Object.hasOwn(window.ppIntroMessages,locale)?locale:'en';
  root.dataset.theme=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';
  window.ppSharedMessage=key=>window.ppIntroMessages[language.value][key];
  function render() {
    const t=window.ppSharedMessage;
    root.lang=language.value;
    document.title=t('teacherIntro.publicTitle')+' · ProfiProfit';
    language.setAttribute('aria-label',t('profile.language'));
    theme.textContent=t(root.dataset.theme==='dark'?'teacherIntro.light':'teacherIntro.dark');
    if (profile) main.replaceChildren(window.ppIntroCard(profile,{slug:location.hash.slice(1)}));
    else if (state==='teacherIntro.withdrawnTitle') {
      const title=document.createElement('h1'), body=document.createElement('p');
      title.textContent=t(state);
      body.textContent=t('teacherIntro.withdrawnBody');
      main.replaceChildren(title,body);
    } else main.textContent=t(state);
  }
  function clear(){
    document.querySelectorAll('dialog.dc-view[open]').forEach(dialog=>dialog.close());
    request?.abort();
    profile=null;
    state='common.loading';
    render();
  }
  async function load(){
    clear();
    const slug=location.hash.slice(1);
    if (location.search || !window.ppIntroURL(slug)) {
      state='teacherIntro.unavailable';
      render();
      return;
    }
    const controller=request=new AbortController();
    try {
      const response=await fetch(window.ppIntroConfig.endpoint,{
        method:'POST',credentials:'omit',cache:'no-store',redirect:'error',
        signal:controller.signal,referrerPolicy:'no-referrer',
        headers:{apikey:window.ppIntroConfig.key,'Content-Type':'application/json'},
        body:JSON.stringify({p_slug:slug})
      });
      if (!response.ok) throw Error();
      const data=await response.json();
      if (controller.signal.aborted) return;
      if (data?.withdrawn===true) state='teacherIntro.withdrawnTitle';
      else {
        profile=data;
        state='teacherIntro.unavailable';
      }
    } catch {
      if (controller.signal.aborted) return;
      state='teacherIntro.loadError';
    }
    render();
  }
  language.onchange=render;
  theme.onclick=()=>{root.dataset.theme=root.dataset.theme==='dark'?'light':'dark';render();};
  window.addEventListener('hashchange',load);
  window.addEventListener('pagehide',clear);
  window.addEventListener('pageshow',event=>{if(event.persisted)load();});
  document.addEventListener('visibilitychange',()=>document.hidden?clear():load());
  load();
})();
