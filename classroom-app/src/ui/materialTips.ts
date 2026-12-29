// The teacher shell owns the same dialog used by Profile → Plan & limits.
declare global {
 interface Window { ppMaterialTips?:()=>Promise<boolean>|undefined }
}
export function materialTips(){
 if(typeof window!=='undefined')return window.ppMaterialTips?.();
}
export async function beforeMaterialUpload(){
 if(await materialTips()===false)throw new DOMException('Account changed','AbortError');
}
