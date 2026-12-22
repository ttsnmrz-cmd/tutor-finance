import {createPortal} from 'react-dom';
import type {ReactElement} from 'react';

// Standalone embeds without the teacher shell retain their local actions.
export function TeacherModeSwitch({children, fallback}:{
 children:ReactElement; fallback?:HTMLElement|null;
}){
 const header=document.querySelector<HTMLElement>('#teacher-app #teacher-header');
 if(header){
  const actions=header.querySelector(':scope > .teacher-header-actions')??header;
  return createPortal(<div className="pp-material-mode">{children}</div>,actions);
 }
 return fallback===undefined?children:fallback?createPortal(children,fallback):null;
}
