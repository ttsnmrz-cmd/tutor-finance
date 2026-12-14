import {pathToFileURL} from 'node:url';
// #370 — isolated metadata-only diagnostic. No object-content request exists here.
const fail = (message) => { throw new Error(message); };
const array = (value, label) => Array.isArray(value) ? value : fail('Invalid '+label+' response');
const segment = (value) => {
 if(typeof value!=='string'||!value||value==='.'||value==='..'||/[/\\\x00-\x1f]/.test(value))fail('Invalid object or bucket segment');
 return value;
};
export function createMetadataClient({projectRef,managementToken,storageKey,request=fetch,pageSize=100}){
 if(!/^[a-z0-9]{20}$/.test(projectRef)||!managementToken||!storageKey||!Number.isInteger(pageSize)||pageSize<1||pageSize>100)fail('Invalid diagnostic configuration');
 const management='https://api.supabase.com/v1/projects/'+projectRef;
 const storage='https://'+projectRef+'.supabase.co/storage/v1';
 let requests=0,metadataBytes=0;
 async function json(url,label,method,headers,body){
  requests++;
  let r;
  try{r=await request(url,{method,headers:{...headers,Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:'error',signal:AbortSignal.timeout(30000)});}
  catch{fail(label+': connection failed');}
  if(!r.ok){await r.body?.cancel();fail(label+': HTTP '+r.status);}
  if(!/^application\/json(?:\s*;|$)/i.test(r.headers.get('content-type')||'')){await r.body?.cancel();fail(label+': non-JSON response');}
  const reader=r.body?.getReader();if(!reader)fail(label+': missing response');
  const chunks=[];let size=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;metadataBytes+=value.byteLength;if(size>16*1024*1024){await reader.cancel();fail(label+': metadata response too large');}chunks.push(Buffer.from(value));}}
  finally{reader.releaseLock();}
  try{return JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{fail(label+': invalid JSON');}
 }
 const mh={Authorization:'Bearer '+managementToken},sh={Authorization:'Bearer '+storageKey,apikey:storageKey};
 return {
  async probe(){
   const project=await json(management,'Management project','GET',mh);
   if(!project||typeof project!=='object'||Array.isArray(project)||((project.id??project.ref)!==projectRef))fail('Management project identity mismatch');
   const functions=array(await json(management+'/functions','Management functions list','GET',mh),'functions');
   const buckets=array(await json(storage+'/bucket','Storage buckets list','GET',sh),'buckets');
   const bucketIds=new Set();let objects=0,listedBytes=0,unknownSizes=0;
   for(const bucket of buckets){
    const id=segment(bucket?.id);if(bucketIds.has(id))fail('Duplicate bucket');bucketIds.add(id);
    const pending=[''],seen=new Set();
    while(pending.length){
     const prefix=pending.pop();let offset=0;
     for(;;){
      const rows=array(await json(storage+'/object/list/'+encodeURIComponent(id),'Storage object list','POST',sh,{prefix,limit:pageSize,offset,sortBy:{column:'name',order:'asc'}}),'objects');
      if(rows.length>pageSize)fail('Unexpected list page length');
      for(const row of rows){
       const name=segment(row?.name),path=prefix?prefix+'/'+name:name;
       if(seen.has(path))fail('Duplicate or unstable Storage listing');seen.add(path);
       if(row.id===null&&row.metadata===null){pending.push(path);continue;}
       if(typeof row.id!=='string'||!row.id)fail('Invalid Storage object identity');
       objects++;const size=row.metadata?.size;
       if(Number.isSafeInteger(size)&&size>=0)listedBytes+=size;else unknownSizes++;
      }
      if(rows.length<pageSize)break;
      offset+=rows.length;if(offset>10000000)fail('Storage listing exceeds safety limit');
     }
    }
   }
   return {managementProject:true,managementFunctions:functions.length,storageBuckets:bucketIds.size,storageObjects:objects,listedObjectBytes:listedBytes,unknownSizes,metadataRequests:requests,metadataResponseBytes:metadataBytes,contentRequests:0,contentBytes:0};
  }
 };
}
// Manual diagnostics only. Secrets are inherited from an already secured local
// process, not accepted on argv, printed, persisted or retrieved via API.
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  if(process.argv.length!==3||process.argv[2]!=='--metadata-only')fail('Explicit --metadata-only required');
  const result=await createMetadataClient({projectRef:process.env.PP370_PROJECT_REF,managementToken:process.env.PP370_MANAGEMENT_TOKEN,storageKey:process.env.PP370_STORAGE_KEY}).probe();
  console.log(JSON.stringify(result));
 }catch(e){console.error('Metadata diagnostic failed: '+(e instanceof Error?e.message:'Unknown error'));process.exitCode=1;}
}
