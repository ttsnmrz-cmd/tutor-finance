import {test} from 'node:test';
import assert from 'node:assert/strict';
import {acceptsGameSender,defaultGame,gameConfig,gameIssues,boards,emptyProgress,validConfig,validProgress,studentMark,parsePairs} from '../src/builder/plannedGame.ts';
const g={...defaultGame(),pairs:Array.from({length:9},(_,i)=>['word '+i,''])};
test('planned Bingo configuration, deterministic boards and separate game identities',()=>{assert.equal(validConfig(g),true);assert.equal(validConfig({...g,pairs:g.pairs.slice(0,8)}),false);assert.equal(validConfig({...g,pairs:[...g.pairs,['word 1','']]}),false);assert.deepEqual(parsePairs('cat | 🐱\ndog'),[['cat','🐱'],['dog','']]);assert.deepEqual(boards(g,'lesson:one',0),boards(g,'lesson:one',0));assert.notDeepEqual(boards(g,'lesson:one',0),boards(g,'lesson:two',0));assert.notDeepEqual(boards(g,'lesson:one',0),boards(g,'lesson:one',1));});
test('student marks only called cells in current round and cannot change teacher marks',()=>{const seed='lesson:one',word=boards(g,seed,0).student[0][0];const old={...emptyProgress(),called:[word]};assert.equal(validProgress(g,seed,old),true);const turn={round:0,index:0,marked:true,calledCount:1};const next=studentMark(g,seed,old,turn);assert.deepEqual(next.studentMarks,[0]);assert.deepEqual(next.teacherMarks,[]);assert.equal(validProgress(g,seed,next),true);assert.equal(studentMark(g,seed,old,{...turn,index:1}),old);assert.equal(studentMark(g,seed,old,{...turn,round:1}),old);assert.equal(studentMark(g,seed,next,{...turn,marked:false}),next);});

test('empty manual rows are ignored during play, but incomplete and duplicate rows are reported',()=>{const raw={...g,mode:'pictures',pairs:[...g.pairs.map(([word])=>[word,'🐱']),['',''],[' ',' ']]};const block={game:raw};assert.equal(gameConfig(block,true).pairs.length,11);const play=gameConfig(block);assert.equal(play.pairs.length,9);assert.equal(validConfig(play),true);assert.equal(gameIssues(raw).count,9);assert.equal(boards(play,'lesson:one',0).teacher.length,9);const bad={...raw,pairs:[...raw.pairs,['word 1',''],['','🐶']]};assert.deepEqual(gameIssues(bad).missingPicture,[12]);assert.deepEqual(gameIssues(bad).missingWord,[13]);assert.deepEqual(gameIssues(bad).duplicate,[12]);assert.equal(validConfig(gameConfig({game:bad})),false);});

test('optional Bingo lives count invalid student selections once and reset with new round',()=>{const config={...g,lives:true},seed='lives';const card=boards(config,seed,0).student;const initial={...emptyProgress(),called:[card[0][0]]};const wrong={round:0,index:1,marked:true,mistake:true,calledCount:1,attempt:1};const next=studentMark(config,seed,initial,wrong);assert.equal(next.studentMistakes,1);assert.deepEqual(next.studentMarks,[]);assert.equal(validProgress(config,seed,next),true);assert.equal(studentMark(config,seed,next,wrong),next);assert.equal(studentMark(config,seed,initial,{...wrong,index:0}),initial);assert.equal(studentMark(config,seed,initial,{...wrong,calledCount:2}),initial);assert.equal(studentMark(g,seed,initial,wrong),initial);assert.equal(studentMark(config,seed,{...next,studentMistakes:5},{...wrong,attempt:6}).studentMistakes,5);assert.equal(emptyProgress(1).studentMistakes??0,0);assert.equal(validProgress(config,seed,{...next,studentMistakes:6}),false);});

test('guarded Bingo uses authenticated sender, not recipient identity',()=>{assert.equal(acceptsGameSender({role:'teacher',studentId:null},true,'student-a'),true);assert.equal(acceptsGameSender({role:'teacher',studentId:'student-a'},true,'student-a'),false);assert.equal(acceptsGameSender({role:'student',studentId:'student-a'},false,'student-a'),true);assert.equal(acceptsGameSender({role:'student',studentId:'student-b'},false,'student-a'),false);assert.equal(acceptsGameSender({role:'student',studentId:'unknown'},false,'unknown'),false);});

test('listening and lives require the latest word, including previously called distractors',()=>{
 const seed='latest-word';
 for(const config of [{...g,listenOnly:true,lives:true},{...g,listenOnly:false,lives:true},{...g,listenOnly:true,lives:false}]){
  const card=boards(config,seed,0).student;
  const old={...emptyProgress(),called:[card[0][0],card[1][0],card[2][0]],studentMarks:[0]};
  const turn={round:0,index:1,marked:true,calledCount:3};
  assert.equal(studentMark(config,seed,old,turn),old,'previous unmarked word must not get a tick');
  const error=studentMark(config,seed,old,{...turn,mistake:true,attempt:1});
  assert.equal(error.studentMistakes??0,config.lives?1:0);
  assert.deepEqual(error.studentMarks,[0]);
  assert.equal(studentMark(config,seed,error,{...turn,index:0,mistake:true,attempt:2}),error,'already marked cell must be inert');
  assert.equal(studentMark(config,seed,error,{...turn,index:2,calledCount:2}),error,'stale turn must not count');
  const correct=studentMark(config,seed,error,{...turn,index:2});
  assert.deepEqual(correct.studentMarks,[0,2]);
  assert.equal(correct.studentMistakes??0,error.studentMistakes??0);
  assert.equal(validProgress(config,seed,correct),true);
 }
 const classic={...g,listenOnly:false,lives:false},card=boards(classic,seed,0).student;
 const old={...emptyProgress(),called:[card[0][0],card[1][0]]};
 assert.deepEqual(studentMark(classic,seed,old,{round:0,index:0,marked:true}).studentMarks,[0]);
});
