import {useEffect,useRef,useState,type ReactNode,type PointerEvent} from 'react';
import {t} from '../i18n';
import {useDragFeedback} from './dragFeedback';
import {emptyLayout,readLayout,updateSection,removeSection,type Section,type Layout} from './personalGroupLayout';
import type {PersonalPracticeGroup} from './vocabularyMeaningPractice';

export function useGroupLayout(token:string){
 const [state,set]=useState<{token:string;key:string;layout:Layout;failed:boolean}>();
 useEffect(()=>{
  let disposed=false;
  async function load(){
   try{
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('pp-vocabulary:'+token));
    const key='pp:vocabulary-layout:'+Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
    const layout=readLayout(key);
    if(!disposed)set({token,key,layout,failed:false});
   }catch{if(!disposed)set({token,key:'',layout:emptyLayout,failed:true});}
  }
  void load();
  return()=>{disposed=true;};
 },[token]);
 const current=state?.token===token?state:undefined;
 function save(layout:Layout){
  if(!current)return;
  let failed=false;
  try{if(!current.key)throw Error();localStorage.setItem(current.key,JSON.stringify(layout));}catch{failed=true;}
  set({...current,layout,failed});
 }
 return {layout:current?.layout??emptyLayout,ready:!!current,failed:current?.failed,save};
}

export function GroupEditor({section,words,all,layout,onSave,onClose}:{
 section:Section|null;words:PersonalPracticeGroup[];all:Section[];layout:Layout;onSave:(next:Layout,id:string)=>void;onClose:()=>void;
}){
 const ref=useRef<HTMLDialogElement>(null);
 const [name,setName]=useState(section?.name??''),[filter,setFilter]=useState('');
 const [chosen,setChosen]=useState(()=>new Set(section?.words.map(w=>w.key)));
 const title=!section?t('vocabulary.groups.new'):section.id==='other'?t('vocabulary.groups.rename'):t('vocabulary.groups.edit');
 const duplicate=all.some(g=>g.id!==section?.id&&g.name.toLowerCase()===name.trim().toLowerCase());
 useEffect(()=>{const el=ref.current!;el.showModal();return()=>el.close();},[]);
 return <dialog className="pp-group-editor app-card" ref={ref} aria-label={title} onCancel={e=>{e.preventDefault();onClose();}}>
  <form onSubmit={e=>{
   e.preventDefault();if(!name.trim()||duplicate)return;
   const id=section?.id??'custom:'+crypto.randomUUID();
   onSave(updateSection(layout,id,name.trim(),section?.original??[],section?.id==='other'?new Set():chosen),id);
   onClose();
  }}>
   <strong>{title}</strong>
   <label>{t('vocabulary.groups.name')}<input autoFocus required maxLength={120} value={name} onChange={e=>setName(e.target.value)}/></label>
   {duplicate&&<small role="alert">{t('vocabulary.groups.duplicate')}</small>}
   {section?.id!=='other'&&words.length>0&&<>
    <input type="search" aria-label={t('common.search')} placeholder={t('common.search')} value={filter} onChange={e=>setFilter(e.target.value)}/>
    <div className="pp-group-words">{words.filter(w=>w.word.toLowerCase().includes(filter.trim().toLowerCase())).map(w=>
     <label key={w.key}><input type="checkbox" checked={chosen.has(w.key)} onChange={()=>setChosen(old=>{
       const next=new Set(old);if(!next.delete(w.key))next.add(w.key);return next;
     })}/>{w.word}</label>)}</div>
   </>}
   <small>{t('vocabulary.groups.local')}</small>
   <footer><button type="button" onClick={onClose}>{t('common.cancel')}</button>
    <button className="primary" type="submit" disabled={!name.trim()||duplicate}>{t('settings.save')}</button></footer>
  </form>
 </dialog>;
}

