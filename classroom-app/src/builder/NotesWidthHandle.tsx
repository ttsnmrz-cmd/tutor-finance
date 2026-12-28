import {useLayoutEffect,useRef,useState} from 'react';
import './panel-width.css';
const KEY='pp-teacher-live-notes-width';
export function notesWidthBounds(workspace:number){return {min:220,max:Math.max(220,Math.min(workspace*.6,workspace-320))};}
export function clampNotesWidth(width:number,workspace:number){const {min,max}=notesWidthBounds(workspace);return Math.round(Math.max(min,Math.min(max,width)));}
export function NotesWidthHandle(){
 const ref=useRef<HTMLDivElement>(null),drag=useRef<{id:number;x:number;width:number}|null>(null);
 const [range,setRange]=useState({min:220,max:340,now:280});
 function nodes(){const handle=ref.current,workspace=handle?.parentElement,notes=workspace?.querySelector<HTMLElement>(':scope > :is(.mb-preview-notes,.pp-teacher-video-rail)');return {handle,workspace,notes};}
 function sync(){
  const {workspace,notes}=nodes();if(!workspace||!notes)return;
  const enabled=window.innerWidth>700&&workspace.clientWidth>620;
  workspace.toggleAttribute('data-notes-resizable',enabled);
  if(!enabled)return;
  const {min,max}=notesWidthBounds(workspace.clientWidth),now=Math.round(notes.getBoundingClientRect().width);
  setRange(old=>old.min===min&&old.max===Math.round(max)&&old.now===now?old:{min,max:Math.round(max),now});
 }
 function apply(width:number,persist=false){
  const {workspace}=nodes();if(!workspace)return;
  const value=clampNotesWidth(width,workspace.clientWidth);
  workspace.style.setProperty('--pp-notes-width',value+'px');
  if(persist)try{localStorage.setItem(KEY,String(value));}catch{}
  sync();
 }
 useLayoutEffect(()=>{
  const {workspace,notes}=nodes();if(!workspace||!notes)return;
  try{const saved=Number(localStorage.getItem(KEY));if(Number.isFinite(saved)&&saved>=220)workspace.style.setProperty('--pp-notes-width',saved+'px');}catch{}
  sync();const observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(sync);observer?.observe(workspace);observer?.observe(notes);window.addEventListener('resize',sync);
  return()=>{observer?.disconnect();window.removeEventListener('resize',sync);workspace.removeAttribute('data-notes-resizable');workspace.style.removeProperty('--pp-notes-width');};
 },[]);
 function end(pointerId:number){if(drag.current?.id!==pointerId)return;drag.current=null;const {handle,notes}=nodes();handle?.removeAttribute('data-dragging');if(notes)apply(notes.getBoundingClientRect().width,true);}
 const ru=document.documentElement.lang==='ru',label=ru?'Изменить ширину заметок':'Resize Live Notes';
 return <div ref={ref} className="mb-notes-width-handle" role="separator" aria-orientation="vertical" aria-label={label} title={label} tabIndex={0} aria-valuemin={range.min} aria-valuemax={range.max} aria-valuenow={Math.max(range.min,Math.min(range.max,range.now))}
 onPointerDown={e=>{if(e.button!==0)return;const {notes}=nodes();if(!notes)return;e.preventDefault();e.currentTarget.focus();drag.current={id:e.pointerId,x:e.clientX,width:notes.getBoundingClientRect().width};e.currentTarget.setPointerCapture(e.pointerId);e.currentTarget.setAttribute('data-dragging','');}}
 onPointerMove={e=>{const d=drag.current;if(d?.id===e.pointerId)apply(d.width+d.x-e.clientX);}}
 onPointerUp={e=>end(e.pointerId)} onPointerCancel={e=>end(e.pointerId)} onLostPointerCapture={e=>end(e.pointerId)}
 onDoubleClick={()=>{const {workspace}=nodes();if(!workspace)return;workspace.style.removeProperty('--pp-notes-width');try{localStorage.removeItem(KEY);}catch{}sync();}}
 onKeyDown={e=>{const {notes,workspace}=nodes();if(!notes||!workspace)return;const width=notes.getBoundingClientRect().width,step=e.shiftKey?40:16,{min,max}=notesWidthBounds(workspace.clientWidth);const next=e.key==='ArrowLeft'?width+step:e.key==='ArrowRight'?width-step:e.key==='Home'?min:e.key==='End'?max:null;if(next!==null){e.preventDefault();apply(next,true);}}}/>;
}


