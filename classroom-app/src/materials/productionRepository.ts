import {supabase} from '../supabase';
import {blankPlan,isPlan} from '../planning/model';
import type {Plan} from '../planning/model';
import type {MaterialsRepository,MaterialSection,LibraryPlan,LibrarySummary,MaterialMetadata} from './repository';
import type {VersionRow} from '../planning/api';

export function createProductionRepository(user:string):MaterialsRepository {
 const client=()=>{if(!supabase)throw Error('Supabase is not configured.');return supabase;};
 const fail=(error:{message:string;code?:string;status?:number}|null,status?:number)=>{if(error)throw Object.assign(Error(error.message),{code:error.code,status:error.status??status});};
 const check=async()=>{const {data,error}=await client().auth.getUser();fail(error);if(data.user?.id!==user)throw Object.assign(Error('Please sign in to ProfiProfit.'),{status:401});};
 const destination=async(parent:string|null)=>{if(!parent)return;const {data,error}=await client().from('material_sections').select('id').eq('teacher_id',user).eq('id',parent).maybeSingle();fail(error);if(!data)throw Error('Folder not found.');};
 // Fetch compact projections in stable pages. PostgREST JSON paths do not
 // transfer the underlying body. Never silently fall back to a full-library read.
 const pageSize=500;
 return {
  recoveryKey:'profiprofit:builder:recovery:'+user,
  async sections(){await check();const {data,error,status}=await client().from('material_sections').select('id,teacher_id,parent_id,title,position,updated_at').eq('teacher_id',user).order('position');fail(error,status);return (data||[]) as MaterialSection[];},
  async listMaterials(){
   await check();
   type Meta=Omit<LibrarySummary,'body'|'library_number'>&MaterialMetadata;
   const rows:Meta[]=[],numbers=new Map<string,number>();
   for(let offset=0;;offset+=pageSize){
    const {data,error,status}=await client().from('teaching_lesson_plans').select('id,teacher_id,section_id,revision,updated_at,title:body->>title,cefr:body->>cefr,age:body->>age,readiness:body->>readiness,grammar:body->>grammar,vocabulary:body->>vocabulary,topicTags:body->topicTags').eq('teacher_id',user).order('id',{ascending:true}).range(offset,offset+pageSize-1);
    fail(error,status);const page=(data||[]) as unknown as Meta[];rows.push(...page);if(page.length<pageSize)break;
   }
   for(let offset=0;;offset+=pageSize){
    const {data,error,status}=await client().from('teacher_material_numbers').select('material_id,number').eq('teacher_id',user).order('material_id',{ascending:true}).range(offset,offset+pageSize-1);
    fail(error,status);const page=data||[];for(const row of page)numbers.set(row.material_id,Number(row.number));if(page.length<pageSize)break;
   }
   return rows.map(({id,teacher_id,section_id,revision,updated_at,title,cefr,age,readiness,grammar,vocabulary,topicTags})=>({id,teacher_id,section_id,revision,updated_at,library_number:numbers.get(id),body:{title:title||'',cefr:cefr||'',age:age||'',readiness,grammar:grammar||'',vocabulary:vocabulary||'',topicTags:Array.isArray(topicTags)?topicTags:[]}}));
  },
  async loadMaterial(id){
   await check();
   const {data,error,status}=await client().from('teaching_lesson_plans').select('id,teacher_id,section_id,body,revision,updated_at').eq('teacher_id',user).eq('id',id).maybeSingle();
   fail(error,status);if(data&&!isPlan(data.body))throw Error('Invalid lesson structure.');return data as LibraryPlan|null;
  },
  async library(){await check();const [a,b]=await Promise.all([client().from('teaching_lesson_plans').select('id,teacher_id,section_id,body,revision,updated_at').eq('teacher_id',user).order('updated_at',{ascending:false}),client().from('teaching_lesson_versions').select('id,plan_id,title,body,published_at').eq('teacher_id',user).order('published_at',{ascending:false})]);fail(a.error,a.status);fail(b.error,b.status);const n=await client().from('teacher_material_numbers').select('material_id,number').eq('teacher_id',user);fail(n.error,n.status);const numbers=new Map((n.data||[]).map(row=>[row.material_id,Number(row.number)]));return {drafts:((a.data||[]) as LibraryPlan[]).map(row=>({...row,library_number:numbers.get(row.id)})),versions:(b.data||[]) as VersionRow[]};},
  async createFolder(title,parent){await check();await destination(parent);const {error}=await client().from('material_sections').insert({teacher_id:user,title:title.trim(),parent_id:parent,position:0});fail(error);},
  async renameFolder(id,title){await check();const {data,error}=await client().from('material_sections').update({title:title.trim()}).eq('teacher_id',user).eq('id',id).select('id').maybeSingle();fail(error);if(!data)throw Error('Folder not found.');},
  async moveFolder(id,parent){await check();await destination(parent);const {data:sectionRows,error:sectionError}=await client().from('material_sections').select('id,parent_id').eq('teacher_id',user);fail(sectionError);const sections=sectionRows||[];let cursor=parent;const seen=new Set([id]);while(cursor){if(seen.has(cursor))throw Error('Cannot move folder inside itself.');seen.add(cursor);cursor=sections.find(x=>x.id===cursor)?.parent_id||null;}const {data,error}=await client().from('material_sections').update({parent_id:parent}).eq('teacher_id',user).eq('id',id).select('id').maybeSingle();fail(error);if(!data)throw Error('Folder not found.');},
  async deleteMaterial(id){await check();const {data,error}=await client().from('teaching_lesson_plans').delete().eq('teacher_id',user).eq('id',id).select('id').maybeSingle();fail(error);if(!data)throw Error('Material could not be deleted.');},
  async moveMaterial(id,parent){await check();await destination(parent);const {data,error}=await client().from('teaching_lesson_plans').update({section_id:parent}).eq('teacher_id',user).eq('id',id).select('id').maybeSingle();fail(error);if(!data)throw Error('Material not found.');},
  async createDraft(title,parent,imported,importId){await check();await destination(parent);if(importId){const existing=await client().from("teaching_lesson_plans").select("id,teacher_id,section_id,body,revision,updated_at").eq("teacher_id",user).eq("id",importId).maybeSingle();fail(existing.error);if(existing.data)return existing.data as LibraryPlan;}const body=imported??blankPlan();body.title=title.trim();const {data,error}=await client().from('teaching_lesson_plans').insert({teacher_id:user,section_id:parent,body,revision:1,...(importId?{id:importId}:{})}).select('id,teacher_id,section_id,body,revision,updated_at').single();fail(error);return data as LibraryPlan;},
  async publishPlan(id,revision){await check();const {data:plan,error:planError}=await client().from('teaching_lesson_plans').select('id,body,revision').eq('teacher_id',user).eq('id',id).single();fail(planError);if(!plan)throw Error('Lesson not found.');if(plan.revision!==revision)throw Error('The lesson has changed; refresh before publishing.');const {data,error}=await client().from('teaching_lesson_versions').insert({teacher_id:user,plan_id:id,title:plan.body.title,body:plan.body}).select('id,plan_id,title,body,published_at').single();fail(error);return data as VersionRow;},
  async savePlan(id,body:Plan,revision){await check();if(!isPlan(body))throw Error('Invalid lesson structure.');if(!id)throw Error('Create a material first.');const {data,error}=await client().from('teaching_lesson_plans').update({body,revision:revision+1,updated_at:new Date().toISOString()}).eq('teacher_id',user).eq('id',id).eq('revision',revision).select('id,teacher_id,body,revision,updated_at').maybeSingle();fail(error);if(!data)throw Error('This material was changed in another tab. Your local draft is preserved.');return data;},
 };
}

/** Bounded retries for idempotent reads only; never retry denied access or writes. */
export async function retryLibraryRead<T>(read:()=>Promise<T>,current:()=>boolean):Promise<T>{
 for(let attempt=0;;attempt++){
  if(!current())throw Error('Material load superseded');
  try{return await read();}
  catch(error){
   const e=error as {message?:string;code?:string;status?:number;name?:string};
   const status=Number(e?.status);
   const denied=status===401||status===403||e?.code==='42501';
   const transient=!denied&&(status>=500&&status<=599||status===408||e?.name==='AuthRetryableFetchError'||/^(?:TypeError: )?(?:Failed to fetch|NetworkError|Load failed|Network request failed|fetch failed)(?:$|[ .:])/i.test(e?.message||''));
   if(!current()||!transient||attempt>=2)throw error;
   await new Promise(resolve=>setTimeout(resolve,attempt===0?500:1200));
  }
 }
}
