import type {SupabaseClient} from '@supabase/supabase-js';
let sharedClient:SupabaseClient|null=null;
export function setProfiProfitSupabase(client:SupabaseClient){sharedClient=client;}
export function getProfiProfitSupabase(){
 if(!sharedClient)throw Error('ProfiProfit session is not connected');
 return sharedClient;
}
export const supabase=new Proxy({} as SupabaseClient,{get(_target,key){const client=getProfiProfitSupabase();const value=Reflect.get(client,key);return typeof value==='function'?value.bind(client):value;}});
export const callbackUrl=()=>new URL('./',location.origin).href;
export const localMaterialsPreview=false;
