import {test} from 'node:test';
import assert from 'node:assert/strict';
import {acceptsGameSender,acceptsGameProgress,defaultGame,gameConfig,gameIssues,boards,emptyProgress,validConfig,validProgress,studentMark,bingoRoundComplete,parsePairs} from '../src/builder/plannedGame.ts';
const g={...defaultGame(),pairs:Array.from({length:9},(_,i)=>['word '+i,''])};
test('planned Bingo configuration, deterministic boards and separate game identities',()=>{assert.equal(validConfig(g),true);assert.equal(validConfig({...g,pairs:g.pairs.slice(0,8)}),false);assert.equal(validConfig({...g,pairs:[...g.pairs,['word 1','']]}),false);assert.deepEqual(parsePairs('cat | 🐱\ndog'),[['cat','🐱'],['dog','']]);assert.deepEqual(boards(g,'lesson:one',0),boards(g,'lesson:one',0));assert.notDeepEqual(boards(g,'lesson:one',0),boards(g,'lesson:two',0));assert.notDeepEqual(boards(g,'lesson:one',0),boards(g,'lesson:one',1));});
test('student marks only called cells in current round and cannot change teacher marks',()=>{const seed='lesson:one',word=boards(g,seed,0).student[0][0];const old={...emptyProgress(),called:[word]};assert.equal(validProgress(g,seed,old),true);const turn={round:0,index:0,marked:true,calledCount:1};const next=studentMark(g,seed,old,turn);assert.deepEqual(next.studentMarks,[0]);assert.deepEqual(next.teacherMarks,[]);assert.equal(validProgress(g,seed,next),true);assert.equal(studentMark(g,seed,old,{...turn,index:1}),old);assert.equal(studentMark(g,seed,old,{...turn,round:1}),old);assert.equal(studentMark(g,seed,next,{...turn,marked:false}),next);});

test('empty manual rows are ignored during play, but incomplete and duplicate rows are reported',()=>{const raw={...g,mode:'pictures',pairs:[...g.pairs.map(([word])=>[word,'🐱']),['',''],[' ',' ']]};const block={game:raw};assert.equal(gameConfig(block,true).pairs.length,11);const play=gameConfig(block);assert.equal(play.pairs.length,9);assert.equal(validConfig(play),true);assert.equal(gameIssues(raw).count,9);assert.equal(boards(play,'lesson:one',0).teacher.length,9);const bad={...raw,pairs:[...raw.pairs,['word 1',''],['','🐶']]};assert.deepEqual(gameIssues(bad).missingPicture,[12]);assert.deepEqual(gameIssues(bad).missingWord,[13]);assert.deepEqual(gameIssues(bad).duplicate,[12]);assert.equal(validConfig(gameConfig({game:bad})),false);});

test('optional Bingo lives count invalid student selections once and reset with new round',()=>{const config={...g,lives:true},seed='lives';const card=boards(config,seed,0).student;const initial={...emptyProgress(),called:[card[0][0]]};const wrong={round:0,index:1,marked:true,mistake:true,calledCount:1,attempt:1};const next=studentMark(config,seed,initial,wrong);assert.equal(next.studentMistakes,1);assert.deepEqual(next.studentMarks,[]);assert.equal(validProgress(config,seed,next),true);assert.equal(studentMark(config,seed,next,wrong),next);assert.equal(studentMark(config,seed,initial,{...wrong,index:0}),initial);assert.equal(studentMark(config,seed,initial,{...wrong,calledCount:2}),initial);assert.equal(studentMark(g,seed,initial,wrong),initial);assert.equal(studentMark(config,seed,{...next,studentMistakes:5},{...wrong,attempt:6}).studentMistakes,5);assert.equal(emptyProgress(1).studentMistakes??0,0);assert.equal(validProgress(config,seed,{...next,studentMistakes:6}),false);});

test('guarded Bingo uses authenticated sender, not recipient identity',()=>{assert.equal(acceptsGameSender({role:'teacher',studentId:null},true,'student-a'),true);assert.equal(acceptsGameSender({role:'teacher',studentId:'student-a'},true,'student-a'),false);assert.equal(acceptsGameSender({role:'student',studentId:'student-a'},false,'student-a'),true);assert.equal(acceptsGameSender({role:'student',studentId:'student-b'},false,'student-a'),false);assert.equal(acceptsGameSender({role:'student',studentId:'unknown'},false,'unknown'),false);});

