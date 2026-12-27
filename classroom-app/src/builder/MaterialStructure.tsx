import {getLanguage} from '../i18n';
import {localizedExerciseType} from './exerciseTypeMessages';
import {createPortal} from 'react-dom';
import {blockWarnings} from "../exchange/model";
import {exerciseLabel} from './commands';
import {useLayoutEffect,useRef,useState,type ReactNode} from 'react';
import type {Block,Plan} from '../planning/model';
import {ui,t} from '../i18n';
import {exerciseVisibility,type ExerciseVisibility} from '../planning/reservePreview';
import {ReserveIcon} from './ReserveIcon';
import {bindPanelDrag} from '../materials/materialPanelDrag';
import './materialStructureDnd.css';
import {CoverButton} from './LessonCover';

type Drag={kind:'section'|'exercise';id:string};
type Props={
 plan:Plan;active:string;section:string;collapsed:Set<string>;menu:string|null;
 onMenu:(id:string|null)=>void;onToggle:(id:string)=>void;onSelect:(b:Block)=>void;
 onDeleteSection?:(id:string)=>void;onSection:(id:string)=>void;onRename:(id:string)=>void;onEditPrompts:(id:string)=>void;onAddSection:()=>void;
 onAddExercise:(stage:string)=>void;onCopyLink?:(id:string)=>void;onCopy:(id:string)=>void;onMove:(id:string)=>void;
 onDelete:(id:string)=>void;onVisibilityChange:(id:string,value:ExerciseVisibility)=>void;onDrop:(drag:Drag,stage:string,before?:string)=>void;
 onAssignHomework:(stage:string)=>void;liveEditing?:boolean;coverEditor?:{scope:string;edit:(plan:Plan)=>void};
};

function VisibilityIcon({value}:{value:ExerciseVisibility}){if(value==='reserve')return <ReserveIcon/>;return <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{value==='hidden'?<><path d="m3 3 18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9 5.4A10 10 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-3.1 3.8M6.1 6.1C3.5 8.1 2 12 2 12s4 7 10 7a10 10 0 0 0 4.1-.9"/></>:<><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></>}</svg>;}


/** Mount action menus outside the scrolling structure panel so neither edge can clip them. */
function StructureActions({label,open,onToggle,children}:{label:string;open:boolean;onToggle:()=>void;children:ReactNode}){
 const trigger=useRef<HTMLButtonElement>(null),panel=useRef<HTMLDivElement>(null);
 const toggle=useRef(onToggle);toggle.current=onToggle;
 useLayoutEffect(()=>{
  if(!open)return;
  const button=trigger.current,menu=panel.current;if(!button||!menu)return;
  const place=()=>{
   const r=button.getBoundingClientRect(),list=button.closest('.mb-structure-list')?.getBoundingClientRect();
   const w=document.documentElement.clientWidth,h=document.documentElement.clientHeight,edge=8,gap=4;
   if(!r.width||!r.height||r.bottom<=edge||r.top>=h-edge||(list&&(r.bottom<=list.top||r.top>=list.bottom))){toggle.current();return;}
   menu.style.maxWidth=Math.max(0,w-edge*2)+'px';
   const below=Math.max(0,h-edge-r.bottom-gap),above=Math.max(0,r.top-edge-gap);
   const fullHeight=menu.scrollHeight+2;
   const useAbove=fullHeight>below&&above>below;
   menu.style.maxHeight=Math.max(0,useAbove?above:below)+'px';
   const size=menu.getBoundingClientRect();
   menu.style.left=Math.max(edge,Math.min(r.right-size.width,w-edge-size.width))+'px';
   menu.style.top=Math.max(edge,useAbove?r.top-gap-size.height:r.bottom+gap)+'px';
   menu.style.visibility='visible';
  };
  const scroll=(e:Event)=>{if(e.target instanceof Node&&menu.contains(e.target))return;place();};
  const keyboard=(e:KeyboardEvent)=>{if(e.key==='Escape')button.focus();};
  place();
  window.addEventListener('resize',place);
  window.addEventListener('scroll',scroll,true);
  window.addEventListener('keydown',keyboard);
  const observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(place);
  observer?.observe(button);observer?.observe(menu);
  return()=>{observer?.disconnect();window.removeEventListener('resize',place);window.removeEventListener('scroll',scroll,true);window.removeEventListener('keydown',keyboard);};
 },[open]);
 return <div className="mb-menu-wrap"><button ref={trigger} type="button" className="mb-more" aria-label={label} aria-expanded={open} onClick={onToggle}>···</button>{open&&createPortal(<div ref={panel} className="mb-menu mb-structure-floating-menu" aria-label={label} style={{visibility:'hidden'}}>{children}</div>,document.body)}</div>;
}

