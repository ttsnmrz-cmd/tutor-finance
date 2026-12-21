// Shared by legacy Settings and the React import dialogs on the teacher page.
window.ppTeacherRules = (() => {
  const panel = document.getElementById('teacher-ai-settings');
  const field = document.getElementById('teacher-ai-rules');
  const save = document.getElementById('teacher-ai-save');
  const status = document.getElementById('teacher-ai-status');
  const preview = document.getElementById('teacher-ai-preview');
  const example = document.getElementById('teacher-ai-example');
  const insert = document.getElementById('teacher-ai-insert');
  const message = id => window.ppSharedMessage?.('importAI.' + id) || '';
  const key = id => 'profiprofit:ai-rules:' + id;
  const table = () => supabaseClient.from('teacher_ai_rules');
  let editor = null;
  let statusId = '';
  const reads = new Map();

  function requireOwner(id){
    if(!id || window.currentUser?.id !== id)throw Error('Teacher account changed');
  }
  function forgetLegacy(id,value){
    try{
      if(value === undefined || localStorage.getItem(key(id)) === value)localStorage.removeItem(key(id));
    }catch{}
  }
  async function getRow(id){
    requireOwner(id);
    const {data,error} = await table().select('rules').eq('teacher_id',id).maybeSingle();
    requireOwner(id);
    if(error)throw error;
    return data;
  }
  async function loadRules(id){
    const row = await getRow(id);
    if(row){
      forgetLegacy(id,row.rules);
      return row.rules;
    }
    let previous;
    try{previous = localStorage.getItem(key(id));}catch{}
    if(!previous?.trim())return '';
    // A row, including a deliberately cleared one, must always win over an
    // old browser copy. Conflict-ignore makes concurrent first visits safe.
    const {error} = await table().upsert({teacher_id:id,rules:previous},{onConflict:'teacher_id',ignoreDuplicates:true});
    requireOwner(id);
    if(error)throw error;
    const migrated = await getRow(id);
    if(!migrated)throw Error('Rules unavailable');
    forgetLegacy(id,migrated.rules);
    return migrated.rules;
  }
  function read(id){
    if(!reads.has(id)){
      const pending = loadRules(id).finally(() => reads.delete(id));
      reads.set(id,pending);
    }
    return reads.get(id);
  }

  function showStatus(id){
    statusId = id;
    if(status)status.textContent = id ? message(id) : '';
  }
  function translate(){
    panel?.querySelectorAll('[data-ai-message]').forEach(el => {
      el.textContent = window.ppSharedMessage?.(el.dataset.aiMessage) || el.textContent;
    });
    showStatus(statusId);
  }
  function lock(disabled){
    field.disabled = save.disabled = insert.disabled = disabled;
  }
  function reset(){
    editor = null;
    if(!panel)return;
    preview.open = false;
    field.value = '';
    showStatus('');
    lock(true);
  }
  async function open(id){
    if(!panel)return;
    if(!id || window.currentUser?.id !== id){reset();return;}
    if(editor?.id !== id)reset();
    if(editor && (editor.busy || editor.dirty))return;
    const entry = editor = {id,busy:true,dirty:false};
    lock(true);
    showStatus('loading');
    try{
      const value = await read(id);
      if(editor !== entry)return;
      field.value = value;
      showStatus('');
      lock(false);
    }catch{
      if(editor === entry)showStatus('rulesLoadError');
    }finally{
      entry.busy = false;
    }
  }

  insert?.addEventListener('click', () => {
    if(!editor || window.currentUser?.id !== editor.id || field.disabled)return;
    const text = example.textContent;
    if(!field.value.includes(text)){
      const separator = field.value && !field.value.endsWith('\n') ? '\n' : '';
      field.value += separator + text;
      editor.dirty = true;
      showStatus('');
    }
    preview.open = false;
    field.focus();
  });
  field?.addEventListener('input', () => {
    if(editor)editor.dirty = true;
    showStatus('');
  });
  save?.addEventListener('click', async () => {
    const entry = editor;
    if(!entry || save.disabled || window.currentUser?.id !== entry.id)return;
    const value = field.value.trim();
    entry.busy = true;
    lock(true);
    showStatus('rulesSaving');
    try{
      const {id} = entry;
      const {data,error} = await table().upsert({teacher_id:id,rules:value},{onConflict:'teacher_id'}).select('rules').single();
      requireOwner(id);
      if(error || data?.rules !== value)throw Error('Rules not saved');
      forgetLegacy(id);
      if(editor !== entry)return;
      field.value = value;
      entry.dirty = false;
      showStatus('saved');
    }catch{
      if(editor === entry)showStatus('rulesSaveError');
    }finally{
      entry.busy = false;
      if(editor === entry)lock(false);
    }
  });
  reset();
  translate();
  window.addEventListener('DOMContentLoaded',translate);
  window.addEventListener('profiprofit:language',translate);
  return {open, reset, read};
})();
