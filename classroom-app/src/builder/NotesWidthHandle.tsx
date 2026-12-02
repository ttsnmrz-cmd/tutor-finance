import {useLayoutEffect,useRef,useState} from 'react';
const KEY='pp-teacher-live-notes-width';
export function notesWidthBounds(workspace:number){return {min:220,max:Math.max(220,Math.min(workspace*.6,workspace-320))};}
export function clampNotesWidth(width:number,workspace:number){const {min,max}=notesWidthBounds(workspace);return Math.round(Math.max(min,Math.min(max,width)));}
export function NotesWidthHandle(){
 const ref=useRef<HTMLDivElement>(null),drag=useRef<{id:number;x:number;width:number}|null>(null);
 const [range,setRange]=useState({min:220,max:340,now:280});
 function nodes(){const handle=ref.current,workspace=handle?.parentElement,notes=workspace?.querySelector<HTMLElement>(':scope > .mb-preview-notes');return {handle,workspace,notes};}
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
