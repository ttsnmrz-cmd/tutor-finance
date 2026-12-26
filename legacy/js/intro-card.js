// Shared by editor preview, student dialog and the standalone anonymous page.
// No cabinet session, storage, Supabase SDK or query parameters.
(() => {
  'use strict';
  window.ppIntroURL = slug => typeof slug==='string' && /^[a-f0-9]{32}$/.test(slug)
    ? new URL('/t/#'+slug,location.origin).href : '';
  window.ppIntroLink = value => {
    if (typeof value!=='string' || !/^https:\/\/[^/@?#\s]+([/?#]\S*)?$/i.test(value) || value.includes('\\')) return false;
    try {
      const url = new URL(value);
      if (url.username || url.password || /(^|\.)profiprofit\.com\.?$/i.test(url.hostname)) return false;
      return !/[?&#;](student|token|access_token|refresh_token|student_id)=/i.test(decodeURIComponent(value));
    } catch { return false; }
  };
  function element(tag,text) {
    const node=document.createElement(tag);
    if (text) node.textContent=text;
    return node;
  }
  const t = key => window.ppSharedMessage('teacherIntro.'+key);
  function symbol(path) {
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    const line=document.createElementNS(svg.namespaceURI,'path');
    svg.setAttribute('viewBox','0 0 24 24');
    svg.setAttribute('aria-hidden','true');
    line.setAttribute('d',path);
    svg.append(line);
    return svg;
  }
  function shareButton(url,status) {
    const button=element('button',t('share'));
    button.prepend(symbol('M8 11 16 6 M8 13 16 18 M8 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0 M22 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0 M22 19a3 3 0 1 1-6 0 3 3 0 1 1 6 0'));
    button.type='button';
    button.className='primary-btn';
    button.dataset.introAction='share';
    button.onclick=async()=>{
      status.textContent='';
      button.disabled=true;
      try {
        const data={url};
        if(navigator.share && (!navigator.canShare || navigator.canShare(data))){
          await navigator.share(data);
          return;
        }
      } catch(error) {
        if(error.name==='AbortError')return;
      } finally { button.disabled=false; }
      try {
        await navigator.clipboard.writeText(url);
        status.textContent=t('linkCopied');
      } catch {
        status.textContent=t('copyError')+' '+url;
      }
    };
    return button;
  }
  window.ppIntroCard=(profile,{slug,owner=false,status}={})=>{
    const card=element('article');
    card.className='pp-intro-card';
    card.dataset.teacherIntro='';
    const heading=element('header');
    if(profile.photo?.startsWith('data:image/jpeg;base64,')){
      const img=element('img');
      img.alt='';
      img.src=profile.photo;
      heading.append(img);
    }else{
      const initial=element('span',Array.from(profile.name.trim())[0]);
      initial.setAttribute('aria-hidden','true');
      heading.append(initial);
    }
    heading.append(element('h3',profile.name));
    card.append(heading);
    function section(key,content){
      const block=element('section');
      block.append(element('h4',t(key)),content);
      card.append(block);
    }
    for(const key of ['bio','education']){
      const content=window.ppIntroText(profile[key+'Html']||'',profile[key]||'');
      if(!content.textContent.trim())continue;
      if(key==='bio')card.append(content);
      else section(key,content);
    }
    if(profile.docs?.length){
      const host=element('div');
      window.ppIntroDocs(host,profile.docs,{owner,slug});
      section('docTitle',host);
    }
    const footer=element('footer');
    const username=String(profile.telegram||'').trim();
    if(/^@?[a-zA-Z0-9_]{5,32}$/.test(username)){
      const contact=element('a',t('contact'));
      contact.prepend(symbol('M2 10 22 3 15 21 11 13Z M11 13 22 3'));
      contact.dataset.introAction='contact';
      contact.href='https://t.me/'+username.replace(/^@/,'');
      contact.target='_blank';
      contact.rel='noopener noreferrer';
      contact.referrerPolicy='no-referrer';
      footer.append(contact);
    }
    const url=window.ppIntroURL(slug);
    if(url){
      const feedback=status||element('div');
      if(!status)feedback.setAttribute('role','status');
      footer.append(shareButton(url,feedback));
      if(!status)footer.append(feedback);
    }
    if(footer.childElementCount)card.append(footer);
    return card;
  };
})();
