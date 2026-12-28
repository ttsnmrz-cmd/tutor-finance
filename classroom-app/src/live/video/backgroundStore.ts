import type {VideoBackground} from './dailyVideo';

const store='choices';
const cached=new Map<string,VideoBackground>();

// Only applied choices go to disk. Never persist a stream, session or Student Link.
async function transact(key:string,value?:VideoBackground):Promise<VideoBackground|undefined>{
 const db=await new Promise<IDBDatabase>((resolve,reject)=>{
  const request=indexedDB.open('profiprofit:video-background',1);
  request.onupgradeneeded=()=>request.result.createObjectStore(store);
  request.onerror=()=>reject(request.error);
  request.onsuccess=()=>resolve(request.result);
 });
 try{
  return await new Promise<VideoBackground|undefined>((resolve,reject)=>{
   const tx=db.transaction(store,value?'readwrite':'readonly');
   const choices=tx.objectStore(store);
   const request=!value?choices.get(key):value.type==='none'?choices.delete(key):choices.put(value,key);
   tx.oncomplete=()=>resolve(value?undefined:request.result);
   tx.onabort=()=>reject(tx.error);
  });
 }finally{db.close();}
}

export async function restoreBackground(key:string):Promise<VideoBackground>{
 if(cached.has(key))return cached.get(key)!;
 const saved=await transact(key).catch(()=>undefined);
 if(cached.has(key))return cached.get(key)!;
 if(saved?.type==='background-blur')return {type:'background-blur',config:{strength:0.6}};
 if(saved?.type==='background-image'&&saved.config?.source instanceof ArrayBuffer&&saved.config.source.byteLength<=5*1024*1024)return saved;
 return {type:'none'};
}

export async function rememberBackground(key:string,value:VideoBackground){
 cached.set(key,value);
 await transact(key,value);
}
