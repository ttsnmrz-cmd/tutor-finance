import {groupPreviewRows, type PreviewGrouping,type PreviewSort} from './vocabularyGroups.ts';
import type {PersonalPracticeGroup} from './vocabularyMeaningPractice.ts';

type Override={id:string;name:string;added:string[];removed:string[]};
export type Layout={changes:Override[];hidden:string[];order:string[]};
export type Section={id:string;name:string;words:PersonalPracticeGroup[];original:string[]};
export const emptyLayout:Layout={changes:[],hidden:[],order:[]};

export function readLayout(key:string):Layout{
 const raw=localStorage.getItem(key);
 if(!raw)return emptyLayout;
 const data=JSON.parse(raw);
 const strings=(a:unknown)=>Array.isArray(a)&&a.every(s=>typeof s==='string');
 if(!strings(data.order)||!strings(data.hidden)||!Array.isArray(data.changes)||
    !data.changes.every((c:Override)=>typeof c.id==='string'&&typeof c.name==='string'&&strings(c.added)&&strings(c.removed)))throw Error();
 return data;
}

// Store only personal differences. New lesson words still join their source automatically.
export function sections(words:PersonalPracticeGroup[],metadata:PreviewGrouping,sort:PreviewSort,layout:Layout,other:string){
 const grouped=groupPreviewRows(words.map((group,i)=>({i,w:{word:group.word,ipa:'',translation:'',group}})),metadata,sort);
 const byId=new Map<string,Section>();
 const membership=new Map<string,Set<string>>();
 for(const {id,source,rows} of grouped){
  if(id==='other'||layout.hidden.includes(id))continue;
  const original=rows.map(r=>r.w.group.key);
  byId.set(id,{id,name:source!.title,words:[],original});
  for(const key of original){
   if(!membership.has(key))membership.set(key,new Set());
   membership.get(key)!.add(id);
  }
 }
 const fallback:Section={id:'other',name:other,words:[],original:[]};
 for(const c of layout.changes){
  if(c.id==='other'){fallback.name=c.name;continue;}
  const section=byId.get(c.id)??{id:c.id,words:[],original:[],name:c.name};
  section.name=c.name;byId.set(c.id,section);
  for(const key of c.removed)membership.get(key)?.delete(c.id);
  for(const key of c.added){
   if(!membership.has(key))membership.set(key,new Set());
   membership.get(key)!.add(c.id);
  }
 }
 for(const word of words){
  const ids=membership.get(word.key);
  if(ids?.size)for(const id of ids)byId.get(id)!.words.push(word);
  else fallback.words.push(word);
 }
 if(fallback.words.length)byId.set('other',fallback);
 const rank=new Map(layout.order.map((id,i)=>[id,i]));
 return [...byId.values()].sort((a,b)=>(rank.get(a.id)??Infinity)-(rank.get(b.id)??Infinity));
}

export function updateSection(layout:Layout,id:string,name:string,original:string[],keys:Set<string>):Layout{
 const base=new Set(original);
 const change={id,name,added:[...keys].filter(k=>!base.has(k)),removed:original.filter(k=>!keys.has(k))};
 return {...layout,changes:layout.changes.some(c=>c.id===id)?layout.changes.map(c=>c.id===id?change:c):[...layout.changes,change]};
}
export function removeSection(layout:Layout,id:string):Layout{
 if(id==='other')return layout;
 return {changes:layout.changes.filter(c=>c.id!==id),order:layout.order.filter(k=>k!==id),
  hidden:id.startsWith('source:')?[...layout.hidden,id]:layout.hidden};
}

// A word can be selected in several groups and explicitly excluded from others.
export function renameLayoutWord(layout:Layout,from:string,to:string):Layout{
 if(from===to)return layout;
 const move=(keys:string[])=>keys.filter(key=>key!==to).map(key=>key===from?to:key);
 return {...layout,changes:layout.changes.map(c=>({...c,added:move(c.added),removed:move(c.removed)}))};
}
