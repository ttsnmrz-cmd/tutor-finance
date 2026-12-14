import {localizedExerciseType} from './exerciseTypeMessages';
import {useState,useRef,useLayoutEffect} from 'react';
import {bindPanelDrag} from '../materials/materialPanelDrag';
import {t,useLanguage} from '../i18n';
import type {Plan,Stage,Block} from '../planning/model';
import type {BuilderExerciseType} from './choiceData';
import type {ExerciseTypeOption} from './ExerciseTypeSelect';
import {localized} from '../planning/methodology';
import {stageMethodology} from '../planning/sectionDetails';
import {exerciseLabel} from './commands';
import '../planning/methodology.css';
import {SectionTimingEditor} from './LessonTiming';
export function SectionOverview({plan,section,scope,options,onAdd,onSelect,onTimingChange,onReorder}:{plan:Plan;section:Stage;scope:string;options:ExerciseTypeOption[];onAdd:(type?:BuilderExerciseType)=>void;onSelect:(block:Block)=>void;onTimingChange?:(minutes:number)=>void;onReorder?:(id:string,before?:string)=>void}){
 const locale=useLanguage(),key='pp:section-methodology:v1:'+scope;
 const [visible,setVisible]=useState(()=>{try{return localStorage.getItem(key)!=='off';}catch{return true;}});
 function toggle(){const next=!visible;setVisible(next);try{localStorage.setItem(key,next?'on':'off');}catch{}}
 const {guide,detail}=stageMethodology(section.name,section.homework);
 const blocks=plan.blocks.filter(b=>b.stage===section.id);
 const listRef=useRef<HTMLDivElement>(null),dragId=useRef<string|null>(null);
 const [drop,setDrop]=useState<{id:string;after:boolean}|null>(null);
 function targetAt(x:number,y:number){
  const el=document.elementFromPoint(x,y)?.closest<HTMLElement>('[data-overview-exercise]');
  if(!el||!listRef.current?.contains(el)||!el.dataset.overviewExercise||el.dataset.overviewExercise===dragId.current)return null;
  const r=el.getBoundingClientRect();
  const columns=getComputedStyle(listRef.current).gridTemplateColumns.split(' ').length;
  return {id:el.dataset.overviewExercise,after:columns>1?x>r.left+r.width/2:y>r.top+r.height/2};
 }
 function clearDrag(){dragId.current=null;setDrop(null);}
 const handlers=useRef({start:(id:string)=>{},move:(x:number,y:number)=>{},finish:(x:number,y:number)=>{},cancel:()=>{}});
 handlers.current={
  start:id=>{dragId.current=id;},
  move:(x,y)=>setDrop(targetAt(x,y)),
  finish:(x,y)=>{
   const id=dragId.current,target=targetAt(x,y);clearDrag();
   if(!id||!target||!onReorder)return;
   const remaining=blocks.filter(b=>b.id!==id),index=remaining.findIndex(b=>b.id===target.id);
   if(index<0)return;
   const before=remaining[index+(target.after?1:0)]?.id;
   if(blocks[blocks.findIndex(b=>b.id===id)+1]?.id===before)return;
   onReorder(id,before);
  },
  cancel:clearDrag
 };
 useLayoutEffect(()=>bindPanelDrag({
  root:()=>listRef.current,start:id=>handlers.current.start(id),move:(x,y)=>handlers.current.move(x,y),
  finish:(x,y)=>handlers.current.finish(x,y),cancel:()=>handlers.current.cancel()
 },{
  selector:'[data-overview-exercise][data-overview-reorderable="true"]',
  exclude:'input,select,textarea,a,[contenteditable=true]',
  id:row=>row.dataset.overviewExercise!,draggingAttribute:'data-overview-dragging'
 }),[]);
 function keyboardReorder(e:React.KeyboardEvent<HTMLButtonElement>,id:string){
  if(!onReorder||!e.altKey||!['ArrowUp','ArrowDown'].includes(e.key))return;
  e.preventDefault();
  const at=blocks.findIndex(b=>b.id===id),down=e.key==='ArrowDown';
  if(at<0||at+(down?1:-1)<0||at+(down?1:-1)>=blocks.length)return;
  onReorder(id,blocks[at+(down?2:-1)]?.id);
 }
 const recommended=(guide?.activities??[]).flatMap(label=>options.filter(o=>o.label===label));
 const suggestions=section.name==='Context & Exposure'&&!section.homework?[...recommended,...options.filter(o=>o.type==='gallery'&&!recommended.some(r=>r.type===o.type))]:recommended;
 const stageNumber=plan.stages.findIndex(s=>s.id===section.id)+1;
 return <div className="pp-section-overview">
  <div className="pp-section-overview-top"><small>{plan.framework!=='Custom'?plan.framework+' · ':''}{t('methodology.stage')} {stageNumber} · {t('methodology.exerciseCount')}: {blocks.length}</small><div className="pp-overview-top-actions"><button type="button" className="pp-overview-toggle" aria-expanded={visible} onClick={toggle}>{visible?(t('methodology.hideGuide')):(t('methodology.showGuide'))}</button><button type="button" className="primary pp-overview-add-top" onClick={()=>onAdd()}>+ {t('structure.addExercise')}</button></div></div>
  {onTimingChange&&<SectionTimingEditor plan={plan} section={section} onChange={onTimingChange}/>}
  {visible&&<div className="pp-overview-guide" aria-label={t('methodology.guide')}>
   <section><h3>{t('methodology.aim')}</h3><p>{guide?localized(guide.aim,locale):(t('methodology.customAim'))}</p></section>
   <section><h3>{t('methodology.teacherSteps')}</h3>{detail?<ol>{detail.steps.map((step,i)=><li key={i}>{localized(step,locale)}</li>)}</ol>:<p>{t('methodology.customSteps')}</p>}</section>
   {detail&&<section><h3>{t('methodology.avoid')}</h3><p>{localized(detail.avoid,locale)}</p></section>}
   {detail&&<section className="pp-overview-example"><h3>{t('methodology.exampleActivity')}</h3><p>{localized(detail.activity,locale)}</p><p lang="en" className="pp-example-text">{detail.example}</p>{detail.questions&&<ul lang="en">{detail.questions.map(q=><li key={q}>{q}</li>)}</ul>}</section>}
   {suggestions.length>0&&<section><h3>{t('methodology.suggestedTypes')}</h3><div className="pp-overview-exercises">{suggestions.map(o=><button type="button" key={o.type} data-recommended-type={o.type} onClick={()=>onAdd(o.type)}><span>{localizedExerciseType(o.label)}</span><span aria-hidden="true">＋</span></button>)}</div></section>}
  </div>}
  {blocks.length>0&&<section className="pp-overview-existing"><h3>{t('methodology.sectionExercises')}</h3><div ref={listRef} className="pp-overview-exercises">{blocks.map(b=><button key={b.id} type="button" data-overview-exercise={b.id} data-overview-reorderable={onReorder?'true':undefined} data-overview-drop={drop?.id===b.id?(drop.after?'after':'before'):undefined} aria-keyshortcuts={onReorder?'Alt+ArrowUp Alt+ArrowDown':undefined} onKeyDown={e=>keyboardReorder(e,b.id)} onClick={()=>onSelect(b)}><span>{b.title.trim()||localizedExerciseType(exerciseLabel(b))}</span><span className="pp-timing-estimate">{b.minutes>0?b.minutes+((' '+t('calendar.minutes'))):''} <span aria-hidden="true">›</span></span></button>)}</div></section>}
  <div className="pp-overview-actions"><button type="button" className="primary" onClick={()=>onAdd()}>+ {t('structure.addExercise')}</button></div>
 </div>;
}
