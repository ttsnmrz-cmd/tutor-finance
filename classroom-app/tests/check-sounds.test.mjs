import assert from 'node:assert/strict';
import {test} from 'node:test';
import {checkSoundsAllowed,cueForGrade,cueForScore,checkAnswerSignature,confirmedSnapshotCheck,createCheckSoundController,readCheckSoundEvent} from '../src/builder/checkSoundPolicy.ts';
import {readFileSync} from 'node:fs';

test('only editable Kids student view with sound enabled is eligible',()=>{
 assert.equal(checkSoundsAllowed('Kids',true,false,false),true);
 for(const age of ['Adults','Teens','All ages',undefined])assert.equal(checkSoundsAllowed(age,true,false,false),false);
 assert.equal(checkSoundsAllowed('Kids',false,false,false),false);
 assert.equal(checkSoundsAllowed('Kids',true,true,false),false);
 assert.equal(checkSoundsAllowed('Kids',true,false,true),false);
});
test('complete existing grade only, with gentle retry for incorrect or empty units',()=>{
 assert.equal(cueForGrade(['correct','correct'],2),'success');
 assert.equal(cueForGrade(['correct','incorrect'],2),'try-again');
 assert.equal(cueForGrade(['empty'],1),'try-again');
 for(const [units,count] of [[[],0],[['correct'],2],[['unknown'],1],[['correct'],0]])assert.equal(cueForGrade(units,count),null);
});
test('one sound per explicit action; repeat action permitted; no restored/unsolicited playback',()=>{
 let allowed=true;const log=[];
 const controller=createCheckSoundController({prepare:()=>log.push('prepare'),play:cue=>log.push(cue)},()=>allowed);
 assert.deepEqual(log,[]);
 const first=controller.begin();first.finish('success');first.finish('try-again');
 const second=controller.begin();second.finish('success');
 const failed=controller.begin();failed.finish(null);
 const stale=controller.begin();controller.invalidate();stale.finish('success');
 const superseded=controller.begin();const newer=controller.begin();superseded.finish('success');newer.cancel();newer.finish('success');
 const muted=controller.begin();allowed=false;muted.finish('success');
 const disabled=controller.begin();allowed=true;disabled.finish('success');
 assert.deepEqual(log.filter(x=>x!=='prepare'),['success','success']);
});
test('playback failures are non-blocking',async()=>{
 const controller=createCheckSoundController({prepare(){throw Error('blocked');},play(){return Promise.reject(Error('blocked'));}},()=>true);
 assert.doesNotThrow(()=>controller.begin().finish('success'));
 await Promise.resolve();
});
test('bundled cues are compact and use the accepted recording and original retry WAV',()=>{
 const applause=readFileSync(new URL('../src/builder/check-sounds/success.mp3',import.meta.url));
 assert.equal(applause.toString('ascii',0,3),'ID3');assert.equal(applause.length,4400);
 const b=readFileSync(new URL('../src/builder/check-sounds/try-again.wav',import.meta.url));
 assert.equal(b.toString('ascii',0,4),'RIFF');assert.equal(b.toString('ascii',8,12),'WAVE');
 assert.equal(b.readUInt16LE(20),1);assert.equal(b.readUInt16LE(22),1);assert.equal(b.readUInt16LE(34),16);
 assert.equal(b.readUInt32LE(40),b.length-44);assert.ok(b.length<50000);
 assert.ok((b.length-44)/b.readUInt32LE(28)<2);
});

test('score cue uses exactly the established full count',()=>{
 assert.equal(cueForScore(4,4),'success');assert.equal(cueForScore(0,4),'try-again');
 for(const args of [[0,0],[5,4],[-1,4],[NaN,4]])assert.equal(cueForScore(...args),null);
});
test('answer signature is stable across grade flags, selections and ordering of object keys',()=>{
 const a={'a:answers':{z:2,x:1},'a:checked':false,'a:selected':1,'b:answers':{x:9}};
 const b={'a:checked':true,'a:answers':{x:1,z:2},'a:check-feedback':{version:1},'a:selected':2};
 assert.equal(checkAnswerSignature(a,'a'),checkAnswerSignature(b,'a'));
 assert.notEqual(checkAnswerSignature(a,'a'),checkAnswerSignature({...b,'a:answers':{x:2,z:2}},'a'));
 assert.notEqual(checkAnswerSignature(a,'a'),checkAnswerSignature({...b,'a:reset-epoch':'new'},'a'));
});

test('legacy snapshot cue requires a matching confirmed Check baseline',()=>{
 const local={'a:answers':{0:'drink'}},signature=checkAnswerSignature(local,'a');
 assert.equal(confirmedSnapshotCheck(null,'a',signature),false);
 assert.equal(confirmedSnapshotCheck(local,'a',signature),false);
 assert.equal(confirmedSnapshotCheck({...local,'a:checked':true},'a',signature),true);
 assert.equal(confirmedSnapshotCheck({...local,'a:imageGapChecked':true},'a',signature),true);
 assert.equal(confirmedSnapshotCheck({'a:answers':{0:'eat'},'a:checked':true},'a',signature),false);
});

test('muting local playback does not suppress confirmed peer feedback',()=>{
 let muted=true;const local=[],peer=[];
 const c=createCheckSoundController({prepare(){},play:cue=>local.push(cue)},()=>!muted,(cue,block)=>peer.push([cue,block]),()=>true);
 c.begin('a').finish('success');assert.deepEqual(local,[]);assert.deepEqual(peer,[['success','a']]);
 muted=false;c.begin('a').finish('try-again');assert.deepEqual(local,['try-again']);assert.deepEqual(peer,[['success','a'],['try-again','a']]);
 const pending=c.begin('b');c.invalidate();pending.finish('success');assert.equal(peer.length,2);
});
test('peer cue is fresh, typed and consumed once',()=>{
 const seen=new Set(),now=100000,event={id:'12345678-1234-1234-1234-123456789012',block:'a',cue:'success',at:now};
 assert.equal(readCheckSoundEvent({...event,cue:'other'},now,seen),null);
 assert.equal(readCheckSoundEvent({...event,at:now-11000},now,seen),null);
 assert.deepEqual(readCheckSoundEvent(event,now,seen),event);
 assert.equal(readCheckSoundEvent(event,now,seen),null);
});
