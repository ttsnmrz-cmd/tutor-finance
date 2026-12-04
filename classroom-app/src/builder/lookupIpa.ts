export function formatIpa(value:string):string {const ipa=value.trim().replace(/^[\s/\[\]]+|[\s/\[\]]+$/g,'');return ipa?'['+ipa.replace(/\./g,'')+']':'';}
type Entry={phonetic?:string;phonetics?:Array<{text?:string;audio?:string}>};
const britishLabel=/(?:\bUK\b|\bRP\b|received pronunciation|(?:standard southern )?british(?: english)?|\bEngland\b)/i;
const britishAudio=/(?:[-_](?:uk|gb)(?:[-_.]|\b)|en-gb|\/uk\/)/i;
const clean=(value:string)=>formatIpa(value.replace(/ɹ/g,'r').replace(/ɛ/g,'e').replace(/\(d\)/g,'d').replace(/\(t\)/g,'t').replace(/[͜͡]/g,''));
function valid(raw:unknown):raw is string{return typeof raw==='string'&&raw.length>2&&raw.length<160&&/^\/[^/\n<>|{}]+\/$|^\[[^\]\n<>|{}]+\]$/u.test(raw.trim());}
export function dictionaryIpa(entries:Entry[],britishOnly=false){
 if(!Array.isArray(entries))return '';
 const phonetics=entries.flatMap(entry=>entry.phonetics||[]);
 const british=phonetics.find(p=>valid(p.text)&&britishAudio.test(p.audio||''));
 const general=phonetics.find(p=>valid(p.text))?.text||entries.find(entry=>valid(entry.phonetic))?.phonetic;
 const raw=british?.text||(!britishOnly?general:undefined);
 return raw?clean(raw):'';
}
// Wiktionary provides English pronunciations separately from other languages.
// Prefer explicitly British/RP variants; unqualified IPA in an English
// pronunciation section is a general English reading, not an asserted UK label.
export function wiktionaryIpa(wikitext:string){
 const english=wikitext.split(/^==\s*English\s*==[ \t]*$/m)[1]?.split(/^==[^=].*?==[ \t]*$/m)[0]||'';
 let general='';
 let inPronunciation=false;
 for(const line of english.split('\n')){
  if(/^={3,6}/.test(line)){inPronunciation=/^={3,6}\s*Pronunciation\s*={3,6}\s*$/.test(line);continue;}
  if(inPronunciation){
   for(const match of line.matchAll(/\{\{IPA\|en\|([^{}\n]+)\}\}/gi)){
    const parts=match[1].split('|'),accent=parts.filter(p=>/^(?:a\d*|q\d*|qq\d*)=/i.test(p)).join(' ');
    const prefix=line.slice(0,match.index);
    const previousLabel=prefix.match(/\{\{(?:a|accent|q|qualifier)\|([^{}]+)\}\}\s*$/i)?.[1]||'';
    for(const part of parts){
     const inline=part.match(/<a:([^>]+)>/i)?.[1]||'';
     const raw=part.replace(/<(?:a|q|qq):[^>]+>/gi,'').trim();
     if(!valid(raw)||/^\/-/.test(raw))continue;
     const labels=[accent,previousLabel,inline].filter(Boolean).join(' ');
     if(britishLabel.test(labels))return clean(raw);
     if(!labels&&!general)general=clean(raw);
    }
   }
  }
 }
 return general;
}
async function requestJson(url:string,signal:AbortSignal|undefined,ms:number){
 const controller=new AbortController();
 const stop=()=>controller.abort();
 if(signal?.aborted)stop();else signal?.addEventListener('abort',stop,{once:true});
 const timer=setTimeout(stop,ms);
 try{const response=await fetch(url,{signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer'});return response.ok?await response.json():null;}
 catch{return null;}finally{clearTimeout(timer);signal?.removeEventListener('abort',stop);}
}
export async function lookupIpa(word:string,britishOnly=false,signal?:AbortSignal):Promise<string>{
 const normalized=word.trim().toLowerCase();
 if(!/^[a-z][a-z'’-]{0,79}$/i.test(normalized))return '';
 const entries=await requestJson('https://api.dictionaryapi.dev/api/v2/entries/en/'+encodeURIComponent(normalized),signal,2200);
 const primary=dictionaryIpa(entries,britishOnly);
 if(primary||signal?.aborted)return primary;
 if(!britishOnly)return '';
 const query=new URLSearchParams({action:'query',prop:'revisions',rvprop:'content',rvslots:'main',format:'json',formatversion:'2',origin:'*',titles:normalized});
 const data=await requestJson('https://en.wiktionary.org/w/api.php?'+query.toString(),signal,4200);
 const content=data?.query?.pages?.[0]?.revisions?.[0]?.slots?.main?.content;
 return typeof content==='string'?wiktionaryIpa(content):'';
}
