import test from 'node:test';
import assert from 'node:assert/strict';
import {newPuzzle,maskFor,enterLetter,nextSlot,puzzleTurn,solved,sharedPuzzle} from '../src/builder/wordPuzzle.ts';

test('Word Puzzles fills only missing letters, accepts corrections once and rejects stale turns',()=>{
 for(const [card,hint,answer] of [[0,false,'scarf'],[0,true,'car'],[1,false,'ttf'],[2,false,'ir']]){
  const start=newPuzzle(card,hint);
  assert.equal(start.letters.length,answer.length);
  if(card===1)assert.equal(maskFor(card,hint),'bu__er_ly');
  let game=start;
  for(const key of 'x'+answer.slice(1))game=enterLetter(game,nextSlot(game),key);
  game={...game,checked:true};
  assert.equal(solved(game),false);
  game=enterLetter(game,0,answer[0]);
  assert.equal(enterLetter(game,0,'Backspace').letters,' '+answer.slice(1));
  assert.equal(puzzleTurn(start,{...game,round:'stale'}),start);
  const win=puzzleTurn(start,{...game,checked:true});
  assert.equal(solved(win),true);
  assert.equal(enterLetter(win,0,'x'),win);
  assert.equal(puzzleTurn(win,start),win);
 }
});

test('Custom cards keep the deck local and send only progress back',()=>{
 const card={rebus:true,word:'scarf',mask:'s___f',left:'s',right:'f',image:'data:image/webp;base64,abc'};
 const deck={id:'local-id',name:'Private name',cards:[card,{...card,rebus:false,word:'bird',mask:'b__d'}]};
 const teacher=newPuzzle(0,true,deck);
 const learner=sharedPuzzle(teacher,false);
 assert.equal(learner.letters.length,3);
 assert.doesNotMatch(JSON.stringify(learner),/local-id|Private name|bird/);
 const turn=sharedPuzzle({...learner,letters:'car',order:[0,1,2],checked:true},true);
 assert.deepEqual(Object.keys(turn),['round','letters','order','checked']);
 const result=puzzleTurn(teacher,turn);
 assert.ok(solved(result));
 assert.equal(result.deck,deck);
 assert.equal(newPuzzle(1,false,deck).letters.length,2);
});

import {restorePuzzle} from '../src/builder/lessonPuzzle.ts';

test('lesson cards restore submitted mistakes, entry order and corrected attempts without trusting the score',()=>{
 const cards=[{word:'robot',image:'🤖',mask:'r_b_t',rebus:false,left:'',right:''}];
 const base=newPuzzle(0,false,{id:'gifts',name:'Gifts',cards});
 const attempt=restorePuzzle(base,JSON.stringify({letters:'xo',order:[1,0],checked:true,correct:true}));
 assert.equal(attempt.checked,true);
 assert.equal(solved(attempt),false);
 const erased=enterLetter(attempt,1,'Backspace');
 assert.equal(erased.letters,' o');
 const corrected=enterLetter(erased,0,'o');
 assert.equal(solved(corrected),false);
 assert.equal(solved(restorePuzzle(base,JSON.stringify({...corrected,checked:true}))),true);
 for(const raw of ['bad', '{"letters":"oo","order":[0,0]}','{"letters":"o","order":[0]}'])
  assert.equal(restorePuzzle(base,raw),base);
});
