import {createContext,useContext,useState,type Dispatch,type SetStateAction} from 'react';
import {unitWasChecked} from './checkFeedback';
import type {AnswerIntent} from './sharedAnswerQueue';
import type {createCheckSoundController} from './checkSoundPolicy';
import type {VocabularySource} from './vocabularyCapture';
export type LiveAnswerContextValue={vocabularySource?:VocabularySource;homeworkAssignmentId?:string;student:boolean;shuffleSeed?:string;enabled:boolean;review?:boolean;readOnly?:boolean;values:Record<string,unknown>;send:(key:string,value:unknown)=>void;reset?:(blockId:string)=>void;submitIntent?:(intent:AnswerIntent,deferText?:boolean)=>void;checkBlock?:(block:string,expectedSignature?:string)=>Promise<boolean>|void;confirmLocalCheck?:(block:string,signature:string,setChecked:()=>void)=>Promise<boolean>;checkSound?:ReturnType<typeof createCheckSoundController>;checkedBlocks?:ReadonlySet<string>};
export const LiveAnswerBlock=createContext('');
export const LiveAnswerContext=createContext<LiveAnswerContextValue|null>(null);
export function useLiveAnswer<T>(key:string,initial:T|(()=>T)):[T,Dispatch<SetStateAction<T>>]{
 const context=useContext(LiveAnswerContext);
 const [local,setLocal]=useState(initial);
 const remote=context?.values[key];
 const transient=context?.enabled&&!!context.submitIntent&&key.endsWith(':selected');
 const gradeKey=context?.enabled&&!!context.submitIntent&&(key.endsWith(':checked')||key.endsWith(':imageGapChecked'));
 const block=key.slice(0,key.lastIndexOf(':'));
 const value=gradeKey?(context?.checkedBlocks?.has(block)??false) as T:!transient&&context?.enabled&&remote!==undefined?remote as T:local;
 const update:Dispatch<SetStateAction<T>>=next=>{
   if(!context?.enabled||transient){setLocal(next);return;}
   if(context.submitIntent&&context.readOnly)return;
   const resolved=typeof next==='function'?(next as (old:T)=>T)(value):next;
   if(gradeKey){if(resolved===true)context.checkBlock?.(block);return;}
   if(context.submitIntent&&key.endsWith(':match-order'))return;
   context.send(key,resolved);
 };
 return [value,update];
}

/** Per-unit feedback survives edits to other units; full Check flag controls the score. */
export function useCheckedUnit(block:string,field:string,checked:boolean){
 const context=useContext(LiveAnswerContext);
 return (unit:string|number)=>unitWasChecked(context?.values||{},block,field,unit,checked);
}

type IntentWithoutBlock<T=AnswerIntent>=T extends AnswerIntent?Omit<T,'block'>:never;
/** Explicit event intent in shared lessons; untouched fallback for preview/homework/legacy. */
export function useAnswerIntent(block:string){
 const context=useContext(LiveAnswerContext);
 return (intent:IntentWithoutBlock,fallback:()=>void,deferText=false)=>{
  if(context?.readOnly)return;
  if(context?.enabled&&context.submitIntent){
   // Do not enqueue an unchanged choice; text coalescing still records
   // a real edit that returns to the confirmed value before flush.
   if(intent.kind==='set'){
    const current=context.values[block+':'+intent.field];
    if(current&&typeof current==='object'&&!Array.isArray(current)&&Object.hasOwn(current,intent.item)&&JSON.stringify((current as Record<string,unknown>)[intent.item])===JSON.stringify(intent.value))return;
   }
   const instructionScope=block.endsWith(':instructions');
   context.submitIntent(instructionScope&&intent.kind==='scalar'?{...intent,block:block.slice(0,-':instructions'.length),field:'instructions:'+intent.field}:{...intent,block} as AnswerIntent,deferText);
  }else if(intent.kind==='reset'&&context?.enabled&&context.reset)context.reset(block);
  else fallback();
 };
}

// Deterministic Fisher–Yates; both roles use the same session and exercise seed.
export function seededShuffle<T>(items:readonly T[],seed:string):T[]{let state=2166136261;for(let i=0;i<seed.length;i++)state=Math.imul(state^seed.charCodeAt(i),16777619);const out=[...items];for(let i=out.length-1;i>0;i--){state=(Math.imul(state,1664525)+1013904223)>>>0;const j=state%(i+1);[out[i],out[j]]=[out[j],out[i]];}return out;}
export function useShuffleSeed(blockId:string){const context=useContext(LiveAnswerContext);return (context?.shuffleSeed||'preview')+':'+blockId;}