// Reuse the desktop notes interaction for grid-based panels without touching lesson data.
type GridPanelKind='structure'|'student-notes';
const gridPanelConfig={
 structure:{key:'pp-builder-structure-width',attribute:'data-structure-resizable',property:'--pp-structure-width',viewport:700,minWorkspace:620,direction:1,labels:['Resize material structure','Изменить ширину структуры']},
 'student-notes':{key:'pp-student-live-notes-width',attribute:'data-student-notes-resizable',property:'--pp-student-notes-width',viewport:780,minWorkspace:620,direction:-1,labels:['Resize Live Notes','Изменить ширину заметок']}
};
export function bindGridPanelWidth(workspace:HTMLElement,panel:HTMLElement,handle:HTMLElement,kind:GridPanelKind){
 const config=gridPanelConfig[kind];
 const bounds=()=>notesWidthBounds(workspace.clientWidth-40);
 const enabled=()=>window.innerWidth>config.viewport&&workspace.clientWidth>config.minWorkspace;
 let drag:{id:number;x:number;width:number}|null=null;
 const width=()=>panel.getBoundingClientRect().width;
 const sync=()=>{
  const active=enabled();
  workspace.toggleAttribute(config.attribute,active);handle.hidden=!active;handle.tabIndex=active?0:-1;
  if(!active)return;
  const {min,max}=bounds(),label=config.labels[document.documentElement.lang==='ru'?1:0];
  handle.setAttribute('aria-label',label);handle.title=label;
  handle.setAttribute('aria-valuemin',String(min));handle.setAttribute('aria-valuemax',String(Math.round(max)));
  handle.setAttribute('aria-valuenow',String(Math.round(Math.max(min,Math.min(max,width())))));
 };
 const apply=(value:number,persist=false)=>{
  if(!enabled())return;
  const next=clampNotesWidth(value,workspace.clientWidth-40);
  workspace.style.setProperty(config.property,next+'px');
  if(persist)try{localStorage.setItem(config.key,String(next));}catch{}
  sync();
 };
 handle.classList.add('pp-grid-panel-width-handle');
 handle.setAttribute('role','separator');handle.setAttribute('aria-orientation','vertical');
 try{const saved=Number(localStorage.getItem(config.key));if(Number.isFinite(saved)&&saved>=220)workspace.style.setProperty(config.property,saved+'px');}catch{}
 const start=(event:PointerEvent)=>{if(event.button!==0||!enabled())return;event.preventDefault();handle.focus();drag={id:event.pointerId,x:event.clientX,width:width()};handle.setPointerCapture(event.pointerId);handle.setAttribute('data-dragging','');};
 const move=(event:PointerEvent)=>{if(drag?.id===event.pointerId)apply(drag.width+config.direction*(event.clientX-drag.x));};
 const end=(event:PointerEvent)=>{if(drag?.id!==event.pointerId)return;drag=null;handle.removeAttribute('data-dragging');apply(width(),true);};
 const reset=()=>{workspace.style.removeProperty(config.property);try{localStorage.removeItem(config.key);}catch{}sync();};
 const keydown=(event:KeyboardEvent)=>{
  if(!enabled())return;const step=event.shiftKey?40:16,{min,max}=bounds();
  const next=event.key==='ArrowRight'?width()+config.direction*step:event.key==='ArrowLeft'?width()-config.direction*step:event.key==='Home'?min:event.key==='End'?max:null;
  if(next!==null){event.preventDefault();apply(next,true);}
 };
 handle.addEventListener('pointerdown',start);handle.addEventListener('pointermove',move);handle.addEventListener('pointerup',end);handle.addEventListener('pointercancel',end);handle.addEventListener('lostpointercapture',end);handle.addEventListener('dblclick',reset);handle.addEventListener('keydown',keydown);
 const observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(sync);observer?.observe(workspace);observer?.observe(panel);window.addEventListener('resize',sync);window.addEventListener('profiprofit:language',sync);sync();
 return ()=>{observer?.disconnect();window.removeEventListener('resize',sync);window.removeEventListener('profiprofit:language',sync);handle.removeEventListener('pointerdown',start);handle.removeEventListener('pointermove',move);handle.removeEventListener('pointerup',end);handle.removeEventListener('pointercancel',end);handle.removeEventListener('lostpointercapture',end);handle.removeEventListener('dblclick',reset);handle.removeEventListener('keydown',keydown);workspace.removeAttribute(config.attribute);workspace.style.removeProperty(config.property);handle.removeAttribute('data-dragging');};
}
export function StructureWidthHandle(){
 const ref=useRef<HTMLDivElement>(null);
 useLayoutEffect(()=>{const handle=ref.current,workspace=handle?.parentElement,panel=workspace?.querySelector<HTMLElement>(':scope > .mb-structure');if(handle&&workspace&&panel)return bindGridPanelWidth(workspace,panel,handle,'structure');},[]);
 return <div ref={ref} className="pp-grid-panel-width-handle" hidden/>;
}
export function mountStudentNotesWidth(target:HTMLElement){
 const workspace=target.closest<HTMLElement>('#student-live-material[data-compact-student-live] .pp-student-live-content'),panel=workspace?.querySelector<HTMLElement>(':scope > :is(.pp149-student-rail,.pp-student-live-notes)');
 if(!workspace||!panel)return ()=>{};
 const handle=document.createElement('div');handle.hidden=true;workspace.append(handle);
 const cleanup=bindGridPanelWidth(workspace,panel,handle,'student-notes');
 return ()=>{cleanup();handle.remove();};
}
