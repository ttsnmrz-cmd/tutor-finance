import {useEffect,useState} from 'react';

type State={role:'teacher'|'student';name:string;peer:string;phase:'ready'|'active'|'finished';provider:'daily'|'mock';opens:number;now:number;expires:number};
const local=location.hostname==='127.0.0.1';
if(local&&location.hash.length>1){
 sessionStorage.setItem('pp149',location.hash.slice(1));
 history.replaceState(null,'',location.pathname);
}
const key=local&&sessionStorage.getItem('pp149');
export const live=Boolean(key);
const headers={Authorization:'Bearer '+key};
export async function action(cmd:'start'|'finish'|'join'){
 const res=await fetch('/'+cmd,{method:'POST',headers,redirect:'error'});
 if(!res.ok)throw Error('Denied');
 const result=await res.json();
 if(cmd==='join'){
  if(typeof result.url!=='string'||typeof result.token!=='string')throw Error('Invalid video admission');
  if(result.token.startsWith('mock-'))await import('./video-mock.js');
 }
 return result;
}
export function useSession(){
 const [session,set]=useState<State>();
 const [open,allow]=useState(false);
 useEffect(()=>{
  if(!live)return;
  const controller=new AbortController();
  let timer:number;
  async function listen(){
   const res=await fetch('/events',{headers,signal:controller.signal,redirect:'error'});
   if(!res.ok||!res.body)throw Error();
   const reader=res.body.pipeThrough(new TextDecoderStream()).getReader();
   let data='';
   for(;;){
    const chunk=await reader.read();
    if(chunk.done)break;
    data+=chunk.value;
    while(data.includes('\n\n')){
     const i=data.indexOf('\n\n');
     const state:State=JSON.parse(data.slice(6,i));data=data.slice(i+2);
     clearTimeout(timer);
     const received=performance.now();
     function update(){
      const now=state.now+performance.now()-received;
      const end=state.expires||Infinity;
      allow(now>=state.opens&&now<end);
      const next=now<state.opens?state.opens:end;
      if(next>now&&Number.isFinite(next))timer=window.setTimeout(update,Math.min(next-now,2147483647));
     }
     update();set(state);
    }
   }
  }
  const close=()=>{controller.abort();clearTimeout(timer);set(undefined);allow(false);};
  window.addEventListener('pagehide',close);
  void listen().catch(()=>{}).finally(close);
  return()=>{window.removeEventListener('pagehide',close);close();};
 },[]);
 return {session,open};
}
