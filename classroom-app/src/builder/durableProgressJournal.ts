export type ProgressJournal = Pick<Storage,'getItem'|'setItem'|'removeItem'> & {
 getDrafts?:(key:string)=>string[];
};

// Each open view writes its own record. An older view can never erase a record
// that another view changed while a save was in flight.
export function createDurableProgressJournal(storage:Storage, writer=crypto.randomUUID()):ProgressJournal {
 const observed=new Map<string,string>();
 const own=(key:string)=>key+':draft:'+writer;
 function entries(key:string){
  const prefix=key+':draft:';
  const entries=new Map<string,string>();
  for(let i=0;i<storage.length;i++){
   const name=storage.key(i);
   if(!name?.startsWith(prefix))continue;
   const value=storage.getItem(name);
   if(value!==null)entries.set(name,value);
  }
  return entries;
 }
 return {
  getDrafts:key=>[...new Set(entries(key).values())],
  getItem(key){
   const records=entries(key);
   for(const [name,value] of records)observed.set(name,value);
   const distinct=new Set(records.values());
   if(distinct.size>1)return '{"revision":-1,"state":{}}';
   return distinct.values().next().value??null;
  },
  setItem(key,value){storage.setItem(own(key),value);},
  removeItem(key){
   storage.removeItem(own(key));
   for(const [name,value] of observed){
    if(!name.startsWith(key+':draft:'))continue;
    if(storage.getItem(name)===value)storage.removeItem(name);
    observed.delete(name);
   }
  }
 };
}
