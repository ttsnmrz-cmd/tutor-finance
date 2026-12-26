// Shared public renderer and scoped teacher editor. Match the builder's RichTextField and ToolIcon controls.
(() => {
  'use strict';
  const commands = ['bold','italic','underline','insertUnorderedList','insertOrderedList','createLink','emoji','removeFormat'];
  const t = key => window.ppSharedMessage('teacherIntro.rich.' + key);
  const icons = {
    insertUnorderedList: 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01',
    insertOrderedList: 'M10 6h10M10 12h10M10 18h10M3 4h2v5M3 9h4M3 13c4-2 5 1 0 5h4',
    createLink: 'M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-3 3M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l3-3',
    emoji: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0 M8 14q4 6 8 0 M9 9h.01 M15 9h.01'
  };
  const emoji = '🙂 😊 👋 🤝 💬 🌍 ✨ ⭐ 🎓 📚 📖 ✏️ 🏆 💡 🎯 🚀 ❤️ 🎧 🗣️ 💻 🇬🇧 🇺🇸 🇵🇱 🇩🇪 🇫🇷 🇪🇸 🇮🇹 🇵🇹 🇺🇦 🇧🇾 🇷🇺 🇨🇦 🇮🇪 🇦🇺 🇨🇿 🇳🇱 🇯🇵 🇰🇷 🇨🇳 🇹🇷'.split(' ');
  const segmenter = new Intl.Segmenter(undefined, {granularity:'grapheme'});
  window.ppIntroLength = text => {
    let count = 0;
    for (const _ of segmenter.segment(text)) count++;
    return count;
  };
  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
  };
  const safeLink = raw => raw.length <= 500 && window.ppIntroLink(raw) &&
    !/(?:[?&#;]|%(?:25)*(?:3f|26|23))(?:student|token|access_token|refresh_token|student_id)(?:=|%(?:25)*3d)/i.test(raw);
  const allowed = new Set(['b','strong','i','em','u','a','br','p','div','ol','ul','li']);
  const ignore = new Set(['script','style','iframe','object','template','svg','math','noscript']);
  function clean(source, storage = false) {
    const result = el('div');
    function copy(from, to) {
      for (const child of from.childNodes) {
        if (child.nodeType === Node.TEXT_NODE) { to.append(child.data); continue; }
        const tag = child.localName;
        if (!tag || ignore.has(tag)) continue;
        const href = child.getAttribute('href') || '';
        if (!allowed.has(tag) || (tag === 'a' && !safeLink(href))) { copy(child, to); continue; }
        const out = el(tag);
        if (tag === 'a') {
          out.setAttribute('href', href);
          if (!storage) {
            out.target = '_blank';
            out.rel = 'noopener noreferrer';
            out.referrerPolicy = 'no-referrer';
          }
        }
        copy(child, out);
        to.append(out);
      }
    }
    copy(source, result);
    return result;
  }

  // A block boundary is a single visible line break. Browsers use a lone
  // <br> to keep the caret in an empty editable line.
  const blocks = new Set(['p','div','ol','ul','li']);
  function visibleText(parent) {
    if (parent.childNodes.length === 1 && parent.firstChild.localName === 'br') return '';
    let text = '', wasBlock = false, first = true;
    for (const child of parent.childNodes) {
      const block = blocks.has(child.localName);
      if (!first && (block || wasBlock)) text += '\n';
      text += child.nodeType === Node.TEXT_NODE ? child.data : child.localName === 'br' ? '\n' : visibleText(child);
      wasBlock = block;
      first = false;
    }
    return text;
  }

  window.ppIntroText = (html, plain) => {
    const template = el('template');
    if (typeof html === 'string' && html.trim()) template.innerHTML = html;
    else template.content.textContent = plain || '';
    const out = clean(template.content);
    out.className = 'rich-output';
    return out;
  };

  let serial = 0;
  window.ppIntroRich = (host, {label, html, plain, max, onChange}) => {
    const root = el('div','rich');
    const caption = el('div','rich-caption');
    const title = el('span','',label);
    const count = el('span','rich-count');
    title.id = 'rich-label-' + ++serial;
    count.id = 'rich-count-' + serial;
    caption.append(title, count);
    const frame = el('div','rich-frame');
    const bar = el('div','rich-toolbar');
    const editor = el('div','rich-editor');
    editor.contentEditable = 'true';
    editor.setAttribute('role','textbox');
    editor.setAttribute('aria-multiline','true');
    editor.setAttribute('aria-labelledby',title.id);
    editor.setAttribute('aria-describedby',count.id);
    title.onclick = () => editor.focus();
    bar.setAttribute('role','group');
    bar.setAttribute('aria-labelledby',title.id);
    editor.replaceChildren(...window.ppIntroText(html, plain).childNodes);
    const panel = el('div','rich-panel');
    panel.hidden = true;
    frame.append(bar, panel, editor);
    root.append(caption, frame);
    host.replaceChildren(root);

    let selection, openButton, valid;
    function update(notify = true) {
      const size = window.ppIntroLength(visibleText(editor));
      valid = size <= max;
      count.textContent = size + ' / ' + max;
      count.title = valid ? '' : t('textLimit');
      editor.setAttribute('aria-invalid', String(!valid));
      root.classList.toggle('rich-over', !valid);
      if (notify) onChange?.();
    }
    function remember() {
      if (!editor.isConnected) {
        document.removeEventListener('selectionchange', remember);
        return;
      }
      const sel = getSelection();
      if (!sel.rangeCount || !editor.contains(sel.anchorNode) || !editor.contains(sel.focusNode)) return;
      selection = sel.getRangeAt(0).cloneRange();
      for (const b of bar.querySelectorAll('[aria-pressed]')) {
        b.setAttribute('aria-pressed',String(document.queryCommandState(b.dataset.richCommand)));
      }
    }
    function restore() {
      editor.focus({preventScroll:true});
      const sel = getSelection();
      if (selection && editor.contains(selection.commonAncestorContainer)) {
        sel.removeAllRanges();
        sel.addRange(selection);
      } else {
        sel.selectAllChildren(editor);
        sel.collapseToEnd();
      }
    }
    function close() {
      openButton?.setAttribute('aria-expanded','false');
      openButton = null;
      panel.hidden = true;
      panel.replaceChildren();
      document.removeEventListener('pointerdown', outside, true);
    }
    function outside(e) {
      if (!root.contains(e.target)) close();
    }
    function apply(cmd, value) {
      close();
      restore();
      if (cmd === 'removeFormat') {
        document.execCommand('unlink');
        for (const list of ['insertUnorderedList','insertOrderedList']) {
          if (document.queryCommandState(list)) document.execCommand(list);
        }
      }
      if (cmd === 'createLink' && getSelection().isCollapsed) {
        const a = el('a','',value);
        a.href = value;
        document.execCommand('insertHTML', false, a.outerHTML);
      } else {
        document.execCommand(cmd, false, value);
      }
      remember();
      update(false);
    }
    function toggle(b, cmd) {
      const already = b === openButton;
      close();
      if (already) { restore(); return; }
      openButton = b;
      b.setAttribute('aria-expanded','true');
      panel.hidden = false;
      panel.classList.toggle('rich-emojis', cmd === 'emoji');
      document.addEventListener('pointerdown', outside, true);
      if (cmd === 'emoji') {
        for (const char of emoji) {
          const choice = el('button','',char);
          choice.type = 'button';
          choice.onclick = () => apply('insertText', char);
          panel.append(choice);
        }
        panel.firstChild.focus({preventScroll:true});
      } else {
        const input = el('input');
        input.type = 'url';
        input.placeholder = 'https://';
        input.setAttribute('aria-label', t('createLink'));
        const insert = el('button','',t('insert'));
        insert.type = 'button';
        insert.onclick = () => {
          const url = input.value.trim();
          if (!safeLink(url)) {
            input.setCustomValidity(t('unsafeLink'));
            input.reportValidity();
          } else apply('createLink', url);
        };
        input.oninput = () => input.setCustomValidity('');
        input.onkeydown = e => { if (e.key === 'Enter') {e.preventDefault(); insert.click();} };
        panel.append(input, insert);
        input.focus();
      }
    }
    commands.forEach((cmd, index) => {
      const b = el('button');
      b.type = 'button';
      b.title = t(cmd);
      b.setAttribute('aria-label', t(cmd));
      b.dataset.richCommand = cmd;
      if (index < 5) b.setAttribute('aria-pressed','false');
      if (icons[cmd]) {
        const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
        svg.setAttribute('viewBox','0 0 24 24');
        svg.setAttribute('aria-hidden','true');
        const path = document.createElementNS(svg.namespaceURI,'path');
        path.setAttribute('d',icons[cmd]);
        svg.append(path);
        b.append(svg);
      } else b.textContent = ['B','I','U'][index] || 'Tx';
      b.onmousedown = e => e.preventDefault();
      if (cmd === 'emoji' || cmd === 'createLink') {
        b.setAttribute('aria-expanded','false');
        b.onclick = () => toggle(b, cmd);
      } else b.onclick = () => apply(cmd);
      bar.append(b);
    });
    root.onkeydown = e => {
      if (e.key === 'Escape' && openButton) {
        e.preventDefault();
        e.stopPropagation();
        close();
        restore();
      }
    };
    root.onfocusout = e => { if (e.relatedTarget && !root.contains(e.relatedTarget)) close(); };
    editor.onpointerdown = close;
    editor.onfocus = () => document.addEventListener('selectionchange', remember);
    editor.onblur = () => document.removeEventListener('selectionchange', remember);
    editor.oninput = () => { remember(); update(); };
    editor.onbeforeinput = event => {
      if (/^format(?!Bold$|Italic$|Underline$)/.test(event.inputType)) event.preventDefault();
    };
    editor.onpaste = e => {
      e.preventDefault();
      const text = e.clipboardData?.getData('text/plain');
      if (text) document.execCommand('insertText', false, text);
    };
    editor.ondrop = e => e.preventDefault();
    editor.onclick = e => { if (e.target.closest('a')) e.preventDefault(); };
    update(false);
    function translate(newLabel) {
      close();
      title.textContent = newLabel;
      for (const button of bar.children) {
        button.title = t(button.dataset.richCommand);
        button.setAttribute('aria-label', button.title);
      }
      update(false);
    }
    function destroy() {
      close();
      document.removeEventListener('selectionchange', remember);
    }
    return {
      editor, translate, destroy,
      read() {
        const safe = clean(editor, true);
        return {plain: visibleText(safe), html: safe.innerHTML};
      },
      valid: () => valid
    };
  };
})();