export function GroupActions({section,all,layout,save,edit,disabled,filtered,expanded,toggle,children,addWord}:{
 addWord:()=>void;
 expanded:boolean;toggle:()=>void;children:ReactNode;
 section:Section;all:Section[];layout:Layout;save:(next:Layout)=>void;edit:(group:Section|null)=>void;disabled:boolean;filtered:boolean;
}){
 const menu=useRef<HTMLDivElement>(null);
 const title=useRef<HTMLButtonElement>(null);
 const feedback=useDragFeedback('pp-group-ghost');
 const suppressClick=useRef(false);
 const drag=useRef<{start:number;since:number;list:HTMLElement;source:HTMLElement;to:number;target?:HTMLElement;frame:number;y:number}|undefined>(undefined);
 const ids=all.map(g=>g.id),index=ids.indexOf(section.id);
 function move(to:number){
  if(to<0||to>=ids.length||index===to)return;
  const order=[...ids];order.splice(index,1);order.splice(to,0,section.id);
  save({...layout,order});
 }
 function clear(){
  const d=drag.current;if(!d)return;
  cancelAnimationFrame(d.frame);
  d.target?.removeAttribute('data-drop');
  d.source.removeAttribute('data-dragging');
  feedback.clear();
  drag.current=undefined;
 }
 useEffect(()=>{
  const el=title.current!;
  // Let a swipe scroll the list. Only a deliberate hold starts touch reordering.
  function touchMove(e:TouchEvent){
   const d=drag.current;
   if(!d)return;
   if(e.touches.length!==1||performance.now()-d.since<250){clear();return;}
   if(e.cancelable)e.preventDefault();
  }
  el.addEventListener('touchmove',touchMove,{passive:false});
  return()=>{el.removeEventListener('touchmove',touchMove);clear();};
 },[]);
 function track(){
  const d=drag.current;if(!d)return;
  const box=d.list.getBoundingClientRect();
  if(d.y<box.top+32)d.list.scrollTop-=12;
  if(d.y>box.bottom-32)d.list.scrollTop+=12;
  const items=Array.from(d.list.querySelectorAll<HTMLElement>('[data-section]'));
  const target=items.find(el=>el.getBoundingClientRect().bottom>d.y)??items.at(-1);
  if(target!==d.target)d.target?.removeAttribute('data-drop');
  d.target=target;
  if(target){
   const rect=target.getBoundingClientRect();
   const after=d.y>rect.top+rect.height/2;
   target.dataset.drop=after?'after':'before';
   // Convert the insertion boundary to an index after removing the dragged row.
   const slot=items.indexOf(target)+Number(after);
   d.to=slot-Number(slot>index);
  }
  d.frame=requestAnimationFrame(track);
 }
 function start(e:PointerEvent<HTMLButtonElement>){
  suppressClick.current=false;
  if(!canMove||e.button!==0||!e.isPrimary)return;
  const list=e.currentTarget.closest<HTMLElement>('.pp-vocabulary-v2-rows')!;
  e.currentTarget.setPointerCapture(e.pointerId);
  drag.current={source:e.currentTarget,to:index,since:performance.now(),start:e.clientY,y:e.clientY,list,frame:0};
 }
 const label=t('vocabulary.groups.actions')+' · '+section.name;
 const canMove=!disabled&&!filtered&&ids.length>1;
 return <>
  <button ref={title} type="button" className="pp-vocabulary-group-name" aria-expanded={expanded}
   title={canMove?t('vocabulary.groups.drag'):undefined}
   onClick={e=>{if(!e.detail||!suppressClick.current)toggle();}}
   onPointerDown={start} onPointerCancel={clear} onLostPointerCapture={clear}
   onPointerMove={e=>{
    const d=drag.current;if(!d)return;
    d.y=e.clientY;
    if(e.pointerType==='touch'&&performance.now()-d.since<250)return;
    if(!d.frame&&Math.abs(d.y-d.start)>5){
     suppressClick.current=true;
     d.source.dataset.dragging='true';
     track();
    }
    if(d.frame)feedback.move(d.source,section.name,e.clientX,e.clientY,d.source.closest('dialog')??undefined);
   }}
   onPointerUp={e=>{
    const d=drag.current;
    if(d?.frame){cancelAnimationFrame(d.frame);d.y=e.clientY;track();}
    clear();if(d?.target&&canMove)move(d.to);
   }}
   onKeyDown={e=>{
    if(canMove&&(e.key==='ArrowUp'||e.key==='ArrowDown')){e.preventDefault();move(index+(e.key==='ArrowUp'?-1:1));}
    if(e.key==='Escape'&&drag.current){e.preventDefault();clear();}
   }}>
   <span className="pp-vocabulary-v2-source-title">{section.name} <span className="pp-group-word-count">({section.words.length})</span></span>
  </button>
  {children}
  <button type="button" className="pp-group-more" disabled={disabled} aria-label={label} title={label} aria-haspopup="true"
   onClick={e=>{
    const el=menu.current!,box=e.currentTarget.getBoundingClientRect();
    el.showPopover();
    el.style.left=Math.max(6,box.right-el.offsetWidth)+'px';
    el.style.top=Math.max(6,Math.min(innerHeight-el.offsetHeight-6,box.bottom+3))+'px';
    el.querySelector('button')?.focus({preventScroll:true});
   }}>•••</button>
  <div popover="auto" ref={menu} className="pp-group-menu app-card" onClick={e=>{if((e.target as Element).closest('button'))menu.current?.hidePopover();}}>
   <button type="button" onClick={()=>edit(null)}>{t('vocabulary.groups.new')}</button>
   <button type="button" onClick={()=>edit(section)}>{t(section.id==='other'?'vocabulary.groups.rename':'vocabulary.groups.edit')}</button>
   {section.id!=='other'&&<button type="button" className="pp-group-add-word" onClick={addWord}>{t('vocabulary.addWord')}</button>}
   {section.id!=='other'&&<button type="button" className="pp-group-delete" onClick={()=>{if(confirm(t('vocabulary.groups.confirm')))save(removeSection(layout,section.id));}}>{t('vocabulary.groups.delete')}</button>}
  </div>
 </>;
}
