import {AuthorHelp} from './AuthorHelp';
import {useState} from 'react';
import type {Block} from '../planning/model';
import {ui} from '../i18n';
import {CompactTextInput,ChoiceLabelEditor} from './ChoiceLabelEditor';
import {formatOf,formatPatch} from './textFormatting';
import {bulkLabel,parseBulkLabel,serializeBulkLabel} from './structuredBulkMarkdown';
import {SentencePreview} from './SentenceExercise';
import {blankLetterWord,letterSentence,type LetterItem} from './letterData';

export function LettersEditor({block,onChange}:{block:Block;onChange:(b:Block)=>void}){
 const items=block.items as LetterItem[];
 const [bulk,setBulk]=useState(false),[draft,setDraft]=useState('');const ru=document.documentElement.lang==='ru';
 const sync=(value:string)=>{setDraft(value);const available=[...items];onChange({...block,items:value.split('\n').map(line=>{const [word,...hint]=line.split(' | ');const expected=word.trim(),source=hint.join(' | ').trim(),parsed=parseBulkLabel(source);const j=available.findIndex(i=>(i.expected||'')===expected&&(i.prompt===source||i.prompt===parsed.plain));const old=j>=0?available.splice(j,1)[0]:blankLetterWord();const label=j>=0&&(source===old.prompt||source===serializeBulkLabel(bulkLabel(old,'prompt',old.prompt)))?bulkLabel(old,'prompt',old.prompt):parsed;return {...old,expected,prompt:label.plain,...(label.html!==undefined?formatPatch(old,'prompt',label.plain,label.html):{})};})});};
 const update=(id:string,field:'prompt'|'expected',value:string,html?:string)=>onChange({...block,items:items.map(i=>i.letterWordId===id?{...i,...(field==='prompt'?formatPatch(i,'prompt',value,html||''):{}),[field]:value}:i)});
 return <div className="mb-letters-editor">
 
 <div className="mb-tf-buttons" role="group" style={{marginBottom:12}}><button type="button" aria-pressed={!bulk} onClick={()=>setBulk(false)}>{ru?'Ручной ввод':'Manual Input'}</button><button type="button" aria-pressed={bulk} onClick={()=>{if(!bulk){setDraft(items.map(i=>(i.expected||'')+(i.prompt?' | '+serializeBulkLabel(bulkLabel(i,'prompt',i.prompt)):'')).join('\n'));setBulk(true);}}}>{ru?'Массовый ввод':'Bulk Edit'}</button><AuthorHelp text={ui('Letters will be shuffled. The student builds each word. Hints are optional.')}/></div>
 {bulk?<label className="mb-field">{ru?'Слово | подсказка (необязательно), по одному на строку':'Word | optional hint, one per line'}<textarea rows={8} value={draft} onChange={e=>sync(e.target.value)}/></label>:<>
 {items.map((item,index)=><div className="mb-letter-word-row" key={item.letterWordId}><span>{index+1}</span><CompactTextInput label={ui('Word to build')+' '+(index+1)} placeholder={ui('Enter a word')} value={item.expected||''} onChange={text=>update(item.letterWordId,'expected',text)}/><ChoiceLabelEditor label={ui('Hint (optional)')+' '+(index+1)} placeholder={ui('Hint (optional)')} value={item.prompt} html={formatOf(item,'prompt',item.prompt)} onChange={(value,html)=>update(item.letterWordId,'prompt',value,html)}/><button aria-label={ui('Delete word')+' '+(index+1)} onClick={()=>{if(!(item.expected||item.prompt).trim()||confirm(ui('Delete this word?')))onChange({...block,items:items.filter(i=>i.letterWordId!==item.letterWordId)});}}>×</button></div>)}
 <button className="mb-add-column" onClick={()=>onChange({...block,items:[...items,blankLetterWord()]})}>+ {ui('Add word')}</button>
 </>}
 
 {items.some(i=>/\s/.test((i.expected||'').trim()))&&<p role="alert">{ui('Enter one word per row, without spaces.')}</p>}
 </div>;
}
export function LettersPreview({block,teacherHints=false}:{block:Block;teacherHints?:boolean}){const items=block.items as LetterItem[];return <SentencePreview block={{...block,items:items.map(letterSentence)}} variant="letters" teacherHints={teacherHints}/>;}
