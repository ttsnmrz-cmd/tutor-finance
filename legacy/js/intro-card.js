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
  window.ppIntroCard = profile => {
    const t=key=>window.ppSharedMessage('teacherIntro.'+key);
    const card=element('article');
    card.className='pp-intro-card';
    const heading=element('header');
    if (profile.photo?.startsWith('data:image/jpeg;base64,')) {
      const img=element('img');
      img.alt='';
      img.src=profile.photo;
      heading.append(img);
    } else {
      const initial=element('span',Array.from(profile.name.trim())[0]);
      initial.setAttribute('aria-hidden','true');
      heading.append(initial);
    }
    const identity=element('div');
    identity.append(element('h3',profile.name));
    if (profile.bio?.trim()) identity.append(element('p',profile.bio));
    heading.append(identity);
    card.append(heading);
    if (profile.education?.trim()) card.append(element('h4',t('education')),element('p',profile.education));
    const links=element('ul');
    for (const link of profile.links ?? []) {
      if (!link.label?.trim() || !window.ppIntroLink(link.url)) continue;
      const item=element('li'), a=element('a',link.label);
      a.href=link.url;
      a.target='_blank';
      a.rel='noopener noreferrer';
      a.referrerPolicy='no-referrer';
      item.append(a);
      links.append(item);
    }
    if (links.childElementCount) card.append(element('h4',t('links')),links);
    return card;
  };
})();
