/** Browser boundary for the Daily Call Object. Admission comes from the server. */
type Tracks={audio?:{persistentTrack?:MediaStreamTrack;track?:MediaStreamTrack;state?:string};video?:{persistentTrack?:MediaStreamTrack;track?:MediaStreamTrack;state?:string}};
type Participant={local?:boolean;user_name?:string;tracks?:Tracks};
type Event={participant?:Participant;type?:string};
export type VideoSnapshot={self?:Participant;remote?:Participant;mic:boolean;camera:boolean;connected:boolean};
export type VideoBackground={type:'none'}|{type:'background-blur';config:{strength:number}}|{type:'background-image';config:{source:ArrayBuffer}};
export type VideoClient={
 join(opts:{url:string;token?:string;userName:string;startAudioOff:boolean;startVideoOff:boolean}):Promise<unknown>;
 leave():Promise<unknown>;
 destroy():Promise<unknown>;
 participants():Record<string,Participant>;
 localAudio():boolean;
 localVideo():boolean;
 setLocalAudio(on:boolean):unknown;
 setLocalVideo(on:boolean):unknown;
 updateInputSettings?(settings:{video:{processor:VideoBackground}}):Promise<unknown>;
 on(event:string,callback:(event?:Event)=>void):unknown;
};
// Plain booleans are preferences. Unsupported constraints must not block capture.
export const microphoneSettings={noiseSuppression:true,echoCancellation:true,autoGainControl:true};
export const dailyCallOptions={
 dailyConfig:{avoidEval:true},
 inputSettings:{audio:{settings:{...microphoneSettings}}},
};
type DailyFactory={createCallObject(options?:typeof dailyCallOptions):VideoClient};
const sdkUrl='https://unpkg.com/@daily-co/daily-js@0.96.0/dist/daily-iframe.js';
const sdkIntegrity='sha384-0dRCnnIMUH2RmHCY6heTr8jiD8kZK7huHBy7cws1H+l658DnDcYflisgNPSyXWXa';
let sdk:Promise<DailyFactory>|undefined;
export function getDaily(){
 return sdk??=new Promise<DailyFactory>((resolve,reject)=>{
  const w=window as Window&{DailyIframe?:DailyFactory};
  if(w.DailyIframe?.createCallObject){resolve(w.DailyIframe);return;}
  const script=document.createElement('script');
  script.src=sdkUrl;script.crossOrigin='anonymous';script.integrity=sdkIntegrity;
  const timer=window.setTimeout(()=>fail(),12000);
  const fail=()=>{clearTimeout(timer);script.remove();reject(new Error('Daily SDK unavailable'));};
  script.onerror=fail;
  script.onload=()=>{
   clearTimeout(timer);
   if(w.DailyIframe?.createCallObject)resolve(w.DailyIframe);else fail();
  };
  document.head.append(script);
 }).catch(error=>{sdk=undefined;throw error;});
}
export function normalizeDailyRoom(value:string){
 const url=new URL(value.trim());
 if(url.protocol!=='https:'||!/^[-a-z0-9]+\.daily\.co$/i.test(url.hostname)||url.username||url.password||url.port||!/^\/[A-Za-z0-9_-]+\/?$/.test(url.pathname)||url.search||url.hash)throw Error('Invalid Daily room');
 return url.href;
}
export function mediaTrack(participant:Participant|undefined,kind:'audio'|'video'){
 const track=participant?.tracks?.[kind];
 if(track?.state==='off'||track?.state==='blocked'||track?.state==='interrupted')return undefined;
 return track?.persistentTrack??track?.track;
}
export function callSnapshot(client:VideoClient,connected:boolean):VideoSnapshot{
 const people=Object.values(client.participants());
 return {self:people.find(p=>p.local),remote:people.find(p=>!p.local),mic:client.localAudio(),camera:client.localVideo(),connected};
}
export function initialCallOptions(room:string,name:string,token?:string){
 return {url:normalizeDailyRoom(room),userName:name.trim().slice(0,40)||'Participant',startAudioOff:true,startVideoOff:true,...(token?{token}:{})};
}

/** A local camera preference only: never creates a room or requests admission. */
export async function applyVideoBackground(call:VideoClient,processor:VideoBackground){
 if(!call.updateInputSettings){if(processor.type==='none')return;throw Error('Background processor unavailable');}
 await call.updateInputSettings({video:{processor}});
}
