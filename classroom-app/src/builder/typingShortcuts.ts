type Typed = {node: Text; offset: number; text: string};

function symbolFor({node, offset, text}: Typed, editor: HTMLElement) {
  const parent = node.parentElement;
  if (!parent || parent.closest('a,code,pre,kbd,samp,[contenteditable="false"]')) return;
  if (node.data.slice(offset - 2, offset) !== text) return;
  const block = parent.closest('p,li,div,td,th,h1,h2,h3,blockquote') || editor;
  // Include adjacent formatting spans when looking for word and URL boundaries.
  const before = document.createRange();
  before.selectNodeContents(block);
  before.setEnd(node, offset - 2);
  const prefix = before.toString();
  if (prefix.split('`').length % 2 === 0) return;
  if (text === '->') {
    const token = prefix.match(/\S*$/u)?.[0] || '';
    if (/(?:[:/@\\]|www\.|\.[\p{L}\d]|-$)/iu.test(token)) return;
    return '→';
  }
  if (/\S$/u.test(prefix)) return;
  const after = document.createRange();
  after.selectNodeContents(block);
  after.setStart(node, offset);
  if (/^[-\p{L}\p{M}\p{N}_]/u.test(after.toString())) return;
  return '—';
}

/** Scope shortcuts to one editable authoring or teacher notes surface. */
export function bindTypingShortcuts(layout: HTMLElement) {
  let typed: Typed | undefined;
  const reset = () => { typed = undefined; };
  function input(event: Event) {
    const previous = typed;
    reset();
    if (!(event instanceof InputEvent) || event.isComposing || event.inputType !== 'insertText') return;
    if (event.data !== '-' && event.data !== '>') return;
    if (!(event.target instanceof HTMLElement) || !event.target.matches('.mb-rich-input,.mb-gap-editable')) return;
    const selection = getSelection();
    const node = selection?.focusNode;
    if (!selection?.isCollapsed || !(node instanceof Text) || !event.target.contains(node)) return;
    const offset = selection.focusOffset;
    const adjacent = previous?.node === node && previous.offset === offset - 1;
    if (adjacent && previous.text === '-') typed = {node, offset, text: '-' + event.data};
    else if (event.data === '-') typed = {node, offset, text: '-'};
  }
  function beforeInput(event: InputEvent) {
    if (!typed || typed.text.length !== 2) return;
    const pair = typed;
    reset();
    if (event.defaultPrevented || event.isComposing || !(event.target instanceof HTMLElement)) return;
    const space = event.inputType === 'insertText' && event.data === ' ';
    if (!space && event.inputType !== 'insertParagraph' && event.inputType !== 'insertLineBreak') return;
    const selection = getSelection();
    if (!selection?.isCollapsed || selection.focusNode !== pair.node || selection.focusOffset !== pair.offset ||
        !event.target.contains(pair.node)) return;
    const symbol = symbolFor(pair, event.target);
    if (!symbol) return;
    // Keep browser undo and the editor's normal input/commit path. Let the original
    // space or Enter run at the resulting caret (including in lists and tables).
    selection.setBaseAndExtent(pair.node, pair.offset - 2, pair.node, pair.offset);
    if (!document.execCommand('insertText', false, symbol)) selection.collapseToEnd();
  }
  layout.addEventListener('input', input);
  layout.addEventListener('beforeinput', beforeInput);
  layout.addEventListener('focusout', reset);
  layout.addEventListener('pointerdown', reset);
  layout.addEventListener('paste', reset);
  return () => {
    layout.removeEventListener('input', input);
    layout.removeEventListener('beforeinput', beforeInput);
    layout.removeEventListener('focusout', reset);
    layout.removeEventListener('pointerdown', reset);
    layout.removeEventListener('paste', reset);
  };
}
