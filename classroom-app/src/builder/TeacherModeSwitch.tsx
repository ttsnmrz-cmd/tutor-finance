import {createPortal} from 'react-dom';
import {useEffect,useState,type ReactElement} from 'react';
import {t} from '../i18n';

function ThemeShortcut({action}:{action:HTMLButtonElement}){
 const isDark=()=>document.documentElement.dataset.theme==='dark';
 const [dark,setDark]=useState(isDark);
 useEffect(()=>{
  const observer=new MutationObserver(()=>setDark(isDark()));
  observer.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
  return ()=>observer.disconnect();
 },[]);
 const label=t(dark?'profile.lightTheme':'profile.darkTheme');
 return <button type="button" className="pp-material-theme" aria-label={label} title={label} onClick={()=>action.click()}>
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
   {dark?<><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></>:<path d="M21 13A9 9 0 0 1 11 3a9 9 0 1 0 10 10Z"/>}
  </svg>
 </button>;
}

export function ModeIcon({preview=false}:{preview?:boolean}){
 return <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
  {preview?<><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></>:<path d="m3 21 5-1L20 8a3 3 0 0 0-4-4L4 16l-1 5ZM14 6l4 4"/>}
 </svg>;
}

// Standalone embeds without the teacher shell retain their local actions.
export function TeacherModeSwitch({children, fallback}:{
 children:ReactElement; fallback?:HTMLElement|null;
}){
 const header=document.querySelector<HTMLElement>('#teacher-app #teacher-header');
 if(header){
  const actions=header.querySelector(':scope > .teacher-header-actions')??header;
  const theme=header.querySelector<HTMLButtonElement>('#theme-toggle-button');
  return createPortal(<div className="pp-material-mode">{theme&&<ThemeShortcut action={theme}/>}{children}</div>,actions);
 }
 return fallback===undefined?children:fallback?createPortal(children,fallback):null;
}
