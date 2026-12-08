import {localizedExerciseType} from './exerciseTypeMessages';
import {useEffect,useId,useRef,useState} from 'react';
import type {KeyboardEvent} from 'react';
import {t,useLanguage} from '../i18n';
import type {BuilderExerciseType} from './choiceData';

// Shared line icons, independent of OS fonts and native option rendering.
const paths:Record<BuilderExerciseType,string>={
 game:'M3 5h18v14H3z M9 5v14 M15 5v14 M3 12h18 M5 8l2 2 2-3',
 sentence:'M2 5h5v4H2z M10 5h5v4h-5z M18 5h4v4h-4z M2 14h20 M2 18h14',
 letters:'M2 18 7 6l5 12 M4 14h6 M15 7h3a3 3 0 0 1 0 6h-3z M15 13h4a3 3 0 0 1 0 6h-4z',
 free_columns:'M3 3h7v18H3z M14 3h7v18h-7z M6 12h12 M15 9l3 3-3 3',
 gaps:'M2 12h4 M9 8h6v8H9z M18 12h4',
 gallery:'M3 4h18v16H3z M7 8h.1 M3 17l6-6 4 4 3-3 5 5',
 image_gap:'M3 4h18v16H3z M3 15l6-6 3 3 M13 13h5v4h-5z',
 image_labeling:'M3 4h14v16H3z M3 16l5-5 3 3 M12 9h9v5h-9z',
 inline_choice:'M3 5h18v14H3z M7 15l3-6 3 6 M8 13h4 M16 10l2 3 2-3',
 matching:'M3 5h5 M3 12h5 M3 19h5 M16 5h5 M16 12h5 M16 19h5 M8 5l8 14 M8 12l8-7 M8 19l8-7',
 video:'M3 5h18v14H3z M10 9l5 3-5 3z',
 multiple_choice:'M3 3h5v5H3z M4 12l2 2 4-5 M3 18h5v4H3z M12 5h9 M12 12h9 M12 20h9',
 ranking:'M4 20V4m-3 3 3-3 3 3 M12 4v16m-3-3 3 3 3-3 M18 5h4 M18 12h4 M18 19h4',
 columns:'M3 4h18v16H3z M9 4v16 M15 4v16 M3 9h18',
 text:'M4 3h16v18H4z M7 7h10 M7 11h10 M7 15h10 M7 18h6',
 true_false:'M3 7l4 4 6-7 M15 14l6 6 M21 14l-6 6',
 typed_gap:'M3 16 8 5l5 11 M5 12h6 M15 16h6 M17 6v6',
 vocabulary_list:'M3 5h3 M3 12h3 M3 19h3 M10 5h11 M10 12h11 M10 19h11',
 questions:'M4 4h16v12h-9l-5 4v-4H4z M9 8a3 3 0 0 1 6 0c0 2-3 2-3 4 M12 14h.01',
 writing:'M4 16 16 4l4 4L8 20H4z M13 7l4 4 M12 20h9',
};
export function TypeIcon({type}:{type:BuilderExerciseType}){
 return <svg className="mb-exercise-type-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[type]||paths.text}/></svg>;
}
export type ExerciseTypeOption={type:BuilderExerciseType;label:string};
export function ExerciseTypeSelect({options,value,onChange}:{options:ExerciseTypeOption[];value:BuilderExerciseType;onChange:(type:BuilderExerciseType)=>void}){
 useLanguage();
 const trigger=useRef<HTMLButtonElement>(null),menu=useRef<HTMLDivElement>(null);
 const id=useId(),[open,setOpen]=useState(false);
 const selected=options.find(o=>o.type===value);
 const popoverSupported=typeof HTMLElement!=='undefined'&&'showPopover' in HTMLElement.prototype;
 const entries=()=>Array.from(menu.current?.querySelectorAll<HTMLButtonElement>('[role="option"]')||[]);
 function position(){
  const el=menu.current,r=trigger.current?.getBoundingClientRect();if(!el||!r)return;
  const width=Math.min(Math.max(r.width,250),window.innerWidth-16),below=window.innerHeight-r.bottom-8,above=r.top-8;
  const useAbove=below<240&&above>below;
  const maxHeight=Math.max(80,Math.min(420,useAbove?above:below));
  Object.assign(el.style,{left:Math.max(8,Math.min(r.left,window.innerWidth-width-8))+'px',width:width+'px',maxHeight:maxHeight+'px',top:useAbove?'auto':(r.bottom+4)+'px',bottom:useAbove?(window.innerHeight-r.top+4)+'px':'auto'});
 }
 function close(restore=true){const el=menu.current;if(el?.matches(':popover-open'))el.hidePopover();setOpen(false);if(restore)trigger.current?.focus();}
 function show(){const el=menu.current;if(!el)return;position();if(!el.matches(':popover-open'))el.showPopover();setOpen(true);(entries().find(b=>b.dataset.type===value)||entries()[0])?.focus();}
 useEffect(()=>{
  const el=menu.current;if(!el||!popoverSupported)return;
  const toggle=()=>setOpen(el.matches(':popover-open'));
  const resize=()=>{if(el.matches(':popover-open'))position();};
  const scroll=(e:Event)=>{if(el.matches(':popover-open')&&!(e.target instanceof Node&&el.contains(e.target)))position();};
  el.addEventListener('toggle',toggle);window.addEventListener('resize',resize);window.addEventListener('scroll',scroll,true);
  return()=>{el.removeEventListener('toggle',toggle);window.removeEventListener('resize',resize);window.removeEventListener('scroll',scroll,true);};
 },[popoverSupported]);
 function key(e:KeyboardEvent<HTMLDivElement>){
  const list=entries(),i=list.indexOf(document.activeElement as HTMLButtonElement);
  if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();return;}
  if(e.key==='Tab'){close();return;}
  if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();const next=e.key==='Home'?0:e.key==='End'?list.length-1:e.key==='ArrowDown'?(i+1)%list.length:(i+list.length-1)%list.length;list[next]?.focus();}
  else if(e.key.length===1&&e.key!==' '&&!e.ctrlKey&&!e.metaKey&&!e.altKey){const next=[...list.slice(i+1),...list.slice(0,i+1)].find(b=>b.textContent?.trim().toLocaleLowerCase().startsWith(e.key.toLocaleLowerCase()));if(next){e.preventDefault();next.focus();}}
 }
 if(!popoverSupported)return <select className="mb-exercise-type-select" aria-label={t('exercise.type')} value={value} onChange={e=>onChange(e.target.value as BuilderExerciseType)}>{options.map(o=><option key={o.type} value={o.type}>{localizedExerciseType(o.label)}</option>)}</select>;
 return <div className="mb-exercise-type-picker">
  <button type="button" ref={trigger} className="mb-exercise-type-select" aria-label={t('exercise.type')+': '+localizedExerciseType(selected?.label||'Exercise type')} aria-haspopup="listbox" aria-expanded={open} aria-controls={id} onClick={()=>open?close():show()} onKeyDown={e=>{if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();show();}}}><TypeIcon type={value}/><span>{localizedExerciseType(selected?.label||'Exercise type')}</span><svg className="mb-exercise-type-chevron" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="m3 6 5 5 5-5"/></svg></button>
  <div ref={menu} id={id} popover="auto" role="listbox" aria-label={t('exercise.type')} className="mb-exercise-type-menu" onKeyDown={key}>{options.map(o=><button type="button" role="option" aria-selected={value===o.type} data-type={o.type} key={o.type} onClick={()=>{close();if(o.type!==value)onChange(o.type);}}><TypeIcon type={o.type}/><span>{localizedExerciseType(o.label)}</span></button>)}</div>
 </div>;
}
