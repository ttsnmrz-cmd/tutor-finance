import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const source=readFileSync(new URL('../../legacy/js/app.js',import.meta.url),'utf8');
const helpers=source.slice(source.indexOf('function renderPublicStudentFinances('),source.indexOf('async function openStudentCabinet(){'));
test('finance refresh uses the same snapshot for balance and payment list, preserves existing data on failures',async()=>{
 const nodes=new Map(['public-paid','public-spent','public-balance','public-conducted','public-payments','public-dashboard-balance'].map(id=>[id,{textContent:'',innerHTML:''}]));
 const document={hidden:false,getElementById:id=>nodes.get(id)};
 let data={student:{id:'a'},lessons:[{status:'conducted',price:5}],payments:[{amount:100,date:'2026-12-02'}]},error=null;
 const api=runInNewContext(helpers+';({renderPublicStudentFinances,refreshPublicStudentFinances})',{document,publicStudent:{id:'a'},publicStudentPayments:[],charge:new Set(['conducted','cancelled_charge']),money:n=>String(n)+' BYN',esc:String,ppStudentRpc:async()=>({data,error}),console:{warn(){}}});
 api.renderPublicStudentFinances(data.lessons,[]);assert.equal(nodes.get('public-dashboard-balance').textContent,'-5 BYN');
 await api.refreshPublicStudentFinances();assert.equal(nodes.get('public-dashboard-balance').textContent,'95 BYN');assert.equal(nodes.get('public-balance').textContent,'95 BYN');assert.match(nodes.get('public-payments').innerHTML,/100 BYN/);
 error=new Error('offline');await api.refreshPublicStudentFinances();assert.equal(nodes.get('public-dashboard-balance').textContent,'95 BYN');
 error=null;data={student:{id:'b'},lessons:[],payments:[]};await api.refreshPublicStudentFinances();assert.equal(nodes.get('public-dashboard-balance').textContent,'95 BYN');
});
