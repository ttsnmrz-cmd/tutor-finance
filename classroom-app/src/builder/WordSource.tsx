import {useState} from 'react';
import {t} from '../i18n';
import {anyScope,GameFilters,GameSelect} from './GameFilters';
import {VocabularySets,type VocabularySet} from './VocabularySets';

function themeName(value:string){
 const labels:Record<string,string>={Animals:t('filter.animals'),Food:t('filter.food'),Transport:t('filter.transport'),
  School:t('filter.school'),'Daily Routine':t('filter.routine'),Numbers:t('filter.number'),Custom:t('game.custom')};
 return labels[value]||value;
}
export function WordSource({themes,current,onTheme,onUse,initialIds=[],onOpen}:{
 themes:string[];current:string;onTheme:(name:string)=>void;initialIds?:string[];onOpen?:(open:boolean)=>void;
 onUse:(set:VocabularySet,originals:VocabularySet[])=>boolean|void
}){
 const [scope,setScope]=useState(anyScope);
 const [open,setOpen]=useState(false);
 const [ids,setIds]=useState(initialIds);
 function show(next:boolean){setOpen(next);onOpen?.(next);}
 const items:[string,string][]=themes.map(name=>[name,themeName(name)]);
 const active=ids.length||!themes.includes(current)?'active':current;
 if(active==='active'&&current)items.unshift(['active',ids.length?current:themeName(current)]);
 items.push(['saved',t('game.sets')]);
 return <div className="gf-source">
  <GameFilters scope={scope} onChange={next=>{setScope(next);show(true);}}>
   <GameSelect label={t('filter.words')} value={open?'saved':active} items={items} onChange={name=>{
    if(name==='saved')show(true);
    else{
     if(name!=='active'){setIds([]);onTheme(name);}
     show(false);
    }
   }}/>
  </GameFilters>
  {open&&<>
   <VocabularySets scope={scope} initialIds={ids} onPlay={(set,originals)=>{
    if(onUse(set,originals)===false)return;
    setIds(originals.map(s=>s.id));show(false);
   }}/>
   <button className="gf-close" type="button" onClick={()=>show(false)}>{t('common.cancel')}</button>
  </>}
 </div>;
}
