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
  function button(action, run, primary = false) {
    const b = el('button', primary ? 'primary-btn' : '', t(action));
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

  function copyButton(url, status) {
    const copy = button('copy', async () => {
      try {
        await navigator.clipboard.writeText(url);
        if (copy.isConnected) status.textContent = t('copied');
      } catch {
        if (copy.isConnected) status.textContent = t('copyError');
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
    const label = el('label', '', t(key));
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
    label.append(input);
    return label;
  }

  function editor(dialog, body, status, state, {name, save}) {
    const current = state.draft || state.published || {name};
    let photo = current.photo || '';
    const fields = el('fieldset');
    const visibility = el('p', 'pp-intro-hint');
    const portraitRow = el('div', 'pp-intro-row');
    const image = portrait(photo);
    const file = el('input');
    file.type = 'file';
    file.name = 'photo';
    file.accept = 'image/jpeg,image/png,image/webp';
    file.hidden = true;
    const remove = button('removePhoto', () => {
      photo = '';
      image.hidden = remove.hidden = true;
      image.removeAttribute('src');
      changed();
    });
    remove.hidden = !photo;
    portraitRow.append(image, file, button('choosePhoto', () => file.click()), remove);
    fields.append(portraitRow, el('p','pp-intro-hint',t('photoHint')),
      field('name', current.name, 100), field('bio', current.bio, 600, 3),
      field('education', current.education, 1000, 2));

    const links = el('div', 'pp-intro-links');
    const add = button('addLink', () => {
      appendLink({});
      changed();
      links.lastElementChild.querySelector('input').focus();
    });
    function appendLink(link) {
      const row = el('div', 'pp-intro-row');
      row.append(field('label', link.label, 80), field('url', link.url, 500),
        button('removeLink', () => {
          row.remove();
          add.disabled = false;
          add.focus();
          changed();
        }));
      links.append(row);
      add.disabled = links.childElementCount >= 5;
    }
    (current.links || []).forEach(appendLink);
    const linkHeader = el('div', 'pp-intro-row');
    linkHeader.append(el('h3', '', t('links')), add);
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
        else if (/(?:[?&#;]|%(?:25)*(?:3f|26|23))(?:student|token|access_token|refresh_token|student_id)(?:=|%(?:25)*3d)/i.test(value)) input.setCustomValidity(t('privateLink'));
        else if (key === 'url') result.links[result.links.length - 1].url = value;
        else result[key] = value;
      }
      return result;
    }

    let dirty = false;
    function changed() {
      dirty = true;
      status.textContent = '';
    }
    fields.addEventListener('input', event => { if (event.target !== file) changed(); });
    const actions = el('div', 'pp-intro-row pp-intro-actions');
    const preview = button('preview', () => {
      const profile = readProfile();
      if (!profile) return;
      const back = button('back', returnToEditor);
      body.replaceChildren(window.ppIntroCard(profile), back);
      dialog.querySelector('h2').textContent = t('preview');
      status.textContent = '';
      back.focus({preventScroll: true});
      dialog.scrollTop = 0;
    });
    function returnToEditor() {
      dialog.querySelector('h2').textContent = t('editor');
      body.replaceChildren(fields);
      preview.focus();
    }
    function dismiss(event) {
      event.preventDefault();
      if (!fields.isConnected) return returnToEditor();
      if (!dirty || window.confirm(window.ppSharedMessage('common.closeUnsaved'))) dialog.close();
    }
    dialog.oncancel = dismiss;
    dialog.querySelector('[data-intro-action="close"]').onclick = dismiss;
    const panel = el('section', 'pp-intro-public');
    const heading = el('div', 'pp-intro-row');
    const badge = el('span', 'pp-intro-badge');
    heading.append(el('h3', '', t('panel')), badge);
    const address = el('div', 'pp-intro-row pp-intro-address');
    preview.prepend(icon('M2 12Q12 -3 22 12Q12 27 2 12Z M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0'));
    const hide = button('hide', () => persist('hide'));
    const publish = button('publish', () => persist('publish_public'), true);
    const saveButton = button('save', () => persist(isPublic ? 'update_public' : 'save'));
    visibility.id = 'pp-intro-visibility';
    for (const action of [publish, saveButton]) action.setAttribute('aria-describedby', visibility.id);
    actions.append(preview, hide, saveButton, publish);
    panel.append(heading, address, visibility, actions);
    fields.append(panel);
    let isPublic;
    function showVisibility({published, slug}) {
      const url = published && publicURL(slug);
      isPublic = Boolean(url);
      badge.hidden = hide.hidden = !published;
      badge.textContent = t(isPublic ? 'live' : 'studentsOnly');
      badge.classList.toggle('balance-green', isPublic);
      publish.hidden = isPublic;
      saveButton.textContent = t(isPublic ? 'update' : 'save');
      saveButton.classList.toggle('primary-btn', isPublic);
      visibility.textContent = t(isPublic ? 'visible' : published ? 'legacyHint' : 'private');
      address.hidden = !isPublic;
      address.replaceChildren();
      if (isPublic) {
        const label = el('label', '', t('publicURL'));
        const input = el('input', 'soft-input');
        input.type = 'url';
        input.readOnly = true;
        input.value = url;
        input.onclick = () => input.select();
        label.append(input);
        address.append(label, copyButton(url, status));
      }
    }
    showVisibility(state);
    body.replaceChildren(fields);
    async function run(task, error) {
      fields.disabled = true;
      status.textContent = window.ppSharedMessage('common.loading');
      try { await task(); }
      catch { status.textContent = t(error); }
      finally { fields.disabled = false; }
    }
    function persist(action) {
      const profile = action === 'hide' ? null : readProfile();
      if (!profile && action !== 'hide') return;
      run(async () => {
        const next = await save(action, profile);
        if (action !== 'hide') {
          dirty = false;
          photo = next.draft.photo;
          if (photo) image.src = photo;
        }
        showVisibility(next);
        status.textContent = t({save:'saved', publish_public:'published', update_public:'published', hide:'hidden'}[action]);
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
        changed();
      }, 'photoError');
    };
  }

  let active;
  function close() {
    active?.close();
    active?.remove();
    active = null;
  }
  async function open(options, editable) {
    close();
    const dialog = active = el('dialog', 'app-card');
    dialog.id = 'pp-teacher-intro';
    dialog.dataset.teacherIntro = editable ? 'editor' : 'student';
    dialog.setAttribute('aria-labelledby', 'pp-intro-title');
    const header = el('div', 'pp-intro-row');
    const title = el('h2', '', t(editable ? 'editor' : 'title'));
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
      if (editable) editor(dialog, body, status, result, options);
      else studentView(body, result, status);
    } catch { status.textContent = t('loadError'); }
  }
  window.ppTeacherIntro = {edit: options => open(options, true), view: options => open(options, false), close};
})();
