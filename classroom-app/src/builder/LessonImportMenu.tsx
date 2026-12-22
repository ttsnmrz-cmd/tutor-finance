import {useId,useRef} from 'react';
import {t} from '../i18n';
import {ExchangeActionIcon} from '../ui/ExchangeActionIcon';

type ImportMode='import'|'replace';

export function LessonImportMenu({disabled,exercisesOnly,onChoose}:{
 disabled:boolean;exercisesOnly:boolean;onChoose:(mode:ImportMode)=>void;
}){
 const id=useId();
 const trigger=useRef<HTMLButtonElement>(null);
 const menu=useRef<HTMLDivElement>(null);
 const label=t(exercisesOnly?'importAI.exercises':'exchange.import');
 function choose(mode:ImportMode){
  menu.current?.hidePopover();
  onChoose(mode);
 }
 return <>
  <button type="button" ref={trigger} className="mb-exchange-action mb-import-action" aria-label={label} title={label}
   disabled={disabled} popoverTarget={exercisesOnly?undefined:id} onClick={exercisesOnly?()=>choose('import'):undefined}><ExchangeActionIcon kind="import"/></button>
  {!exercisesOnly&&<div id={id} ref={menu} className="mb-menu mb-import-menu" popover="auto" role="group" aria-label={label}
   onToggle={event=>{
    if(event.newState!=='open')return;
    const rect=trigger.current!.getBoundingClientRect();
    const popup=event.currentTarget;
    popup.style.left=Math.max(8,Math.min(rect.right-popup.offsetWidth,window.innerWidth-popup.offsetWidth-8))+'px';
    popup.style.top=(rect.bottom+popup.offsetHeight+12>window.innerHeight?Math.max(8,rect.top-popup.offsetHeight-6):rect.bottom+6)+'px';
   }}>
   <button type="button" onClick={()=>choose('import')}>{t('importAI.exercises')}</button>
   <button type="button" onClick={()=>choose('replace')}>{t('exchange.replaceLesson')}</button>
  </div>}
 </>;
}
