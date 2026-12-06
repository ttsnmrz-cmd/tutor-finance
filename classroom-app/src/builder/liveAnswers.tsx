import {createContext,useContext,useState,type Dispatch,type SetStateAction} from 'react';
import type {VocabularySource} from './vocabularyCapture';
export type LiveAnswerContextValue={vocabularySource?:VocabularySource;homeworkAssignmentId?:string;student:boolean;shuffleSeed?:string;enabled:boolean;review?:boolean;readOnly?:boolean;values:Record<string,unknown>;send:(key:string,value:unknown)=>void;reset?:(blockId:string)=>void};
export const LiveAnswerBlock=createContext('');
export const LiveAnswerContext=createContext<LiveAnswerContextValue|null>(null);
export function useLiveAnswer<T>(key:string,initial:T|(()=>T)):[T,Dispatch<SetStateAction<T>>]{
 const context=useContext(LiveAnswerContext);
 const [local,setLocal]=useState(initial);
 const remote=context?.values[key];
 const value=context?.enabled&&remote!==undefined?remote as T:local;
 const update:Dispatch<SetStateAction<T>>=next=>{
   if(!context?.enabled){setLocal(next);return;}
   const resolved=typeof next==='function'?(next as (old:T)=>T)(value):next;
   context.send(key,resolved);
 };
 return [value,update];
}

// Deterministic Fisher–Yates; both roles use the same session and exercise seed.
export function seededShuffle<T>(items:readonly T[],seed:string):T[]{let state=2166136261;for(let i=0;i<seed.length;i++)state=Math.imul(state^seed.charCodeAt(i),16777619);const out=[...items];for(let i=out.length-1;i>0;i--){state=(Math.imul(state,1664525)+1013904223)>>>0;const j=state%(i+1);[out[i],out[j]]=[out[j],out[i]];}return out;}
export function useShuffleSeed(blockId:string){const context=useContext(LiveAnswerContext);return (context?.shuffleSeed||'preview')+':'+blockId;}
