// Stable per-folder order, independent of subsequent autosaves.
export type MaterialOrder=Record<string,string[]>;
type Row={id:string;section_id:string|null;updated_at:string};
export function reconcileMaterialOrder(previous:MaterialOrder,drafts:readonly Row[]):MaterialOrder{
 const groups=new Map<string,Row[]>();
 for(const draft of drafts){const key=draft.section_id||'root';const group=groups.get(key)||[];group.push(draft);groups.set(key,group);}
 let result=previous;
 for(const [key,group] of groups){
  const current=Array.isArray(previous[key])?previous[key]:[];
  const known=new Set(group.map(row=>row.id)),seen=new Set<string>();
  const retained=current.filter(id=>known.has(id)&&!seen.has(id)&&!!seen.add(id));
  // New arrivals belong at the top; keep the relative order of existing materials.
  const arrivals:string[]=[];
  for(const row of [...group].sort((a,b)=>b.updated_at.localeCompare(a.updated_at)||a.id.localeCompare(b.id)))if(!seen.has(row.id)){arrivals.push(row.id);seen.add(row.id);}
  const next=[...arrivals,...retained];
  if(current.length!==next.length||current.some((id,i)=>id!==next[i])){if(result===previous)result={...previous};result[key]=next;}
 }
 return result;
}
export function materialRank(order:MaterialOrder,folder:string|null,id:string){const i=(order[folder||'root']||[]).indexOf(id);return i<0?Number.MAX_SAFE_INTEGER:i;}
export function readMaterialSort(storage:Pick<Storage,'getItem'>,user:string){
 const value=storage.getItem('profiprofit:material-sort:v3:'+user);
 if(value==='name'||value==='updated'||value==='manual'||value==='number-asc'||value==='number-desc')return value;
 return 'number-desc';
}

export function compareMaterialNumbers(a:{id:string;library_number?:number},b:{id:string;library_number?:number},descending:boolean){
 const an=a.library_number,bn=b.library_number;
 if(an===undefined||bn===undefined)return Number(an===undefined)-Number(bn===undefined)||a.id.localeCompare(b.id);
 return (descending?bn-an:an-bn)||a.id.localeCompare(b.id);
}
