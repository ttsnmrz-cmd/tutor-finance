import {useEffect,useRef,useState} from 'react';
import {dateLocale,t} from '../i18n';
import {appDialog} from '../ui/appDialog';
import {listTrash,moveToTrash,purgeTrash,restoreTrash,type TrashItem,type TrashKind} from './trash';

const channelName='pp-material-trash';
type Change={kind:TrashKind;id:string;restored:boolean;purged?:boolean};
function changed(event:Change){
 if(typeof BroadcastChannel!=='undefined'){
  const channel=new BroadcastChannel(channelName);
  channel.postMessage(event);
  channel.close();
 }else window.dispatchEvent(new CustomEvent(channelName,{detail:event}));
}

// Only invalidate mounted lists of the affected type. No titles or bodies cross tabs.
export function useTrashChange(kind:TrashKind,refresh:(id:string,restored:boolean,purged?:boolean)=>void){
 const current=useRef(refresh);
 current.current=refresh;
 useEffect(()=>{
  const handle=(change:Change)=>{if(change?.kind===kind)current.current(change.id,change.restored,change.purged);};
  const local=(event:Event)=>handle((event as CustomEvent).detail);
  window.addEventListener(channelName,local);
  const channel=typeof BroadcastChannel!=='undefined'?new BroadcastChannel(channelName):null;
  if(channel)channel.onmessage=event=>handle(event.data);
  return ()=>{window.removeEventListener(channelName,local);channel?.close();};
 },[kind]);
}

function failure(error:unknown){
 return (error as {code?:string})?.code==='PT409'?t('trash.conflict'):t('trash.failed');
}

export function useTrashMove(kind:TrashKind,refresh:()=>void){
 const [undo,setUndo]=useState<TrashItem|null>(null);
 useTrashChange(kind,(id,restored,purged)=>{
  if(restored||purged)setUndo(old=>old?.id===id?null:old);
  if(!purged)refresh();
 });
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 useEffect(()=>{
  if(!undo)return;
  const timer=window.setTimeout(()=>setUndo(null),9000);
  return ()=>window.clearTimeout(timer);
 },[undo]);
 async function run(id:string,item?:TrashItem){
  setBusy(true);setError('');setUndo(null);
  try{
   if(item)await restoreTrash(item);
   else setUndo(await moveToTrash(kind,id));
   changed({kind,id,restored:!!item});
  }catch(e){setError(failure(e));refresh();}
  finally{setBusy(false);}
 }
 const notice=error?<p role="alert">{error}</p>:undo?<div className="ml-link-notice ml-trash-notice" role="status">
  {t('trash.moved')} <button type="button" disabled={busy} onClick={()=>void run(undo.id,undo)}>{t('trash.undo')}</button>
 </div>:null;
 return {busy,notice,move:(id:string)=>void run(id)};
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

function remaining(item:TrashItem){
 const minutes=Math.ceil((Date.parse(item.expires_at)-Date.now())/60000);
 if(minutes<=0)return t('trash.expired');
 const formatter=new Intl.NumberFormat(dateLocale(),{style:'unit',unit:minutes>=60?'hour':'minute',unitDisplay:'short'});
 return t('trash.left')+' '+formatter.format(minutes>=60?Math.floor(minutes/60):minutes);
}

export function TrashButton(){
 const ref=useRef<HTMLDialogElement>(null);
 const [items,setItems]=useState<TrashItem[]|null>(null);
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const [error,setError]=useState('');
 async function load(){
  setError('');setBusy(true);
  try{setItems(await listTrash());}
  catch{setItems(null);setError(t('trash.loadFailed'));}
  finally{setBusy(false);}
 }
 async function act(item:TrashItem,purge:boolean){
  if(purge&&await appDialog(t('trash.purge'),itemTitle(item)+' — '+t('trash.confirm'),[
   {value:'cancel',label:t('common.cancel')},{value:'purge',label:t('trash.purge')}
  ])!=='purge')return;
  setBusy(true);setError('');setMessage('');
  try{
   if(purge)await purgeTrash(item);else await restoreTrash(item);
   setItems(old=>old?.filter(row=>row.kind!==item.kind||row.id!==item.id)??null);
   setMessage(purge?t('trash.purged'):t('trash.restored'));
   changed({kind:item.kind,id:item.id,restored:!purge,purged:purge});
  }catch(e){
   setMessage(failure(e));
   if((e as {code?:string})?.code==='PT409')changed({kind:item.kind,id:item.id,restored:true});
   await load();
  }
  finally{setBusy(false);}
 }
 return <>
  <button type="button" className="ml-trash-icon" aria-label={t('trash.title')} title={t('trash.title')} aria-haspopup="dialog" disabled={busy}
   onClick={()=>{setItems(null);setMessage('');ref.current?.showModal();void load();}}>
   <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 6h18M9 6V3h6v3M5 6l1 14a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1l1-14M10 10v7m4-7v7"/>
   </svg>
  </button>
  <dialog ref={ref} className="mb-dialog mb-preview-dialog ml-trash" aria-labelledby="ml-trash-title" aria-busy={busy}
   onKeyDown={event=>event.stopPropagation()}>
   <div className="mb-dialog-heading"><h2 id="ml-trash-title">{t('trash.title')}</h2>
    <button type="button" aria-label={t('calendar.close')} onClick={()=>ref.current?.close()}>×</button></div>
   <p>{t('trash.info')}</p>
   {message&&<p role="status">{message}</p>}
   {error&&<p role="alert">{error} <button type="button" onClick={()=>void load()}>{t('diagnostic.tryAgain')}</button></p>}
   {busy&&!items&&<div role="status" aria-label={t('common.loading')} className="ml-loading-skeleton"><div className="ml-skeleton-row" aria-hidden="true"><i/><span/><b/></div></div>}
   {items?.length===0&&<p>{t('trash.empty')}</p>}
   {items?.map(item=><article className="ml-trash-row" key={item.kind+item.id}>
    <div><strong>{itemTitle(item)}</strong><small>{typeLabel(item.kind)} · <time dateTime={item.deleted_at}>{new Date(item.deleted_at).toLocaleString(dateLocale(),{dateStyle:'medium',timeStyle:'short'})}</time> · {remaining(item)}</small></div>
    <div className="ml-trash-controls">
     <button type="button" disabled={busy||Date.parse(item.expires_at)<=Date.now()} onClick={()=>void act(item,false)}>{t('trash.restore')}</button>
     <button type="button" className="ml-trash-danger" disabled={busy} onClick={()=>void act(item,true)}>{t('trash.purge')}</button>
    </div>
   </article>)}
  </dialog>
 </>;
}
