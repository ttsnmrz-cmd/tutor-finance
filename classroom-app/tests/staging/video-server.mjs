// One isolated, synthetic lesson per process. Never serve the source tree.
import {createServer} from 'node:http';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

const maxLifetimeMs=70*60*1000;

const mockProvider={
 ticket:role=>({url:'https://mock.daily.co/test',token:'mock-'+role}),
 end:()=>{}
};

export function lesson({start,now=Date.now,provider,notify=()=>{},roomLifetimeMs=maxLifetimeMs}){
 if(!Number.isSafeInteger(roomLifetimeMs)||roomLifetimeMs<1000||roomLifetimeMs>maxLifetimeMs)throw Error('Invalid video duration');
 let phase='ready',expires=0,ended=false,endPromise,timer;
 const names={teacher:'Taylor',student:'Alex'};
 function state(role){
  return {role,name:names[role],peer:names[role==='teacher'?'student':'teacher'],phase,provider:provider?.mode??'mock',
   opens:start-300000,now:now(),expires};
 }
 async function action(role,cmd){
  if(!Object.hasOwn(names,role))throw Error('Unauthorized');
  if(cmd==='join'){
   if(!provider||phase!=='active'||now()<start-300000)throw Error('Closed');
   if(!expires){
    expires=now()+roomLifetimeMs;
    timer=setTimeout(()=>{if(now()>=expires)void closeProvider().catch(()=>{});},roomLifetimeMs);
    timer.unref?.();
    notify();
   }
   if(now()>=expires)throw Error('Expired');
   const ticket=await provider.ticket(role,names[role],Math.floor(Math.min(expires,now()+120000)/1000),Math.floor(expires/1000));
   if(phase!=='active'||now()>=expires)throw Error('Closed');
   return ticket;
  }
  if(role!=='teacher')throw Error('Teacher only');
  if(cmd==='start'&&phase==='ready')phase='active';
  else if(cmd==='finish'&&phase!=='ready'){
   phase='finished';notify();
   if(expires)await closeProvider();
  }else throw Error('Invalid transition');
  notify();
  return {};
 }
 async function closeProvider(){
  if(ended)return;
  endPromise??=Promise.resolve().then(()=>provider.end());
  try{
   await endPromise;
   ended=true;
   clearTimeout(timer);
  }catch(error){
   endPromise=undefined;
   throw error;
  }
 }
 return {state,action,close:closeProvider,reschedule(value){if(!Number.isFinite(value))throw Error('Invalid date');start=value;notify();}};
}

export async function createDailyFixtureProvider({apiKey,createDailyProvider,now=Date.now}){
 if(!apiKey)throw Error('PP149_DAILY_API_KEY is required for Daily mode');
 if(typeof createDailyProvider!=='function')throw Error('Daily provider factory is unavailable');
 const daily=createDailyProvider({apiKey});
 const users={teacher:randomUUID(),student:randomUUID()};
 const roomName='pp149-'+randomUUID().replaceAll('-','');
 let roomUrl,roomExpiry,roomPromise,roomCreated=false,closing=false,closePromise;
 async function ensureRoom(expiry){
  roomExpiry??=expiry;
  roomPromise??=Promise.resolve().then(()=>daily.createRoom(roomName,roomExpiry));
  try{
   roomUrl=await roomPromise;
   roomCreated=true;
  }catch(error){
   roomPromise=undefined;
   throw error;
  }
 }
 return {
  mode:'daily',
  async ticket(role,_name,tokenExpiry,sessionExpiry){
   await ensureRoom(sessionExpiry);
   if(closing)throw Error('Closed');
   const expiry=Math.floor(Math.min(roomExpiry,tokenExpiry,now()/1000+120));
   const token=await daily.issueToken(roomName,users[role],expiry);
   if(closing)throw Error('Closed');
   return {url:roomUrl,token};
  },
  end(){
   closing=true;
   if(!roomPromise)return;
   closePromise??=roomPromise.then(()=>roomCreated?daily.closeRoom(roomName,Object.values(users)):undefined).catch(error=>{
    closePromise=undefined;
    throw error;
   });
   return closePromise;
  }
 };
}

