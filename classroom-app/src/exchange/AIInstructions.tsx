import {useEffect,useId,useRef,useState} from 'react';
import {t} from '../i18n';

export function AIInstructions(){
 const root=useRef<HTMLDivElement>(null),button=useRef<HTMLButtonElement>(null);
 const [open,setOpen]=useState(false),[status,setStatus]=useState<'manual'|'copied'>();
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
  try{await navigator.clipboard.writeText(md);setStatus('copied');close();}
  catch{setStatus('manual');}
 }
 return <div ref={root} className="pp-ai-kit" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setOpen(false);}}
  onKeyDown={e=>{if(open&&e.key==='Escape'){e.preventDefault();e.stopPropagation();close();}}}>
  <button type="button" ref={button} aria-expanded={open} aria-controls={id} onClick={()=>{setStatus(undefined);setOpen(!open);}}>
   {t('importAI.button')} <span aria-hidden="true">▾</span>
  </button>
  <div className="pp-ai-actions" id={id} hidden={!open}>
   <a href={md} download="lesson-instructions.md" onClick={close}>{t('importAI.md')}</a>
   <a href={base+'profiprofit-ai-generation-kit.zip'} download="profiprofit-ai-generation-kit.zip" onClick={close}>{t('importAI.zip')}</a>
   <button type="button" onClick={copy}>{t('importAI.copy')}</button>
   {status==='manual'&&<input aria-label={t('importAI.manual')} autoFocus readOnly value={md} onFocus={e=>e.target.select()}/>}
  </div>
  <span role="status">{status==='copied'&&t('importAI.copied')}</span>
 </div>;
}
