// Standalone experiment; not wired into the production weekly runner.
// All payloads and the manifest are encrypted in independent snapshots.
import {createHash,createCipheriv,createDecipheriv,randomBytes,randomUUID} from 'node:crypto';
import {mkdir,mkdtemp,writeFile,readFile,rename,rm} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {join,resolve} from 'node:path';

const insist=(condition,message)=>{if(!condition)throw Error(message);};
const sha=b=>createHash('sha256').update(b).digest('hex');
const digest=async file=>{const h=createHash('sha256');let bytes=0;for await(const chunk of createReadStream(file)){h.update(chunk);bytes+=chunk.length;}return {sha256:h.digest('hex'),bytes};};
const idPattern=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const validHash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const version=v=>typeof v==='string'&&idPattern.test(v)&&v!=='00000000-0000-0000-0000-000000000000'?v.toLowerCase():null;
const safeSegment=s=>typeof s==='string'&&s.length>0&&s!=='.'&&s!=='..'&&!/[\\/\x00-\x1f]/.test(s);
const identity=o=>JSON.stringify([o.bucket,o.path]);
const sorted=(a,b)=>a<b?-1:a>b?1:0;
function inventory(input){
 insist(typeof input?.sourceId==='string'&&input.sourceId&&Array.isArray(input.buckets)&&Array.isArray(input.objects),'Invalid inventory');
 const buckets=[...input.buckets].sort(sorted);
 insist(buckets.every(safeSegment)&&new Set(buckets).size===buckets.length,'Invalid bucket list');
 const objects=input.objects.map(o=>{
  insist(buckets.includes(o?.bucket)&&typeof o.path==='string'&&o.path.split('/').every(safeSegment)&&Number.isSafeInteger(o.size)&&o.size>=0,'Invalid object metadata');
  return {bucket:o.bucket,path:o.path,size:o.size,version:version(o.version),
   // These fields detect changes during capture, never authorize reuse.
   etag:typeof o.etag==='string'?o.etag:null,updatedAt:typeof o.updatedAt==='string'?o.updatedAt:null,
   id:typeof o.id==='string'?o.id:null};
 }).sort((a,b)=>sorted(identity(a),identity(b)));
 insist(new Set(objects.map(identity)).size===objects.length,'Duplicate object');
 return {sourceId:input.sourceId,buckets,objects};
}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function seal(key,bytes,aad){
 insist(Buffer.isBuffer(key)&&key.length===32,'A 32-byte local key is required');
 const nonce=randomBytes(12),c=createCipheriv('aes-256-gcm',key,nonce);
 c.setAAD(Buffer.from(aad));
 return Buffer.concat([nonce,c.update(bytes),c.final(),c.getAuthTag()]);
}
function open(key,bytes,aad){
 insist(Buffer.isBuffer(key)&&key.length===32&&bytes.length>=28,'Invalid encrypted payload');
 const d=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));
 d.setAAD(Buffer.from(aad));d.setAuthTag(bytes.subarray(-16));
 return Buffer.concat([d.update(bytes.subarray(12,-16)),d.final()]);
}
const objectAAD=(sid,o)=>JSON.stringify(['pp370-object-v1',sid,o.bucket,o.path,o.size,o.version,o.sha256]);
const manifestAAD=sid=>'pp370-manifest-v1:'+sid;
function verifiedBytes(o,bytes){
 insist(Buffer.isBuffer(bytes)&&bytes.length===o.size&&sha(bytes)===o.sha256,'Object size or SHA-256 mismatch');
 return bytes;
}
async function loadSnapshot(dir,key){
 dir=resolve(dir);const sid=dir.split(/[\\/]/).at(-1);insist(idPattern.test(sid),'Invalid pilot snapshot directory');
 const m=JSON.parse(open(key,await readFile(join(dir,'manifest.enc')),manifestAAD(sid)).toString('utf8'));
 insist(m.schema===1&&m.snapshotId===sid&&Array.isArray(m.objects),'Invalid pilot manifest');
 const inv=inventory(m);insist(same(inv.objects,m.objects.map(({sha256,file,...o})=>o)),'Noncanonical manifest');
 const files=new Set();
 for(const o of m.objects){
  insist(validHash(o.sha256)&&/^object-\d{8}\.enc$/.test(o.file)&&!files.has(o.file),'Invalid manifest entry');files.add(o.file);
 }
 return {manifest:m,async get(o){return verifiedBytes(o,open(key,await readFile(join(dir,o.file)),objectAAD(sid,o)));}};
}
async function publish(root,key,inv,writeObjects,extra={}){
 root=resolve(root);await mkdir(root,{recursive:true});
 const sid=randomUUID(),tmp=await mkdtemp(join(root,'.partial-')),dest=join(root,sid);
 const entries=[];
 try{
  const append=async(o,bytes)=>{
   insist(Buffer.isBuffer(bytes)&&bytes.length===o.size,'Downloaded size mismatch');
   const entry={...o,sha256:sha(bytes),file:'object-'+String(entries.length).padStart(8,'0')+'.enc'};
   await writeFile(join(tmp,entry.file),seal(key,bytes,objectAAD(sid,entry)),{flag:'wx'});
   verifiedBytes(entry,open(key,await readFile(join(tmp,entry.file)),objectAAD(sid,entry)));
   entries.push(entry);
  };
  const metrics=await writeObjects(append);
  insist(same(entries.map(({sha256,file,...o})=>o),inv.objects),'Incomplete snapshot');
  const manifest={schema:1,snapshotId:sid,sourceId:inv.sourceId,buckets:inv.buckets,objects:entries,...extra,metrics};
  await writeFile(join(tmp,'manifest.enc'),seal(key,Buffer.from(JSON.stringify(manifest)),manifestAAD(sid)),{flag:'wx'});
  insist(same(JSON.parse(open(key,await readFile(join(tmp,'manifest.enc')),manifestAAD(sid))),manifest),'Manifest verification failed');
  // A fresh random ID is published only after verification. Never edit another
  // snapshot; no hard links, shared mutable payloads or retention deletes.
  await rename(tmp,dest);
  return {directory:dest,metrics};
 }catch(e){await rm(tmp,{recursive:true,force:true});throw e;}
}
// receipt must be the independently verified local/Hetzner receipt, normalized
// by the caller. Decoder is supplied by the existing authenticated PPBK reader;
// it must expose only entries from the verified archive, never network data.
// No production decoder is shipped or invoked by this experiment.
export async function seedVerifiedArchive({root,key,archive,receipt,decode}){
 insist(receipt?.verified===true&&typeof receipt.id==='string'&&validHash(receipt.sha256)&&Number.isSafeInteger(receipt.bytes)&&receipt.bytes>0,'Verified receipt required');
 const expected={sha256:receipt.sha256,bytes:receipt.bytes};
 insist(same(await digest(archive),expected),'Verified archive does not match receipt');
 const base=await decode(archive);
 const inv=inventory(base);
 const byId=new Map(base.objects.map(o=>[identity(o),o]));
 return publish(root,key,inv,async append=>{
  let bytes=0;
  for(const o of inv.objects){
   const old=byId.get(identity(o));
   insist(validHash(old.sha256),'Missing original verified SHA-256');
   const payload=verifiedBytes({...o,sha256:old.sha256},await old.read());
   await append(o,payload);bytes+=payload.length;
  }
  insist(same(await digest(archive),expected),'Base archive changed during import');
  return {downloadedFiles:0,downloadedBytes:0,reusedFiles:inv.objects.length,reusedBytes:bytes,removedFiles:0};
 },{verifiedBase:{id:receipt.id,sha256:receipt.sha256,bytes:receipt.bytes}});
}
// source.list() must use an authoritative current inventory; source.download()
// must return server-confirmed version for versioned entries, not echo input.
// No production source adapter is shipped until metadata and version semantics
// have been checked on isolated Supabase. Missing version always forces download.
export async function capture({root,key,source,previous}){
 const inv=inventory(await source.list());
 const old=await loadSnapshot(previous,key);
 insist(old.manifest.sourceId===inv.sourceId,'Base belongs to a different source');
 const previousById=new Map(old.manifest.objects.map(o=>[identity(o),o]));
 const currentIds=new Set(inv.objects.map(identity));
 return publish(root,key,inv,async append=>{
  const metrics={downloadedFiles:0,downloadedBytes:0,reusedFiles:0,reusedBytes:0,removedFiles:old.manifest.objects.filter(o=>!currentIds.has(identity(o))).length};
  for(const o of inv.objects){
   const prev=previousById.get(identity(o));
   let bytes;
   if(o.version&&prev?.version===o.version&&prev.size===o.size&&prev.etag===o.etag&&prev.updatedAt===o.updatedAt&&prev.id===o.id){
    bytes=await old.get(prev);metrics.reusedFiles++;metrics.reusedBytes+=bytes.length;
   }else{
    const received=await source.download(o);
    insist(Buffer.isBuffer(received?.bytes),'Invalid download');
    bytes=received.bytes;metrics.downloadedFiles++;metrics.downloadedBytes+=bytes.length;
    insist(!o.version||version(received.version)===o.version,'Object version changed during download');
    insist(bytes.length===o.size,'Object size changed during download');
   }
   await append(o,bytes);
  }
  insist(same(inv,inventory(await source.list())),'Storage inventory changed during capture; retry, no snapshot published');
  return metrics;
 },{parentSnapshot:old.manifest.snapshotId});
}
// Restore to a sink supplied by the caller, not production. Read and verify
// ALL payloads before calling the sink; callers must use an isolated target.
export async function restore({directory,key,sink}){
 const snapshot=await loadSnapshot(directory,key);
 for(const o of snapshot.manifest.objects)await snapshot.get(o);
 const entries=[];
 for(const o of snapshot.manifest.objects){
  const payload=await snapshot.get(o);
  await sink({bucket:o.bucket,path:o.path,size:o.size,sha256:o.sha256,bytes:payload});
  entries.push({bucket:o.bucket,path:o.path,size:o.size,sha256:o.sha256});
 }
 return {buckets:snapshot.manifest.buckets,objects:entries};
}