export function serve({dir,start,provider=mockProvider,port=0,quiet=false,roomLifetimeMs,launcher=false}){
 if(!Number.isFinite(start))throw Error('Set PP149_START to an ISO timestamp');
 const accounts=new Map(['teacher','student'].map(role=>[randomUUID(),role]));
 const listeners=new Map();
 const session=lesson({start,provider,roomLifetimeMs,notify(){
  for(const [res,role] of listeners)res.write('data: '+JSON.stringify(session.state(role))+'\n\n');
 }});
 const server=createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('X-Content-Type-Options','nosniff');
  const providerCsp=provider.mode==='daily'
   ?"script-src 'self' https://unpkg.com https://*.daily.co; connect-src 'self' https://*.daily.co wss://*.daily.co; worker-src 'self' blob: https://*.daily.co; frame-src https://*.daily.co; img-src 'self' data: blob:; "
   :"connect-src 'self'; img-src 'self' data: blob:; ";
  res.setHeader('Content-Security-Policy',"default-src 'self'; "+providerCsp+"style-src 'self' 'unsafe-inline'; media-src 'self' blob:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'");
  const deny=()=>{res.writeHead(403);res.end();};
  if(req.headers.host!=='127.0.0.1:'+server.address().port)return deny();
  if(req.headers.origin&&req.headers.origin!=='http://'+req.headers.host)return deny();
  const path=req.url;
  if(launcher&&path==='/'&&req.method==='GET'){
   // Synthetic roles on a single-user loopback machine. Never expose to cross-site requests.
   if(['same-site','cross-site'].includes(req.headers['sec-fetch-site']))return deny();
   res.setHeader('Content-Type','text/html; charset=utf-8');
   const links=Array.from(accounts,([id,role])=>
    '<a target="_blank" rel="noopener noreferrer" href="/lesson#'+id+'">'+(role==='teacher'?'Taylor · Teacher':'Alex · Student')+'</a>').join('');
   return res.end('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ProfiProfit · #693</title><style>body{font:18px/1.6 system-ui;background:#f7f6fb;color:#242133;max-width:560px;margin:10vh auto;padding:24px}a{display:block;color:white;background:#583ca3;padding:14px 20px;margin:16px 0;border-radius:12px;text-decoration:none}</style><h1>ProfiProfit · Daily</h1><p>Private test · 2 participants · 10 min</p>'+links);
  }
  const page=path===(launcher?'/lesson':'/');
  if(req.method==='GET'&&(page||/^\/assets\/[\w.-]+\.(js|css)$/.test(path))){
   try{
    const bytes=await readFile(dir+(page?'/tests/staging/classroom-video.fixture.html':path));
    res.setHeader('Content-Type',page?'text/html; charset=utf-8':path.endsWith('.js')?'text/javascript':'text/css');
    return res.end(bytes);
   }catch{return deny();}
  }
  const role=accounts.get(req.headers.authorization?.match(/^Bearer (.+)$/)?.[1]);
  if(!role)return deny();
  if(req.method==='GET'&&path==='/events'){
   res.writeHead(200,{'Content-Type':'text/event-stream'});
   listeners.set(res,role);
   res.on('close',()=>listeners.delete(res));
   return res.write('data: '+JSON.stringify(session.state(role))+'\n\n');
  }
  if(req.method!=='POST'||req.headers.origin!=='http://'+req.headers.host)return deny();
  try{
   const result=await session.action(role,path.slice(1));
   res.setHeader('Content-Type','application/json');res.end(JSON.stringify(result));
  }catch{deny();}
 });
 server.on('close',()=>{void session.close().catch(()=>{});});
 server.listen(port,'127.0.0.1',()=>{
  if(!quiet&&!launcher)for(const [key,role] of accounts)console.log(role,'http://127.0.0.1:'+server.address().port+'/#'+key);
 });
 return {server,session};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const env=process.env;
 const run=async()=>{
  let provider=mockProvider;
  if(env.PP149_PROVIDER==='daily'){
   const module=await import(new URL('../../../legacy/supabase/functions/_shared/dailyRoom.mjs',import.meta.url));
   provider=await createDailyFixtureProvider({apiKey:env.PP149_DAILY_API_KEY,createDailyProvider:module.createDailyProvider});
  }else if(env.PP149_PROVIDER&&env.PP149_PROVIDER!=='mock')throw Error('PP149_PROVIDER must be mock or daily');
  serve({dir:env.PP149_OUT||'/tmp/pp149-output',start:Date.parse(env.PP149_START),provider,port:Number(env.PP149_PORT)||0,quiet:env.PP149_QUIET==='1'});
 };
 run().catch(error=>{console.error(error.message);process.exitCode=1;});
}
