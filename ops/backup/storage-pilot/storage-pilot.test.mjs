import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {mkdtemp,writeFile,readFile,readdir,rm,mkdir} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {createMetadataClient} from './metadata-only.mjs';
import {seedVerifiedArchive,capture,restore} from './incremental.mjs';
const hash=b=>createHash('sha256').update(b).digest('hex');
const ref='abcdefghijklmnopqrst';
const project='https://api.supabase.com/v1/projects/'+ref;
const storage='https://'+ref+'.supabase.co/storage/v1';
const key=randomBytes(32);
const make=(path,size,byte,version=randomUUID())=>({bucket:'images',path,size,version,id:randomUUID(),etag:'opaque-'+byte,updatedAt:'2026-12-06T12:00:00Z',bytes:Buffer.alloc(size,byte)});
const meta=({bytes,...o})=>o;
async function fixture(t){
 const root=await mkdtemp(join(tmpdir(),'pp370-storage-'));
 let rows=[make('a.png',10,1),make('nested/b.png',20,2),make('c.png',30,3)],requests=[],contentBytes=0,contentRequests=0,denial=0,mutateAfterDownload=false;
 const server=createServer(async(req,res)=>{
  const reply=(value,status=200)=>{res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(value));};
  requests.push(req.method+' '+req.url);
  if(req.url==='/management/project')return req.headers.authorization==='Bearer test-management'?reply({id:ref}):reply({},401);
  if(req.url==='/management/functions')return denial?reply({},denial):reply([{slug:'test'}]);
  if(req.url==='/storage/bucket')return req.headers.apikey==='test-storage'?reply([{id:'images'},{id:'empty'}]):reply({},403);
  if(req.method==='POST'&&req.url.startsWith('/storage/object/list/')){
   if(req.headers.apikey!=='test-storage')return reply({},403);
   let body='';for await(const chunk of req)body+=chunk;
   const {prefix,offset,limit}=JSON.parse(body),bucket=decodeURIComponent(req.url.split('/').at(-1)),entries=new Map();
   for(const o of rows.filter(o=>o.bucket===bucket)){
    const start=prefix?prefix+'/':'';
    if(!o.path.startsWith(start))continue;
    const tail=o.path.slice(start.length),name=tail.split('/')[0];
    entries.set(name,tail.includes('/')?{name,id:null,metadata:null}:{name,id:o.id,metadata:{size:o.size,eTag:o.etag}});
   }
   return reply([...entries.values()].sort((a,b)=>a.name.localeCompare(b.name)).slice(offset,offset+limit));
  }
  if(req.url==='/inventory')return reply({sourceId:'synthetic-local',buckets:['images','empty'],objects:rows.map(meta)});
  if(req.url.startsWith('/content?')){
   const p=new URL(req.url,'http://127.0.0.1').searchParams,o=rows.find(x=>x.bucket===p.get('bucket')&&x.path===p.get('path'));
   if(!o)return reply({},404);
   contentRequests++;contentBytes+=o.bytes.length;
   res.writeHead(200,{'content-type':'application/octet-stream',...(o.version?{'x-test-version':o.version}:{})});res.end(o.bytes);
   if(mutateAfterDownload){mutateAfterDownload=false;rows=[...rows,make('racing.png',5,9)];}
   return;
  }
  return reply({},404);
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await rm(root,{recursive:true,force:true});});
 const base='http://127.0.0.1:'+server.address().port;
 const request=async(url,options)=>{
  let path;
  if(url===project)path='/management/project';
  else if(url===project+'/functions')path='/management/functions';
  else if(url.startsWith(storage+'/'))path='/storage'+url.slice(storage.length);
  else throw Error('Unexpected request');
  assert.equal(options.redirect,'error');
  return fetch(base+path,options);
 };
 const source={
  async list(){return (await fetch(base+'/inventory')).json();},
  async download(o){const r=await fetch(base+'/content?'+new URLSearchParams({bucket:o.bucket,path:o.path}));assert.equal(r.status,200);return {bytes:Buffer.from(await r.arrayBuffer()),version:r.headers.get('x-test-version')};}
 };
 const archive=join(root,'weekly-synthetic.json'),data=Buffer.from(JSON.stringify({sourceId:'synthetic-local',buckets:['images','empty'],objects:rows.map(o=>({...meta(o),sha256:hash(o.bytes),base64:o.bytes.toString('base64')}))}));
 await writeFile(archive,data,{flag:'wx'});
 const receipt={id:'verified-synthetic-weekly',verified:true,bytes:data.length,sha256:hash(data)};
 const decode=async file=>{const x=JSON.parse(await readFile(file,'utf8'));return {...x,objects:x.objects.map(o=>({...o,read:async()=>Buffer.from(o.base64,'base64')}))};};
 const pilot=join(root,'pilot');
 const seed=()=>seedVerifiedArchive({root:pilot,key,archive,receipt,decode});
 const run=previous=>capture({root:pilot,key,source,previous});
 const actual=()=>({files:contentRequests,bytes:contentBytes});
 const clear=()=>{requests=[];contentBytes=0;contentRequests=0;};
 const expected=()=>new Map(rows.map(o=>[o.bucket+'/'+o.path,hash(o.bytes)]));
 return {root,pilot,source,request,archive,receipt,decode,seed,run,actual,clear,expected,requests:()=>requests,
  change(){rows=[rows[0],{...rows[1],version:randomUUID(),bytes:Buffer.alloc(20,7)},make('d.png',40,4)];},
  unknown(){rows=rows.map((o,i)=>i===0?{...o,version:null}:o);},
  deny(status){denial=status;},race(){mutateAfterDownload=true;}};
}
async function checkRestore(directory,expected){
 const target=await mkdtemp(join(tmpdir(),'pp370-restore-'));
 try{
  const actual=new Map();
  const result=await restore({directory,key,sink:async o=>{
   const name=join(target,o.bucket,...o.path.split('/'));await mkdir(dirname(name),{recursive:true});await writeFile(name,o.bytes,{flag:'wx'});
   const restored=await readFile(name);assert.equal(hash(restored),o.sha256);assert.equal(o.size,restored.length);actual.set(o.bucket+'/'+o.path,hash(restored));
  }});
  for(const bucket of result.buckets)await mkdir(join(target,bucket),{recursive:true});
  assert.deepEqual(actual,expected);assert.deepEqual(result.buckets,['empty','images']);return result;
 }finally{await rm(target,{recursive:true,force:true});}
}
test('metadata probe authenticates, traverses folders and pages, never requests content',async t=>{
 const f=await fixture(t);
 const result=await createMetadataClient({projectRef:ref,managementToken:'test-management',storageKey:'test-storage',request:f.request,pageSize:2}).probe();
 assert.equal(result.storageBuckets,2);assert.equal(result.storageObjects,3);assert.equal(result.listedObjectBytes,60);assert.equal(result.unknownSizes,0);
 assert.equal(result.contentBytes,0);assert.equal(result.contentRequests,0);assert.deepEqual(f.actual(),{files:0,bytes:0});
 assert.ok(f.requests().every(x=>/^GET \/management\/(project|functions)$|^GET \/storage\/bucket$|^POST \/storage\/object\/list\/(images|empty)$/.test(x)));
 console.log('DIAGNOSTIC '+JSON.stringify(result));
 f.clear();f.deny(403);
 await assert.rejects(createMetadataClient({projectRef:ref,managementToken:'test-management',storageKey:'test-storage',request:f.request}).probe(),/HTTP 403/);
 f.deny(0);
 await assert.rejects(createMetadataClient({projectRef:ref,managementToken:'wrong',storageKey:'test-storage',request:f.request}).probe(),/HTTP 401/);
 await assert.rejects(createMetadataClient({projectRef:ref,managementToken:'test-management',storageKey:'wrong',request:f.request}).probe(),/HTTP 403/);
 assert.deepEqual(f.actual(),{files:0,bytes:0});
});
test('verified base, zero-byte repeat, add/replace/delete and independent restores',async t=>{
 const f=await fixture(t),firstExpected=f.expected(),oldArchive=hash(await readFile(f.archive));
 const base=await f.seed();
 assert.deepEqual(base.metrics,{downloadedFiles:0,downloadedBytes:0,reusedFiles:3,reusedBytes:60,removedFiles:0});
 assert.deepEqual(f.actual(),{files:0,bytes:0});
 await checkRestore(base.directory,firstExpected);
 console.log('SEED '+JSON.stringify(base.metrics));
 const unchanged=await f.run(base.directory);
 assert.deepEqual(unchanged.metrics,{downloadedFiles:0,downloadedBytes:0,reusedFiles:3,reusedBytes:60,removedFiles:0});assert.deepEqual(f.actual(),{files:0,bytes:0});
 console.log('UNCHANGED '+JSON.stringify(unchanged.metrics));
 f.clear();f.change();
 const changed=await f.run(unchanged.directory);
 assert.deepEqual(changed.metrics,{downloadedFiles:2,downloadedBytes:60,reusedFiles:1,reusedBytes:10,removedFiles:1});assert.deepEqual(f.actual(),{files:2,bytes:60});
 console.log('CHANGED '+JSON.stringify(changed.metrics));
 const secondExpected=f.expected();
 await checkRestore(base.directory,firstExpected);await checkRestore(unchanged.directory,firstExpected);await checkRestore(changed.directory,secondExpected);
 assert.notEqual(firstExpected.get('images/nested/b.png'),secondExpected.get('images/nested/b.png'));
 assert.ok(firstExpected.has('images/c.png')&&!secondExpected.has('images/c.png'));
 assert.equal(hash(await readFile(f.archive)),oldArchive);
 console.log('RESTORE PASS: original and new snapshots, all SHA-256 values match, original archive unchanged');
 f.unknown();f.clear();
 const noVersion=await f.run(changed.directory);assert.deepEqual(f.actual(),{files:1,bytes:10});
 f.clear();const noVersionRepeat=await f.run(noVersion.directory);assert.equal(noVersionRepeat.metrics.downloadedFiles,1);assert.deepEqual(f.actual(),{files:1,bytes:10});
 console.log('UNKNOWN VERSION '+JSON.stringify(noVersionRepeat.metrics));
 const dirs=await readdir(f.pilot);f.race();
 await assert.rejects(f.run(noVersionRepeat.directory),/inventory changed/);
 assert.deepEqual((await readdir(f.pilot)).sort(),dirs.sort());await checkRestore(changed.directory,secondExpected);
});
test('reject incorrect receipt, corrupt base, duplicate inventory and version mismatch without publishing',async t=>{
 const f=await fixture(t);
 await assert.rejects(seedVerifiedArchive({root:f.pilot,key,archive:f.archive,receipt:{...f.receipt,sha256:'0'.repeat(64)},decode:f.decode}),/does not match receipt/);
 const base=await f.seed(),dirs=await readdir(f.pilot);
 const wrongSource={list:async()=>({sourceId:'other',buckets:[],objects:[]}),download:async()=>assert.fail()};
 await assert.rejects(capture({root:f.pilot,key,source:wrongSource,previous:base.directory}),/different source/);
 const duplicate={list:async()=>{const inv=await f.source.list();inv.objects.push(inv.objects[0]);return inv;},download:async()=>assert.fail()};
 await assert.rejects(capture({root:f.pilot,key,source:duplicate,previous:base.directory}),/Duplicate object/);
 f.change();
 const wrongVersion={list:f.source.list,download:async o=>({...await f.source.download(o),version:randomUUID()})};
 await assert.rejects(capture({root:f.pilot,key,source:wrongVersion,previous:base.directory}),/version changed/);
 assert.deepEqual(await readdir(f.pilot),dirs);
 const payload=join(base.directory,'object-00000000.enc'),original=await readFile(payload),corrupt=Buffer.from(original);corrupt[15]^=1;await writeFile(payload,corrupt);
 let sinkCalls=0;await assert.rejects(restore({directory:base.directory,key,sink:async()=>sinkCalls++}));assert.equal(sinkCalls,0);
 await assert.rejects(f.run(base.directory));assert.deepEqual(await readdir(f.pilot),dirs);
 await writeFile(payload,original);
});
