import {useEffect,useRef} from 'react';
import {t} from '../i18n';

export function SubmitConfirmation<U extends {number:string}>({exercises,valueFor,busy=false,failed=false,onCancel,onConfirm}:{
 exercises:{number:string;units:U[]}[];valueFor:(unit:U)=>string;busy?:boolean;failed?:boolean;
 onCancel:()=>void;onConfirm:()=>void;
}){
 const confirmation=useRef<HTMLDialogElement>(null);
 const omissions=exercises.map(group=>({number:group.number,units:group.units.filter(unit=>!valueFor(unit).trim())})).filter(group=>group.units.length);
 const missing=omissions.reduce((count,group)=>count+group.units.length,0);
 useEffect(()=>{
  const dialog=confirmation.current;
  if(!dialog)return;
  dialog.showModal();
  return ()=>dialog.close();
 },[]);
 return <dialog ref={confirmation} className="pp-tests-confirm" aria-labelledby="pp-tests-confirm-title" aria-describedby="pp-tests-confirm-text"
   onKeyDown={event=>{
    if(event.key!=='Escape')return;
    event.preventDefault();
    event.stopPropagation();
    onCancel();
   }}
   onCancel={event=>{event.preventDefault();event.stopPropagation();onCancel();}}>
   <h3 id="pp-tests-confirm-title">{t('diagnostic.studentSubmitTitle')}</h3>
   <p id="pp-tests-confirm-text">{t('diagnostic.studentConfirm')}</p>
   {missing>0&&<div className="pp-tests-omissions" role="status">
    <strong>{t('diagnostic.studentUnanswered')}: {missing}</strong>
    <ul>{omissions.map(group=><li key={group.number}>{t('diagnostic.exercise')} {group.number}: {group.units.map(unit=>unit.number).join(', ')}</li>)}</ul>
   </div>}
   {failed&&<p role="alert">{t('diagnostic.studentFailed')}</p>}
   <div className="pp-tests-row">
    <button type="button" className="pp-student-return" data-tests-cancel-confirm disabled={busy} onClick={onCancel}>{t('diagnostic.studentReturnToTest')}</button>
    <button type="button" className="pp-student-join" disabled={busy} onClick={onConfirm}>{t('diagnostic.confirmSubmit')}</button>
   </div>
  </dialog>;
}
