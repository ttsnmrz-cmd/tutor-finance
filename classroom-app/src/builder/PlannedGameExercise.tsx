import {createContext,useContext,useState,useCallback} from 'react';
import {t,useLanguage} from '../i18n';
import type {Block} from '../planning/model';
import {Bingo,type BingoState} from './Bingo';
import {VocabularySets,type VocabularySet} from './VocabularySets';
import {vocabularyHref} from './vocabularyModel';
import './planned-game-editor.css';
import {FormattedText,formatOf} from './textFormatting';
import {LiveAnswerContext} from './liveAnswers';
import {boards,emptyProgress,gameConfig,gameIssues,validConfig,validProgress,studentMark,canMarkBingoWord,MAX_MISTAKES,type GameTurn,type BingoConfig,type GameProgress,type GameBlock} from './plannedGame';
import './fillers.css';
export type PlannedGameContextValue={seed:string;live:boolean;student:boolean;readOnly:boolean;states:Record<string,GameProgress>;readyIds?:readonly string[];setReady?:(id:string,ready:boolean)=>void;update:(id:string,next:GameProgress,turn?:GameTurn)=>void};
export const PlannedGameContext=createContext<PlannedGameContextValue|null>(null);
function GameValidation({config}:{config:BingoConfig}){
 const lang=useLanguage(),issues=gameIssues(config);
 if(issues.invalid)return <p className="mb-help" role="status">{t('game.invalid')}</p>;
 const labels={en:{count:'Complete unique entries',row:'Row',word:'Missing word',picture:'Missing picture',duplicate:'Duplicate word'},ru:{count:'Готовых уникальных слов',row:'Строка',word:'Нет слова',picture:'Нет картинки',duplicate:'Повтор слова'},pl:{count:'Gotowe unikalne słowa',row:'Wiersz',word:'Brak słowa',picture:'Brak obrazka',duplicate:'Powtórzone słowo'}}[lang];
 const problemRows=[...new Set([...issues.missingWord,...issues.missingPicture,...issues.duplicate])].sort((a,b)=>a-b);
 return <div className="mb-help pp-game-validation" role="status">{issues.count<issues.required&&<span>{labels.count}: {issues.count} / {issues.required}</span>}{problemRows.map(n=>{
  const word=config.pairs[n-1][0].trim();
  const reasons=[issues.missingWord.includes(n)&&labels.word,issues.missingPicture.includes(n)&&labels.picture,issues.duplicate.includes(n)&&labels.duplicate].filter(Boolean).join('; ');
  return <span key={n}>{labels.row} {n}{word?' — '+word:''}: {reasons}</span>;
 })}</div>;
}
export function PlannedGameEditor({block,onChange}:{block:Block;onChange:(b:Block)=>void}){
 const lang=useLanguage();const g=gameConfig(block,true);
 const [setsOpen,setSetsOpen]=useState(!g.pairs.length);
 const [sources,setSources]=useState<Pick<VocabularySet,'id'|'name'>[]>([]);
 const [setError,report]=useState('');
 const patch=(p:Partial<BingoConfig>)=>onChange({...block,game:{...g,...p}} as GameBlock);
 function useSet(set:VocabularySet,originals:VocabularySet[]){
  const pairs=set.pairs.map(([word,image])=>[word,image]);
  if(pairs.length>100){report(t('sets.size'));return;}
  if(!validConfig({...g,pairs},false)){report(t('sets.picturesOnly'));return;}
  if(g.pairs.some(p=>p.some(v=>v.trim()))&&!window.confirm(t('game.replaceWords')))return;
  patch({pairs});
  setSources(originals.map(({id,name})=>({id,name})));
  setSetsOpen(false);
  report('');
 }
 const {count}=gameIssues(g);
 return <section className="pp-game-editor">
  <div className="pp-game-settings">
   <label>{t('game.size')}<select value={g.size} onChange={e=>patch({size:Number(e.target.value) as BingoConfig['size']})}>{[3,4,5].map(n=><option key={n} value={n}>{n}×{n}</option>)}</select></label>
   <label>{t('game.mode')}<select value={g.mode} onChange={e=>patch({mode:e.target.value as BingoConfig['mode']})}><option value="words">{t('game.words')}</option><option value="pictures">{t('game.pictures')}</option></select></label>
   <label>{t('game.goal')}<select value={g.goal} onChange={e=>patch({goal:e.target.value as BingoConfig['goal']})}><option value="line">{t('game.line')}</option><option value="full">{t('game.full')}</option></select></label>
   <label className="pp-game-listen"><input type="checkbox" checked={!!g.lives} onChange={e=>patch({lives:e.target.checked})}/> {({en:'5 lives',ru:'5 жизней',pl:'5 żyć'}[lang])}</label>
   <label className="pp-game-listen"><input type="checkbox" checked={g.listenOnly} onChange={e=>patch({listenOnly:e.target.checked})}/> {t('game.listen')}</label>
  </div>
  <div className="pp-game-word-toolbar">
   <button type="button" className="vocab-primary" aria-expanded={setsOpen} onClick={()=>{setSetsOpen(!setsOpen);report('');}}>{t('game.sets')} {setsOpen?'▴':'▾'}</button>
   <a href={vocabularyHref(sources.length===1?sources[0].id:undefined)} target="_blank" rel="noopener">{t('game.manageSets')} ↗</a>
  </div>
  {setsOpen&&<VocabularySets pickerOnly initialIds={sources.map(s=>s.id)} onPlay={useSet}/>}
  {setError&&<p role="alert">{setError}</p>}
  {g.pairs.length>0&&<div className="pp-game-word-status">
   <strong>{sources.map(s=>s.name).join(' · ')||t('materials.vocabularySets')} · {count} / {g.size*g.size}</strong>
   <small>{t('game.lessonSetHint')}</small>
  </div>}
  {!validConfig(gameConfig(block))&&<GameValidation config={g}/>}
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
 if(!validConfig(g))return <GameValidation config={gameConfig(block,true)}/>;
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
