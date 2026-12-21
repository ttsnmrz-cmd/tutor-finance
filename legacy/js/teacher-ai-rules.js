// The profile is available before Classroom is loaded.
window.ppTeacherRules = (() => {
  const panel = document.getElementById('teacher-ai-settings');
  const field = document.getElementById('teacher-ai-rules');
  const save = document.getElementById('teacher-ai-save');
  const status = document.getElementById('teacher-ai-status');
  let owner = null;
  const key = id => 'profiprofit:ai-rules:' + id;
  function translate(){
    panel.querySelectorAll('[data-ai-message]').forEach(el => {
      el.textContent = window.ppSharedMessage?.(el.dataset.aiMessage) || el.textContent;
    });
  }
  function load(id){
    owner = id || null;
    status.textContent = '';
    field.value = '';
    field.disabled = save.disabled = !owner;
    if(!owner)return;
    try{field.value = localStorage.getItem(key(owner)) || '';}
    catch{status.textContent = window.ppSharedMessage?.('importAI.storageError');}
  }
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
