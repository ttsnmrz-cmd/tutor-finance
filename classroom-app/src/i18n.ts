import {useSyncExternalStore} from 'react';
import {en,ru} from './i18n/translations';
import {sharedMessages,type SharedMessageId} from './i18n/shared-messages.generated';
export type Language='en'|'ru'|'pl';
const localPreviewPath='/tests/staging/polish-preview.html';
function isLocalPreview(){return import.meta.env.DEV&&['127.0.0.1','localhost','[::1]'].includes(location.hostname)&&location.pathname===localPreviewPath;}
// Deliberately separate from profile preference and legacy event synchronization.
export function setLocalPreviewLanguage(value:Language):boolean{
 if(!isLocalPreview()||!Object.hasOwn(sharedMessages,value))return false;
 document.documentElement.lang=value;
 if(value!==language){language=value;listeners.forEach(listener=>listener());}
 return true;
}
let language:Language='en';
try{language=(localStorage.getItem('profiprofit-language')||localStorage.getItem('mec:language'))==='en'?'en':'ru';}catch{}
const listeners=new Set<()=>void>();
export const getLanguage=()=>language;
export function setLanguage(value:Language){
 // The public account-language path remains RU/EN until release approval.
 if(value!=='en'&&value!=='ru')return;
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

window.addEventListener('profiprofit:language', (event)=>{const value=(event as CustomEvent).detail?.language;if(value==='en'||value==='ru')setLanguage(value);});
