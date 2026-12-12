import {retainCheckFeedback} from './checkFeedback';
import type {ProgressState} from './snapshotProgress';
import type {AnswerIntent,QueuedAnswer} from './sharedAnswerQueue';

// Rendering only. The server reducer remains authoritative. Never use this
// result as a full-state write, nor as the source for Check.
export function optimisticAnswerState(confirmed:ProgressState,pending:readonly QueuedAnswer[],writer:string):ProgressState{
 const state=structuredClone(confirmed);
 for(const op of pending){
  // Recovered drafts are not presented as the current shared answers.
  if(op.writer!==writer)continue;
  const i:AnswerIntent=op.intent,b=i.block,a=state.answers;
  if(i.kind==='navigate'){state.position=b;continue;}
  if(i.kind==='pass'){if(!state.passed.includes(b))state.passed.push(b);continue;}
  const before={...a};
  delete a[b+':checked'];delete a[b+':imageGapChecked'];
  if(i.kind==='reset'){
   for(const k of Object.keys(a))if(k.startsWith(b+':'))delete a[k];
   a[b+':reset-epoch']=op.id;continue;
  }
  const key=b+':'+i.field;
  if(i.kind==='scalar'){a[key]=i.value;state.answers=retainCheckFeedback(before,a,b,i.field);delete state.answers[b+':checked'];delete state.answers[b+':imageGapChecked'];continue;}
  if(i.kind==='move'){
   const source=a[key]??i.initial;
   if(!Array.isArray(source)||!source.includes(i.item)||i.before!==null&&!source.includes(i.before)||i.before===i.item)continue;
   const seq=source.filter(x=>x!==i.item),index=i.before===null?seq.length:seq.indexOf(i.before);
   seq.splice(index,0,i.item);a[key]=seq;state.answers=retainCheckFeedback(before,a,b,i.field);delete state.answers[b+':checked'];delete state.answers[b+':imageGapChecked'];continue;
  }
  const old=a[key];
  const map:Record<string,unknown>=old&&typeof old==='object'&&!Array.isArray(old)?{...old as Record<string,unknown>}:{};
  if(i.kind==='tile'){
   const current=map[i.item],slots=Array.isArray(current)?[...current]:Array<string|null>(i.size).fill(null);
   if(slots.length!==i.size||i.slot!==null&&(i.slot<0||i.slot>=slots.length))continue;
   const from=slots.indexOf(i.tile);
   if(i.slot===null){if(from>=0)slots[from]=null;}
   else{const other=slots[i.slot];if(from>=0)slots[from]=other;slots[i.slot]=i.tile;}
   map[i.item]=slots;
  }else if(i.kind==='remove')delete map[i.item];
  else if(i.kind==='place'){
   const destination=(v:unknown)=>i.exclusive==='zone'?(v&&typeof v==='object'?(v as {zone?:unknown}).zone:undefined):v;
   const d=destination(i.value);
   if(d!==null&&d!==undefined)for(const k of Object.keys(map))if(k!==i.item&&destination(map[k])===d)delete map[k];
   map[i.item]=i.value;
  }else map[i.item]=i.value;
  a[key]=map;
  state.answers=retainCheckFeedback(before,a,b,i.field,i.kind==='set'?i.item:undefined);delete state.answers[b+':checked'];delete state.answers[b+':imageGapChecked'];
  if((i.kind==='place'||i.kind==='remove')&&i.exclusive==='value'&&i.field==='answers'){
   const order=a[b+':match-order'];
   const next=(Array.isArray(order)?order:[]).filter(x=>Object.hasOwn(map,String(x))&&String(x)!==i.item);
   if(i.kind==='place')next.push(Number(i.item));state.answers[b+':match-order']=next;
  }
 }
 return state;
}
