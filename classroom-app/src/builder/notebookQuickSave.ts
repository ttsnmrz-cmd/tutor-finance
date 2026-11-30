import type {SupabaseClient} from '@supabase/supabase-js';
import type {NotebookData} from './notebookQueue';
import {sanitizeHtml} from './textFormatting';

// Use the same secure revision-checked RPCs as the notebook editor.
export async function appendNotebookSelection(client:SupabaseClient,token:string,text:string){
 const value=text.trim();
 if(!token||!value||value.length>300)throw Error('Invalid selection');
 const paragraph=document.createElement('div');paragraph.textContent=value;
 async function read(){
  const {data,error}=await client.rpc('get_secure_student_notebook',{p_access_token:token});
  if(error)throw error;
  const result=data as NotebookData;
  if(typeof result?.today!=='string'||!Array.isArray(result.entries))throw Error('Invalid notebook response');
  return result;
 }
 for(let attempt=0;attempt<3;attempt++){
  const data=await read(),date=data.today,previous=data.entries.find(entry=>entry.entry_date===date);
  const html=sanitizeHtml((previous?.content_html||'')+paragraph.outerHTML);
  let failure:unknown;
  try{
   const {data:revision,error}=await client.rpc('save_secure_student_notebook_entry',{p_access_token:token,p_entry_date:date,p_content_html:html,p_expected_revision:previous?.revision||0});
   if(error)throw error;
   if(Number.isSafeInteger(Number(revision))&&Number(revision)>0)return;
   throw Error('Invalid notebook revision');
  }catch(error){failure=error;}
  // Reconcile an uncertain response. Never blindly retry an ambiguous write.
  const latest=await read(),remote=latest.entries.find(entry=>entry.entry_date===date);
  if(remote?.content_html===html&&remote.revision>(previous?.revision||0))return;
  if((failure as {code?:string})?.code!=='PT409'||attempt===2)throw failure;
 }
}
