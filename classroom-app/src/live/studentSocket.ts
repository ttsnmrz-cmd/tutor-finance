import {RealtimeClient, type SupabaseClient} from '@supabase/supabase-js';

// One connection per portal session, shared by navigation, finish and pointer.
// Never replace the Auth token on the host application's shared socket.
async function open(client: SupabaseClient, session: string, token: string) {
 const issue = async () => {
  const {data,error} = await client.functions.invoke('live-student-ticket', {
   body: {p_session_id:session, p_token:token}
  });
  if(error || typeof data?.ticket !== 'string' || !data?.topic?.startsWith('platform-v1:'))
   throw error || Error('Invalid live ticket');
  return data as {ticket:string, topic:string};
 };
 const {ticket,topic} = await issue();
 const url = new URL(client.realtime.endpointURL());
 const apikey = url.searchParams.get('apikey');
 if(!apikey || !url.pathname.endsWith('/websocket')) throw Error('Invalid Realtime endpoint');
 const socket = new RealtimeClient(url.origin + url.pathname.slice(0,-'/websocket'.length), {params:{apikey}});
 await socket.setAuth(ticket);
 let closed=false;
 let timer:ReturnType<typeof setTimeout>;
 const renew = async () => {
  try {
   const next=await issue();
   if(closed)return;
   if(next.topic!==topic){dispose();return;}
   await socket.setAuth(next.ticket);
   if(!closed)timer=setTimeout(renew,180000);
  } catch {
   // A transient failure must never fall back to the shared credential.
   if(!closed)timer=setTimeout(renew,15000);
  }
 };
 function dispose(){
  closed=true;
  clearTimeout(timer);
  socket.disconnect();
 }
 timer=setTimeout(renew,180000);
 return {topic,socket,dispose};
}

const sessions=new WeakMap<SupabaseClient,Map<string,{refs:number,ready:ReturnType<typeof open>}>>();
export function studentSocket(client:SupabaseClient, session:string, token:string){
 const pool=sessions.get(client) ?? new Map<string,{refs:number,ready:ReturnType<typeof open>}>();
 sessions.set(client,pool);
 const key=session+':'+token;
 const entry=pool.get(key) ?? {refs:0,ready:open(client,session,token)};
 pool.set(key,entry);
 entry.refs++;
 return {ready:entry.ready, release(){
  if(--entry.refs===0){
   pool.delete(key);
   void entry.ready.then(value=>value.dispose(),()=>{});
  }
 }};
}
