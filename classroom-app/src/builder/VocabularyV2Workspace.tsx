import {useLayoutEffect,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {QuickVocabularyV2} from './QuickVocabularyV2';
import {PersonalVocabularyV2} from './PersonalVocabularyV2';
import type {VocabularySource} from './vocabularyCapture';
import {useGroupLayout} from './PersonalGroupControls';
import {updateSection,type Section} from './personalGroupLayout';
import {wordKey,type ReferenceRow} from './vocabularyMeaningModel';

type Props={client:SupabaseClient;token:string;initialWord?:string;source?:VocabularySource;lookup:(word:string,signal:AbortSignal,study?:string|null)=>Promise<ReferenceRow[]>;onClose:()=>void};
export function VocabularyV2Workspace({client,token,initialWord,source,lookup,onClose}:Props){
 const launchedQuick=!!initialWord?.trim();
 const personal=useGroupLayout(token);
 const [word,setWord]=useState<string|null>(launchedQuick?initialWord!:null);
 const [destination,setDestination]=useState<Section>();
 useLayoutEffect(()=>{
  const dialog=document.getElementById('pp-vocabulary-dialog');if(!dialog)return;
  const previous=dialog.getAttribute('data-vocabulary-quick');
  if(word!==null)dialog.setAttribute('data-vocabulary-quick','true');else dialog.removeAttribute('data-vocabulary-quick');
  return()=>{if(previous===null)dialog.removeAttribute('data-vocabulary-quick');else dialog.setAttribute('data-vocabulary-quick',previous);};
 },[word]);
 function finish(savedWord?:string){
  if(launchedQuick){onClose();return;}
  if(savedWord&&destination){
   const keys=new Set(destination.words.map(w=>w.key));
   keys.add(wordKey(savedWord));
   personal.save(updateSection(personal.layout,destination.id,destination.name,destination.original,keys));
  }
  setWord(null);
 }
 return word!==null?<QuickVocabularyV2 key={word} client={client} token={token} initialWord={word}
  fullEdit={!launchedQuick&&!!word.trim()} source={launchedQuick?source:undefined} lookup={lookup}
  groupName={destination?.name} onClose={()=>finish()} onSaved={finish}/>:
  <PersonalVocabularyV2 client={client} token={token} onClose={onClose} personal={personal} focusGroup={destination?.id}
   onEdit={(text,group)=>{setDestination(group);setWord(text);}} lookup={lookup}/>;
}
