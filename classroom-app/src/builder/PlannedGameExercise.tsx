import {createContext,useContext,useState,useCallback} from 'react';
import {t,useLanguage} from '../i18n';
import type {Block} from '../planning/model';
import {Bingo,type BingoState} from './Bingo';
import {WordSource,WordStatus} from './WordSource';
import './planned-game-editor.css';
import {FormattedText,formatOf} from './textFormatting';
import {LiveAnswerContext} from './liveAnswers';
import {boards,emptyProgress,linkedBingo,gameConfig,gameIssues,validConfig,validProgress,studentMark,canMarkBingoWord,MAX_MISTAKES,type GameTurn,type BingoConfig,type GameProgress,type GameBlock} from './plannedGame';
import './fillers.css';
export type PlannedGameContextValue={seed:string;live:boolean;student:boolean;readOnly:boolean;states:Record<string,GameProgress>;readyIds?:readonly string[];setReady?:(id:string,ready:boolean)=>void;update:(id:string,next:GameProgress,turn?:GameTurn)=>void};
export const PlannedGameContext=createContext<PlannedGameContextValue|null>(null);
function GameValidation({config}:{config:BingoConfig}){
 return <WordStatus pool={config.pairs} mode={config.mode} required={config.size**2}/>;
}
export function PlannedGameEditor({block,onChange}:{block:Block;onChange:(b:Block)=>void}){
 const lang=useLanguage(),g=gameConfig(block,true);
 const [error,report]=useState('');
 const patch=(p:Partial<BingoConfig>)=>onChange({...block,game:{...g,...p}} as GameBlock);
 const issues=gameIssues(g);
 const legacy=!g.sources?.length&&g.pairs.length>0;
 return <section className="pp-game-editor">
  <WordSource pool={g.pairs} sources={g.sources||[]} mode={g.mode} required={g.size**2}
   onUse={selection=>{
    const linked=linkedBingo(selection);
    if(linked.pairs.length>100){report(t('ws.limit'));return;}
    if(!validConfig({...g,...linked},false)){report(t('sets.picturesOnly'));return;}
    if(legacy&&!window.confirm(t('game.replaceWords')))return;
    report('');patch(linked);
   }}/>
  {error&&<p role="alert">{error}</p>}
  {legacy&&<small>{t('ws.legacy')} · {g.pairs.length}</small>}
  {!!issues.duplicate.length&&<details className="pp-game-validation"><summary>{t('ws.duplicate')} · {issues.duplicate.length}</summary>
   {issues.duplicate.map(i=>g.pairs[i-1][0]).join(' · ')}</details>}
  <strong className="ws-settings">{t('ws.settings')}</strong>
  <div className="pp-game-settings">
   <label>{t('game.size')}<select value={g.size} onChange={e=>patch({size:Number(e.target.value) as BingoConfig['size']})}>{[3,4,5].map(n=><option key={n} value={n}>{n}×{n}</option>)}</select></label>
   <label>{t('game.mode')}<select value={g.mode} onChange={e=>patch({mode:e.target.value as BingoConfig['mode']})}><option value="words">{t('game.words')}</option><option value="pictures">{t('game.pictures')}</option></select></label>
   <label>{t('game.goal')}<select value={g.goal} onChange={e=>patch({goal:e.target.value as BingoConfig['goal']})}><option value="line">{t('game.line')}</option><option value="full">{t('game.full')}</option></select></label>
   <label className="pp-game-listen"><input type="checkbox" checked={!!g.lives} onChange={e=>patch({lives:e.target.checked})}/> {({en:'5 lives',ru:'5 жизней',pl:'5 żyć'}[lang])}</label>
   <label className="pp-game-listen"><input type="checkbox" checked={g.listenOnly} onChange={e=>patch({listenOnly:e.target.checked})}/> {t('game.listen')}</label>
  </div>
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
