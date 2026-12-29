const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('legacy/js/teacher-onboarding.js','utf8');

function fixture(){
  const nodes=[];
  const storage=new Map();
  function element(tag){
    const node={tag,children:[],dataset:{},append(...children){this.children.push(...children);},
      replaceChildren(){this.children=[];},addEventListener(type,fn){this[type]=fn;},
      setAttribute(){},focus(){},insertAdjacentHTML(){},querySelector(){return null;},
      close(){this.open=false;},remove(){},showModal(){this.open=true;}};
    nodes.push(node);
    return node;
  }
  const context={window:{currentUser:{id:'one'},ppTourArt:{icons:['','','']},ppSharedMessage:key=>key},
    document:{body:element('body'),createElement:element,querySelector:()=>null,getElementById:()=>null},
    localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},
    location:{search:''},URLSearchParams,closeHelp(){},getTabFromPath:()=>'dashboard'};
  vm.runInNewContext(source,context);
  return {api:context.window.ppOnboarding,context,nodes,dialogs:()=>nodes.filter(n=>n.open)};
}

test('welcome is once per empty teacher, does not create data or replay on reload',()=>{
  const {api,context,dialogs}=fixture();
  api.firstVisit(false);
  assert.equal(dialogs().length,0);
  api.firstVisit(true);
  assert.equal(dialogs().length,1);
  api.reset();
  vm.runInNewContext(source,context);
  context.window.ppOnboarding.firstVisit(true);
  assert.equal(dialogs().length,0);
  context.window.currentUser.id='two';
  context.window.ppOnboarding.firstVisit(true);
  assert.equal(dialogs().length,1);
});
test('import is independent, requires an explicit continuation and guards account changes',()=>{
  const {api,nodes,dialogs,context}=fixture();
  let calls=0;
  const proceed=()=>calls++;
  api.firstVisit(true);
  api.reset();
  assert.equal(api.beforeImport('one',proceed),true);
  assert.equal(calls,0);
  nodes.find(n=>n.textContent==='onboarding.continue').click();
  assert.equal(calls,1);
  assert.equal(dialogs().length,0);
  assert.equal(api.beforeImport('one',proceed),false);
  context.window.currentUser.id='two';
  assert.equal(api.beforeImport('one',proceed),false);
  assert.equal(api.beforeImport('two',proceed),true);
  api.reset();
  assert.equal(calls,1);
});
test('deep links and unavailable storage do not prevent dashboard use',()=>{
  const {api,context,dialogs}=fixture();
  context.getTabFromPath=()=> 'materials';
  context.localStorage=null;
  api.firstVisit(true);
  assert.equal(dialogs().length,0);
  context.getTabFromPath=()=> 'dashboard';
  api.firstVisit(true);
  assert.equal(dialogs().length,1);
  api.reset();
  api.firstVisit(true);
  assert.equal(dialogs().length,0);
});
