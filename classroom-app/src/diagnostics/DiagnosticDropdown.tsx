import {BuilderDropdown,DropdownChevron} from '../builder/BuilderDropdown';

type Props={
 label:string;value:string;options:[string,string][];disabled?:boolean;
 onChange:(value:string)=>void;
};

export function DiagnosticDropdown({label,value,options,disabled,onChange}:Props){
 const current=options.find(([key])=>key===value)?.[1]??label;
 return <BuilderDropdown label={label===current?label:label+': '+current} value={value}
  disabled={disabled} onChange={onChange} minWidth={200}
  triggerClass="pp-diagnostic-picker" menuClass="pp-diagnostic-picker-menu"
  options={options.map(([type,name])=>({type,label:name,icon:
   <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    <circle cx="12" cy="12" r="9"/>{type===value&&<path d="m8 12 3 3 5-6"/>}
   </svg>
  }))}>
  <span>{current}</span><DropdownChevron/>
 </BuilderDropdown>;
}
