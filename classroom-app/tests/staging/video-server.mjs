// One isolated, synthetic lesson per process. Never serve the source tree.
import {createServer} from 'node:http';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

// Only mock tickets are available in this fixture. There is no provider API key.
const mockProvider={
 ticket:role=>({url:'https://mock.daily.co/test',token:'mock-'+role}),
 end:()=>{}
};

export function lesson({start,now=Date.now,provider,notify=()=>{}}){
 let phase='ready',expires=0,ended=false;
 const names={teacher:'Taylor',student:'Alex'};
 function state(role){
  return {role,name:names[role],peer:names[role==='teacher'?'student':'teacher'],phase,
   opens:start-300000,now:now(),expires};
 }
 async function action(role,cmd){
  if(!Object.hasOwn(names,role))throw Error('Unauthorized');
  if(cmd==='join'){
   if(!provider||phase!=='active'||now()<start-300000)throw Error('Closed');
   if(!expires){expires=now()+600000;notify();}
   if(now()>=expires)throw Error('Expired');
   const ticket=await provider.ticket(role,names[role],Math.floor(expires/1000));
   if(phase!=='active'||now()>=expires)throw Error('Closed');
   return ticket;
  }
  if(role!=='teacher')throw Error('Teacher only');
  if(cmd==='start'&&phase==='ready')phase='active';
  else if(cmd==='finish'&&phase!=='ready'){
   phase='finished';notify();
   if(expires&&!ended){await provider.end();ended=true;}
  }else throw Error('Invalid transition');
  notify();
  return {};
 }
 return {state,action,reschedule(value){if(!Number.isFinite(value))throw Error('Invalid date');start=value;notify();}};
}

export function serve({dir,start,provider=mockProvider,port=0}){
 if(!Number.isFinite(start))throw Error('Set PP149_START to an ISO timestamp');
 const accounts=new Map(['teacher','student'].map(role=>[randomUUID(),role]));
 const listeners=new Map();
 const session=lesson({start,provider,notify(){
  for(const [res,role] of listeners)res.write('data: '+JSON.stringify(session.state(role))+'\n\n');
 }});
 const server=createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; media-src 'self' blob:; frame-ancestors 'none'");
  const deny=()=>{res.writeHead(403);res.end();};
  if(req.headers.host!=='127.0.0.1:'+server.address().port)return deny();
  const path=req.url;
  if(req.method==='GET'&&(path==='/'||/^\/assets\/[\w.-]+\.(js|css)$/.test(path))){
   try{
    const bytes=await readFile(dir+(path==='/'?'/tests/staging/classroom-video.fixture.html':path));
    res.setHeader('Content-Type',path==='/'?'text/html; charset=utf-8':path.endsWith('.js')?'text/javascript':'text/css');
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
 server.listen(port,'127.0.0.1',()=>{
  for(const [key,role] of accounts)console.log(role,'http://127.0.0.1:'+server.address().port+'/#'+key);
 });
 return {server,session};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const env=process.env;
 serve({dir:env.PP149_OUT||'/tmp/pp149-output',start:Date.parse(env.PP149_START)});
}
