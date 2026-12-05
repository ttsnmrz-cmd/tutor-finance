const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const catalogs=Object.fromEntries(['ru','en','pl'].map(l=>[l,JSON.parse(read('localization/'+l+'.json'))]));
const decode=s=>s.replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&amp;','&');
test('all guide text and close label use stable IDs in current and legacy routes',()=>{
 const script=read('legacy/js/i18n.js');
 const anchor='  function translateForNode(value,node){';
 assert.ok(script.includes(anchor));
 const instrumented=script.replace(anchor,'  window.guideTranslate=translateGuideText;window.guideTranslateNode=translateForNode;\n'+anchor);
 const window={addEventListener(){},dispatchEvent(){}};
 const doc={addEventListener(){},querySelectorAll(){return []},documentElement:{},getElementById(){return null}};
 vm.runInNewContext(instrumented,{window,document:doc,localStorage:{getItem(){return 'ru'},setItem(){}},CustomEvent:class{}});
 const seen=new Set();
 for(const file of ['index.html','404.html','legacy/index.html','legacy/404.html']){
  const html=read(file);
  const start=html.indexOf('<div id="help-modal"');
  const end=[html.indexOf('<div class="native-layout">',start),html.indexOf('<main id="teacher-main">',start)].filter(n=>n>start).sort((a,b)=>a-b)[0];
  assert.ok(start>=0&&end>start,file);
  const guide=html.slice(start,end);
  const balance=guide.indexOf('data-guide-message="guide.balance.title"');
  const warning=guide.indexOf('data-guide-message="guide.automaticCharges.title"');
  const students=guide.indexOf('data-guide-message="guide.students.title"');
  assert.ok(balance>=0&&balance<warning&&warning<students,file+': charges warning after section 4');
  assert.equal(guide.match(/data-guide-message="guide.automaticCharges.title"/g)?.length,1);
  assert.match(guide,/<a href="https:\/\/t\.me\/ProfiProfitMonitorBot"[^>]*class="font-semibold underline" style="color:inherit">/);
  const nodes=[...guide.matchAll(/<span data-guide-message="([^"]+)">([^<]*)<\/span>/g)];
  assert.ok(nodes.length>=70,file);
  const bare=guide.replace(/<span data-guide-message="[^"]+">[^<]*<\/span>/g,'').replace(/<[^>]+>/g,'').trim();
  assert.equal(bare,'',file+': unkeyed visible text');
  for(const [,id,raw] of nodes){
   seen.add(id);
   assert.ok(id.startsWith('guide.')&&Object.hasOwn(catalogs.en,id),id);
   let text=decode(raw);
   assert.equal(text,catalogs.ru[id],id+' canonical fallback');
   const parent={closest:s=>s==='#help-modal'?{}:null,getAttribute:s=>s==='data-guide-message'?id:null};
   const node={nodeType:3,parentElement:parent};
   for(const language of ['en','ru','en','ru']){
    window.setLanguage(language);
    text=window.guideTranslateNode(text,node);
    assert.equal(text,catalogs[language][id],file+': '+id);
    assert.equal(window.guideTranslateNode(text,node),text);
    if(language==='en')assert.doesNotMatch(text,/[А-Яа-яЁё]/);
    else assert.doesNotMatch(text,/\b(?:Manual Input|Bulk Edit|Preview|Follow me|Bring student here|Live Notes|Fillers|Finish lesson|Homework|Submit|My Notebook|My Vocabulary|username|Email)\b/);
   }
   assert.equal(window.guideTranslate('unrelated prior copy',id,'pl'),catalogs.pl[id]);
   assert.doesNotMatch(catalogs.pl[id],/[А-Яа-яЁё]/);
  }
  assert.match(guide,/aria-label="Закрыть" data-guide-aria="guide.closeLabel"/);
 }
 seen.add('guide.closeLabel');
 assert.deepEqual([...seen].sort(),Object.keys(catalogs.en).filter(k=>k.startsWith('guide.')).sort());
 const close={nodeType:1,closest:s=>s==='#help-modal'?{}:null,getAttribute:s=>s==='data-guide-aria'?'guide.closeLabel':null};
 window.setLanguage('en');assert.equal(window.guideTranslateNode('Закрыть',close),'Close');
 window.setLanguage('ru');assert.equal(window.guideTranslateNode('Close',close),'Закрыть');
 assert.equal(window.guideTranslate('  Нажмите  ','guide.teacherTelegram.press','en'),'  Press  ');
 assert.equal(window.guideTranslate('Unknown','guide.missing','en'),'Unknown');
 assert.equal(window.guideTranslate('  Закрыть  ','guide.closeLabel','pl'),'  Zamknij  ');
 assert.equal(window.guideTranslate('Закрыть','guide.closeLabel','unsupported'),'Close');
 assert.equal(window.guideTranslate('User material title','navigation.materials','pl'),'User material title');
 const nav={nodeType:1,closest(selector){return selector==='[data-native-tab="materials"],#nav-materials'?this:null}};
 const textNode={nodeType:3,parentElement:nav};
 for(const node of [nav,textNode]){
  let label=' Материалы ';
  for(const lang of ['en','ru','en','ru']){
   window.setLanguage(lang);
   label=window.guideTranslateNode(label,node);
   assert.equal(label,lang==='en'?' Materials ':' Материалы ');
   assert.equal(window.guideTranslateNode(label,node),label);
  }
  assert.equal(window.guideTranslateNode('Мои Материалы',node),'Мои Материалы');
 }

});


