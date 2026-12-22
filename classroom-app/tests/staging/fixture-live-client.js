import {RealtimeClient} from '@supabase/supabase-js';
import {setProfiProfitSupabase} from '../../src/supabase.ts';

// Only for in-memory iframe fixtures. Keep the simulated network failures and
// delivery queue on the same parent bus as the teacher's socket.
export function setFixtureLiveClient(client){
 const invoke=client.functions?.invoke;
 client.functions={async invoke(name,options){
  if(name!=='live-student-ticket')return invoke(name,options);
  const {data,error}=await client.rpc('platform_live_topic',options.body);
  return {data:{topic:data,ticket:'fixture'},error};
 }};
 client.realtime={endpointURL:()=> 'ws://fixture.invalid/realtime/v1/websocket?apikey=fixture'};
 RealtimeClient.prototype.channel=client.channel;
 RealtimeClient.prototype.removeChannel=client.removeChannel;
 setProfiProfitSupabase(client);
}