function ExerciseWarning({id,warnings}:{id:string;warnings:string[]}){
 const [position,setPosition]=useState<{left:number;top:number}|null>(null);
 const show=(el:HTMLElement)=>{const r=el.getBoundingClientRect();setPosition({left:Math.max(8,Math.min(r.right+8,window.innerWidth-288)),top:Math.max(8,Math.min(r.bottom+6,window.innerHeight-110))});};
 const tooltipId='pp-exercise-warning-'+id;
 return <><button type="button" className="pp-exchange-warning" aria-label={warnings.join('. ')} aria-describedby={position?tooltipId:undefined} onPointerEnter={e=>show(e.currentTarget)} onPointerLeave={()=>setPosition(null)} onFocus={e=>show(e.currentTarget)} onBlur={()=>setPosition(null)} onKeyDown={e=>{if(e.key==='Escape')setPosition(null);}}><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5m0 4h.01"/></svg></button>{position&&createPortal(<div id={tooltipId} role="tooltip" className="pp-exercise-warning-tooltip" style={position}>{warnings.map((message,i)=><div key={i}>{message}</div>)}</div>,document.body)}</>;
}

export function MaterialStructure({plan,active,section,collapsed,menu,onMenu,onToggle,onSelect,onSection,onRename,onDeleteSection,onEditPrompts,onAddSection,onAddExercise,onCopyLink,onCopy,onMove,onDelete,onVisibilityChange,onDrop,onAssignHomework,liveEditing=false,coverEditor}:Props){
 const listRef=useRef<HTMLDivElement>(null);
 useLayoutEffect(()=>{
  const list=listRef.current;if(!list||!active)return;
  const keepContextVisible=()=>{
   if(list.scrollHeight<=list.clientHeight+1)return;
   const rows=Array.from(list.querySelectorAll<HTMLElement>('.mb-section-row,.mb-structure-exercise')).filter(el=>el.getClientRects().length>0);
   const index=rows.findIndex(el=>el.dataset.mbBlock===active);if(index<0)return;
   const first=rows[Math.max(0,index-2)].getBoundingClientRect(),last=rows[Math.min(rows.length-1,index+2)].getBoundingClientRect(),selected=rows[index].getBoundingClientRect();
   const top=list.getBoundingClientRect().top+list.clientTop,bottom=top+list.clientHeight;
   // Do not move a list which already shows the selected exercise and its neighbors.
   if(first.top>=top-2&&last.bottom<=bottom+2)return;
   // Otherwise place the selection third, clamping naturally near the end. On a
   // very short viewport, prioritize keeping the selected row itself visible.
   list.scrollTop+=Math.max(first.top-top-2,selected.bottom-bottom+2);
  };
  keepContextVisible();
  const observer=new ResizeObserver(keepContextVisible);observer.observe(list);
  return()=>observer.disconnect();
 },[active,collapsed]);
 const drag=useRef<Drag|null>(null);
 const [dragging,setDragging]=useState<Drag|null>(null);
 const [dropTarget,setDropTarget]=useState<string|null>(null);
 const stageIds=new Set(plan.stages.map(s=>s.id));
 const unassigned=plan.blocks.filter(b=>!stageIds.has(b.stage));
 const ordered=[...plan.stages.flatMap(s=>plan.blocks.filter(b=>b.stage===s.id)),...unassigned];
 const numbers=new Map(ordered.map((b,i)=>[b.id,i+1]));

 function finish(){drag.current=null;setDragging(null);setDropTarget(null);}
 // The same threshold/long-press gesture used by the Materials library.
 // Always resolve targets against the current structure, never another panel.
 function panelTarget(x:number,y:number,item:Drag){
  const el=document.elementFromPoint(x,y),list=listRef.current;
  if(!el||!list?.contains(el))return null;
  const end=el.closest<HTMLElement>('[data-touch-end]');
  if(end&&end.dataset.touchKind===item.kind)return {stage:end.dataset.touchEnd||'',key:item.kind==='section'?'sections-end':'exercise-end:'+end.dataset.touchEnd,before:undefined};
  const row=el.closest<HTMLElement>(item.kind==='section'?'.mb-section-row':'.mb-structure-exercise,.mb-section-row');
  if(!row||!list.contains(row))return null;
  const stage=row.dataset.mbStage||'',before=row.dataset.mbBlock;
  if(!stageIds.has(stage))return null;
  return {stage,before,key:before?'exercise:'+before:'section:'+stage};
 }
 const callbacks=useRef({start:(id:string)=>{},move:(x:number,y:number)=>{},finish:(x:number,y:number)=>{},cancel:()=>{}});
 callbacks.current={
  start:id=>{
   const kind=id.startsWith('section:')?'section':'exercise';
   const item:Drag={kind,id:id.slice(kind.length+1)};
   drag.current=item;setDragging(item);
  },
  move:(x,y)=>{const item=drag.current;if(item)setDropTarget(panelTarget(x,y,item)?.key||null);},
  finish:(x,y)=>{
   const item=drag.current,target=item?panelTarget(x,y,item):null;finish();
   if(!item||!target||item.kind==='section'&&item.id===target.stage||item.kind==='exercise'&&item.id===target.before)return;
   onDrop(item,target.stage,target.before);
  },
  cancel:finish
 };
 useLayoutEffect(()=>bindPanelDrag({
  root:()=>listRef.current,start:id=>callbacks.current.start(id),move:(x,y)=>callbacks.current.move(x,y),
  finish:(x,y)=>callbacks.current.finish(x,y),cancel:()=>callbacks.current.cancel()
 },{
  selector:'[data-structure-drag-id]',
  exclude:'.mb-menu-wrap,.mb-chevron,.pp-exchange-warning,input,select,textarea,a,[contenteditable=true]',
  id:row=>row.dataset.structureDragId!,draggingAttribute:'data-structure-dragging'
 }),[]);
 function keyboardReorder(e:React.KeyboardEvent<HTMLButtonElement>,item:Drag,stage:string){
  if(!e.altKey||!['ArrowUp','ArrowDown'].includes(e.key))return;
  e.preventDefault();
  const down=e.key==='ArrowDown';
  const peers=item.kind==='section'?plan.stages:plan.blocks.filter(b=>b.stage===stage);
  const at=peers.findIndex(p=>p.id===item.id);
  if(at<0||at+(down?1:-1)<0||at+(down?1:-1)>=peers.length||item.kind==='exercise'&&!stageIds.has(stage))return;
  const before=peers[at+(down?2:-1)]?.id;
  onDrop(item,item.kind==='section'?(before||''):stage,item.kind==='exercise'?before:undefined);
 }
 function exercise(b:Block){
  const target='exercise:'+b.id;
  const visibility=exerciseVisibility(plan,b),homework=b.scope==='homework'||!!plan.stages.find(s=>s.id===b.stage)?.homework;
  const warnings=blockWarnings(b,getLanguage());
  return <div className={'mb-structure-exercise'+(active===b.id?' active':'')+(visibility==='hidden'?' mb-hidden-exercise':visibility==='reserve'?' mb-reserve-exercise':'')} key={b.id} data-mb-stage={b.stage} data-mb-block={b.id} data-exercise-visibility={visibility} data-drop-target={dropTarget===target?'true':undefined} data-structure-drag-id={'exercise:'+b.id}>
   <button className="mb-select-exercise" aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown" onKeyDown={e=>keyboardReorder(e,{kind:'exercise',id:b.id},b.stage)} aria-current={active===b.id?'step':undefined} title={b.title.trim()||localizedExerciseType(exerciseLabel(b))} onClick={()=>onSelect(b)}><span aria-hidden="true">{numbers.get(b.id)}.</span><span>{b.title.trim()||localizedExerciseType(exerciseLabel(b))}</span></button>
   {visibility!=='visible'&&<span className="mb-visibility-icon" data-visibility={visibility} role="img" title={(visibility==='reserve'?t('structure.visibilityReserve'):t('structure.hidden'))} aria-label={(visibility==='reserve'?t('structure.visibilityReserve'):t('structure.hidden'))}><VisibilityIcon value={visibility}/></span>}
   {warnings.length>0&&<ExerciseWarning id={b.id} warnings={warnings}/>}
   <StructureActions label={t('live.exerciseActions')+' '+b.title} open={menu===b.id} onToggle={()=>onMenu(menu===b.id?null:b.id)}>{(homework?(['visible','hidden'] as const):(['visible','hidden','reserve'] as const)).map(value=><button key={value} type="button" className="mb-visibility-option" role="menuitemradio" aria-checked={visibility===value} onClick={()=>onVisibilityChange(b.id,value)}><VisibilityIcon value={value}/><span>{value==='visible'?t('structure.visibilityVisible'):value==='hidden'?t('structure.visibilityHidden'):t('structure.visibilityReserve')}</span>{visibility===value&&<span className="mb-visibility-check" aria-hidden="true">✓</span>}</button>)}{!liveEditing&&!b.hiddenFromStudent&&plan.stages.some(s=>s.id===b.stage&&s.homework)&&<button onClick={()=>onAssignHomework(b.stage)}>{t('structure.assignSection')}</button>}{onCopyLink&&<button type="button" onClick={()=>onCopyLink(b.id)}>{document.documentElement.lang==='ru'?'Копировать ссылку':'Copy link'}</button>}<button onClick={()=>onCopy(b.id)}>{t('structure.copyTo')}</button><button onClick={()=>onMove(b.id)}>{t('structure.moveTo')}</button><button onClick={()=>onDelete(b.id)}>{t('common.delete')}</button></StructureActions>
  </div>;
 }
 return <aside className="mb-structure" aria-label={t('structure.title')}>
  <div className="mb-structure-heading"><h2>{t('structure.title')}</h2></div>
  {coverEditor&&<div className="mb-section-row pp-cover-structure-row"><CoverButton plan={plan} scope={coverEditor.scope} edit={coverEditor.edit} structureRow/></div>}
  <div className="mb-structure-list" ref={listRef}>
   {plan.stages.map(s=>{
    const target='section:'+s.id;
    return <div className="mb-stage" key={s.id}>
     <div className={'mb-section-row'+(section===s.id?' selected':'')} data-mb-stage={s.id} data-drop-target={dropTarget===target?'true':undefined} data-structure-drag-id={'section:'+s.id}>
      <button className="mb-chevron" aria-label={ui(collapsed.has(s.id)?'Expand section':'Collapse section')+' '+s.name} aria-expanded={!collapsed.has(s.id)} onClick={()=>onToggle(s.id)}><svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d={collapsed.has(s.id)?'m6 4 4 4-4 4':'m4 6 4 4 4-4'}/></svg></button>
      <button className="mb-select-section" aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown" onKeyDown={e=>keyboardReorder(e,{kind:'section',id:s.id},s.id)} title={s.name} aria-current={section===s.id&&!active?'true':undefined} onClick={()=>onSection(s.id)}><span>{s.name||t('structure.untitled')}</span></button>
      <span className="mb-stage-count" aria-label={t('structure.created')}>{plan.blocks.filter(b=>b.stage===s.id).length}{typeof (s as unknown as {plannedTotal?:number}).plannedTotal==='number'?'/'+(s as unknown as {plannedTotal:number}).plannedTotal:''}</span>
      <StructureActions label={t('structure.sectionActions')+' '+s.name} open={menu===s.id} onToggle={()=>onMenu(menu===s.id?null:s.id)}><button onClick={()=>onRename(s.id)}>{t('structure.rename')}</button>{!liveEditing&&<button onClick={()=>onEditPrompts(s.id)}>{document.documentElement.lang==='ru'?'Редактировать фразы преподавателя':"Edit teacher's prompts"}</button>}{!liveEditing&&s.homework&&<button onClick={()=>onAssignHomework(s.id)}>{t('structure.assignHomework')}</button>}{onDeleteSection&&<button style={{color:'#B86B70'}} onClick={()=>onDeleteSection(s.id)}>{document.documentElement.lang==='ru'?'Удалить секцию':'Delete section'}</button>}</StructureActions>
     </div>
     {!collapsed.has(s.id)&&<>
      {plan.blocks.filter(b=>b.stage===s.id).map(exercise)}
      {dragging?.kind==='exercise'&&<div className="mb-exercise-drop-end" data-touch-kind="exercise" data-touch-end={s.id} data-drop-target={dropTarget==='exercise-end:'+s.id?'true':undefined}>{t('structure.moveTo')} {s.name} ↓</div>}
      <button className="mb-stage-add" onClick={()=>onAddExercise(s.id)}>+ {t('structure.addExercise')}</button>
     </>}
    </div>;
   })}
   {unassigned.length>0&&<div><h3>{t('structure.unassigned')}</h3>{unassigned.map(exercise)}</div>}
   {dragging?.kind==='section'&&<div className="mb-section-drop-end" data-touch-kind="section" data-touch-end="" data-drop-target={dropTarget==='sections-end'?'true':undefined}>{t('structure.moveDown')} ↓</div>}
   <button type="button" className="mb-add-section-footer" onClick={onAddSection}>+ {t('builder.addSection')}</button>
  </div>
 </aside>;
}
