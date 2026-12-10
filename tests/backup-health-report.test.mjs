import test from "node:test";
import assert from "node:assert/strict";
import {createHmac} from "node:crypto";
import {createHandler} from "../legacy/supabase/functions/backup-health-report/handler.mjs";
const secret="a".repeat(64),now=Date.parse("2026-12-10T16:00:00Z");
const valid={database:"2026-12-09T19:00:00Z",weekly:"2026-12-06T18:00:00Z",sent_at:"2026-12-10T16:00:00Z"};
function req(data=valid, key=secret){
 const body=JSON.stringify(data);
 return new Request("https://example.invalid",{method:"POST",body,headers:{"x-pp-signature":createHmac("sha256",key).update(body).digest("hex")}});
}
test("valid report only forwards allowlisted dates",async()=>{
 let received;const handler=createHandler({secret,clock:()=>now,write:async body=>{received=body;return 2;}});
 const r=await handler(req());assert.equal(r.status,200);assert.deepEqual(await r.json(),{ok:true,updated:2});
 assert.deepEqual(received,{p_database:valid.database,p_weekly:valid.weekly});
});
test("reject unauthorized, stale, future, malformed, oversized and extra keys before write",async()=>{
 const handler=createHandler({secret,clock:()=>now,write:async()=>assert.fail("unexpected write")});
 for(const [request,status] of [[req(valid,"b".repeat(64)),401],[req({...valid,sent_at:"2026-12-10T15:00:00Z"}),401],[req({...valid,database:"2026-12-11T00:00:00Z"}),400],[req({...valid,weekly:"2026-12-10T15:00:00Z"}),400],[req({...valid,weekly:"2026-02-31T00:00:00Z"}),400],[req({...valid,metric:"backup_restore"}),400],[req({...valid,extra:"x".repeat(2000)}),413],[new Request("https://example.invalid"),405]]) assert.equal((await handler(request)).status,status);
});
test("failed write returns retryable failure, not success",async()=>{
 const handler=createHandler({secret,clock:()=>now,write:async()=>{throw Error("private");}});
 const r=await handler(req());assert.equal(r.status,503);assert.deepEqual(await r.json(),{error:"write_unavailable"});
});
test("duplicate ack and missing weekly are accepted",async()=>{
 const handler=createHandler({secret,clock:()=>now,write:async b=>{assert.equal(b.p_weekly,null);return 0;}});
 assert.deepEqual(await (await handler(req({...valid,weekly:null}))).json(),{ok:true,updated:0});
});
