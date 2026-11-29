const stageMode=new URLSearchParams(location.search).get('stage');
const stageResult=document.querySelector('#stage-result');
const stageSleep=ms=>new Promise(r=>setTimeout(r,ms));
async function stageUntil(find,label){
 for(let i=0;i<100;i++){const value=await find();if(value)return value;await stageSleep(45);}
 throw Error(label);
}
function stageCheck(value,label){if(!value)throw Error(label);}
const stageDialog=()=>document.querySelector('#pp-notebook-dialog');
const stageEditor=()=>stageDialog()?.querySelector('.mb-rich-input');
const stageButton=(selector,root=document)=>root.querySelector(selector);
const stageText=(...labels)=>[...stageDialog().querySelectorAll('button')].find(el=>labels.includes(el.getAttribute('aria-label')||el.textContent.trim()));
const stageStatus=()=>stageDialog()?.querySelector('[role=status]')?.textContent.trim();
const stageSetMode=async value=>{await fetch('/__stage/mode?value='+value,{method:'POST'});};
const stageEdit=html=>{const el=stageEditor();el.innerHTML=html;el.dispatchEvent(new InputEvent('input',{bubbles:true}));};
const stageClose=async()=>{stageDialog().querySelector('[data-notebook-close]').click();await stageUntil(()=>!stageDialog(),'close notebook');};
async function stageOpen(node){
 (await node).click();
 const add=await stageUntil(()=>stageDialog()?.querySelector('.mb-notebook-new'),'notebook list did not load');
 stageCheck(!stageEditor(),'notebook opened in edit mode instead of list mode');
 stageCheck(add===stageDialog().querySelector('article:last-of-type')?.nextElementSibling||!stageDialog().querySelector('article'),'new entry action should follow the list');
 add.click();
 await stageUntil(stageEditor,'open notebook editor');
 stageCheck(stageDialog().getBoundingClientRect().width<=innerWidth,'notebook too wide');
}
async function stageRpc(name,extra={}){
 const token=new URLSearchParams(location.search).get('token');
 const response=await fetch('/rest/v1/rpc/'+name,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({p_access_token:token,...extra})});
 if(!response.ok)throw Error(name+' '+response.status);
 return response.json();
}
window.confirm=()=>true;
(async()=>{
 const cabinet=()=>stageButton('#student-public-view .pp-notebook-button');
 await stageOpen(stageUntil(cabinet,'cabinet notebook action'));
 if(stageMode==='B'){
  stageCheck(stageEditor().textContent==='gateway-B','student B sees wrong contents');
  stageCheck(stageText('Закрыть'),'Russian language');
  stageCheck(document.documentElement.dataset.theme==='dark','dark theme');
  await stageClose();
  stageResult.textContent='PASS second student, RU dark narrow cabinet';
  return;
 }
 stageCheck(stageEditor().textContent==='gateway-A-restored','student A sees wrong contents');
 stageEdit('word');
 const editable=stageEditor();
 editable.focus();
 const selection=document.getSelection(), range=document.createRange();
 range.selectNodeContents(editable);
 selection.removeAllRanges();selection.addRange(range);
 document.dispatchEvent(new Event('selectionchange'));
 let spoken;
 const originalSpeech=speechSynthesis.speak;
 speechSynthesis.speak=utterance=>{spoken=utterance;};
 stageButton('[aria-label="Read selection aloud"]',stageDialog()).click();
 stageCheck(spoken?.text==='word'&&spoken.lang==='en-GB','speech selection or locale');
 speechSynthesis.speak=originalSpeech;
 const originalFetch=window.fetch;
 window.fetch=(url,...options)=>String(url).startsWith('https://api.dictionaryapi.dev/')
  ?Promise.resolve(new Response(JSON.stringify([{phonetics:[{text:'/wɜːd/',audio:'https://example.invalid/word-uk.mp3'}]}])))
  :originalFetch(url,...options);
 stageButton('[aria-label="Insert British IPA"]',stageDialog()).click();
 await stageUntil(()=>stageEditor().textContent.includes('[wɜːd]'),'British IPA formatting');
 window.fetch=originalFetch;
 await stageSetMode('slow');
 stageEdit('<b>browser draft</b>');
 await stageUntil(()=>['Saving…','Сохранение…'].includes(stageStatus()),'autosave did not start; last status: '+stageStatus());
 stageDialog().querySelector('[data-notebook-close]').click();
 await stageSleep(100);
 stageCheck(stageDialog(),'closed while saving');
 await stageUntil(()=>!stageDialog(),'did not close after save');
 await stageSetMode('online');
 await stageOpen(stageUntil(cabinet,'cabinet after save'));
 stageCheck(stageEditor().querySelector('b')?.textContent==='browser draft','formatted save not restored');

 await stageSetMode('offline');stageEdit('offline student text');
 stageDialog().querySelector('[data-notebook-close]').click();
 await stageUntil(()=>stageText('Retry','Повторить'),'missing network retry');
 stageCheck(stageEditor().textContent==='offline student text','offline text lost');
 await stageSetMode('online');
 const notebook=await stageRpc('get_secure_student_notebook');
 const revision=notebook.entries.find(item=>item.entry_date===notebook.today).revision;
 await stageRpc('save_secure_student_notebook_entry',{p_entry_date:notebook.today,p_content_html:'second device',p_expected_revision:revision});
 stageText('Retry','Повторить').click();
 await stageUntil(()=>stageDialog()?.querySelector('[role=alert]'),'no version conflict');
 stageCheck(stageEditor().textContent==='offline student text','conflict lost local text');
 stageText('Save my changes','Сохранить мои изменения').click();
 await stageUntil(()=>['Saved','Сохранено'].includes(stageStatus()),'conflict resolution did not save');
 await stageClose();

 const live=await stageUntil(()=>[...document.querySelectorAll('#student-public-view .pp-student-join')].find(el=>!el.hidden&&el.textContent.includes('Join lesson')),'join action');
 live.click();
 await stageOpen(stageUntil(()=>stageButton('#student-live-material .pp-notebook-button'),'live notebook action'));
 stageCheck(stageEditor().textContent==='offline student text','live notebook did not share the entry');
 stageCheck(!stageDialog().querySelector('input[type=search]'),'search should start hidden');
 stageText('Search').click();
 const search=await stageUntil(()=>stageDialog().querySelector('input[type=search]'),'search did not open');
 stageCheck(document.activeElement===search,'search did not receive focus');
 const searchText=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
 searchText.call(search,'9999-01-01');search.dispatchEvent(new InputEvent('input',{bubbles:true}));
 stageText('Done','Готово').click();
 await stageUntil(()=>stageDialog().textContent.includes('No matching entries.'),'search filter');
 searchText.call(search,'offline student');search.dispatchEvent(new InputEvent('input',{bubbles:true}));
 await stageUntil(()=>stageDialog().querySelector('.mb-notebook-entry')?.textContent==='offline student text','search by content');
 let copied=false;
 const clipboard=navigator.clipboard;
 Object.defineProperty(navigator,'clipboard',{configurable:true,value:{
  write:async items=>{const text=await items[0].getType('text/plain');copied=(await text.text())==='offline student text';},
 }});
 stageText('Copy').click();await stageUntil(()=>copied,'copy entry');
 Object.defineProperty(navigator,'clipboard',{configurable:true,value:clipboard});
 await stageClose();
 document.querySelector('#student-live-material .pp-student-return:not(.pp-notebook-button)').click();
 await stageUntil(()=>!document.getElementById('student-live-material'),'exit live');

 (await stageUntil(()=>stageButton('#student-public-view .pp-student-homework'),'homework list action')).click();
 (await stageUntil(()=>[...document.querySelectorAll('dialog .pp-student-join')].find(el=>el.textContent.includes('Open homework')),'open homework action')).click();
 await stageOpen(stageUntil(()=>stageButton('#student-live-material[data-mode=homework] .pp-notebook-button'),'homework notebook action'));
 stageCheck(stageEditor().textContent==='offline student text','homework notebook did not share the entry');
 stageText('Delete','Удалить').click();
 await stageUntil(async()=>{
  const after=await stageRpc('get_secure_student_notebook');
  return after.entries.find(item=>item.entry_date===after.today)?.content_html===null;
 },'delete not persisted');
 await stageClose();
 stageResult.textContent='PASS cabinet, live lesson, homework, save before close, network retry, conflict and delete';
})().catch(error=>{stageResult.textContent='FAIL '+error.message;});
