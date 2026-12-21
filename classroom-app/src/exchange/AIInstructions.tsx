import {instructionText,readRules} from "./teacherRules";
import {createContext,useContext,useEffect,useId,useRef,useState} from 'react';
import {t} from '../i18n';

export const InstructionTeacher=createContext('');

export function AIInstructions(){
 const user=useContext(InstructionTeacher);
 return <Instructions key={user} user={user}/>;
}

function Instructions({user}:{user:string}){
 const root=useRef<HTMLDivElement>(null),button=useRef<HTMLButtonElement>(null);
 const [open,setOpen]=useState(false),[status,setStatus]=useState<'manual'|'copied'|'textCopied'|'failed'|'loading'|'storageError'>();
 const [manualText,setManualText]=useState('');
 const id=useId();
 const base=location.hostname==='ttsnmrz-cmd.github.io'&&location.pathname.startsWith('/profiprofit-staging/')
  ?'/profiprofit-staging/pp416/ai/':'/ai/';
 const md=new URL(base+'lesson-instructions.md',location.origin).href;
 useEffect(()=>{
  if(!open)return;
  const outside=(e:PointerEvent)=>{if(!root.current?.contains(e.target as Node))setOpen(false);};
  document.addEventListener('pointerdown',outside);
  return ()=>document.removeEventListener('pointerdown',outside);
 },[open]);
 function close(){setOpen(false);button.current?.focus();}
 async function copy(){
  setManualText('');
  try{await navigator.clipboard.writeText(md);setStatus('copied');close();}
  catch{setStatus('manual');}
 }
 async function exportText(download:boolean){
  if(status==='loading')return;
  setStatus('loading');
  setManualText('');
  const personal=readRules(user);
  if(personal===null){setStatus('storageError');return;}
  const text=fetch(md,{cache:'no-cache'}).then(async response=>{
   if(!response.ok)throw Error();
   const value=await response.text();
   if(!value.startsWith('# ProfiProfit')||!value.includes('profiprofit-exchange'))throw Error();
   if(!root.current)throw Error();
   return instructionText(value,personal);
  });
  try{
   if(download){
    const value=await text;
    const link=document.createElement('a');
    link.href=URL.createObjectURL(new Blob([value],{type:'text/markdown;charset=utf-8'}));
    link.download='lesson-instructions.md';
    try{link.click();}finally{setTimeout(()=>URL.revokeObjectURL(link.href),1000);}
    setStatus(undefined);close();return;
   }
   // Safari requires clipboard.write during the original click.
   if(typeof ClipboardItem!=='undefined'&&navigator.clipboard?.write){
    await navigator.clipboard.write([new ClipboardItem({'text/plain':text.then(value=>new Blob([value],{type:'text/plain'}))})]);
   }else await navigator.clipboard.writeText(await text);
   setStatus('textCopied');
   close();
  }catch{
   if(download){setStatus('failed');return;}
   try{setManualText(await text);setStatus(undefined);}
   catch{setStatus('failed');}
  }
 }
 return <div ref={root} className="pp-ai-kit" onBlur={e=>{if(e.relatedTarget&&!e.currentTarget.contains(e.relatedTarget))setOpen(false);}}
  onKeyDown={e=>{if(open&&e.key==='Escape'){e.preventDefault();e.stopPropagation();close();}}}>
  <button type="button" ref={button} aria-expanded={open} aria-controls={id} onClick={()=>{setStatus(undefined);setManualText('');setOpen(!open);}}>
   {t('importAI.button')} <span aria-hidden="true">▾</span>
  </button>
  <div className="pp-ai-actions" id={id} hidden={!open}>
   <button type="button" disabled={status==='loading'} onClick={()=>void exportText(true)}>{t('importAI.md')}</button>
   <button type="button" onClick={()=>void exportText(false)} disabled={status==='loading'}>{status==='loading'?t('importAI.loading'):t('importAI.text')}</button>
   <button type="button" disabled={status==='loading'} onClick={copy}>{t('importAI.copy')}</button>
   {manualText&&<label>{t('importAI.manualText')}<textarea readOnly autoFocus rows={3} value={manualText} onFocus={e=>e.target.select()}/></label>}
   {status==='manual'&&<input aria-label={t('importAI.manual')} autoFocus readOnly value={md} onFocus={e=>e.target.select()}/>}
  </div>
  <span role="status">{status==='storageError'&&t('importAI.storageError')}{status==='copied'&&t('importAI.copied')}{status==='textCopied'&&t('importAI.textCopied')}{status==='failed'&&t('importAI.failed')}</span>
 </div>;
}