test('all Bingo modes require the latest word, including previously called distractors',()=>{
 const seed='latest-word';
 for(const config of [{...g,listenOnly:true,lives:true},{...g,listenOnly:false,lives:true},{...g,listenOnly:true,lives:false},{...g,listenOnly:false,lives:false}]){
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
});

test('Bingo completion preserves final answer opportunity and ends only after match or explicit finish',()=>{
 const seed='finish',card=boards(g,seed,0).student,last=card[2][0];
 const called=[...g.pairs.map(p=>p[0]).filter(w=>w!==last),last];
 const p={...emptyProgress(),called,studentMarks:[0,1]};
 assert.equal(bingoRoundComplete(called.slice(0,-1),g.pairs,card,p.studentMarks),false);
 assert.equal(bingoRoundComplete(called,g.pairs,card,p.studentMarks),false);
 const next=studentMark(g,seed,p,{round:0,index:2,marked:true,calledCount:9});
 assert.equal(bingoRoundComplete(called,g.pairs,card,next.studentMarks),true);
 assert.equal(studentMark(g,seed,{...p,finished:true},{round:0,index:2,marked:true,calledCount:9}).studentMarks.length,2);
 assert.equal(validProgress(g,seed,{...p,finished:true}),true);
 assert.equal(validProgress(g,seed,{...p,called:called.slice(0,-1),finished:true}),false);
 assert.equal(bingoRoundComplete(called,g.pairs,card.filter(x=>x[0]!==last),[]),true);
 assert.equal(bingoRoundComplete([],g.pairs,card,[],emptyProgress(1).finished),false);
});

test('fifth mistake ends Bingo immediately, even before last draw; new round restores lives',()=>{
 const config={...g,lives:true},seed='game-over',card=boards(config,seed,0).student;
 const p={...emptyProgress(),called:[card[0][0]],studentMistakes:4};
 const next=studentMark(config,seed,p,{round:0,index:1,marked:true,mistake:true,calledCount:1,attempt:5});
 assert.equal(next.studentMistakes,5);
 assert.equal(bingoRoundComplete(next.called,config.pairs,card,next.studentMarks,next.finished,next.studentMistakes),true);
 assert.equal(studentMark(config,seed,next,{round:0,index:0,marked:true,calledCount:1}),next);
 assert.equal(studentMark(config,seed,next,{round:0,index:2,marked:true,mistake:true,calledCount:1,attempt:6}),next);
 assert.equal(validProgress(config,seed,next),true);
 const fresh=emptyProgress(1);
 assert.equal(bingoRoundComplete(fresh.called,config.pairs,card,fresh.studentMarks,fresh.finished,fresh.studentMistakes),false);
 assert.equal(fresh.studentMistakes??0,0);
});

test('delayed game states cannot rewind the spoken word or resurrect a round',()=>{
 const first={...emptyProgress(),called:['word 0']},second={...first,called:['word 0','word 1']};
 assert.equal(acceptsGameProgress(second,first),false);
 assert.equal(acceptsGameProgress(first,second),true);
 assert.equal(acceptsGameProgress(second,{...second,called:['word 0','word 2']}),false);
 assert.equal(acceptsGameProgress(second,{...second,studentMistakes:1}),true);
 assert.equal(acceptsGameProgress(second,emptyProgress(1)),true);
 assert.equal(acceptsGameProgress(emptyProgress(1),second),false);
});

test('Bingo accepts bounded Vocabulary Sets WebP thumbnails only in the picture column',()=>{
 const image='data:image/webp;base64,UklGR'+'A'.repeat(800);
 const config={...g,mode:'pictures',pairs:g.pairs.map(([word])=>[word,image])};
 assert.equal(validConfig(config),true);
 for(const pair of [[image,'cat'],['cat','x'.repeat(513)],['cat',image+'A'.repeat(24000)],['cat',image+'!']]){
  assert.equal(validConfig({...config,pairs:[pair,...config.pairs.slice(1)]}),false);
 }
});
