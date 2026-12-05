import {useSyncExternalStore} from 'react';
import {en,ru} from './i18n/translations';
import {sharedMessages,type SharedMessageId} from './i18n/shared-messages.generated';
export type Language='en'|'ru'|'pl';
export const normalizeLanguage=(value:unknown):Language=>value==='en'||value==='pl'?value:'ru';
let language:Language='en';
try{language=normalizeLanguage(localStorage.getItem('profiprofit-language')||localStorage.getItem('mec:language'));}catch{}
const listeners=new Set<()=>void>();
export const getLanguage=()=>language;
export function setLanguage(value:Language){
 if(value!=='en'&&value!=='ru'&&value!=='pl')return;
 try{localStorage.setItem('profiprofit-language',value);localStorage.setItem('mec:language',value);}catch{}
 document.documentElement.lang=value;
 if(value===language)return;language=value;
 listeners.forEach(listener=>listener());
 window.dispatchEvent(new CustomEvent('classroom:language',{detail:{language:value}}));
}
export function useLanguage(){return useSyncExternalStore(listener=>{listeners.add(listener);return()=>listeners.delete(listener);},getLanguage,()=> 'en' as Language);}
export function ui(value:unknown){
 if(value===null||value===undefined)return '';const raw=String(value),key=raw.trim();
 if(!key)return raw;
 const translated=language==='ru'?(ru[key]??key):(en[key]??key);
 return raw.slice(0,raw.length-raw.trimStart().length)+translated+raw.slice(raw.trimEnd().length);
}
// Stable shared keys coexist with the existing text-key adapter during migration.
export function t(id:SharedMessageId):string {return sharedMessages[language][id]??sharedMessages.en[id];}
export const dateLocale=()=>language==='ru'?'ru-RU':language==='pl'?'pl-PL':'en-GB';
export const interfaceDictionary=()=>language==='ru'?ru:en;

window.addEventListener('profiprofit:language', (event)=>{const value=(event as CustomEvent).detail?.language;if(value==='en'||value==='ru'||value==='pl')setLanguage(value);});
