import type {ReactNode} from 'react';
import {t} from '../i18n';
import {BuilderDropdown,DropdownChevron} from './BuilderDropdown';
import {levels} from './vocabularyModel';
import './game-filters.css';

export type Scope={age:string;level:string};
export const anyScope:Scope={age:'all',level:'All'};
export const audiences=()=>({all:t('sets.all'),adults:t('materials.adults'),teens:t('materials.teens'),children:t('sets.children')});
export function audienceName(value:string){return audiences()[value as keyof ReturnType<typeof audiences>]||t('sets.all');}
export function matchesScope(scope:Scope,age='all',bands:string[]=[]){
 return (scope.age==='all'||age==='all'||scope.age===age)&&
  (scope.level==='All'||!bands.length||bands.includes(scope.level));
}
export function GameSelect({label,value,items,onChange,disabled=false}:{
 label:string;value:string;items:[string,string][];onChange:(value:string)=>void;disabled?:boolean
}){
 const selected=items.find(([id])=>id===value)?.[1]??value;
 return <BuilderDropdown label={label+' · '+selected} value={value} onChange={onChange} disabled={disabled}
  triggerClass="gf-select" menuClass="gf-menu" minWidth={186}
  options={items.map(([type,name])=>({type,label:name,icon:null}))}>
  <span>{selected}</span><DropdownChevron/>
 </BuilderDropdown>;
}

export function GameFilters({scope,onChange,disabled,children}:{
 scope:Scope;onChange:(value:Scope)=>void;disabled?:boolean;children?:ReactNode
}){
 return <div className="game-filters">
  <div data-filter="age"><GameSelect label={t('filter.age')} value={scope.age} disabled={disabled}
   items={Object.entries(audiences())} onChange={age=>onChange({...scope,age})}/></div>
  <div data-filter="level"><GameSelect label={t('filter.level')} value={scope.level} disabled={disabled}
   items={['All',...levels].map(l=>[l,l==='All'?t('filter.levels'):l])} onChange={level=>onChange({...scope,level})}/></div>
  {children&&<div data-filter="set">{children}</div>}
 </div>;
}
