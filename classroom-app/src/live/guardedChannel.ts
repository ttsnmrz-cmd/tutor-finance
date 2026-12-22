import {studentSocket} from './studentSocket.ts';
import {getProfiProfitSupabase,supabase} from '../supabase.ts';

type LiveEvent='lesson-navigation'|'finish-sync'|'pointer-sync';
type Listener=(message:{payload:any})=>void;

export function guardedClassroomChannel(sessionId:string,event:LiveEvent,studentMode:boolean,target?:string){
 const token=studentMode?new URLSearchParams(location.search).get('token'):null;
 let lease:ReturnType<typeof studentSocket>|undefined;
 let socket:typeof supabase.realtime|undefined;
 let channel:ReturnType<typeof supabase.channel>|null=null;
 let listener:Listener|undefined;
 let closed=false;
 let lastTransientSend=-Infinity;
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
     if(token){
      lease=studentSocket(getProfiProfitSupabase(),sessionId,token);
      const student=await lease.ready;
      if(closed)return;
      topic=student.topic;
      socket=student.socket;
     }else{
      const {data,error}=await supabase.rpc('platform_live_topic',{p_session_id:sessionId,p_token:token});
      if(closed)return;
      if(error?.code==='42501'){status('CHANNEL_ERROR');return;}
      if(error)throw error;
      topic=data;
     }
    }catch(error){
     lease?.release();lease=undefined;
     if(error instanceof Error && 'context' in error && error.context instanceof Response &&
        [400,401,403].includes(error.context.status)){
      if(!closed)status('CHANNEL_ERROR');
      return;
     }
     if(!closed){status('CHANNEL_ERROR');retry=setTimeout(connect,delay);delay=Math.min(delay*2,5000);}
     return;
    }
    if(typeof topic!=='string'||!topic.startsWith('platform-v1:')){status('CHANNEL_ERROR');return;}
    channel=(socket??supabase).channel(topic+':'+event,{config:{private:true}});
    channel.on('broadcast',{event},message=>{
     const id=message.payload?.event_id;
     if(closed||typeof id!=='string')return;
     receive=receive.then(async()=>{
      if(closed)return;
      const {data,error}=await supabase.rpc('platform_live_receive',{p_session_id:sessionId,p_token:token,p_event:event,p_event_id:id});
      if(!closed&&!error&&data)listener?.({payload:data});
     }).catch(()=>{});
    }).subscribe(state=>{connected=state==='SUBSCRIBED';if(!closed)status(state);});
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
   clearTimeout(retry);
   if(channel)void (socket??supabase).removeChannel(channel);
   lease?.release();lease=undefined;
   channel=null;
  }
 };
 return api;
}
