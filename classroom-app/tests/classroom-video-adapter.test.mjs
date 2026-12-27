import test from 'node:test';
import assert from 'node:assert/strict';
import {dailyCallOptions,initialCallOptions,normalizeDailyRoom,mediaTrack,callSnapshot} from '../src/live/video/dailyVideo.ts';

test('Daily requests optional browser speech processing without a paid processor',()=>{
 assert.deepEqual(dailyCallOptions.inputSettings?.audio,{
  settings:{noiseSuppression:true,echoCancellation:true,autoGainControl:true}
 });
});

test('room input accepts only a direct HTTPS Daily room without credentials or URL parameters',()=>{
 assert.equal(normalizeDailyRoom('https://unit-test.daily.co/lesson'), 'https://unit-test.daily.co/lesson');
 for(const url of ['http://unit-test.daily.co/r','https://unit-test.daily.co/r?t=secret','https://unit-test.daily.co/r#fragment','https://unit-test.daily.co.evil.example/r','https://key@unit-test.daily.co/r','https://unit-test.daily.co:8443/r'])assert.throws(()=>normalizeDailyRoom(url));
});
test('join includes only display name and local AV defaults, with a separate optional ticket',()=>{
 assert.deepEqual(initialCallOptions('https://unit-test.daily.co/room',' Alex ','test-ticket'),
  {url:'https://unit-test.daily.co/room',userName:'Alex',startAudioOff:true,startVideoOff:true,token:'test-ticket'});
 assert.equal(initialCallOptions('https://unit-test.daily.co/room',' ').userName,'Participant');
});
test('snapshot selects local and other participant, not a calendar title',()=>{
 const local={local:true,user_name:'Taylor'};
 const other={user_name:'Alex'};
 assert.deepEqual(callSnapshot({participants:()=>({local,other}),localAudio:()=>false,localVideo:()=>true},true),
  {self:local,remote:other,mic:false,camera:true,connected:true});
});
test('known blocked, interrupted and off tracks never display as playable',()=>{
 const raw={id:'fixture-track'};
 assert.equal(mediaTrack({tracks:{audio:{persistentTrack:raw,state:'playable'}}},'audio'),raw);
 for(const state of ['off','blocked','interrupted'])assert.equal(mediaTrack({tracks:{audio:{track:raw,state}}},'audio'),undefined);
});

test('background processor only updates local input settings and rejects unsupported effects',async()=>{
 const {applyVideoBackground}=await import('../src/live/video/dailyVideo.ts');
 const applied=[],call={updateInputSettings:async x=>applied.push(x)};
 await applyVideoBackground(call,{type:'background-blur',config:{strength:0.6}});
 await applyVideoBackground(call,{type:'none'});
 const image=new ArrayBuffer(4);await applyVideoBackground(call,{type:'background-image',config:{source:image}});
 assert.deepEqual(applied,[{video:{processor:{type:'background-blur',config:{strength:0.6}}}},{video:{processor:{type:'none'}}},{video:{processor:{type:'background-image',config:{source:image}}}}]);
 await assert.rejects(applyVideoBackground({},{type:'background-blur',config:{strength:0.6}}));
});
