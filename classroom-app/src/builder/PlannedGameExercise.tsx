import {createContext,useContext,useState} from 'react';
import {t,useLanguage} from '../i18n';
import type {Block} from '../planning/model';
import {Bingo,type BingoState} from './Bingo';
import {VocabularySets} from './VocabularySets';
import {formatOf} from './textFormatting';
import {FormattedText,formatOf,sanitizeTeacherNoteHtml,ChoiceLabelText} from './textFormatting';
import {LiveAnswerContext} from './liveAnswers';
import {boards,emptyProgress,gameConfig,parsePairs,validConfig,validProgress,type BingoConfig,type GameProgress,type GameBlock} from './plannedGame';
import './fillers.css';
export type PlannedGameContextValue={seed:string;live:boolean;student:boolean;readOnly:boolean;states:Record<string,GameProgress>;update:(id:string,next:GameProgress,turn?:{round:number;index:number;marked:boolean})=>void};
export const PlannedGameContext=createContext<PlannedGameContextValue|null>(null);
export function PlannedGameEditor({block,onChange}:{block:Block;onChange:(b:Block)=>void}){
 useLanguage();const g=gameConfig(block),[sets,setSets]=useState(false),[raw,setRaw]=useState(()=>g.pairs.map(p=>p[0]+(p[1]?' | '+p[1]:'')).join('\n'));
 const patch=(p:Partial<BingoConfig>)=>onChange({...block,game:{...g,...p}} as GameBlock);
 return <section className="mb-fillers" style={{padding:0,display:'grid',gap:12}}>
 <label className="mb-field">{t('game.kind')}<select value="bingo" onChange={()=>{}}><option value="bingo">Bingo</option></select></label>
 <div className="mb-filler-settings" style={{display:'flex',gap:10,flexWrap:'wrap'}}>
 <label>{t('game.size')}<select value={g.size} onChange={e=>patch({size:Number(e.target.value) as BingoConfig['size']})}>{[3,4,5].map(n=><option key={n} value={n}>{n}×{n}</option>)}</select></label>
 <label>{t('game.mode')}<select value={g.mode} onChange={e=>patch({mode:e.target.value as BingoConfig['mode']})}><option value="words">{t('game.words')}</option><option value="pictures">{t('game.pictures')}</option></select></label>
 <label>{t('game.goal')}<select value={g.goal} onChange={e=>patch({goal:e.target.value as BingoConfig['goal']})}><option value="line">{t('game.line')}</option><option value="full">{t('game.full')}</option></select></label>
 <label><input type="checkbox" checked={g.listenOnly} onChange={e=>patch({listenOnly:e.target.checked})}/> {t('game.listen')}</label>
 <button type="button" onClick={()=>setSets(v=>!v)}>{t('game.sets')}</button></div>
 {sets&&<VocabularySets onPlay={set=>{const pairs=structuredClone(set.pairs);patch({pairs});setRaw(pairs.map(p=>p.join(' | ')).join('\n'));setSets(false);}}/>}
 <label className="mb-field">{t('game.wordList')}<textarea aria-label={t('game.wordList')} rows={6} value={raw} onChange={e=>{setRaw(e.target.value);patch({pairs:parsePairs(e.target.value)});}}/></label>
 <small>{g.pairs.length} / {g.size*g.size} · {t('game.minWords')}: {g.size*g.size}</small>
 {!validConfig(g)&&<p role="status">{t('game.invalid')}</p>}
 </section>;
}
export function PlannedGamePreview({block}:{block:Block}){
 useLanguage();const context=useContext(PlannedGameContext),answers=useContext(LiveAnswerContext);
 const g=gameConfig(block),seed=(context?.seed||answers?.shuffleSeed||'preview')+':'+block.id;
 const [local,setLocal]=useState<GameProgress>(()=>emptyProgress());
 const candidate=context?.states[block.id]??local;
 const p=validProgress(g,seed,candidate)?candidate:emptyProgress();
 const student=context?.student??answers?.student??false,live=context?.live??false,readOnly=context?.readOnly??answers?.readOnly??false;
 if(!validConfig(g))return <p role="status">{t('game.invalid')}</p>;
 const state:BingoState={...boards(g,seed,p.round),round:seed+':'+p.round,pool:g.pairs,size:g.size,mode:g.mode,goal:g.goal,listenOnly:g.listenOnly,called:p.called,teacherMarks:p.teacherMarks,studentMarks:p.studentMarks};
 function update(next:GameProgress,turn?:{round:number;index:number;marked:boolean}){if(readOnly)return;if(context)context.update(block.id,next,turn);else setLocal(next);}
 function change(next:BingoState){const progress={round:p.round,called:next.called||[],teacherMarks:next.teacherMarks,studentMarks:next.studentMarks};if(live&&student){const i=Array.from(new Set([...p.studentMarks,...next.studentMarks])).find(i=>p.studentMarks.includes(i)!==next.studentMarks.includes(i));if(i!==undefined)update(progress,{round:p.round,index:i,marked:next.studentMarks.includes(i)});}else update(progress);}
 return <div className="mb-fillers pp-planned-game">{(block.content.trim()||formatOf(block,'content',block.content))&&<div className="mb-student-text"><FormattedText text={block.content} html={formatOf(block,'content',block.content)}/></div>}{(!student||!live)&&!readOnly&&<button type="button" onClick={()=>update(emptyProgress(p.round+1))}>↻ {t('game.newRound')}</button>}<Bingo state={state} studentMode={student} solo={!live} readOnly={readOnly} showSettings={false} onChange={change}/></div>;
}
