// Audio-device/autoplay stub: verify the real component's requests to play
// its actual decoded bundled assets, not acoustic quality or device playback.
export function installCheckSoundMock(log){
 class FakeAudioContext{
  state='running';destination={};
  async resume(){this.state='running';}
  async close(){this.state='closed';}
  async decodeAudioData(bytes){return {cue:bytes.byteLength===43244?'success':bytes.byteLength===18604?'try-again':'unknown'};}
  createGain(){return {gain:{value:1},connect(){},disconnect(){}};}
  createBufferSource(){return {buffer:null,onended:null,connect(){},disconnect(){},stop(){this.onended?.();},start(){log.push(this.buffer?.cue);queueMicrotask(()=>this.onended?.());}};}
 }
 Object.defineProperty(window,'AudioContext',{configurable:true,value:FakeAudioContext});
}
