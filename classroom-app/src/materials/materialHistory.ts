// Navigation and share links contain IDs only, never material contents, answers or credentials.
export type MaterialLocation={folder:string|null;material:string|null;exercise?:string;preview?:boolean};
type Entry={user:string;location:MaterialLocation};
function urlLocation(url:URL):MaterialLocation|null{
 if(url.pathname.replace(/\/+$/,'')!=='/materials'||url.searchParams.has('student')||url.searchParams.has('token'))return null;
 const material=url.searchParams.get('lesson')?.trim();
 if(!material)return null;
 return {folder:null,material,exercise:url.searchParams.get('exercise')||undefined,preview:url.searchParams.get('preview')==='1'};
}
function withRoute(url:URL,location:MaterialLocation){
 for(const key of ['lesson','exercise','preview'])url.searchParams.delete(key);
 if(location.material){url.searchParams.set('lesson',location.material);if(location.exercise)url.searchParams.set('exercise',location.exercise);if(location.preview)url.searchParams.set('preview','1');}
 return url;
}
export function materialLink(material:string,exercise?:string,preview=false){
 return withRoute(new URL('/materials',window.location.origin),{folder:null,material,exercise,preview}).href;
}
export async function copyMaterialLink(material:string,exercise?:string,preview=false){
 await navigator.clipboard.writeText(materialLink(material,exercise,preview));
}
export function readMaterialLocation(user:string,state:unknown=history.state):MaterialLocation|null{
 const url=new URL(window.location.href);
 if(url.pathname.replace(/\/+$/,'')!=='/materials'||url.searchParams.has('student')||url.searchParams.has('token'))return null;
 const route=urlLocation(url);
 const entry=(state as {ppMaterials?:Entry}|null)?.ppMaterials;
 if(entry&&entry.user!==user)return null;
 const value=entry?.location;
 const valid=value&&(value.folder===null||typeof value.folder==='string')&&(value.material===null||typeof value.material==='string');
 if(route){
  if(valid&&value.material===route.material&&(value.exercise||undefined)===route.exercise&&!!value.preview===route.preview)return value;
  return route;
 }
 // Restore folder navigation and history entries created before deep links existed.
 return valid?value:null;
}
export function writeMaterialLocation(user:string,location:MaterialLocation,replace=false){
 const url=new URL(window.location.href);url.pathname='/materials';
 withRoute(url,location);
 const entry=(history.state as {ppMaterials?:Entry}|null)?.ppMaterials;
 if(entry?.user===user&&JSON.stringify(entry.location)===JSON.stringify(location)&&url.href===window.location.href)return;
 history[replace?'replaceState':'pushState']({...history.state,tab:'materials',ppMaterials:{user,location}},'',url.href);
}
export function clearMaterialLocation(){
 const state={...history.state};delete state.ppMaterials;
 const url=withRoute(new URL(window.location.href),{folder:null,material:null});
 history.replaceState(state,'',url.href);
}
