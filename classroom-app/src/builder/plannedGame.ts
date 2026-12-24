import {eligibleWords,type SetLink,type SourceSelection} from './gameSources.ts';
import type {Block} from '../planning/model.ts';
export type BingoConfig={kind:'bingo';sources?:SetLink[];pairs:string[][];size:3|4|5;mode:'words'|'pictures';goal:'line'|'full';listenOnly:boolean;lives?:boolean};
export type GameBlock=Block&{choiceMode:'game';game:BingoConfig};
export type GameProgress={round:number;called:string[];teacherMarks:number[];studentMarks:number[];studentMistakes?:number;finished?:boolean};
export type GameTurn={round:number;index:number;marked:boolean;mistake?:true;calledCount?:number;attempt?:number};
export const MAX_MISTAKES=5;
export const defaultGame=():BingoConfig=>({kind:'bingo',pairs:[],size:3,mode:'words',goal:'line',listenOnly:true});
export function isGame(block:Block):block is GameBlock{return block.type==='text'&&(block as Partial<GameBlock>).choiceMode==='game';}
// Two-column cache for portable Exchange and frozen sessions. The links own future edits.
export function linkedBingo({pool,sources}:SourceSelection){
 const byWord=new Map<string,string[]>();
 for(const [word,image=''] of pool){
  const key=word.normalize('NFKC').trim().toLowerCase();
  if(key&&(!byWord.has(key)||(!byWord.get(key)![1].trim()&&image.trim())))byWord.set(key,[word.trim(),image]);
 }
 return {sources,pairs:[...byWord.values()]};
}
export function gameConfig(block:Block,includeBlank=false):BingoConfig{
 const g=(block as Partial<GameBlock>).game??defaultGame();
 // Manual input keeps its empty editing rows, but those rows are not game entries.
 if(includeBlank||!validConfig(g,false))return g;
 if(g.sources?.length)return {...g,pairs:eligibleWords(g.pairs,g.mode).pairs.map(([word,image])=>[word,image])};
 return {...g,pairs:g.pairs.filter(p=>p.some(v=>v.trim()))};
}
export function gameIssues(g:BingoConfig){
 const required=g.size*g.size,missingWord:number[]=[],missingPicture:number[]=[],duplicate:number[]=[],seen=new Set<string>(),complete=new Set<string>();
 if(!validConfig(g,false))return {required,count:0,missingWord,missingPicture,duplicate,invalid:true};
 g.pairs.forEach((p,i)=>{
  if(!p.some(v=>v.trim()))return;
  const word=p[0].normalize('NFKC').trim().toLowerCase();
  if(!word)missingWord.push(i+1);
  if(g.mode==='pictures'&&!p[1].trim())missingPicture.push(i+1);
  if(word){if(seen.has(word))duplicate.push(i+1);seen.add(word);}
  if(word&&(g.mode==='words'||p[1].trim()))complete.add(word);
 });
 return {required,count:complete.size,missingWord,missingPicture,duplicate,invalid:false};
}
export function parsePairs(value:string):string[][]{return value.split(/\r?\n/).map(line=>{const [word,...picture]=line.split('|');return [word.trim(),picture.join('|').trim()];}).filter(p=>p.some(Boolean));}
// Vocabulary Sets stores uploaded pictures as bounded WebP thumbnails.
function validPicture(value:unknown){
 return typeof value==='string'&&(value.length<=512||
  (value.length<=24000&&/^data:image\/webp;base64,UklGR[A-Za-z0-9+/]+={0,2}$/.test(value)));
}
export function validConfig(value:unknown,ready=true):value is BingoConfig{
 if(!value||typeof value!=='object')return false;
 const g=value as BingoConfig;
 if(g.sources!==undefined&&(!Array.isArray(g.sources)||g.sources.some(s=>!s||typeof s.id!=='string'||!s.id||typeof s.name!=='string'||!Number.isInteger(s.count))))return false;
 if(g.kind!=='bingo'||![3,4,5].includes(g.size)||!['words','pictures'].includes(g.mode)||!['line','full'].includes(g.goal)||typeof g.listenOnly!=='boolean'||(g.lives!==undefined&&typeof g.lives!=='boolean')||!Array.isArray(g.pairs)||g.pairs.length>100)return false;
 if(!g.pairs.every(p=>Array.isArray(p)&&p.length===2&&typeof p[0]==='string'&&p[0].length<=512&&validPicture(p[1])))return false;
 if(!ready)return true;
 return g.pairs.length>=g.size*g.size&&g.pairs.every(p=>p[0].trim()&&(g.mode==='words'||p[1].trim()))&&new Set(g.pairs.map(p=>p[0].normalize('NFKC').trim().toLowerCase())).size===g.pairs.length;
}
export const emptyProgress=(round=0):GameProgress=>({round,called:[],teacherMarks:[],studentMarks:[]});
function shuffle<T>(input:T[],seed:string){let n=2166136261;for(let i=0;i<seed.length;i++)n=Math.imul(n^seed.charCodeAt(i),16777619);const out=[...input];for(let i=out.length-1;i>0;i--){n=(Math.imul(n,1664525)+1013904223)>>>0;const j=n%(i+1);[out[i],out[j]]=[out[j],out[i]];}return out;}
export function boards(g:BingoConfig,seed:string,round:number){const n=g.size*g.size;const teacher=shuffle(g.pairs,seed+':'+round+':teacher').slice(0,n);let student=shuffle(g.pairs,seed+':'+round+':student').slice(0,n);if(student.length>1&&student.every((p,i)=>p[0]===teacher[i][0]))student=[...student.slice(1),student[0]];return {teacher,student};}
export function validProgress(g:BingoConfig,seed:string,value:unknown):value is GameProgress{
 if(!value||typeof value!=='object'||!validConfig(g))return false;
 const p=value as GameProgress;
 if(!Number.isSafeInteger(p.round)||p.round<0||!Array.isArray(p.called)||p.called.length>g.pairs.length||new Set(p.called).size!==p.called.length||!p.called.every(w=>g.pairs.some(pair=>pair[0]===w)))return false;
 if(p.finished!==undefined&&(typeof p.finished!=='boolean'||p.finished&&p.called.length!==g.pairs.length))return false;
 if(p.studentMistakes!==undefined&&(!Number.isSafeInteger(p.studentMistakes)||p.studentMistakes<0||p.studentMistakes>MAX_MISTAKES||(!g.lives&&p.studentMistakes!==0)))return false;
 const b=boards(g,seed,p.round);
 return (['teacher','student'] as const).every(role=>{const m=role==='teacher'?p.teacherMarks:p.studentMarks;return Array.isArray(m)&&m.length<=b[role].length&&new Set(m).size===m.length&&m.every(i=>Number.isInteger(i)&&i>=0&&i<b[role].length&&p.called.includes(b[role][i][0]));});
}
// A delayed state packet must not rewind the active draw or revive an old round.
// Equal draw counts are accepted so the teacher can acknowledge/correct an optimistic turn.
export function acceptsGameProgress(current:GameProgress,next:GameProgress):boolean{
 if(next.round!==current.round)return next.round>current.round;
 return next.called.length>=current.called.length&&current.called.every((word,i)=>word===next.called[i])&&(!current.finished||next.finished===true);
}
// A final draw remains answerable until matched, absent from the card, or explicitly ended.
export function bingoRoundComplete(called:string[],pool:string[][],card:string[][],marks:number[],finished?:boolean,mistakes?:number){
 if(mistakes!==undefined&&mistakes>=MAX_MISTAKES)return true;
 if(!called.length||called.length!==pool.length)return false;
 const index=card.findIndex(pair=>pair[0]===called[called.length-1]);
 return !!finished||index<0||marks.includes(index);
}
// Only the latest draw can earn a new mark in any Bingo mode.
export function canMarkBingoWord(called:string[],word:string){return called.length>0&&called[called.length-1]===word;}
export function studentMark(g:BingoConfig,seed:string,p:GameProgress,turn:GameTurn):GameProgress{
 if(turn.round!==p.round||typeof turn.marked!=='boolean'||!Number.isInteger(turn.index))return p;
 const card=boards(g,seed,p.round).student;
 if(bingoRoundComplete(p.called,g.pairs,card,p.studentMarks,p.finished,g.lives?p.studentMistakes:undefined))return p;
 const word=card[turn.index]?.[0];if(!word)return p;
 const correct=canMarkBingoWord(p.called,word);
 if(turn.calledCount!==p.called.length)return p;
 if(turn.mistake!==undefined){
  const count=p.studentMistakes??0;
  if(turn.mistake!==true||!g.lives||!p.called.length||correct||p.studentMarks.includes(turn.index)||!turn.marked||turn.calledCount!==p.called.length||turn.attempt!==count+1||count>=MAX_MISTAKES)return p;
  return {...p,studentMistakes:count+1};
 }
 if(p.studentMarks.includes(turn.index))return p;
 if(!correct||!turn.marked)return p;
 const marks=p.studentMarks.filter(i=>i!==turn.index);if(turn.marked)marks.push(turn.index);return {...p,studentMarks:marks};
}

// The gateway overwrites role and studentId with authenticated sender identity.
export function acceptsGameSender(payload:{role?:unknown;studentId?:unknown},studentMode:boolean,studentId:string|undefined){return studentMode?payload.role==='teacher'&&payload.studentId===null:payload.role==='student'&&!!studentId&&studentId!=='unknown'&&payload.studentId===studentId;}

// Only accept readiness for game blocks in the authenticated student's reported exercise group.
export function readBingoReadyIds(value:unknown,allowed:readonly string[]):string[]{
 if(!Array.isArray(value)||!value.every(id=>typeof id==='string'))return [];
 const ready=new Set(value);return allowed.filter(id=>ready.has(id));
}
