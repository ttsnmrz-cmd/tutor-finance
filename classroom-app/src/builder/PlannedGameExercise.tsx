import {createContext,useContext,useState,useRef,useCallback} from 'react';
import {t,useLanguage} from '../i18n';
import type {Block} from '../planning/model';
import {Bingo,type BingoState} from './Bingo';
import type {VocabularySet} from './VocabularySets';
import {EmojiPicker} from './EmojiPicker';
import {supabase} from '../supabase';
import './planned-game-editor.css';
import {FormattedText,formatOf} from './textFormatting';
import {LiveAnswerContext} from './liveAnswers';
import {boards,emptyProgress,gameConfig,gameIssues,parsePairs,validConfig,validProgress,studentMark,canMarkBingoWord,MAX_MISTAKES,type GameTurn,type BingoConfig,type GameProgress,type GameBlock} from './plannedGame';
import './fillers.css';
export type PlannedGameContextValue={seed:string;live:boolean;student:boolean;readOnly:boolean;states:Record<string,GameProgress>;readyIds?:readonly string[];setReady?:(id:string,ready:boolean)=>void;update:(id:string,next:GameProgress,turn?:GameTurn)=>void};
export const PlannedGameContext=createContext<PlannedGameContextValue|null>(null);
function GameValidation({config,rowNumbers}:{config:BingoConfig;rowNumbers?:number[]}){
 const lang=useLanguage(),issues=gameIssues(config);
 if(issues.invalid)return <p className="mb-help" role="status">{t('game.invalid')}</p>;
 const labels={en:{row:'Row',word:'Missing word',picture:'Missing picture',duplicate:'Duplicate word'},ru:{row:'Строка',word:'Нет слова',picture:'Нет картинки',duplicate:'Повтор слова'},pl:{row:'Wiersz',word:'Brak słowa',picture:'Brak obrazka',duplicate:'Powtórzone słowo'}}[lang];
 const problemRows=[...new Set([...issues.missingWord,...issues.missingPicture,...issues.duplicate])].sort((a,b)=>a-b);
 return <div className="mb-help pp-game-validation" role="status">{issues.count<issues.required&&<span>{t('game.addMinimumWords').replace('{count}',String(issues.required))} ({issues.count} / {issues.required})</span>}{problemRows.map(n=>{
  const word=config.pairs[n-1][0].trim();
  const reasons=[issues.missingWord.includes(n)&&labels.word,issues.missingPicture.includes(n)&&labels.picture,issues.duplicate.includes(n)&&labels.duplicate].filter(Boolean).join('; ');
  return <span key={n}>{labels.row} {rowNumbers?.[n-1]??n}{word?' — '+word:''}: {reasons}</span>;
 })}</div>;
}
export function PlannedGameEditor({block,onChange}:{block:Block;onChange:(b:Block)=>void}){
 const lang=useLanguage();const g=gameConfig(block,true);
 const [bulk,setBulk]=useState(false),[raw,setRaw]=useState(''),[setsOpen,setSetsOpen]=useState(false),[sets,setSets]=useState<VocabularySet[]|null>(null),[loading,setLoading]=useState(false),[loadError,setLoadError]=useState(false);
 const loadingRef=useRef(false);
 const patch=(p:Partial<BingoConfig>)=>onChange({...block,game:{...g,...p}} as GameBlock);
 const rows=g.pairs.length?g.pairs:[['','']];
 const serialize=(pairs:string[][])=>pairs.map(p=>p[0]+(p[1]?' | '+p[1]:'')).join('\n');
 function changeRow(index:number,field:number,value:string){patch({pairs:rows.map((p,i)=>i===index?p.map((v,j)=>j===field?value:v):p)});}
 function openBulk(){setRaw(serialize(g.pairs));setBulk(true);}
 function changeBulk(value:string){setRaw(value);patch({pairs:parsePairs(value)});}
 async function loadSets(){
  if(loadingRef.current)return;loadingRef.current=true;setLoading(true);setLoadError(false);
  try{const {data,error}=await supabase.from('vocabulary_sets').select('id,name,pairs').order('name');if(error)throw error;setSets((data||[]) as VocabularySet[]);}
  catch{setLoadError(true);}finally{loadingRef.current=false;setLoading(false);}
 }
 function toggleSets(){const next=!setsOpen;setSetsOpen(next);if(next&&sets===null)void loadSets();}
 function useSet(set:VocabularySet){if(g.pairs.some(p=>p.some(v=>v.trim()))&&!window.confirm(t('game.replaceWords')))return;const pairs=structuredClone(set.pairs);patch({pairs});setRaw(serialize(pairs));setSetsOpen(false);}
 const issues=gameIssues(g),count=issues.count;
 const parsedRows=bulk?raw.split(/\r?\n/).flatMap((line,i)=>parsePairs(line).length?[i+1]:[]):undefined;
 const bulkRows=parsedRows?.length===g.pairs.length?parsedRows:undefined;
 return <section className="pp-game-editor">
  <div className="pp-game-settings">
   <label>{t('game.kind')}<select value="bingo" onChange={()=>{}}><option value="bingo">Bingo</option></select></label>
   <label>{t('game.size')}<select value={g.size} onChange={e=>patch({size:Number(e.target.value) as BingoConfig['size']})}>{[3,4,5].map(n=><option key={n} value={n}>{n}×{n}</option>)}</select></label>
   <label>{t('game.mode')}<select value={g.mode} onChange={e=>patch({mode:e.target.value as BingoConfig['mode']})}><option value="words">{t('game.words')}</option><option value="pictures">{t('game.pictures')}</option></select></label>
   <label>{t('game.goal')}<select value={g.goal} onChange={e=>patch({goal:e.target.value as BingoConfig['goal']})}><option value="line">{t('game.line')}</option><option value="full">{t('game.full')}</option></select></label>
   <label className="pp-game-listen"><input type="checkbox" checked={!!g.lives} onChange={e=>patch({lives:e.target.checked})}/> {({en:'5 lives',ru:'5 жизней',pl:'5 żyć'}[lang])}</label>
   <label className="pp-game-listen"><input type="checkbox" checked={g.listenOnly} onChange={e=>patch({listenOnly:e.target.checked})}/> {t('game.listen')}</label>
  </div>
  <div className="pp-game-word-toolbar"><div className="mb-tf-buttons" role="group"><button type="button" aria-pressed={!bulk} onClick={()=>setBulk(false)}>{t('vocabulary.manual')}</button><button type="button" aria-pressed={bulk} onClick={()=>{if(!bulk)openBulk();}}>{t('vocabulary.bulk')}</button></div><button type="button" aria-expanded={setsOpen} onClick={toggleSets}>{t('game.sets')} {setsOpen?'▴':'▾'}</button></div>
  {setsOpen&&<div className="pp-game-set-list">{loading?<small role="status">{t('common.loading')}</small>:loadError?<div role="alert">{t('game.setLoadError')} <button type="button" onClick={()=>void loadSets()}>{t('common.retry')}</button></div>:sets?.length?sets.map(set=><button type="button" key={set.id} onClick={()=>useSet(set)}><span>{set.name}</span><small>{set.pairs.length}</small></button>):<small>{t('game.noSets')}</small>}</div>}
  {bulk?<label className="mb-field pp-game-bulk">{t('game.wordList')}<textarea aria-label={t('game.wordList')} rows={8} placeholder={'panther\nhoney | 🍯\nlion | 🦁'} value={raw} onChange={e=>changeBulk(e.target.value)}/></label>:<div className="pp-game-rows" data-pictures={g.mode==='pictures'}>
   <div className="pp-game-row pp-game-row-heading"><span>#</span><strong>{t('vocabulary.word')}</strong>{g.mode==='pictures'&&<strong>{t('game.pictures')}</strong>}<span/></div>
   {rows.map((p,i)=><div className="pp-game-row" key={i} data-word-error={issues.missingWord.includes(i+1)||issues.duplicate.includes(i+1)||undefined} data-picture-error={issues.missingPicture.includes(i+1)||undefined}><span>{i+1}.</span><input aria-invalid={issues.missingWord.includes(i+1)||issues.duplicate.includes(i+1)||undefined} aria-label={t('vocabulary.word')+' '+(i+1)} value={p[0]} maxLength={512} onChange={e=>changeRow(i,0,e.target.value)}/>{g.mode==='pictures'&&<EmojiPicker word={p[0]} value={p[1]} onChange={v=>changeRow(i,1,v)}/>}<button type="button" aria-label={t('exercise.deleteItem')+' '+(i+1)} title={t('exercise.deleteItem')} onClick={()=>patch({pairs:rows.filter((_,j)=>i!==j)})}>×</button></div>)}
   <button type="button" className="pp-game-add-word" disabled={rows.length>=100} onClick={()=>patch({pairs:[...rows,['','']]})}>+ {t('vocabulary.addWord')}</button>
  </div>}
  <div className="pp-game-word-status"><small>{count} / {g.size*g.size} · {t('game.minWords')}: {g.size*g.size}</small><small>{t('game.lessonSetHint')}</small></div>
  {!validConfig(gameConfig(block))&&<GameValidation config={g} rowNumbers={bulkRows}/>}
 </section>;
}
export function PlannedGamePreview({block}:{block:Block}){
 useLanguage();const context=useContext(PlannedGameContext),answers=useContext(LiveAnswerContext);
 const g=gameConfig(block),seed=(context?.seed||answers?.shuffleSeed||'preview')+':'+block.id;
 const [local,setLocal]=useState<GameProgress>(()=>emptyProgress());
 const candidate=context?.states[block.id]??local;
 const p=validProgress(g,seed,candidate)?candidate:emptyProgress();
 const student=context?.student??answers?.student??false,live=context?.live??false,readOnly=context?.readOnly??answers?.readOnly??false;
 const setReady=context?.setReady;
 const onStartedChange=useCallback((ready:boolean)=>setReady?.(block.id,ready),[setReady,block.id]);
 // Readiness and structural validity are different checks; an incomplete BingoConfig is still a BingoConfig.
 if(!Boolean(validConfig(g))){
  if(!validConfig(g,false))return <GameValidation config={g}/>;
  const issues=gameIssues(g),seen=new Set<string>();
  const entries=g.pairs.filter(([word,picture])=>{const key=word.normalize('NFKC').trim().toLowerCase();if(!key||seen.has(key)||(g.mode==='pictures'&&!picture.trim()))return false;seen.add(key);return true;});
  const card=Array.from({length:issues.required},(_,i)=>entries[i]??['—','']);
  const incomplete:BingoState={round:seed+':incomplete',pool:entries,size:g.size,mode:g.mode,goal:g.goal,listenOnly:g.listenOnly,teacher:card,student:card,teacherMarks:[],studentMarks:[],called:[]};
  return <div className="mb-fillers pp-planned-game">{(block.content.trim()||formatOf(block,'content',block.content))&&<div className="mb-student-text"><FormattedText text={block.content} html={formatOf(block,'content',block.content)}/></div>}<GameValidation config={gameConfig(block,true)}/><Bingo state={incomplete} studentMode={student} solo={!live} readOnly incomplete showSettings={false} mistakes={g.lives?0:undefined} onChange={()=>{}}/></div>;
 }
 const state:BingoState={...boards(g,seed,p.round),round:seed+':'+p.round,pool:g.pairs,size:g.size,mode:g.mode,goal:g.goal,listenOnly:g.listenOnly,called:p.called,teacherMarks:p.teacherMarks,studentMarks:p.studentMarks,finished:p.finished};
 function update(next:GameProgress,turn?:GameTurn){if(readOnly)return;if(context)context.update(block.id,next,turn);else setLocal(next);}
 function change(next:BingoState){const progress={...p,called:next.called||[],teacherMarks:next.teacherMarks,studentMarks:next.studentMarks,finished:next.finished};if(live&&student){const i=Array.from(new Set([...p.studentMarks,...next.studentMarks])).find(i=>p.studentMarks.includes(i)!==next.studentMarks.includes(i));if(i!==undefined)update(progress,{round:p.round,index:i,marked:next.studentMarks.includes(i),calledCount:p.called.length});}else update(progress);}
 function mistake(index:number){
  if(readOnly||!g.lives||(!student&&live)||!p.called.length||(p.studentMistakes??0)>=MAX_MISTAKES)return;
  const count=p.studentMistakes??0;
  if(student){const turn:GameTurn={round:p.round,index,marked:true,mistake:true,calledCount:p.called.length,attempt:count+1};const next=studentMark(g,seed,p,turn);if(next!==p)update(next,turn);}
  else if(!canMarkBingoWord(p.called,state.teacher[index]?.[0]))update({...p,studentMistakes:count+1});
 }
 return <div className="mb-fillers pp-planned-game">{(block.content.trim()||formatOf(block,'content',block.content))&&<div className="mb-student-text"><FormattedText text={block.content} html={formatOf(block,'content',block.content)}/></div>}<Bingo state={state} studentMode={student} solo={!live} readOnly={readOnly} showSettings={false} mirrorStudent={live&&!student} studentReady={live&&!student&&!readOnly?!!context?.readyIds?.includes(block.id):undefined} onStartedChange={onStartedChange} mistakes={g.lives?(p.studentMistakes??0):undefined} onMistake={mistake} onNewRound={()=>update(emptyProgress(p.round+1))} onChange={change}/></div>;
}
