import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const source=readFileSync(new URL('../../legacy/js/app.js',import.meta.url),'utf8');
const helpers=source.slice(source.indexOf('function renderPublicStudentFinances('),source.indexOf('async function openStudentCabinet(){'));
test('finance refresh uses the same snapshot for balance and payment list, preserves existing data on failures',async()=>{
 const nodes=new Map(['public-paid','public-spent','public-balance','public-conducted','public-payments','public-dashboard-balance'].map(id=>[id,{textContent:'',innerHTML:''}]));
 const document={hidden:false,getElementById:id=>nodes.get(id)};
 let now=10000,calls=0;
 let data={student:{id:'a'},lessons:[{status:'conducted',price:5}],payments:[{amount:100,date:'2026-12-02'}]},error=null;
 const api=runInNewContext(helpers+';({renderPublicStudentFinances,refreshPublicStudentFinances})',{document,navigator:{onLine:true},Date:{now:()=>now},publicStudent:{id:'a'},publicStudentPayments:[],charge:new Set(['conducted','cancelled_charge']),money:n=>String(n)+' BYN',esc:String,ppStudentRpc:async()=>{calls++;return {data,error};},console:{warn(){}}});
 api.renderPublicStudentFinances(data.lessons,[]);assert.equal(nodes.get('public-dashboard-balance').textContent,'-5 BYN');
 await api.refreshPublicStudentFinances();assert.equal(nodes.get('public-dashboard-balance').textContent,'95 BYN');assert.equal(nodes.get('public-balance').textContent,'95 BYN');assert.match(nodes.get('public-payments').innerHTML,/100 BYN/);
 await api.refreshPublicStudentFinances();assert.equal(calls,1);
 now+=1001;error=new Error('offline');await api.refreshPublicStudentFinances();assert.equal(nodes.get('public-dashboard-balance').textContent,'95 BYN');
 assert.equal(calls,2);
 now+=1001;error=null;data={student:{id:'b'},lessons:[],payments:[]};await api.refreshPublicStudentFinances();assert.equal(nodes.get('public-dashboard-balance').textContent,'95 BYN');
});

test('student initial loader covers header and all initial quick actions, including delayed homework',async()=>{
 const init=source.slice(source.indexOf('async function initPublicStudent(){'),source.indexOf('// Finance values and payment history'));
 let resolveHomework;
 const homework=new Promise(r=>{resolveHomework=r;});
 const events=[];
 const nodes=new Map();
 const document={getElementById(id){if(!nodes.has(id))nodes.set(id,{classList:{remove(){}},textContent:''});return nodes.get(id);}};
 const context={
  document,URLSearchParams,location:{search:'?student=fixture'},publicStudent:null,publicStudentLessons:[],publicStudentPayments:[],publicStudentLiveStatuses:new Map(),publicQuickActionsLoading:false,publicLiveStatusReady:false,
  showAppLoadingOverlay:()=>({remove:()=>events.push('loader removed')}),
  ppStudentRpc:async(name)=>name==='get_public_student_cabinet'?{data:{student:{id:'fixture',name:'Fixture'},lessons:[],payments:[]}}:{data:[]},
  ppLoadAppearance:async()=>{},ensureStudentPortalLayout:()=>events.push('header ready'),
  openStudentCabinet:async()=>events.push('cabinet ready'),refreshPublicHomework:async()=>{events.push('homework pending');await homework;events.push('homework ready');},
  updatePublicJoinButton:()=>events.push('join ready'),setPublicQuickActionsLoading:value=>events.push('actions '+value),
  restorePublicHomework:async()=>{},sessionStorage:{getItem:()=>null},homeworkText:en=>en,ppAskDialog:async()=>{events.push('outdated link notice');return 'ok';},console
 };
 const run=runInNewContext(init+';initPublicStudent',context)();
 for(let i=0;i<20&&!events.includes('homework pending');i++)await Promise.resolve();
 assert.deepEqual(events,['header ready','cabinet ready','homework pending']);
 resolveHomework();await run;
 assert.deepEqual(events.slice(3,7),['homework ready','join ready','actions false','loader removed']);
 assert.equal(context.publicLiveStatusReady,true);
 assert.equal(nodes.get('student-public-error')?.textContent,'');
 assert.ok(events.includes('outdated link notice'),'outdated student link must notify without breaking initial load');
});
test('unknown initial live status reserves a non-interactive placeholder until a successful result',()=>{
 const update=source.slice(source.indexOf('function updatePublicJoinButton(){'),source.indexOf('let publicJoinPolling=false;'));
 let placeholder=null,button=null;
 const make=()=>({setAttribute(k,v){this[k]=v;},removeAttribute(k){delete this[k];},style:{setProperty(){},removeProperty(){}},remove(){placeholder=null;}});
 const bar={querySelector(q){return q==='.pp-student-join-skeleton'?placeholder:button;},prepend(node){if(node.className==='pp-student-join-skeleton')placeholder=node;else button=node;}};
 const context={document:{createElement:make},window:{getLanguage:()=> 'en'},ensureStudentQuickActions:()=>bar,homeworkText:en=>en,publicQuickActionsLoading:false,publicLiveStatusReady:false,publicStudentCalendarLessons:[{id:1,status:'conducted'}],publicStudentLessons:[{id:1,status:'conducted',duration:60}],lessonTimestamp:()=>Date.now()-3600000,publicStudentLiveStatuses:new Map(),publicCalendarTimeStatus:()=> 'completed'};
 const run=runInNewContext(update+';updatePublicJoinButton',context);
 run();assert.equal(button.hidden,true);assert.equal(placeholder.className,'pp-student-join-skeleton');assert.equal(placeholder.role,'status');
 run();assert.equal(button.hidden,true);assert.ok(placeholder);
 context.publicLiveStatusReady=true;context.publicStudentLiveStatuses=new Map([['1',{status:'completed',has_material:true}]]);
 run();assert.equal(button.hidden,false);assert.equal(button.disabled,true);assert.match(button.title,/calendar/);assert.equal(placeholder,null);
 context.publicStudentLiveStatuses=new Map();run();assert.equal(button.hidden,false);assert.equal(button.disabled,true);assert.equal(placeholder,null);
 context.publicStudentLiveStatuses=new Map([['1',{status:'active',has_material:true}]]);run();assert.equal(button.disabled,false);assert.equal(button.title,'');
});
