import {aspects,branchRows,catalogIndex,type Branch,type Catalog} from './catalog.ts';
import {selectionPrefix} from './assemble.ts';
import {exerciseLabels} from './exerciseTitle.ts';

export type Layout={
 names?:Record<string,string>;
 folders:Record<string,string>;
 parents:Record<string,string>;
 order:Record<string,string[]>;
};
export const emptyLayout:Layout={folders:{},parents:{},order:{}};
export type Folder={id:string;parent:string;title:string;branch?:Branch};
export type Row={id:string;material:string;title:string;source:string;search?:string;exercise?:string;details?:string[]};

export function ordered<T extends {id:string}>(items:T[],ids:string[]=[]){
 const rank=new Map(ids.map((id,i)=>[id,i]));
 return items.sort((a,b)=>(rank.get(a.id)??Infinity)-(rank.get(b.id)??Infinity));
}
export function insertAt(ids:string[],id:string,target?:string,after=false){
 const next=ids.filter(key=>key!==id);
 const index=target?next.indexOf(target):-1;
 next.splice(index<0?next.length:index+Number(after),0,id);
 return next;
}

export function catalogTree(catalog:Catalog,language:string,layout:Layout){
 const hidden=new Set(catalog.hidden);
 const materials=catalog.materials.filter(m=>!hidden.has(m.id)&&m.language.toLowerCase()===language);
 const custom=new Set(materials.filter(m=>m.catalogId===selectionPrefix+m.id).map(m=>m.id));
 const bank=materials.filter(m=>!custom.has(m.id)).map(m=>({...m,
  exercises:m.exercises.filter(e=>!hidden.has(JSON.stringify([m.id,m.catalogId,e.id]))) }));
 const {rows,tags}=catalogIndex(bank,language);
 const nodes=catalog.nodes.filter(n=>n.language===language&&!hidden.has(n.id));
 const folders=new Map<string,Folder>();
 function add(id:string,parent:string,title='',branch?:Branch){
  if(!hidden.has(id))folders.set(id,{id,parent,title,branch});
 }
 add('tests','');add('exercises','');add('custom','tests');
 for(const id of [...aspects,'loose'])add(id,'exercises');
 for(const node of nodes)add(node.id,node.parent??node.aspect,node.title,node);
 for(const [id,title] of Object.entries(layout.folders))add(id,'tests',title);
 function trail(id:string){
  const chain:Folder[]=[];
  let folder=folders.get(id);
  while(folder&&!chain.includes(folder)){
   chain.unshift(folder);folder=folders.get(folder.parent);
  }
  return chain;
 }
 for(const f of folders.values())if(f.parent&&!folders.has(f.parent))f.parent=f.branch?.aspect??'tests';
 const root=(id:string)=>trail(id)[0]?.id;
 for(const f of folders.values()){
  const parent=layout.parents[f.id];
  if(f.parent&&parent&&root(f.id)===root(parent)&&!trail(parent).includes(f))f.parent=parent;
 }
 const children=(parent:string)=>ordered([...folders.values()].filter(f=>f.parent===parent),layout.order['folders:'+parent]);
 const contents=new Map<string,Row[]>();
 function put(parent:string,row:Row){
  const list=contents.get(parent)??[];
  list.push(row);contents.set(parent,list);
 }
 for(const m of materials){
  const parent=layout.parents[m.id];
  put(root(parent)==='tests'?parent:custom.has(m.id)?'custom':'tests',{id:m.id,material:m.id,title:m.title,source:''});
 }
 const links=new Map<string,string[]>();
 for(const node of nodes)for(const r of branchRows(rows,[node])){
  links.set(r.id,[...links.get(r.id)??[],node.id]);
 }
 let i=0;
 for(const m of bank)for(const e of m.exercises){
  const r=rows[i++],parent=layout.parents[r.id];
  const targets=root(parent)==='exercises'?[parent]:links.get(r.id)??['loose'];
  const row={id:r.id,material:m.id,exercise:e.id,...exerciseLabels(m,e),source:m.title+' · '+e.number,
   search:[e.prompt,...r.tags.map(id=>tags.get(id))].join(' ')};
  for(const id of targets)put(id,row);
 }
 const cache=new Map<string,Row[]>();
 function items(id:string):Row[]{
  const cached=cache.get(id);
  if(cached)return cached;
  const all=[...contents.get(id)??[],...children(id).flatMap(f=>items(f.id))];
  const result=ordered([...new Map(all.map(r=>[r.id,r])).values()],layout.order[id]);
  cache.set(id,result);
  return result;
 }
 return {folders,children,trail,root,items,rows,tags};
}
