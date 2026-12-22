import {createContext,useContext,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {dateLocale,t} from '../i18n';
import {appDialog} from '../ui/appDialog';
import {positionActionsMenu} from './positionActionsMenu';
import {lastTrashExpiry,listTrash,moveToTrash,purgeTrash,restoreTrash,type TrashItem,type TrashKind} from './trash';

const channelName='pp-material-trash';
type Change={kind:TrashKind;id:string;restored:boolean;purged?:boolean;expiresAt?:string};
function changed(event:Change){
 if(typeof BroadcastChannel!=='undefined'){
  const channel=new BroadcastChannel(channelName);
  channel.postMessage(event);
  channel.close();
 }else window.dispatchEvent(new CustomEvent(channelName,{detail:event}));
}

// Only invalidate mounted lists of the affected type. No titles or bodies cross tabs.
export function useTrashChange(kind:TrashKind,refresh:(id:string,restored:boolean,purged?:boolean)=>void){
 useTrashEvents(change=>{
  if(change.kind===kind)refresh(change.id,change.restored,change.purged);
 });
}

function useTrashEvents(refresh:(change:Change)=>void){
 const current=useRef(refresh);
 current.current=refresh;
 useEffect(()=>{
  const handle=(change:Change)=>{if(change?.kind)current.current(change);};
  const local=(event:Event)=>handle((event as CustomEvent).detail);
  window.addEventListener(channelName,local);
  const channel=typeof BroadcastChannel!=='undefined'?new BroadcastChannel(channelName):null;
  if(channel)channel.onmessage=event=>handle(event.data);
  return ()=>{window.removeEventListener(channelName,local);channel?.close();};
 },[]);
}

function failure(error:unknown){
 return (error as {code?:string})?.code==='PT409'?t('trash.conflict'):t('trash.failed');
}

type Feedback = {item:TrashItem;undo:()=>void} | {restored:true} | null;

function TrashPopup({feedback,dismiss}:{feedback:NonNullable<Feedback>;dismiss:()=>void}){
 const ref=useRef<HTMLDialogElement>(null);
 const moved='item' in feedback;
 const label=t(moved?'trash.moved':'trash.restored');
 useLayoutEffect(()=>{
  const popup=ref.current!;
  const workspace=popup.closest('.ml-workspace');
  const list=workspace?.querySelector(':scope > .ml-list-panel');
  const place=()=>{
   const area=(list??workspace)?.getBoundingClientRect();
   const center=area?area.left+area.width/2:innerWidth/2;
   const top=list&&area?area.top:innerHeight/2-popup.offsetHeight/2;
   popup.style.left=Math.max(12,Math.min(center-popup.offsetWidth/2,innerWidth-popup.offsetWidth-12))+'px';
   popup.style.top=Math.max(12,Math.min(top,innerHeight-popup.offsetHeight-12))+'px';
  };
  popup.showModal();
  place();
  window.addEventListener('resize',place);
  return ()=>{
   window.removeEventListener('resize',place);
   popup.close();
  };
 },[]);
 return <dialog ref={ref} className="ml-trash-popup" aria-label={label}
  onCancel={event=>{event.preventDefault();dismiss();}}
  onClick={event=>{if(event.target===event.currentTarget)dismiss();}}>
  <div className="ml-trash-notice">
   <span>{label}</span>
   {moved&&<button type="button" onClick={feedback.undo}>{t('trash.undo')}</button>}
  </div>
 </dialog>;
}

// Never stack a success dialog on top of the open trash list.
function useTrashFeedback(){
 const [feedback,setFeedback]=useState<Feedback>(null);
 const [dialogOpen,setDialogOpen]=useState(false);
 const waitingForClose=dialogOpen&&feedback&&'restored' in feedback;
 useEffect(()=>{
  if(!feedback||waitingForClose)return;
  const timer=window.setTimeout(()=>setFeedback(null),'item' in feedback?9000:3000);
  return ()=>window.clearTimeout(timer);
 },[feedback,waitingForClose]);
 const notice=feedback&&!dialogOpen&&<TrashPopup feedback={feedback} dismiss={()=>setFeedback(null)}/>;
 return {notice,setFeedback,setDialogOpen};
}
export const TrashFeedback=createContext<ReturnType<typeof useTrashFeedback>|null>(null);

export function useTrashMove(kind:TrashKind,refresh:()=>void){
 const library=useContext(TrashFeedback);
 const local=useTrashFeedback();
 const {setFeedback}=library??local;
 useTrashChange(kind,(id,restored,purged)=>{
  if(restored||purged)setFeedback(old=>old&&'item' in old&&old.item.kind===kind&&old.item.id===id?null:old);
  if(!purged)refresh();
 });
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 async function run(id:string,item?:TrashItem){
  setBusy(true);setError('');setFeedback(null);
  try{
   if(item){
    await restoreTrash(item);
    setFeedback({restored:true});
    changed({kind,id,restored:true});
   }else{
    const moved=await moveToTrash(kind,id);
    setFeedback({item:moved,undo:()=>void run(id,moved)});
    changed({kind,id,restored:false,expiresAt:moved.expires_at});
   }
  }catch(e){setError(failure(e));refresh();}
  finally{setBusy(false);}
 }
 const notice=error?<p role="alert">{error}</p>:local.notice;
 return {busy,notice,feedback:local,move:(id:string)=>void run(id)};
}

function typeLabel(kind:TrashKind){
 return {lesson:t('trash.lesson'),vocabulary:t('trash.vocabulary'),diagnostic:t('trash.diagnostic'),filler:t('trash.filler')}[kind];
}

function itemTitle(item:TrashItem){
 if(item.kind!=='filler')return item.title;
 const [game,...details]=item.title.split(' · ');
 const label=game==='dice'?t('games.diceChallenge'):game==='question'?t('games.randomQuestion'):game==='would'?t('games.wouldRather'):game;
 return [label,...details].join(' · ');
}

function deadline(item:TrashItem){
 const date=new Date(item.expires_at);
 if(date.getTime()<=Date.now())return t('trash.expired');
 const day=date.toLocaleDateString(dateLocale(),{day:'numeric',month:'short'});
 const time=date.toLocaleTimeString(dateLocale(),{hour:'2-digit',minute:'2-digit'});
 return [t('trash.autoDelete'),day,t('trash.at'),time].join(' ');
}

function TrashActions({busy,item,onPurge}:{busy:boolean;item:TrashItem;onPurge:()=>void}){
 const [open,setOpen]=useState(false);
 const menu=useRef<HTMLDivElement>(null);
 const trigger=useRef<HTMLButtonElement>(null);
 useLayoutEffect(()=>{
  if(!open||!menu.current)return;
  const close=()=>setOpen(false);
  const outside=(e:Event)=>{if(!trigger.current?.parentElement?.contains(e.target as Node))close();};
  const dispose=positionActionsMenu(menu.current,close);
  document.addEventListener('pointerdown',outside,true);
  document.addEventListener('focusin',outside,true);
  return ()=>{
   dispose?.();
   document.removeEventListener('pointerdown',outside,true);
   document.removeEventListener('focusin',outside,true);
  };
 },[open]);
 return <div className="ml-menu-wrap" onKeyDown={event=>{
  if(open&&event.key==='Escape'){event.preventDefault();setOpen(false);trigger.current?.focus();}
 }}>
  <button type="button" className="ml-dots ml-trash-more" ref={trigger} disabled={busy}
   aria-label={t('trash.more')+' · '+itemTitle(item)} aria-expanded={open} onClick={()=>setOpen(!open)}>•••</button>
  {open&&<div ref={menu} className="ml-menu">
   <button type="button" className="ml-trash-danger" onClick={()=>{setOpen(false);trigger.current?.focus();onPurge();}}>{t('trash.purge')}</button>
  </div>}
 </div>;
}

export function TrashButton({feedback}:{feedback:ReturnType<typeof useTrashFeedback>}){
 const ref=useRef<HTMLDialogElement>(null);
 const [items,setItems]=useState<TrashItem[]|null>(null);
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const [error,setError]=useState('');
 const [showToast,setShowToast]=useState(false);
 const [expiry,setExpiry]=useState(0);
 const request=useRef(0);

 async function refreshExpiry(){
  const id=++request.current;
  try{
   const next=await lastTrashExpiry();
   if(request.current===id)setExpiry(next);
  }catch{
   // Keep the last known state on a transient metadata failure.
  }
 }
 useEffect(()=>{void refreshExpiry();return ()=>{request.current++;};},[]);
 useTrashEvents(change=>{
  if(change.expiresAt){
   request.current++;
   setExpiry(Date.parse(change.expiresAt));
  }else void refreshExpiry();
 });
 useEffect(()=>{
  if(!expiry)return;
  const timer=window.setTimeout(()=>setExpiry(0),Math.max(0,expiry-Date.now()));
  return ()=>window.clearTimeout(timer);
 },[expiry]);
 useEffect(()=>{
  if(!message)return;
  const timer=window.setTimeout(()=>setMessage(''),3000);
  return ()=>window.clearTimeout(timer);
 },[message]);

 async function load(){
  setError('');setBusy(true);
  try{
   const rows=await listTrash();
   setItems(rows);
   if(!rows.length)setExpiry(0);
  }catch{setItems(null);setError(t('trash.loadFailed'));}
  finally{setBusy(false);}
 }
 async function act(item:TrashItem,purge:boolean){
  if(purge&&await appDialog(t('trash.purge'),itemTitle(item)+' — '+t('trash.confirm'),[
   {value:'cancel',label:t('common.cancel')},{value:'purge',label:t('trash.purge')}
  ])!=='purge')return;
  setBusy(true);setError('');setMessage('');
  try{
   if(purge)await purgeTrash(item);else await restoreTrash(item);
   const remaining=(items??[]).filter(row=>row.kind!==item.kind||row.id!==item.id);
   setItems(remaining);
   if(!remaining.length){
    setExpiry(0);
    if(!purge)ref.current?.close();
   }
   if(purge){
    setShowToast(!ref.current?.open);
    setMessage(t('trash.purged'));
   }else feedback.setFeedback({restored:true});
   changed({kind:item.kind,id:item.id,restored:!purge,purged:purge});
  }catch(e){
   setShowToast(!ref.current?.open);
   setMessage(failure(e));
   if((e as {code?:string})?.code==='PT409')changed({kind:item.kind,id:item.id,restored:true});
   await load();
  }
  finally{setBusy(false);}
 }
 return <>
  {expiry>0&&<div className="ml-library-actions ml-trash-footer">
   <button type="button" className="ml-trash-icon" aria-label={t('trash.title')} title={t('trash.title')} aria-haspopup="dialog" disabled={busy}
    onClick={()=>{setItems(null);setMessage('');ref.current?.showModal();feedback.setDialogOpen(true);void load();}}>
    <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
     <path d="M3 6h18M9 6V3h6v3M5 6l1 14a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1l1-14M10 10v7m4-7v7"/>
    </svg>
   </button>
  </div>}
  {message&&showToast&&<div role="status" className="ml-link-notice ml-trash-result">{message}</div>}
  <dialog ref={ref} onClose={()=>feedback.setDialogOpen(false)} className="mb-dialog ml-trash" aria-labelledby="ml-trash-title" aria-busy={busy}
   onKeyDown={event=>event.stopPropagation()}>
   <div className="mb-dialog-heading"><h2 id="ml-trash-title">{t('trash.title')}</h2>
    <button type="button" aria-label={t('calendar.close')} onClick={()=>ref.current?.close()}>×</button></div>
   {!!items?.length&&<p className="ml-trash-info">{t('trash.info')}</p>}
   {message&&!showToast&&<p role="status">{message}</p>}
   {error&&<p role="alert">{error} <button type="button" onClick={()=>void load()}>{t('diagnostic.tryAgain')}</button></p>}
   {busy&&!items&&<div role="status" aria-label={t('common.loading')} className="ml-loading-skeleton"><div className="ml-skeleton-row" aria-hidden="true"><i/><span/><b/></div></div>}
   {items?.length===0&&<p>{t('trash.empty')}</p>}
   {items?.map(item=><article className="ml-trash-row" key={item.kind+item.id}>
    <div title={typeLabel(item.kind)+' · '+new Date(item.deleted_at).toLocaleString(dateLocale(),{dateStyle:'medium',timeStyle:'short'})}>
     <strong>{itemTitle(item)}</strong>
     <time dateTime={item.expires_at}>{deadline(item)}</time>
    </div>
    <div className="ml-trash-controls">
     <button type="button" disabled={busy||Date.parse(item.expires_at)<=Date.now()} onClick={()=>void act(item,false)}>{t('trash.restore')}</button>
     <TrashActions busy={busy} item={item} onPurge={()=>void act(item,true)}/>
    </div>
   </article>)}
  </dialog>
 </>;
}
