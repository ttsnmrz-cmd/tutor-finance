// Loopback-only Daily Call Object double. No media transport.
window.calls=[];
window.DailyIframe={createCallObject(options){
 const events={},self={local:true,tracks:{}},remote={local:false,tracks:{}};
 async function change(kind,on){
  const settings=options?.inputSettings?.[kind]?.settings??true;
  const track=on?(await navigator.mediaDevices.getUserMedia({[kind]:settings})).getTracks()[0]:null;
  if(this.closed){track?.stop();return;}
  self.tracks[kind]?.track?.stop();
  self.tracks[kind]={track};
 }
 return {
  on:(key,handler)=>events[key]=handler,
  async join(opts){
   if(!opts.startVideoOff||!opts.startAudioOff||!opts.token)throw Error();
   window.calls.push(this);
   events['joined-meeting']();
  },
  participants:()=>({self,remote}),
  localAudio:()=>!!self.tracks.audio?.track,localVideo:()=>!!self.tracks.video?.track,
  setLocalAudio:function(on){return change.call(this,'audio',on)},setLocalVideo:function(on){return change.call(this,'video',on)},
  async destroy(){this.closed=true;for(const t of Object.values(self.tracks))t.track?.stop();},
 };
}};
export {};
