// History entries contain navigation only, never material contents or answers.
export type MaterialLocation={folder:string|null;material:string|null;exercise?:string;preview?:boolean};
type Entry={user:string;location:MaterialLocation};
export function readMaterialLocation(user:string,state:unknown=history.state):MaterialLocation|null{
 const entry=(state as {ppMaterials?:Entry}|null)?.ppMaterials;
 if(entry?.user!==user||!entry.location)return null;
 const value=entry.location;
 if((value.folder!==null&&typeof value.folder!=='string')||(value.material!==null&&typeof value.material!=='string'))return null;
 return value;
}
export function writeMaterialLocation(user:string,location:MaterialLocation,replace=false){
 const current=readMaterialLocation(user);
 if(current&&JSON.stringify(current)===JSON.stringify(location))return;
 history[replace?'replaceState':'pushState']({...history.state,tab:'materials',ppMaterials:{user,location}},'',window.location.href);
}
