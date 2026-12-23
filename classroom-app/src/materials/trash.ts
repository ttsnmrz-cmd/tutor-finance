import {supabase} from '../supabase';

export type TrashKind = 'lesson' | 'vocabulary' | 'filler' | 'diagnostic' | 'folder' | 'exercise' | 'diagnostic_folder';
export type TrashPayload={language:string;title:string;keys:string[]};
export type TrashItem = {
 id:string;
 kind:TrashKind;
 title:string;
 deleted_at:string;
 expires_at:string;
};

async function trashRequest(action:'list'|'move'|'restore'|'purge', kind?:TrashKind, id?:string, deletedAt?:string,payload?:TrashPayload) {
 const {data,error}=await supabase.rpc('material_trash',{
  p_action:action,p_kind:kind,p_id:id,p_deleted_at:deletedAt,...(payload?{p_payload:payload}:{})
 });
 if(error) throw Object.assign(new Error(error.message),{code:error.code});
 return data;
}

export async function listTrash():Promise<TrashItem[]> {
 return trashRequest('list');
}
export async function moveToTrash(kind:TrashKind,id:string,payload?:TrashPayload):Promise<TrashItem> {
 return trashRequest('move',kind,id,undefined,payload);
}
export async function restoreTrash(item:TrashItem):Promise<void> {
 await trashRequest('restore',item.kind,item.id,item.deleted_at);
}
export async function purgeTrash(item:TrashItem):Promise<void> {
 await trashRequest('purge',item.kind,item.id,item.deleted_at);
}

// No titles or bodies are needed for the collapsed footer.
export async function lastTrashExpiry():Promise<number> {
 const {data,error}=await supabase.rpc('material_trash_expiry');
 if(error)throw error;
 return data?Date.parse(data):0;
}
