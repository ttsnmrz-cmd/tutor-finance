import {readFileSync} from 'node:fs'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {supportHandler} from '../legacy/supabase/functions/support-feedback/handler.mjs'

const message = 'ProfiProfit — Идея\n\nТест Łódź'
const request = (body={message})=>new Request('https://example.invalid/',{
 method:'POST', headers:{authorization:'Bearer synthetic'},body:JSON.stringify(body)
})
const config={token:'dummy',chat:'-123',authorize:async()=>200}
test('only an active teacher can send to the configured destination',async()=>{
 let count=0
 const transport=async()=>{ count++; throw Error() }
 for(const status of [401,403]){
  const handler=supportHandler({...config,transport,authorize:async()=>status})
  assert.equal((await handler(request())).status,status)
 }
 const handler=supportHandler({...config,transport})
 for(const body of [{message,chat_id:12},{message,student:'hidden'},{message:' '},{message:'x'.repeat(4097)}])
  assert.equal((await handler(request(body))).status,400)
 assert.equal((await supportHandler({...config,chat:'',transport})(request())).status,503)
 assert.equal(count,0)
})
test('only Telegram acknowledgement for the support chat confirms delivery',async()=>{
 const ack={ok:true,result:{message_id:12,chat:{id:-123}}}
 for(const [response,expected] of [
  [Response.json(ack),true],[Response.json(ack,{status:500}),false],
  [Response.json({ok:true}),false],[Response.json({ok:false}),false],
  [Response.json({ok:true,result:{message_id:1,chat:{id:123}}}),false],
  [new Response('invalid'),false],[null,false]
 ]){
  let calls=0, payload
  const handler=supportHandler({...config,transport:async(url,init)=>{
   calls++
   payload=JSON.parse(init.body)
   if(!response) throw Error(url)
   return response
  }})
  const result=await handler(request())
  assert.equal(calls,1)
  assert.deepEqual(payload,{chat_id:'-123',text:message,link_preview_options:{is_disabled:true}})
  assert.deepEqual(await result.json(),{sent:expected})
 }
})

test('feedback uses only the support bot and fails closed if either setting is absent',async()=>{
 const entry=readFileSync(new URL('../legacy/supabase/functions/support-feedback/index.ts',import.meta.url),'utf8')
 assert.match(entry,/token:\s*Deno\.env\.get\(["']SUPPORT_BOT_TOKEN["']\)/)
 assert.match(entry,/chat:\s*Deno\.env\.get\(["']SUPPORT_CHAT_ID["']\)/)
 assert.doesNotMatch(entry,/TELEGRAM_/)
 let calls=0
 for(const missing of [{token:undefined},{chat:undefined},{token:'',chat:''}]){
  const handler=supportHandler({...config,...missing,transport:async()=>{calls++}})
  const response=await handler(request())
  assert.equal(response.status,503)
  assert.deepEqual(await response.json(),{sent:false})
 }
 assert.equal(calls,0)
})
