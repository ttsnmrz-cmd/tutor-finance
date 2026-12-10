// Standalone signed webhook, no dependency or user session required.
const encoder = new TextEncoder();
const MAX_BODY = 1024;
const MAX_AGE = 90 * 86400000;
function response(status, data) {
  return new Response(JSON.stringify(data), {status, headers:{"content-type":"application/json","cache-control":"no-store"}});
}
async function boundedBody(req) {
  const size = req.headers.get("content-length");
  if (size !== null && (!/^\d+$/.test(size) || Number(size) > MAX_BODY)) throw Error("body");
  const reader = req.body?.getReader();
  if (!reader) throw Error("body");
  const parts = []; let n = 0;
  try {
    while (true) {
      const {done,value} = await reader.read();
      if (done) break;
      n += value.byteLength;
      if (n > MAX_BODY) { await reader.cancel(); throw Error("body"); }
      parts.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(n); let i = 0;
  for (const part of parts) { bytes.set(part,i); i += part.byteLength; }
  return bytes;
}
function timestamp(v) {
  if(typeof v!=="string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(v))return NaN;
  const n=Date.parse(v);
  return Number.isFinite(n)&&new Date(n).toISOString().replace(".000Z","Z")===v?n:NaN;
}
export function createHandler({secret,write,clock=Date.now}) {
  return async req => {
    if(req.method!=="POST")return response(405,{error:"method"});
    if(!/^[a-f0-9]{64}$/.test(secret||""))return response(503,{error:"unavailable"});
    const signature=req.headers.get("x-pp-signature")||"";
    if(!/^[a-f0-9]{64}$/.test(signature))return response(401,{error:"unauthorized"});
    let bytes;
    try{bytes=await boundedBody(req);}catch{return response(413,{error:"body"});}
    const key=await crypto.subtle.importKey("raw",encoder.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["verify"]);
    const sig=Uint8Array.from(signature.match(/../g),s=>parseInt(s,16));
    if(!await crypto.subtle.verify("HMAC",key,sig,bytes))return response(401,{error:"unauthorized"});
    let data;
    try{data=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));}catch{return response(400,{error:"payload"});}
    if(!data||typeof data!=="object"||Array.isArray(data)||Object.keys(data).sort().join(",")!=="database,sent_at,weekly")return response(400,{error:"payload"});
    const now=clock(),sent=timestamp(data.sent_at),database=timestamp(data.database),weekly=data.weekly===null?null:timestamp(data.weekly);
    if(!Number.isFinite(sent)||Math.abs(sent-now)>300000)return response(401,{error:"expired"});
    if(!Number.isFinite(database)||database>now||database<now-MAX_AGE||
       (weekly!==null&&(!Number.isFinite(weekly)||weekly>database||weekly<now-MAX_AGE)))return response(400,{error:"timestamps"});
    try {
      const updated=await write({p_database:data.database,p_weekly:data.weekly});
      if(!Number.isInteger(updated)||updated<0||updated>2)throw Error("write");
      return response(200,{ok:true,updated});
    }catch{return response(503,{error:"write_unavailable"});}
  };
}
