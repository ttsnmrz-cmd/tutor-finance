// The profile and Classroom share a single dialog, including concurrent uploads.
window.ppSetupMaterialTips = function (settings, auth) {
  const seen = new Set();
  let active;
  const message = key => window.ppSharedMessage('teacherIntro.' + key);
  const icons = {
    light: 'M9 18h6M10 22h4M8 15c0-3-3-3-3-7a7 7 0 0 1 14 0c0 4-3 4-3 7Z',
    text: 'M6 2h12a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1ZM8 7h8M8 11h8M8 15h5',
    image: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM3 17l6-6 4 4 4-5 4 5M10 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0',
    link: 'M6 17a4 4 0 0 1-1-8 7 7 0 0 1 13-1 4.5 4.5 0 0 1 0 9M12 21V11m-4 4 4-4 4 4'
  };
  function icon(name) {
    return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[name]}"/></svg>`;
  }
  async function remember(id) {
    try {
      const {data} = await auth.getUser();
      if (data.user?.id === id && window.currentUser?.id === id && !data.user.user_metadata?.material_tips_seen) {
        await auth.updateUser({data:{material_tips_seen:true}});
      }
    } catch { /* Offline: the local acknowledgement still applies. */ }
  }
  function show(manual = false) {
    const user = window.currentUser;
    if (!user?.id) return;
    if (active) return active.pending;
    const key = 'profiprofit:material-tips:' + user.id;
    if (!manual) {
      if (seen.has(key) || user.user_metadata?.material_tips_seen === true) return;
      try { if (localStorage.getItem(key) === '1') return; } catch {}
    }
    const dialog = document.createElement('dialog');
    dialog.id = 'pp-material-tips';
    dialog.setAttribute('aria-labelledby','pp-tips-title');
    dialog.setAttribute('aria-describedby','pp-tips-intro');
    dialog.innerHTML = `
      <header>${icon('light')}<h2 tabindex="-1" autofocus id="pp-tips-title" data-tip="tipsTitle"></h2></header>
      <p id="pp-tips-intro" data-tip="tipsIntro"></p>
      <ul>${['text','image','link'].map(name => `
        <li>${icon(name)}<div><h3 data-tip="tips.${name}"></h3><p data-tip="tips.${name}Body"></p></div></li>`).join('')}</ul>
      <p class="pp-tips-note" data-tip="tipsNote"></p>
      <form method="dialog"><button type="submit" class="primary-btn" value="ok" data-tip="${manual?'close':'tipsContinue'}"></button></form>`;
    function translate() {
      dialog.querySelectorAll('[data-tip]').forEach(node => { node.textContent = message(node.dataset.tip); });
    }
    translate();
    window.addEventListener('profiprofit:language',translate);
    document.body.append(dialog);
    const pending = new Promise(resolve => {
      function finish() {
        window.removeEventListener('profiprofit:language',translate);
        dialog.remove();
        active = undefined;
        if (!manual && dialog.returnValue === 'ok' && window.currentUser?.id === user.id) {
          try { localStorage.setItem(key,'1'); } catch {}
          void remember(user.id);
        }
        resolve(dialog.returnValue !== 'reset');
      }
      dialog.addEventListener('close',finish,{once:true});
      dialog.addEventListener('click',event => {
        if (event.target !== dialog) return;
        const r = dialog.getBoundingClientRect();
        if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dialog.close();
      });
    });
    active = {dialog,pending};
    try { dialog.showModal(); }
    catch {
      dialog.remove();
      window.removeEventListener('profiprofit:language',translate);
      active = undefined;
      return;
    }
    if (!manual) seen.add(key);
    return pending;
  }
  settings.querySelector('#show-material-tips').addEventListener('click',()=>show(true));
  settings.addEventListener('pp-account-reset',()=>active?.dialog.close('reset'));
  window.ppMaterialTips = () => show();
};
