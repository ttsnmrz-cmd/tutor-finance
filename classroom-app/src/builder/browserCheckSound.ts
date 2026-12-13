import success from './check-sounds/success.mp3?inline';
import retry from './check-sounds/try-again.wav?inline';
import type {CheckCue} from './checkSoundPolicy';

const source:Record<CheckCue,string>={success,'try-again':retry};

/** The short licensed MP3 and original PCM WAV are embedded by Vite. Web Audio is
 * unlocked synchronously inside the learner gesture, before asynchronous
 * grading. No external URL, network audio fetch or Supabase call. */
export function createBrowserCheckSound(){
 let context:AudioContext|undefined;
 let active:AudioBufferSourceNode|undefined;
 let resume:Promise<void>|undefined;
 let buffers:Partial<Record<CheckCue,Promise<AudioBuffer>>>={};
 let generation=0;
 function prepare(){
  if(!context||context.state==='closed'){
   const Audio=window.AudioContext||(window as Window&{webkitAudioContext?:typeof AudioContext}).webkitAudioContext;
   if(!Audio)return;
   context=new Audio();
   buffers={};
  }
  if(context.state!=='running')resume=context.resume().catch(()=>{});
 }
 function buffer(cue:CheckCue,ctx:AudioContext){
  return buffers[cue]??=(async()=>{
   const data=source[cue];
   if(!data.startsWith('data:')||!data.includes(';base64,'))throw Error('Expected bundled audio');
   const binary=atob(data.slice(data.indexOf(',')+1));
   const bytes=new Uint8Array(binary.length);
   for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
   return ctx.decodeAudioData(bytes.buffer);
  })();
 }
 function stop(){
  generation++;
  try{active?.stop();}catch{}
  active=undefined;
 }
 async function play(cue:CheckCue){
  stop();
  const id=generation,ctx=context;
  if(!ctx)return;
  try{
   await resume;
   if(id!==generation||ctx.state!=='running')return;
   const decoded=await buffer(cue,ctx);
   if(id!==generation||ctx!==context||ctx.state!=='running')return;
   const node=ctx.createBufferSource(),gain=ctx.createGain();
   node.buffer=decoded;gain.gain.value=.65;
   node.connect(gain);gain.connect(ctx.destination);
   node.onended=()=>{node.disconnect();gain.disconnect();if(active===node)active=undefined;};
   active=node;node.start();
  }catch{/* Unsupported/restricted audio must never interrupt grading. */}
 }
 function close(){stop();const ctx=context;context=undefined;buffers={};resume=undefined;if(ctx)void ctx.close().catch(()=>{});}
 return {prepare,play,stop,close};
}
