import {useState,useLayoutEffect,useRef,type ReactNode} from 'react';
import {RichTextField} from './RichTextField';
import {labelMarkdown,literalPasteKey,clipboardMarkup} from './richClipboard';

export function CompactTextInput({label,value,onChange,placeholder}:{label:string;value:string;onChange:(value:string)=>void;placeholder?:string}){const ref=useRef<HTMLTextAreaElement>(null);useLayoutEffect(()=>{const el=ref.current;if(!el)return;const fit=()=>{el.style.height='0px';el.style.height=Math.max(40,el.scrollHeight+2)+'px';};fit();const observer=new ResizeObserver(()=>{if(el.clientWidth!==Number(el.dataset.width)){el.dataset.width=String(el.clientWidth);fit();}});observer.observe(el);return()=>observer.disconnect();},[value]);return <textarea ref={ref} aria-label={label} placeholder={placeholder} rows={1} value={value} onChange={e=>onChange(e.target.value)}/>;}

export function ChoiceLabelEditor({label,value,html,onChange,placeholder,plainInput}:{label:string;value:string;html?:string;onChange:(value:string,html:string|undefined)=>void;placeholder?:string;plainInput?:ReactNode}){
 const [open,setOpen]=useState(!!html),literalPaste=useRef(false);
 const ru=document.documentElement.lang.startsWith('ru');
 return <div className="mb-choice-label-editor" onKeyDownCapture={e=>{literalPaste.current=literalPasteKey(e);}} onKeyUpCapture={()=>{literalPaste.current=false;}} onBlurCapture={()=>{literalPaste.current=false;}} onPasteCapture={e=>{
  const literal=literalPaste.current;literalPaste.current=false;
  if(open||html||literal)return;
  const target=e.target;
  if(!(target instanceof HTMLTextAreaElement||target instanceof HTMLInputElement)||target.selectionStart===null||target.selectionEnd===null)return;
  if(clipboardMarkup(e.clipboardData.getData('text/html')))return;
  const parsed=labelMarkdown(e.clipboardData.getData('text/plain'));if(!parsed)return;
  const before=target.value.slice(0,target.selectionStart),after=target.value.slice(target.selectionEnd);
  const wrapper=document.createElement('div'),fragment=document.createElement('template');fragment.innerHTML=parsed.html;
  wrapper.append(document.createTextNode(before),fragment.content,document.createTextNode(after));
  e.preventDefault();e.stopPropagation();onChange(before+parsed.plain+after,wrapper.innerHTML);setOpen(true);
 }} style={{display:'grid',gridTemplateColumns:'minmax(0,1fr) auto',alignItems:'start',gap:4,minWidth:0}}>
  {open?<RichTextField inlineLabel compact hideLabel label={label} value={value} html={html} onChange={onChange}/>:(plainInput??<CompactTextInput label={label} placeholder={placeholder} value={value} onChange={value=>onChange(value,undefined)}/>)}
  <button type="button" aria-label={(ru?'Форматирование: ':'Format: ')+label} title={ru?'Форматирование':'Formatting'} aria-expanded={open} onClick={()=>setOpen(v=>!v)} style={{width:32,minWidth:32,padding:0}}>Aa</button>
 </div>;
}
