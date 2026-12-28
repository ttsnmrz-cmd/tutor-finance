// One manually launched, time-limited Daily acceptance session. No key on disk or in argv.
import {createInterface} from 'node:readline/promises';
import {Writable} from 'node:stream';
import {fileURLToPath} from 'node:url';
import {createDailyFixtureProvider,serve} from './video-server.mjs';
import {createDailyProvider} from '../../../legacy/supabase/functions/_shared/dailyRoom.mjs';

async function main(){
 if(!process.stdin.isTTY||!process.stdout.isTTY)throw Error();
 const input=createInterface({input:process.stdin,output:new Writable({write(_chunk,_encoding,done){done()}}),terminal:true,historySize:0});
 process.stdout.write('DAILY_API_KEY (hidden): ');
 const apiKey=(await input.question('')).trim();
 input.close();
 console.log('');
 if(!apiKey)throw Error();
 const response=await fetch('https://api.daily.co/v1/rooms?limit=1',{
  redirect:'error',signal:AbortSignal.timeout(10000),headers:{Authorization:'Bearer '+apiKey}
 });
 if(!response.ok||!Array.isArray((await response.json()).data))throw Error();
 const provider=await createDailyFixtureProvider({apiKey,createDailyProvider});
 const dir=fileURLToPath(new URL('./public',import.meta.url));
 const {server,session}=serve({dir,provider,start:Date.now(),port:3693,launcher:true,roomLifetimeMs:600000});
 server.once('error',()=>{console.error('Port 3693 unavailable. Close the previous test window.');process.exitCode=1;});
 server.once('listening',()=>console.log('Daily OK. Open http://127.0.0.1:3693/ in Chrome or Edge. Finish before closing this window.'));
 let stopping=false;
 async function shutdown(){
  if(stopping)return;
  stopping=true;
  server.close();
  try{
   if(session.state('teacher').phase!=='ready')await session.action('teacher','finish');
  }catch{console.error('Daily cleanup unconfirmed. Check the room in Daily.');process.exitCode=1;}
  finally{server.closeAllConnections();}
 }
 process.on('SIGINT',shutdown);
 process.on('SIGTERM',shutdown);
}
main().catch(()=>{console.error('Unable to verify Daily key or network. No call started.');process.exitCode=1;});
