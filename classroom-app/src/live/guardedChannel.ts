import {supabase} from '../supabase';

type LiveEvent='lesson-navigation'|'finish-sync'|'pointer-sync';
type Listener=(message:{payload:any})=>void;

export type RevisionHints={connected:boolean; read?:()=>void};

export function guardedClassroomChannel(sessionId:string,event:LiveEvent,studentMode:boolean,target?:string,hints?:RevisionHints){
 const token=studentMode?new URLSearchParams(location.search).get('token'):null;
 let channel:ReturnType<typeof supabase.channel>|null=null;
 let listener:Listener|undefined;
 let closed=false;
 let lastTransientSend=-Infinity;
 const recent=hints?new Set<string>():null;
 let receive=Promise.resolve();
 let send=Promise.resolve<string>('ok');
 let retry:ReturnType<typeof setTimeout>|undefined,delay=500,connected=false;
 const api={
  on(_transport:'broadcast',_filter:{event:LiveEvent},callback:Listener){listener=callback;return api;},
  subscribe(status:(state:string)=>void){
   const connect=async()=>{
    retry=undefined;
    if(studentMode&&!token){if(!closed)status('CHANNEL_ERROR');return;}
    let topic:unknown;
    try{
     const {data,error}=await supabase.rpc('platform_live_topic',{p_session_id:sessionId,p_token:token});
     if(closed)return;
     if(error?.code==='42501'){status('CHANNEL_ERROR');return;}
     if(error)throw error;
     topic=data;
    }catch{
     if(!closed){status('CHANNEL_ERROR');retry=setTimeout(connect,delay);delay=Math.min(delay*2,5000);}
     return;
    }
    if(typeof topic!=='string'||!topic.startsWith('platform-v1:')){status('CHANNEL_ERROR');return;}
    channel=supabase.channel(topic+':'+event,{config:{private:true}});
    channel.on('broadcast',{event},message=>{
     const id=message.payload?.event_id;
     if(closed||typeof id!=='string')return;
     // Only deduplicate opaque event IDs. Never act on the WS payload itself.
     if(recent){
      if(recent.has(id))return;
      recent.add(id);
      if(recent.size>64)recent.delete(recent.values().next().value!);
     }
     receive=receive.then(async()=>{
      if(closed)return;
      const {data,error}=await supabase.rpc('platform_live_receive',{p_session_id:sessionId,p_token:token,p_event:event,p_event_id:id});
      if(closed||error||!data)return;
      if(hints&&data.type==='live-answer'&&data.revisionChanged===true){
       if(studentMode?data.role==='teacher':data.role==='student'&&data.studentId===target)hints.read?.();
       return;
      }
      listener?.({payload:data});
     }).catch(()=>{});
    }).subscribe(state=>{
     if(closed)return;
     connected=state==='SUBSCRIBED';
     if(hints){
      const joined=connected&&!hints.connected;
      hints.connected=connected;
      if(joined)hints.read?.();
     }
     status(state);
    });
   };
   void connect();
   return api;
  },
  async send(message:{type:'broadcast';event:LiveEvent;payload:Record<string,unknown>}){
   if(closed||!connected||!channel)return 'error';
   if(message.payload.type==='annotations-preview'){
    const now=performance.now();if(now-lastTransientSend<100)return 'ok';lastTransientSend=now;
   }
   send=send.then(async()=>{
    if(closed||!connected)return 'error';
    const {error}=await supabase.rpc('platform_live_dispatch',{
     p_session_id:sessionId,p_token:token,p_event:event,p_payload:message.payload,
     p_target:!studentMode&&target&&target!=='unknown'&&['live-answer','reset-exercise','planned-game-state'].includes(String(message.payload.type))?target:null,
    });
    return error?'error':'ok';
   }).catch(()=>'error');
   return send;
  },
  close(){
   closed=true;
   if(hints)hints.connected=false;
   clearTimeout(retry);
   if(channel)void supabase.removeChannel(channel);
   channel=null;
  }
 };
 return api;
}
