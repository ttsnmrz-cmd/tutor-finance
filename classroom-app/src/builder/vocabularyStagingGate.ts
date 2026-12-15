/** Draft V2 is opt-in at build time AND restricted to a loopback browser and Supabase endpoint. No query flag or localStorage override. */
export function localVocabularyV2Enabled(flag:unknown,origin:string,apiUrl?:string):boolean{
 if(flag!=='1'||!apiUrl)return false;
 const loopback=(value:string)=>{try{const u=new URL(value);return (u.protocol==='http:'||u.protocol==='https:')&&!u.username&&!u.password&&['localhost','127.0.0.1','[::1]'].includes(u.hostname);}catch{return false;}};
 return loopback(origin)&&loopback(apiUrl);
}
