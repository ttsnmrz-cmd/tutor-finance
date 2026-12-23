import {useEffect,useLayoutEffect,useRef,useState,type ReactNode} from 'react';
import {t} from '../i18n';
import {appDialog} from '../ui/appDialog';
import './library-tools.css';

export function titleOnOverflow({currentTarget:label}:{currentTarget:HTMLElement}){
 if(label.scrollWidth>label.clientWidth)label.title=label.textContent??'';
 else label.removeAttribute('title');
}

export async function confirmFolder(title:string,nonempty:boolean){
 return !nonempty||await appDialog(title,t('materials.trashContents'),[
  {value:'cancel',label:t('common.cancel')},{value:'move',label:t('trash.move'),primary:true}
 ])==='move';
}

export function ToolIcon({kind}:{kind:'panel'|'filter'|'search'|'folder'|'material'|'recent'|'vocabulary'|'fillers'|'diagnostics'|'more'}){
 const paths={panel:'M3 4H21V20H3ZM9 4V20',
  filter:'M3 6h9m5 0h4M3 12h4m5 0h9M3 18h10m5 0h3M12 4v4M8 10v4m6 2v4',
  search:'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0ZM16 16l5 5',
  folder:'M3 7V5a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2ZM12 10v7m-3.5-3.5h7',
  vocabulary:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  fillers:'M6 3h12a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3ZM8 8h.4m7.2 0h.4M12 12h.4M8 16h.4m7.2 0h.4',
  diagnostics:'M9 5H6a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3M9 2h6v5H9ZM8 14l3 3 5-6',
  material:'M12 5v14M5 12h14',recent:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 6v6l4 2',more:'M5 12h.2M12 12h.2M19 12h.2'};
 return <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={kind==='more'?3:1.65} strokeLinecap="round" strokeLinejoin="round"><path d={paths[kind]}/></svg>;
}

function Popup({children,filter=false,active=false,label}:{children:ReactNode;filter?:boolean;active?:boolean;label:string}){
 const trigger=useRef<HTMLButtonElement>(null),panel=useRef<HTMLDivElement>(null);
 const [open,setOpen]=useState(false);
 useLayoutEffect(()=>{
  if(!open||!panel.current||!trigger.current)return;
  const popup=panel.current,button=trigger.current;
  popup.showPopover();
  function position(){
   const r=button.getBoundingClientRect();
   popup.style.left=Math.max(8,Math.min(innerWidth-8,r.right)-popup.offsetWidth)+'px';
   popup.style.top=Math.max(8,Math.min(innerHeight-popup.offsetHeight-8,r.bottom+5))+'px';
  }
  position();
  const close=()=>{if(!popup.matches(':popover-open'))setOpen(false);};
  popup.addEventListener('toggle',close);
  window.addEventListener('resize',position);
  window.addEventListener('scroll',position,true);
  return ()=>{popup.removeEventListener('toggle',close);window.removeEventListener('resize',position);window.removeEventListener('scroll',position,true);};
 },[open]);
 return <div className="ul-popup">
  <button type="button" ref={trigger} title={label} aria-label={label} aria-expanded={open} data-active={active||open}
   className={filter?'ml-search-filter-toggle':'ul-more'} onClick={()=>setOpen(!open)}><ToolIcon kind={filter?'filter':'more'}/></button>
  {open&&<div ref={panel} popover="auto" className={'ul-panel '+(filter?'ul-options':'ul-menu')}
    onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();setOpen(false);trigger.current?.focus();}}}
    onClick={e=>{e.stopPropagation();if(!filter&&(e.target as Element).closest('button'))setOpen(false);}}>
   {children}
  </div>}
 </div>;
}
export function ItemMenu({children,label=t('materials.libraryActions')}:{children:ReactNode;label?:string}){
 return <Popup label={label}>{children}</Popup>;
}

export function LibraryTools({title,count,actions,search,onSearch,options,active,trail,menu,suggestions}:{
 title:string;count?:number|string;actions?:ReactNode;search?:string;onSearch?:(value:string)=>void;
 options?:ReactNode;active?:boolean;trail?:ReactNode;menu?:ReactNode;suggestions?:ReactNode;
}){
 const [expanded,expand]=useState(false);
 const input=useRef<HTMLInputElement>(null);
 useEffect(()=>{if(expanded)input.current?.focus();},[expanded]);
 return <header className="ul-tools">
  <div className="ul-title">{trail}<div><h1>{title}</h1>{count!=null&&<small>{count}</small>}</div></div>
  <div className="ul-actions">
   {actions}
   {(onSearch||options||menu)&&<div className="ul-utilities">
    {onSearch&&<button type="button" className="ul-search-toggle" title={t('materials.search')} aria-label={t('materials.search')}
     data-active={!!search||expanded} aria-expanded={expanded} onClick={()=>expand(!expanded)}><ToolIcon kind="search"/></button>}
    {options&&<Popup label={t('materials.options')} filter active={active}>{options}</Popup>}
    {menu&&<ItemMenu>{menu}</ItemMenu>}
   </div>}
  </div>
  {expanded&&onSearch&&<div className="ul-search">
   <input ref={input} aria-label={t('materials.search')} placeholder={t('materials.searchPlaceholder')} list={suggestions?'ml-search-tags':undefined}
    value={search??''} onChange={e=>onSearch(e.target.value)} onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();expand(false);}}}/>
   {suggestions}
   <button className="ml-search-clear" type="button" aria-label={t('materials.clearQuery')} onClick={()=>{onSearch('');input.current?.focus();}}>×</button>
  </div>}
 </header>;
}
