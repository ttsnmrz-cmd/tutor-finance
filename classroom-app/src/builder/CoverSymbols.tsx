import {useRef,useState} from 'react';
import {coverIcons} from '../planning/model';
import {t} from '../i18n';

type Icon=typeof coverIcons[number];
const paths:Record<Icon,string>={
 auto:'M12 2l2 8 8 2-8 2-2 8-2-8-8-2 8-2z',
 none:'M4 4l16 16M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0',
 chat:'M3 16l1-4a7 6 0 1 1 4 3z M12 17q2 3 6 2l4 2-1-4q2-4-2-7',
 swap:'M3 10q0-4 4-4h13l-4-4m4 4-4 4M21 14q0 4-4 4H4l4 4m-4-4 4-4',
 pin:'M12 22S4 14 4 10a8 8 0 1 1 16 0q0 4-8 12M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 book:'M2 5q5-2 10 1 5-3 10-1v15q-5-2-10 1-5-3-10-1zM12 6v15',
 target:'M21 12a9 9 0 1 1-9-9M17 12a5 5 0 1 1-5-5M12 12L22 2m-5 1v4h4',
 headphones:'M3 17v-6a9 9 0 0 1 18 0v6M3 13h4v7H3zM21 13h-4v7h4z',
 pencil:'M3 21l1-5L18 2l4 4L8 20zM15 5l4 4',
 clock:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2',
 star:'M12 2l3 7 7 1-5 5 1 7-6-4-6 4 1-7-5-5 7-1z',
 heart:'M12 21L4 13C-3 5 7 0 12 7c5-7 15-2 8 6z',
 globe:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2q-8 10 0 20 8-10 0-20',
 camera:'M2 7h5l2-3h6l2 3h5v13H2zM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
 music:'M9 17V6l11-3v12M9 17a3 3 0 1 1-6 0 3 3 0 1 1 6 0M20 15a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 check:'M4 12l5 5L21 5',eye:'M2 12Q12-4 22 12 12 28 2 12M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 flag:'M5 22V3h14l-3 5 3 5H5',play:'M6 3l15 9-15 9z',
 lightbulb:'M9 17c0-3-4-4-4-8a7 7 0 0 1 14 0c0 4-4 5-4 8zM10 21h4',
 calendar:'M3 5h18v16H3zM3 10h18M8 3v4m8-4v4M8 15h2m4 0h2',
 person:'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21a8 8 0 0 1 16 0'
};

export function SymbolIcon({name}:{name:string}){
 const path=Object.hasOwn(paths,name)?paths[name as Icon]:paths.target;
 return <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={path}/></svg>;
}

export function IconChoice({value,index,change}:{value:string;index:number;change:(icon:string)=>void}){
 const [open,setOpen]=useState(false);
 const trigger=useRef<HTMLButtonElement>(null);
 function close(){setOpen(false);trigger.current?.focus();}
 return <div className="pp-symbol" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setOpen(false);}}
  onKeyDown={e=>{if(open&&e.key==='Escape'){e.preventDefault();e.stopPropagation();close();}}}>
  <button type="button" ref={trigger} aria-expanded={open} aria-label={t('cover.icon')+' '+(index+1)} onClick={()=>setOpen(!open)}><SymbolIcon name={value}/></button>
  {open&&<div className="pp-symbol-list" role="group" aria-label={t('cover.icon')}>
   {coverIcons.map(name=><button type="button" key={name} title={t(`cover.icon.${name}`)} aria-label={t(`cover.icon.${name}`)} aria-pressed={name===value} onClick={()=>{change(name);close();}}><SymbolIcon name={name}/></button>)}
  </div>}
 </div>;
}
