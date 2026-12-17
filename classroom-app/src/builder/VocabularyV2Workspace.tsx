import {useLayoutEffect,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {QuickVocabularyV2} from './QuickVocabularyV2';
import {PersonalVocabularyV2} from './PersonalVocabularyV2';
import type {VocabularySource} from './vocabularyCapture';
import type {ReferenceRow} from './vocabularyMeaningModel';

type Props={client:SupabaseClient;token:string;initialWord?:string;source?:VocabularySource;lookup:(word:string,signal:AbortSignal,study?:string|null)=>Promise<ReferenceRow[]>;onClose:()=>void};
export function VocabularyV2Workspace({client,token,initialWord,source,lookup,onClose}:Props){
 const launchedQuick=!!initialWord?.trim();
 const [word,setWord]=useState<string|null>(launchedQuick?initialWord!:null),[refresh,setRefresh]=useState(0);
 useLayoutEffect(()=>{
  const dialog=document.getElementById('pp-vocabulary-dialog');if(!dialog)return;
  const previous=dialog.getAttribute('data-vocabulary-quick');
  if(word!==null)dialog.setAttribute('data-vocabulary-quick','true');else dialog.removeAttribute('data-vocabulary-quick');
  return()=>{if(previous===null)dialog.removeAttribute('data-vocabulary-quick');else dialog.setAttribute('data-vocabulary-quick',previous);};
 },[word]);
 function finish(saved:boolean){if(launchedQuick){onClose();return;}if(saved)setRefresh(n=>n+1);setWord(null);}
 return word!==null?<QuickVocabularyV2 key={word} client={client} token={token} initialWord={word} fullEdit={!launchedQuick&&!!word.trim()} source={launchedQuick?source:undefined} lookup={lookup} onClose={()=>finish(false)} onSaved={()=>finish(true)}/>:<PersonalVocabularyV2 key={refresh} client={client} token={token} onClose={onClose} onEdit={setWord} lookup={lookup}/>;
}
