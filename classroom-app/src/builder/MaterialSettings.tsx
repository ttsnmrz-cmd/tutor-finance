import {CoverButton} from './LessonCover';
import {LessonTimingSummary} from './LessonTiming';
import type {ReactNode} from 'react';
import {useRef,useState} from 'react';
import {ui,t,useLanguage} from '../i18n';
import {frameworkOrder,frameworkGuidance,localized,readFrameworkPrompt,writeFrameworkPrompt} from '../planning/methodology';
import type {Framework} from '../planning/model';
import '../planning/methodology.css';
import type {Plan} from '../planning/model';
type Topics=Plan&{topicTags?:string[];teacherNotes?:string};
const suggestions={grammar:['Present Simple','Past Simple','Present Perfect','Articles','Conditionals','Modal verbs','Passive voice','Reported speech'],vocabulary:['Work','Travel','Food','Health','Technology','Education','Environment','Feelings'],topic:['Daily life','Business English','Culture','Science','Hobbies','Current affairs','Communication','Nature']};
const parse=(text:string)=>text.split(/[,;\n]/).map(t=>t.trim()).filter(Boolean);
function Tags({label,values,options,onChange}:{label:string;values:string[];options:string[];onChange:(v:string[])=>void}){
 const [input,setInput]=useState(''),id=useRef('tags-'+crypto.randomUUID());
 function add(){const value=input.trim();if(!value)return;if(!values.some(t=>t.toLocaleLowerCase()===value.toLocaleLowerCase()))onChange([...values,value]);setInput('');}
 return <div className="mb-tag-field"><label htmlFor={id.current}>{label}</label><div className="mb-tag-control">{values.map((value,index)=><span className="mb-tag-chip" key={index} title={value}><span>{value}</span><button type="button" aria-label={t('materialSettings.removeTag')+' '+value} onClick={()=>onChange(values.filter((_,i)=>i!==index))}>×</button></span>)}<input id={id.current} aria-label={label} list={id.current+'-list'} value={input} placeholder={t('materialSettings.addTag')} onChange={e=>setInput(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'||e.key===','){e.preventDefault();add();}}} onBlur={add}/><datalist id={id.current+'-list'}>{options.filter(s=>!values.some(v=>v.toLowerCase()===s.toLowerCase())).map(s=><option key={s} value={s}/>)}</datalist></div><small>{t('materialSettings.tagHint')}</small></div>;
}
export function MaterialSettings({plan,onChange,notesKey,preferenceScope='',onSave,saveStatus,headingStart,headingEnd}:{headingStart?:ReactNode;headingEnd?:ReactNode;plan:Plan;onChange:(p:Plan)=>void;notesKey:string;preferenceScope?:string;onSave:()=>void;saveStatus:string}){
 const ru=useLanguage()==='ru';const [askFramework,setAskFramework]=useState(()=>readFrameworkPrompt(preferenceScope));
 const patch=(p:Partial<Topics>)=>onChange({...plan,...p});
 const [boot]=useState(()=>{try{const raw=localStorage.getItem(notesKey);if(raw){const saved=JSON.parse(raw);if(typeof saved.text!=='string'||!Number.isInteger(saved.revision))throw Error();return {raw,text:saved.text,error:''};}return {raw:null as string|null,text:typeof (plan as Topics).teacherNotes==='string'?(plan as Topics).teacherNotes!:'',error:''};}catch{return {raw:null as string|null,text:'',error:t('materialSettings.notesReadFailed')};}});
 const [notes,setNotes]=useState(boot.text),[error,setError]=useState(boot.error),raw=useRef(boot.raw),lastSaved=useRef(boot.text);
 function saveNotes(text:string){try{if(boot.error)throw Error('Teacher notes could not be read. Existing data has not been overwritten.');const current=localStorage.getItem(notesKey);if(current!==raw.current)throw Error('Teacher notes changed in another tab. Reopen Settings before editing.');const before=current?JSON.parse(current):null,next=JSON.stringify({schema:1,revision:(before?.revision||0)+1,text});localStorage.setItem(notesKey,next);raw.current=next;lastSaved.current=text;setError('');}catch(e){setError(ui((e as Error).message==='QuotaExceededError'?'Could not save teacher notes. Your text is still shown here.':(e as Error).name==='QuotaExceededError'?'Could not save teacher notes. Your text is still shown here.':(e as Error).message));}}
 const levels=['A1','A2','B1','B2','C1','C2'],ages=['Kids','Teens','Adults','All ages'];
 return <section className="mb-editor mb-settings mb-settings-simple" aria-label={t('materialSettings.title')}>
 {(headingStart||headingEnd)&&<div className="mb-editor-heading mb-material-control-heading">{headingStart}<h2>{t('materialSettings.title')}</h2>{headingEnd}</div>}
 <section className="mb-settings-section"><h2>{t('materialSettings.details')}</h2><div className="mb-settings-details">
 <label className="mb-field">{t('materials.cefrLevel')}<select aria-label={t('materials.cefrLevel')} value={plan.cefr} onChange={e=>patch({cefr:e.target.value})}><option value="">{t('materialSettings.notSpecified')}</option>{plan.cefr&&!levels.includes(plan.cefr)&&<option value={plan.cefr}>{plan.cefr}</option>}{levels.map(l=><option key={l} value={l}>{l}</option>)}</select></label>
 <label className="mb-field">{t('materialSettings.ageGroup')}<select aria-label={t('materialSettings.ageGroup')} value={plan.age} onChange={e=>patch({age:e.target.value})}><option value="">{t('materialSettings.notSpecified')}</option>{plan.age&&!ages.includes(plan.age)&&<option value={plan.age}>{plan.age}</option>}{ages.map(a=><option key={a} value={a}>{ui(a)}</option>)}</select></label>
 <label className="mb-field">{t('materialSettings.duration')}<input aria-label={t('materialSettings.duration')} type="number" min={0} max={180} step={1} value={plan.duration||''} onChange={e=>patch({duration:e.target.value===''?0:Number(e.target.value)})}/></label>
 </div></section>
 <section className="mb-settings-section"><h2>{ru?'Методика урока':'Lesson framework'}</h2><label className="mb-field">{ru?'Подход':'Approach'}<select value={plan.framework} onChange={e=>patch({framework:e.target.value as Framework})}>{frameworkOrder.map(id=><option key={id} value={id}>{localized(frameworkGuidance[id].label,ru)}</option>)}</select></label><p className="mb-help">{ru?'Изменение методики меняет рекомендации, но не структуру и упражнения урока.':'Changing the framework updates suggestions, not existing sections or exercises.'}</p><label className="pp-methodology-check"><input type="checkbox" checked={askFramework} onChange={e=>{setAskFramework(e.target.checked);writeFrameworkPrompt(preferenceScope,e.target.checked);}}/>{ru?'Предлагать выбор методики при создании материала в этом браузере':'Offer framework selection when creating materials in this browser'}</label></section>
 <section className="mb-settings-section"><CoverButton plan={plan} scope={preferenceScope} edit={onChange}/></section>
 <LessonTimingSummary plan={plan} onChange={onChange}/>
 <section className="mb-settings-section"><h2>{t('materialSettings.topicsTags')}</h2><Tags label={t('materialSettings.grammarTags')} values={parse(plan.grammar)} options={suggestions.grammar} onChange={values=>patch({grammar:values.join('\n')})}/><Tags label={t('materialSettings.vocabularyTags')} values={parse(plan.vocabulary)} options={suggestions.vocabulary} onChange={values=>patch({vocabulary:values.join('\n')})}/><Tags label={t('materialSettings.topicTags')} values={(plan as Topics).topicTags||[]} options={suggestions.topic} onChange={topicTags=>patch({topicTags})}/></section>
 <section className="mb-settings-section"><h2>{t('materialSettings.teacherNotes')}</h2><p className="mb-help">{t('materialSettings.privateNotesHint')}</p><textarea aria-label={t('materialSettings.teacherNotes')} className="mb-teacher-prep-notes" rows={4} value={notes} onChange={e=>{setNotes(e.target.value);saveNotes(e.target.value);}}/>{error&&<p role="alert">{error}</p>}</section>
 </section>;
}
