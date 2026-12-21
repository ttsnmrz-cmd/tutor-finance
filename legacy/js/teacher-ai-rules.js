// The profile is available before Classroom is loaded.
window.ppTeacherRules = (() => {
  const panel = document.getElementById('teacher-ai-settings');
  const field = document.getElementById('teacher-ai-rules');
  const save = document.getElementById('teacher-ai-save');
  const status = document.getElementById('teacher-ai-status');
  const preview = document.getElementById('teacher-ai-preview');
  const example = document.getElementById('teacher-ai-example');
  const insert = document.getElementById('teacher-ai-insert');
  let owner = null;
  const key = id => 'profiprofit:ai-rules:' + id;
  function translate(){
    panel.querySelectorAll('[data-ai-message]').forEach(el => {
      el.textContent = window.ppSharedMessage?.(el.dataset.aiMessage) || el.textContent;
    });
  }
  function load(id){
    preview.open = false;
    owner = id || null;
    status.textContent = '';
    field.value = '';
    field.disabled = save.disabled = !owner;
    if(!owner)return;
    try{field.value = localStorage.getItem(key(owner)) || '';}
    catch{status.textContent = window.ppSharedMessage?.('importAI.storageError');}
  }
  insert.addEventListener('click', () => {
    if(!owner || window.currentUser?.id !== owner){load(null);return;}
    const text = example.textContent;
    if(!field.value.includes(text)){
      const separator = field.value && !field.value.endsWith('\n') ? '\n' : '';
      field.value += separator + text;
      status.textContent = '';
    }
    preview.open = false;
    field.focus();
  });
  field.addEventListener('input', () => {status.textContent = '';});
  save.addEventListener('click', () => {
    if(!owner || window.currentUser?.id !== owner){load(null);return;}
    const value = field.value.trim();
    try{
      if(value)localStorage.setItem(key(owner),value);
      else localStorage.removeItem(key(owner));
      field.value = value;
      status.textContent = window.ppSharedMessage?.('importAI.saved');
    }catch{status.textContent = window.ppSharedMessage?.('importAI.storageError');}
  });
  translate();
  window.addEventListener('DOMContentLoaded',translate);
  window.addEventListener('profiprofit:language',translate);
  return {load};
})();
