import {useState} from 'react';
import {CompactTextInput} from './MatchingExercise';
import {RichTextField} from './RichTextField';

export function ChoiceLabelEditor({label,value,html,onChange,placeholder}:{label:string;value:string;html?:string;onChange:(value:string,html:string|undefined)=>void;placeholder?:string}){
 const [open,setOpen]=useState(!!html);
 const ru=document.documentElement.lang.startsWith('ru');
 return <div className="mb-choice-label-editor" style={{display:'grid',gridTemplateColumns:'minmax(0,1fr) auto',alignItems:'start',gap:4,minWidth:0}}>
  {open?<RichTextField inlineLabel compact hideLabel label={label} value={value} html={html} onChange={onChange}/>:<CompactTextInput label={label} placeholder={placeholder} value={value} onChange={value=>onChange(value,undefined)}/>}
  <button type="button" aria-label={(ru?'Форматирование: ':'Format: ')+label} title={ru?'Форматирование':'Formatting'} aria-expanded={open} onClick={()=>setOpen(v=>!v)} style={{width:32,minWidth:32,padding:0}}>Aa</button>
 </div>;
}
