import {useRef} from 'react';
import './inline-title.css';

type Props = {
 label:string;
 value:string;
 onChange:(value:string)=>void;
 onCancel?:()=>void;
 placeholder?:string;
 lesson?:boolean;
};

export function InlineTitle({label,value,onChange,onCancel,placeholder,lesson}:Props){
 const original=useRef(value);
 return <label className="mb-inline-title">
  <input className={lesson?'mb-crumb-material-title':undefined} aria-label={label}
   title={value} placeholder={placeholder} maxLength={lesson?160:undefined} required={lesson}
   value={value} onFocus={()=>{original.current=value;}} onChange={e=>onChange(e.target.value)}
   onBlur={e=>{e.currentTarget.scrollLeft=0;}}
   onKeyDown={e=>{
    if(e.nativeEvent.isComposing || (e.key!=='Enter' && e.key!=='Escape'))return;
    e.preventDefault();
    e.stopPropagation();
    if(e.key==='Escape' && value!==original.current){
     onChange(original.current);
     onCancel?.();
    }
    e.currentTarget.blur();
   }}/>
  <span aria-hidden="true" className="mb-title-hint">
   <span>{value||placeholder}</span>
   <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
    <path d="M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4"/>
   </svg>
  </span>
 </label>;
}
