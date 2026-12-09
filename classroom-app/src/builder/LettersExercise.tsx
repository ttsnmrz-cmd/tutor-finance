import {validHintIcon} from '../planning/hintIcon';
import {AuthorHelp} from './AuthorHelp';
import {useState} from 'react';
import type {Block} from '../planning/model';
import {t} from '../i18n';
import {CompactTextInput,ChoiceLabelEditor} from './ChoiceLabelEditor';
import {formatOf,formatPatch} from './textFormatting';
import {SentencePreview} from './SentenceExercise';
import {blankLetterWord,letterSentence,type LetterItem} from './letterData';

export function LettersEditor({block,onChange}:{block:Block;onChange:(b:Block)=>void}){
 const items=block.items as LetterItem[];
 const [bulk,setBulk]=useState(false),[draft,setDraft]=useState('');const ru=document.documentElement.lang==='ru';
 const sync=(value:string)=>{setDraft(value);const available=[...items];onChange({...block,items:value.split('\n').map(line=>{const [word,...hint]=line.split(' | ');const expected=word.trim(),prompt=hint.join(' | ').trim();const j=available.findIndex(i=>(i.expected||'')===expected&&i.prompt===prompt);return j>=0?available.splice(j,1)[0]:{...blankLetterWord(),expected,prompt};})});};
 const update=(id:string,field:'prompt'|'expected',value:string,html?:string)=>onChange({...block,items:items.map(i=>i.letterWordId===id?{...i,...(field==='prompt'?formatPatch(i,'prompt',value,html||''):{}),[field]:value}:i)});
 return <div className="mb-letters-editor">
 
 <div className="mb-tf-buttons" role="group" style={{marginBottom:12}}><button type="button" aria-pressed={!bulk} onClick={()=>setBulk(false)}>{ru?'Ручной ввод':'Manual Input'}</button><button type="button" aria-pressed={bulk} onClick={()=>{if(!bulk){setDraft(items.map(i=>(i.expected||'')+(i.prompt?' | '+i.prompt:'')).join('\n'));setBulk(true);}}}>{ru?'Массовый ввод':'Bulk Edit'}</button><AuthorHelp text={t('letters.shuffleHint')}/></div>
 {bulk?<label className="mb-field">{ru?'Слово | подсказка (необязательно), по одному на строку':'Word | optional hint, one per line'}<textarea rows={8} value={draft} onChange={e=>sync(e.target.value)}/></label>:<>
 {items.map((item,index)=><div className="mb-letter-word-row" key={item.letterWordId}><span>{index+1}{validHintIcon(item.hintIcon)&&<span className="mb-sentence-hint-icon" data-hint-icon="true">{item.hintIcon}</span>}</span><CompactTextInput label={t('letters.word')+' '+(index+1)} placeholder={t('columns.enterWord')} value={item.expected||''} onChange={text=>update(item.letterWordId,'expected',text)}/><ChoiceLabelEditor plainOnly label={t('letters.hint')+' '+(index+1)} placeholder={t('letters.hint')} value={item.prompt} html={formatOf(item,'prompt',item.prompt)} onChange={(value,html)=>update(item.letterWordId,'prompt',value,html)}/><button aria-label={t('vocabulary.deleteWord')+' '+(index+1)} onClick={()=>{if(!(item.expected||item.prompt).trim()||confirm(t('columns.deleteWordConfirm')))onChange({...block,items:items.filter(i=>i.letterWordId!==item.letterWordId)});}}>×</button></div>)}
 <button className="mb-add-column" onClick={()=>onChange({...block,items:[...items,blankLetterWord()]})}>+ {t('vocabulary.addWord')}</button>
 </>}
 
 {items.some(i=>/\s/.test((i.expected||'').trim()))&&<p role="alert">{t('letters.rowHint')}</p>}
 </div>;
}
export function LettersPreview({block,teacherHints=false}:{block:Block;teacherHints?:boolean}){const items=block.items as LetterItem[];return <SentencePreview block={{...block,items:items.map(letterSentence)}} variant="letters" teacherHints={teacherHints}/>;}
