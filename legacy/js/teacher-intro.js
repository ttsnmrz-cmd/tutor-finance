/* The teacher's local preview and the student's published copy share the same renderer. */
(() => {
  'use strict';
  const t = key => window.ppSharedMessage('teacherIntro.' + key);
  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
  };
  function caption(key) {
    const span = el('span', '', t(key));
    span.dataset.introMessage = key;
    return span;
  }
  function button(action, run, primary = false) {
    const b = el('button', primary ? 'primary-btn' : '');
    b.append(caption(action));
    b.type = 'button';
    b.dataset.introAction = action;
    b.onclick = run;
    return b;
  }
  function portrait(src) {
    const image = el('img');
    image.alt = '';
    if (src?.startsWith('data:image/jpeg;base64,')) image.src = src;
    else image.hidden = true;
    return image;
  }
  function icon(path) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const line = document.createElementNS(svg.namespaceURI, 'path');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    line.setAttribute('d', path);
    svg.append(line);
    return svg;
  }

  // Never derive a share URL from the current page or its query string.
  function publicURL(slug) {
    if (!slug) return '';
    const url = new URL(window.ppIntroURL(slug));
    const local = url.origin === location.origin && ['localhost','127.0.0.1'].includes(url.hostname);
    if ((!local && url.protocol !== 'https:') || url.origin !== location.origin || url.search || url.username || url.password) throw Error();
    return url.href;
  }

  function copyButton(url, notify) {
    const copy = button('copy', async () => {
      try {
        await navigator.clipboard.writeText(url);
        if (copy.isConnected) notify('copied');
      } catch {
        if (copy.isConnected) notify('copyError', true);
      }
    });
    copy.replaceChildren(icon('M9 9h11v12H9z M15 6V3H4v12h2'));
    copy.setAttribute('aria-label', t('copy'));
    copy.title = t('copy');
    return copy;
  }
  function studentView(body, profile, status) {
    if (!profile) {
      body.append(el('p', 'pp-intro-hint', t('empty')));
      return;
    }
    body.append(window.ppIntroCard(profile, {slug:profile.slug, status}));
  }

  // Decode and re-encode locally, stripping metadata and rejecting unsupported files.
  async function photoData(file) {
    if (!['image/jpeg','image/webp','image/png'].includes(file.type) || file.size > 5 * 1024 * 1024) throw Error();
    const image = await createImageBitmap(file);
    try {
      const scale = Math.min(1, 512 / Math.max(image.width, image.height));
      const canvas = el('canvas');
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = 'white';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      for (const quality of [.86, .68, .5]) {
        const data = canvas.toDataURL('image/jpeg', quality);
        if (data.startsWith('data:image/jpeg;base64,') && data.length <= 300000) return data;
      }
      throw Error();
    } finally { image.close(); }
  }

  function field(key, value) {
    const label = el('label', 'pp-intro-field');
    const input = el('input', 'soft-input');
    input.name = key;
    input.autocomplete = 'off';
    input.value = value || '';
    input.oninput = () => {
      input.removeAttribute('aria-invalid');
      input.setCustomValidity('');
    };
    label.append(caption(key), input);
    return label;
  }

  function editor(root, state, {name, save}) {
    const current = state.draft || state.published || {name};
    let photo = current.photo || '';
    const fields = el('fieldset');
    fields.setAttribute('aria-labelledby', 'pp-intro-title');
    const visibility = el('p', 'pp-intro-hint');
    const portraitRow = el('div', 'pp-intro-row pp-intro-portrait');
    const image = portrait(photo);
    const initials = el('span', 'pp-intro-initials');
    initials.setAttribute('aria-hidden', 'true');
    const displayName = field('name', current.name);
    const nameInput = displayName.querySelector('input');
    function updateInitials() {
      const parts = nameInput.value.trim().split(/\s+/);
      initials.textContent = parts.slice(0, 2).map(part => Array.from(part)[0]).join('');
      if (!initials.textContent) initials.append(icon('M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M4 21a8 8 0 0 1 16 0'));
      initials.hidden = Boolean(photo);
    }
    function nameValid() {
      const value = nameInput.value.trim();
      return Boolean(value) && window.ppIntroLength(value) <= 100;
    }
    nameInput.addEventListener('input', () => {
      updateInitials();
      nameInput.setAttribute('aria-invalid', String(!nameValid()));
    });
    updateInitials();
    const file = el('input');
    file.type = 'file';
    file.name = 'photo';
    file.accept = 'image/jpeg,image/png,image/webp';
    file.hidden = true;
    const remove = button('removePhoto', () => {
      photo = '';
      image.hidden = remove.hidden = true;
      image.removeAttribute('src');
      updateInitials();
      clearFeedback();
    });
    remove.hidden = !photo;
    const photoTools = el('div', 'pp-intro-row');
    const photoHint = el('p', 'pp-intro-hint');
    photoHint.append(caption('photoHint'));
    const choose = button('choosePhoto', () => file.click());
    choose.prepend(icon('M4 7H7L9 4H15L17 7H20Q22 7 22 9V18Q22 20 20 20H4Q2 20 2 18V9Q2 7 4 7 M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0'));
    photoTools.append(file, choose, remove, photoHint);
    portraitRow.append(image, initials, photoTools);
    const identity = el('div', 'pp-intro-row pp-intro-identity');
    identity.append(portraitRow, displayName);
    fields.append(identity);

    const rich = {};
    for (const [key, max] of [['bio', 1500], ['education', 1000]]) {
      const host = el('div');
      host.dataset.introField = key;
      fields.append(host);
      rich[key] = window.ppIntroRich(host, {
        label: t(key), html: current[key + 'Html'], plain: current[key], max
      });
    }
    const attachments = el('div', 'pp-intro-documents');
    const docs = (current.docs || []).slice();
    function mountDocs() {
      window.ppIntroDocs(attachments, docs, {edit:true, onChange:clearFeedback});
    }
    const contact = el('div', 'pp-intro-contact');
    const telegram = field('telegram', current.telegram);
    const username = telegram.querySelector('input');
    username.placeholder = '@username';
    username.setAttribute('aria-describedby', 'pp-intro-contact-note');
    username.spellcheck = false;
    const label = el('span');
    const optional = el('span', 'pp-intro-hint');
    optional.append(' · ', caption('optional'));
    label.append(telegram.firstChild, optional);
    telegram.prepend(label);
    const note = el('p','pp-intro-hint');
    note.id = 'pp-intro-contact-note';
    note.append(caption('tgHint'));
    contact.append(telegram, note);
    fields.append(attachments, contact);

    function invalid(node, key) {
      node.setAttribute('aria-invalid', 'true');
      node.focus();
      if (node instanceof HTMLInputElement) {
        node.setCustomValidity(t(key));
        node.reportValidity();
      } else {
        node.after(feedback);
        notify(key, true);
      }
      return null;
    }
    function readProfile() {
      if (attachments.getAttribute('aria-busy') === 'true') {
        attachments.after(feedback);
        notify('filesBusy', true);
        return null;
      }
      const result = {name:nameInput.value.trim(), photo, docs, telegram:''};
      const sensitive = /(?:[?&#;]|%(?:25)*(?:3f|26|23))(?:student|token|access_token|refresh_token|student_id)(?:=|%(?:25)*3d)/i;
      if (!nameValid()) return invalid(nameInput, 'invalidName');
      if (sensitive.test(result.name)) return invalid(nameInput, 'privateLink');
      for (const [key, field] of Object.entries(rich)) {
        const {plain, html} = field.read();
        if (!field.valid()) return invalid(field.editor, 'rich.textLimit');
        if (sensitive.test(plain)) return invalid(field.editor, 'privateLink');
        result[key] = plain;
        result[key + 'Html'] = html;
      }
      const handle = username.value.trim();
      if (handle) {
        if (!/^@?[a-zA-Z0-9_]{5,32}$/.test(handle)) return invalid(username, 'invalidTg');
        result.telegram = '@' + handle.replace(/^@/, '');
      }
      return result;
    }

    const feedback = el('p', 'pp-intro-hint');
    feedback.setAttribute('role', 'status');
    let feedbackTimer;
    function clearFeedback() {
      clearTimeout(feedbackTimer);
      feedback.textContent = '';
      delete feedback.dataset.state;
    }
    function notify(key, error = false) {
      clearFeedback();
      feedback.dataset.state = error ? 'error' : 'saved';
      feedback.append(caption(key));
      if (!error) feedbackTimer = setTimeout(clearFeedback, 2000);
    }
    fields.addEventListener('input', clearFeedback);
    const actions = el('div', 'pp-intro-row pp-intro-actions');
    const back = button('back', () => {
      root.replaceChildren(fields);
      preview.focus();
    });
    let slug;
    const preview = button('preview', () => {
      const profile = readProfile();
      if (!profile) return;
      clearFeedback();
      root.replaceChildren(back, window.ppIntroCard(profile, {slug, owner:true}));
      back.focus();
    });
    const panel = el('div', 'pp-intro-public');
    const heading = el('div', 'pp-intro-row');
    const title = el('h3');
    title.id = 'pp-intro-title';
    title.append(caption('panel'));
    const badge = el('span', 'pp-intro-badge');
    heading.append(title, badge);
    const address = el('div', 'pp-intro-row pp-intro-address');
    preview.prepend(icon('M2 12Q12 -3 22 12Q12 27 2 12Z M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0'));
    const hide = button('hide', () => persist('hide'));
    const publish = button('publish', () => persist('publish_public'), true);
    const saveButton = button('save', () => persist(isPublic ? 'update_public' : 'save'));
    visibility.id = 'pp-intro-visibility';
    for (const action of [publish, saveButton]) action.setAttribute('aria-describedby', visibility.id);
    actions.append(preview, hide, saveButton, publish);
    panel.append(heading, visibility, address);
    fields.prepend(panel);
    fields.append(actions, feedback);
    let isPublic;
    function showVisibility({published, slug:publicSlug, withdrawn}) {
      slug = published ? publicSlug : null;
      const url = published && publicURL(slug);
      isPublic = Boolean(url);
      hide.hidden = !published;
      const badgeKey = isPublic ? 'live' : published ? 'studentsOnly' : withdrawn ? 'withdrawnBadge' : 'draftBadge';
      badge.dataset.state = badgeKey;
      badge.replaceChildren(caption(badgeKey));
      badge.classList.toggle('balance-green', isPublic);
      publish.hidden = isPublic;
      saveButton.replaceChildren(caption(isPublic ? 'update' : 'save'));
      saveButton.classList.toggle('primary-btn', isPublic);
      visibility.replaceChildren(caption(isPublic ? 'visible' : published ? 'legacyHint' : withdrawn ? 'withdrawnHint' : 'private'));
      address.hidden = !isPublic;
      address.replaceChildren();
      if (isPublic) {
        const input = el('input', 'soft-input');
        input.setAttribute('aria-label', t('publicURL'));
        input.type = 'url';
        input.readOnly = true;
        input.value = url;
        input.onclick = () => input.select();
        address.append(input, copyButton(url, (key, error) => {
          address.after(feedback);
          notify(key, error);
        }));
      }
    }
    showVisibility(state);
    root.replaceChildren(fields);
    mountDocs();
    function translate() {
      for (const item of fields.querySelectorAll('[data-intro-message]')) {
        item.textContent = t(item.dataset.introMessage);
      }
      const copy = address.querySelector('button');
      if (copy) {
        copy.setAttribute('aria-label', t('copy'));
        copy.title = t('copy');
        address.querySelector('input').setAttribute('aria-label', t('publicURL'));
      }
      back.replaceChildren(caption('back'));
      for (const [key, field] of Object.entries(rich)) field.translate(t(key));
      if (attachments.getAttribute('aria-busy') !== 'true') mountDocs();
      if (back.isConnected) {
        const profile = readProfile();
        if (profile) root.replaceChildren(back, window.ppIntroCard(profile, {slug, owner:true}));
      }
    }
    window.addEventListener('profiprofit:language', translate);
    cleanup = () => {
      for (const field of Object.values(rich)) field.destroy();
      clearTimeout(feedbackTimer);
      window.removeEventListener('profiprofit:language', translate);
    };
    async function run(task, error) {
      fields.disabled = true;
      for (const field of Object.values(rich)) field.editor.inert = true;
      clearFeedback();
      if (error === 'photoError') identity.after(feedback);
      else fields.append(feedback);
      feedback.textContent = window.ppSharedMessage('common.loading');
      try { await task(); }
      catch { notify(error, true); }
      finally {
        fields.disabled = false;
        for (const field of Object.values(rich)) field.editor.inert = false;
      }
    }
    function persist(action) {
      const profile = action === 'hide' ? null : readProfile();
      if (!profile && action !== 'hide') return;
      run(async () => {
        const next = await save(action, profile);
        if (active !== root) return;
        if (action !== 'hide') {
          docs.splice(0, docs.length, ...(next.draft.docs || []));
          mountDocs();
          photo = next.draft.photo;
          if (photo) image.src = photo;
        }
        showVisibility(next);
        notify({save:'saved', publish_public:'published', update_public:'published', hide:'hidden'}[action]);
      }, profile?.docs.some(doc => doc.file) ? 'uploadError' : 'saveError');
    }
    file.onchange = () => {
      const selected = file.files[0];
      if (!selected) return;
      file.value = '';
      run(async () => {
        photo = await photoData(selected);
        image.src = photo;
        image.hidden = remove.hidden = false;
        updateInitials();
        clearFeedback();
      }, 'photoError');
    };
  }

  let active, cleanup;
  function close() {
    cleanup?.();
    cleanup = null;
    active?.close?.();
    active?.remove();
    active = null;
  }
  async function edit(options) {
    if (active?.parentElement === options.host && active.dataset.teacherIntro === 'editor') return;
    close();
    const root = active = el('section', 'profile-card');
    root.id = 'pp-teacher-intro';
    root.dataset.teacherIntro = 'editor';
    const loading = el('p', 'pp-intro-hint', window.ppSharedMessage('common.loading'));
    loading.setAttribute('role','status');
    root.append(loading);
    options.host.replaceChildren(root);
    try {
      const state = await options.load();
      if (active !== root || !root.isConnected) return;
      editor(root, state, options);
    } catch {
      loading.textContent = t('loadError');
      if (active === root) active = null;
    }
  }
  async function view(options) {
    close();
    const dialog = active = el('dialog', 'app-card');
    dialog.id = 'pp-teacher-intro';
    dialog.dataset.teacherIntro = 'student';
    dialog.setAttribute('aria-labelledby', 'pp-intro-title');
    const header = el('div', 'pp-intro-row');
    const title = el('h2', '', t('title'));
    title.id = 'pp-intro-title';
    const dismiss = button('close', () => dialog.close());
    dismiss.setAttribute('aria-label', t('close'));
    dismiss.textContent = '×';
    header.append(title, dismiss);
    const status = el('p', 'pp-intro-hint', window.ppSharedMessage('common.loading'));
    status.setAttribute('role','status');
    const body = el('div');
    dialog.append(header, body, status);
    document.body.append(dialog);
    dialog.onclose = () => {
      if (active === dialog) active = null;
      dialog.remove();
    };
    dialog.showModal();
    try {
      const result = await options.load();
      if (!dialog.open || active !== dialog) return;
      status.textContent = '';
      studentView(body, result, status);
    } catch { status.textContent = t('loadError'); }
  }
  window.ppTeacherIntro = {edit, view, close};
})();