test('translation observer leaves runtime CSS/script text untouched and avoids redundant attribute writes',()=>{
 const script=read('legacy/js/i18n.js');
 const callbacks={};let observe;
 const doc={addEventListener:(event,fn)=>callbacks[event]=fn,querySelectorAll:()=>[],documentElement:{},getElementById:()=>null};
 const window={addEventListener(){},dispatchEvent(){}};
 function element(tag,attributes={}){
  return {nodeType:1,tagName:tag,closest(selector){return selector==='script,style,noscript,template'&&['SCRIPT','STYLE','NOSCRIPT','TEMPLATE'].includes(tag)?this:null;},getAttribute:key=>attributes[key]??null,hasAttribute:key=>Object.hasOwn(attributes,key),setAttribute(key,value){attributes[key]=value;this.writes++;},writes:0,querySelectorAll:()=>[]};
 }
 doc.body=element('BODY');
 doc.createTreeWalker=()=>({nextNode:()=>false});
 vm.runInNewContext(script,{window,document:doc,localStorage:{getItem:()=> 'ru',setItem(){}},CustomEvent:class{},NodeFilter:{SHOW_TEXT:4},MutationObserver:class{constructor(fn){observe=fn;}observe(){}}});
 callbacks.DOMContentLoaded();
 const style=element('STYLE'),code=element('SCRIPT');
 const css={nodeType:3,parentElement:style,nodeValue:'.demo::before{content:"Today";}'};
 const js={nodeType:3,parentElement:code,nodeValue:'const label="Today";'};
 observe([{type:'childList',addedNodes:[css,js]},{type:'characterData',target:css},{type:'characterData',target:js}]);
 assert.equal(css.nodeValue,'.demo::before{content:"Today";}');
 assert.equal(js.nodeValue,'const label="Today";');
 const label={nodeType:3,parentElement:element('SPAN'),nodeValue:'Today'};
 observe([{type:'characterData',target:label}]);
 assert.equal(label.nodeValue,'Сегодня');
 const button=element('BUTTON',{title:'Today','aria-label':'Сегодня'});
 observe([{type:'attributes',target:button,attributeName:'title'}]);
 assert.equal(button.getAttribute('title'),'Сегодня');
 assert.equal(button.writes,1);
 observe([{type:'attributes',target:button,attributeName:'title'},{type:'attributes',target:button,attributeName:'aria-label'}]);
 assert.equal(button.writes,1);
});
