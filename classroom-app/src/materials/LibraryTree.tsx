import {createContext,useContext,useState,type ReactNode,type HTMLAttributes} from 'react';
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
   <button type="button" className="ul-link" aria-current={active?'page':undefined} disabled={disabled} onClick={select}>
    {icon??<FolderIcon/>}<span onMouseEnter={titleOnOverflow}>{title}</span>
   </button>
   {menu}
  </div>
  {children&&<div hidden={!open} className="ul-children">{children}</div>}
 </div>;
}

export function LibraryTree({children,hide,width,resize}:{children:ReactNode;hide:()=>void;width:number;resize:(width:number)=>void}){
 const label=t('materials.folderTree');
 function update(value:number){resize(Math.round(Math.min(510,Math.max(190,value))));}
 return <aside className="ul-tree">
  <div className="ul-tree-heading"><h2>{t('navigation.materials')}</h2>
   <button type="button" aria-label={t('materials.hideFolders')} title={t('materials.hideFolders')} onClick={hide}><ToolIcon kind="panel"/></button>
  </div>
  <nav aria-label={label}>{children}</nav>
  <div className="ul-resize" tabIndex={0} role="separator" aria-label={label} aria-orientation="vertical" aria-valuenow={width} aria-valuemin={190} aria-valuemax={510}
   onKeyDown={e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();update(width+(e.key==='ArrowRight'?12:-12));}}}
   onPointerDown={e=>e.currentTarget.setPointerCapture(e.pointerId)}
   onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))update(e.clientX-e.currentTarget.parentElement!.getBoundingClientRect().left);}}/>
 </aside>;
}
