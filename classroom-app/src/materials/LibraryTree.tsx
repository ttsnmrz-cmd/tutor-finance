import {createContext,useContext,useState,useRef,useLayoutEffect,type ReactNode,type HTMLAttributes} from 'react';
import {t} from '../i18n';
import {FolderIcon} from './FolderIcon';
import {ToolIcon,titleOnOverflow} from './LibraryTools';

export function usePreference<T>(key:string,fallback:T){
 const [value,setValue]=useState<T>(()=>{try{return JSON.parse(localStorage.getItem(key)??'null')??fallback;}catch{return fallback;}});
 return [value,(next:T)=>{setValue(next);try{localStorage.setItem(key,JSON.stringify(next));}catch{}}] as const;
}

export const LibraryContext=createContext<{
 expanded:string[];toggle:(id:string)=>void;reveal:(ids:string[])=>void;
 slot:HTMLElement|null;
 trashTarget?:HTMLButtonElement|null;
}|null>(null);

export function LibraryNode({id,title,active,select,children,checkbox,menu,events={},disabled,icon,expand,collapsed}:{
 id:string;title:string;active?:boolean;select:()=>void;children?:ReactNode;
 checkbox?:ReactNode;menu?:ReactNode;events?:HTMLAttributes<HTMLDivElement>;disabled?:boolean;icon?:ReactNode;expand?:()=>void;collapsed?:boolean;
}){
 const context=useContext(LibraryContext);
 const [local,setLocal]=useState(true);
 const open=!collapsed&&(context?context.expanded.includes(id):local);
 function toggle(){if(!open&&expand){expand();return;}if(context)context.toggle(id);else setLocal(!local);}
 return <div className="ul-branch">
  <div className="ul-node" data-node={id} data-selected={active} {...events}>
   {checkbox}
   {children||expand?<button className="ul-expander" type="button" aria-expanded={open} disabled={disabled}
     aria-label={title} onClick={toggle}><svg width="16" height="16" viewBox="0 0 16 16" stroke="currentColor" strokeWidth="1.6" fill="none" aria-hidden="true"><path d={open?'m3 6 5 5 5-5':'m6 3 5 5-5 5'}/></svg></button>:<i/>}
   <button type="button" className="ul-link" aria-label={title} aria-current={active?'page':undefined} disabled={disabled} onClick={select}>
    {icon??<FolderIcon/>}<span onMouseEnter={titleOnOverflow}>{title}</span>
   </button>
   {menu}
  </div>
  {children&&<div hidden={!open} className="ul-children">{children}</div>}
 </div>;
}

export function LibraryTree({children,footer,visible,toggle,width,resize}:{
 children:ReactNode;footer:ReactNode;visible:boolean;toggle:()=>void;width:number;resize:(width:number)=>void
}){
 const action=visible?t('materials.hideFolders'):t('materials.showFolders');
 const tip=useRef<HTMLSpanElement>(null);
 const [anchor,setAnchor]=useState<HTMLButtonElement|null>(null);
 const dismiss=()=>setAnchor(null);
 function describe(target:EventTarget){
  if(visible||!(target instanceof Element))return;
  const button=target.closest<HTMLButtonElement>('.ul-link,.ml-trash-icon');
  if(button)setAnchor(button);
 }
 useLayoutEffect(()=>{
  const el=tip.current;
  if(!el||!anchor)return;
  el.showPopover();
  const r=anchor.getBoundingClientRect();
  const railStyle=getComputedStyle(el.parentElement!);
  const horizontal=railStyle.display==='flex'&&railStyle.flexDirection.startsWith('row');
  const toRight=r.right+8;
  const left=horizontal?r.left+(r.width-el.offsetWidth)/2:
   toRight+el.offsetWidth+8<=innerWidth?toRight:r.left-el.offsetWidth-8;
  const top=horizontal?(r.bottom+el.offsetHeight+8<=innerHeight?r.bottom:r.top-el.offsetHeight):r.top+(r.height-el.offsetHeight)/2;
  el.style.left=Math.max(8,Math.min(innerWidth-el.offsetWidth-8,left))+'px';
  el.style.top=Math.max(8,Math.min(innerHeight-el.offsetHeight-8,top))+'px';
  function escape(e:KeyboardEvent){if(e.key==='Escape')dismiss();}
  window.addEventListener('keydown',escape);
  window.addEventListener('resize',dismiss);
  window.addEventListener('scroll',dismiss,true);
  return ()=>{
   window.removeEventListener('keydown',escape);
   window.removeEventListener('resize',dismiss);
   window.removeEventListener('scroll',dismiss,true);
  };
 },[anchor]);
 const label=t('materials.folderTree');
 function update(value:number){resize(Math.round(Math.min(510,Math.max(190,value))));}
 return <aside className="ul-tree" data-compact={!visible}
  onPointerOver={e=>{if(e.pointerType!=='touch')describe(e.target);}}
  onPointerOut={e=>{if(!(e.relatedTarget instanceof Element&&e.relatedTarget.closest('.ul-link,.ul-show,.ml-trash-icon,.ul-tip')))dismiss();}}
  onFocus={e=>{if(e.target.matches(':focus-visible'))describe(e.target);}}
  onBlur={dismiss} onClickCapture={dismiss}>
  <div className="ul-tree-heading"><h2>{t('navigation.materials')}</h2>
   <button type="button" aria-label={action} aria-expanded={visible}
    className={visible?'ul-toggle':'ul-toggle ul-show'} onClick={toggle}><ToolIcon kind="panel"/></button>
  </div>
  <nav aria-label={label}>{children}</nav>
  {footer}
  {!visible&&anchor&&<span className="ul-tip" ref={tip} popover="manual" role="tooltip">{anchor.getAttribute('aria-label')}</span>}
  <div className="ul-resize" tabIndex={0} role="separator" aria-label={label} aria-orientation="vertical" aria-valuenow={width} aria-valuemin={190} aria-valuemax={510}
   onKeyDown={e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();update(width+(e.key==='ArrowRight'?12:-12));}}}
   onPointerDown={e=>e.currentTarget.setPointerCapture(e.pointerId)}
   onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))update(e.clientX-e.currentTarget.parentElement!.getBoundingClientRect().left);}}/>
 </aside>;
}
