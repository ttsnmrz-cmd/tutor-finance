import test from 'node:test';
import assert from 'node:assert/strict';
import {newPuzzle,maskFor,enterLetter,nextSlot,puzzleTurn,solved} from '../src/builder/wordPuzzle.ts';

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
