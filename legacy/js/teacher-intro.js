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
    body.append(window.ppIntroCard(profile));
    const url = publicURL(profile.slug);
    if (!url) return;
    const actions = el('div', 'pp-intro-row pp-intro-share');
    const share = button('share', async () => {
      status.textContent = '';
      share.disabled = true;
      const data = {url};
      try {
        if (typeof navigator.share === 'function' && (!navigator.canShare || navigator.canShare(data))) {
          await navigator.share(data);
          return;
        }
      } catch (error) {
        // Cancelling the system sheet must leave the clipboard untouched.
        if (error.name === 'AbortError') return;
      } finally {
        share.disabled = false;
      }
      try {
        await navigator.clipboard.writeText(url);
        status.textContent = t('linkCopied');
      } catch {
        status.textContent = t('copyError') + ' ' + url;
      }
    }, true);
    share.prepend(icon('M8 11 16 6 M8 13 16 18 M8 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0 M22 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0 M22 19a3 3 0 1 1-6 0 3 3 0 1 1 6 0'));
    actions.append(share);
    body.append(actions);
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

  function field(key, value, maxLength, rows = 0) {
    const label = el('label');
    const input = el(rows ? 'textarea' : 'input', 'soft-input');
    input.name = key;
    input.maxLength = maxLength;
    input.value = value || '';
    if (rows) input.rows = rows;
    if (key === 'url') {
      input.type = 'url';
      input.placeholder = 'https://';
    }
    input.oninput = () => input.setCustomValidity('');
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
    const displayName = field('name', current.name, 100);
    const nameInput = displayName.querySelector('input');
    function updateInitials() {
      const parts = nameInput.value.trim().split(/\s+/);
      initials.textContent = parts.slice(0, 2).map(part => Array.from(part)[0]).join('');
      if (!initials.textContent) initials.append(icon('M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M4 21a8 8 0 0 1 16 0'));
      initials.hidden = Boolean(photo);
    }
    nameInput.addEventListener('input', updateInitials);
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
    photoTools.append(file, button('choosePhoto', () => file.click()), remove, photoHint);
    portraitRow.append(image, initials, photoTools);
    fields.append(portraitRow, displayName, field('bio', current.bio, 600, 3),
      field('education', current.education, 1000, 2));

    const links = el('div', 'pp-intro-links');
    const add = button('addLink', () => {
      appendLink({});
      clearFeedback();
      links.lastElementChild.querySelector('input').focus();
    });
    function appendLink(link) {
      const row = el('div', 'pp-intro-row');
      row.append(field('label', link.label, 80), field('url', link.url, 500),
        button('removeLink', () => {
          row.remove();
          add.disabled = false;
          add.focus();
          clearFeedback();
        }));
      links.append(row);
      add.disabled = links.childElementCount >= 5;
    }
    (current.links || []).forEach(appendLink);
    const linkHeader = el('div', 'pp-intro-row');
    const linkTitle = el('h3');
    linkTitle.append(caption('links'));
    linkHeader.append(linkTitle, add);
    fields.append(linkHeader, links);

    function readProfile() {
      const result = {photo, links: []};
      for (const input of fields.querySelectorAll('input:not([type=file])[name], textarea')) {
        const key = input.name;
        const value = input.value.trim();
        if (!value && ['name', 'label', 'url'].includes(key)) input.setCustomValidity(t('required'));
        else if (/(?:[?&#;]|%(?:25)*(?:3f|26|23))(?:student|token|access_token|refresh_token|student_id)(?:=|%(?:25)*3d)/i.test(value)) input.setCustomValidity(t('privateLink'));
        else if (key === 'url' && !window.ppIntroLink(value)) input.setCustomValidity(t('invalidLink'));
        if (!input.reportValidity()) return null;
        if (key === 'label') result.links.push({label: value});
        else if (key === 'url') result.links[result.links.length - 1].url = value;
        else result[key] = value;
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
    const preview = button('preview', () => {
      const profile = readProfile();
      if (!profile) return;
      clearFeedback();
      root.replaceChildren(back, window.ppIntroCard(profile));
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
    function showVisibility({published, slug, withdrawn}) {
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
        const label = el('label');
        const input = el('input', 'soft-input');
        input.type = 'url';
        input.readOnly = true;
        input.value = url;
        input.onclick = () => input.select();
        label.append(caption('publicURL'), input);
        address.append(label, copyButton(url, (key, error) => {
          address.after(feedback);
          notify(key, error);
        }));
      }
    }
    showVisibility(state);
    root.replaceChildren(fields);
    function translate() {
      for (const item of fields.querySelectorAll('[data-intro-message]')) {
        item.textContent = t(item.dataset.introMessage);
      }
      const copy = address.querySelector('button');
      if (copy) {
        copy.setAttribute('aria-label', t('copy'));
        copy.title = t('copy');
      }
      back.replaceChildren(caption('back'));
      if (back.isConnected) root.replaceChildren(back, window.ppIntroCard(readProfile()));
    }
    window.addEventListener('profiprofit:language', translate);
    cleanup = () => {
      clearTimeout(feedbackTimer);
      window.removeEventListener('profiprofit:language', translate);
    };
    async function run(task, error) {
      fields.disabled = true;
      clearFeedback();
      if (error === 'photoError') portraitRow.after(feedback);
      else fields.append(feedback);
      feedback.textContent = window.ppSharedMessage('common.loading');
      try { await task(); }
      catch { notify(error, true); }
      finally { fields.disabled = false; }
    }
    function persist(action) {
      const profile = action === 'hide' ? null : readProfile();
      if (!profile && action !== 'hide') return;
      run(async () => {
        const next = await save(action, profile);
        if (action !== 'hide') {
          photo = next.draft.photo;
          if (photo) image.src = photo;
        }
        showVisibility(next);
        notify({save:'saved', publish_public:'published', update_public:'published', hide:'hidden'}[action]);
      }, 'saveError');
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
