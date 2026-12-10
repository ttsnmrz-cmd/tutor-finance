/* Temporary staging-only typography comparison. No network or database writes. */
(function(){
 'use strict';
 const key='pp-staging-font-preview',root=document.documentElement;
 const options=[['segoe','Segoe UI'],['onest','Onest'],['source','Source Sans 3']];
 let selected='onest';
 try{const saved=sessionStorage.getItem(key);if(options.some(([id])=>id===saved))selected=saved;}catch{}
 root.dataset.ppFontPreview=selected;
 function mount(){
  if(document.getElementById('pp-font-preview'))return;
  const panel=document.createElement('div');panel.id='pp-font-preview';panel.setAttribute('role','group');panel.setAttribute('aria-label','Staging font comparison');
  const toggle=document.createElement('button');toggle.type='button';toggle.textContent='Aa';toggle.title='Show or hide font comparison';toggle.setAttribute('aria-label','Show or hide font comparison');toggle.setAttribute('aria-expanded','true');toggle.setAttribute('aria-controls','pp-font-preview-options');
  const group=document.createElement('div');group.id='pp-font-preview-options';group.dataset.fontOptions='';
  const buttons=options.map(([id,label])=>{
   const button=document.createElement('button');button.type='button';button.textContent=label;button.dataset.font=id;
   button.addEventListener('click',()=>{selected=id;root.dataset.ppFontPreview=id;try{sessionStorage.setItem(key,id);}catch{}render();});
   group.append(button);return button;
  });
  function render(){buttons.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.font===selected)));toggle.title='Font: '+options.find(([id])=>id===selected)[1]+' · Show or hide comparison';}
  toggle.addEventListener('click',()=>{group.hidden=!group.hidden;toggle.setAttribute('aria-expanded',String(!group.hidden));});
  panel.append(toggle,group);document.body.append(panel);render();
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})();
