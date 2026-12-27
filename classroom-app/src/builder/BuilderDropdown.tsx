import {useEffect,useLayoutEffect,useId,useRef,useState,type KeyboardEvent,type ReactNode} from 'react';

type Props<T extends string>={
 group?:{label:string;icon:ReactNode;types:readonly T[]};
 label:string;value?:T;options:{type:T;label:string;icon:ReactNode;description?:string}[];
 onChange:(value:T)=>void;triggerClass:string;menuClass:string;
 minWidth:number;disabled?:boolean;children:ReactNode;
};

export function DropdownChevron(){
 return <svg className="mb-exercise-type-chevron" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="m3 6 5 5 5-5"/></svg>;
}

// A selected value denotes a listbox. Import actions use the same presentation as a menu.
export function BuilderDropdown<T extends string>({label,value,options,group,onChange,triggerClass,menuClass,minWidth,disabled,children}:Props<T>){
 const role=value===undefined?'menu':'listbox';
 const trigger=useRef<HTMLButtonElement>(null),menu=useRef<HTMLDivElement>(null);
 const id=useId(),[open,setOpen]=useState(false);

 const [inside,setInside]=useState(false);
 const returning=useRef(false);
 const grouped=group?.types.flatMap(type=>options.filter(o=>o.type===type))??[];
 const root=options.filter(o=>!group?.types.includes(o.type));
 const inGroup=!!value&&group?.types.includes(value);
 const popoverSupported=typeof HTMLElement!=='undefined'&&'showPopover' in HTMLElement.prototype;
 const entries=()=>Array.from(menu.current?.querySelectorAll<HTMLButtonElement>('button[data-type]')||[]);
 function position(){
  const el=menu.current,r=trigger.current?.getBoundingClientRect();if(!el||!r)return;
  const width=Math.min(Math.max(r.width,minWidth),window.innerWidth-16),below=window.innerHeight-r.bottom-8,above=r.top-8;
  const useAbove=below<Math.min(240,options.length*42+12)&&above>below;
  const maxHeight=Math.max(80,Math.min(420,useAbove?above:below));
  Object.assign(el.style,{left:Math.max(8,Math.min(r.left,window.innerWidth-width-8))+'px',width:width+'px',maxHeight:maxHeight+'px',top:useAbove?'auto':(r.bottom+4)+'px',bottom:useAbove?(window.innerHeight-r.top+4)+'px':'auto'});
 }
 function close(restore=true){const el=menu.current;if(el?.matches(':popover-open'))el.hidePopover();setOpen(false);if(restore)trigger.current?.focus();}
 useLayoutEffect(()=>{
  if(!group||!open)return;
  position();
  const buttons=entries();
  const key=!inside&&(returning.current||inGroup)?'group':value;
  const focus=buttons.find(b=>b.dataset.type===key)||buttons[inside?1:0];
  returning.current=inside;
  focus?.focus();
 },[inside,open]);
 function show(){returning.current=false;setInside(false);const el=menu.current;if(!el)return;position();if(!el.matches(':popover-open'))el.showPopover();setOpen(true);(entries().find(b=>b.dataset.type===value)||entries()[0])?.focus();}
 useEffect(()=>{
  const el=menu.current;if(!el||!popoverSupported)return;
  const toggle=()=>setOpen(el.matches(':popover-open'));
  const resize=()=>{if(el.matches(':popover-open'))position();};
  const scroll=(e:Event)=>{if(el.matches(':popover-open')&&!(e.target instanceof Node&&el.contains(e.target)))position();};
  el.addEventListener('toggle',toggle);window.addEventListener('resize',resize);window.addEventListener('scroll',scroll,true);
  return()=>{el.removeEventListener('toggle',toggle);window.removeEventListener('resize',resize);window.removeEventListener('scroll',scroll,true);};
 },[popoverSupported,minWidth,options.length]);
 function key(e:KeyboardEvent<HTMLDivElement>){
  const list=entries(),i=list.indexOf(document.activeElement as HTMLButtonElement);
  if(group&&((inside&&['ArrowLeft','Escape'].includes(e.key))||(!inside&&e.key==='ArrowRight'&&list[i]?.dataset.type==='group'))){
   e.preventDefault();e.stopPropagation();setInside(!inside);return;
  }
  if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();return;}
  if(e.key==='Tab'){close();return;}
  if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();const next=e.key==='Home'?0:e.key==='End'?list.length-1:e.key==='ArrowDown'?(i+1)%list.length:(i+list.length-1)%list.length;list[next]?.focus();}
  else if(e.key.length===1&&e.key!==' '&&!e.ctrlKey&&!e.metaKey&&!e.altKey){const next=[...list.slice(i+1),...list.slice(0,i+1)].find(b=>b.textContent?.trim().toLocaleLowerCase().startsWith(e.key.toLocaleLowerCase()));if(next){e.preventDefault();next.focus();}}
 }
 if(!popoverSupported)return <select className={triggerClass} aria-label={label} disabled={disabled} value={value??''} onChange={e=>onChange(e.target.value as T)}>
  {value===undefined&&<option value="" disabled>{label}</option>}
  {root.map(o=><option key={o.type} value={o.type}>{o.label}</option>)}
  {group&&<optgroup label={group.label}>{grouped.map(o=><option key={o.type} value={o.type}>{o.label}</option>)}</optgroup>}
 </select>;
 return <>
  <button type="button" ref={trigger} className={triggerClass} aria-label={label} title={label} disabled={disabled}
   aria-haspopup={role} aria-expanded={open} aria-controls={id} onClick={()=>open?close():show()}
   onKeyDown={e=>{if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();show();}}}>{children}</button>
  <div ref={menu} id={id} popover="auto" role={role} aria-label={label} className={'mb-picker-menu '+menuClass} onKeyDown={key}>
   {inside&&group&&<button type="button" data-type="back" onClick={()=>setInside(false)}>← {group.label}</button>}
   {(inside?grouped:root).map(o=><button type="button" role={role==='menu'?'menuitem':'option'} aria-selected={value===undefined?undefined:value===o.type}
    data-type={o.type} key={o.type} onClick={()=>{close();if(o.type!==value)onChange(o.type);}}>{o.icon}{o.description?<span className="mb-picker-option-copy"><span>{o.label}</span><small>{o.description}</small></span>:<span>{o.label}</span>}{inside&&value===o.type&&<b aria-hidden="true">✓</b>}</button>)}
   {!inside&&group&&<button type="button" data-type="group" aria-expanded="false" className={inGroup?'has-selection':''} onClick={()=>setInside(true)}>{group.icon}<span>{group.label}</span><b aria-hidden="true">›</b></button>}
  </div>
 </>;
}
