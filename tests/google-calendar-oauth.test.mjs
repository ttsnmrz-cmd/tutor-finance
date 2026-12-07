import {test} from 'node:test';
import assert from 'node:assert/strict';
import {GOOGLE_CALENDAR_SCOPES,randomSecret,hashSecret,importCredentialKey,sealSecret,openSecret,grantContext,prepareCalendarAuthorization,finishCalendarAuthorization,refreshCalendarAccess,revokeCalendarGrant} from '../legacy/supabase/functions/_shared/google-calendar-oauth.mjs';
const config={clientId:'test-client',clientSecret:'test-secret',redirectUri:'https://staging.example.test/google-calendar-callback'};
const now=Date.parse('2026-12-07T12:00:00Z');
const tokenData={access_token:'access-test',refresh_token:'refresh-test',token_type:'Bearer',expires_in:3600,scope:GOOGLE_CALENDAR_SCOPES.join(' ')};
const makeKey=()=>importCredentialKey(crypto.getRandomValues(new Uint8Array(32)));
async function setup(){
 const key=await makeKey(),browserProof=randomSecret();
 const {authorizeUrl,pending}=await prepareCalendarAuthorization({config,key,teacherId:'t1',generation:3,browserProof,now});
 const state=new URL(authorizeUrl).searchParams.get('state');let consumed=false;
 const consumePending=async q=>{
  if(consumed||q.teacherId!==pending.teacherId||q.stateHash!==pending.stateHash||q.proofHash!==pending.proofHash||q.now>=pending.expiresAt)return null;
  consumed=true;return pending;
 };
 const calls=[];
 const fetchImpl=async(url,options)=>{
  calls.push({url,options});
  return {ok:true,json:async()=>url.endsWith('/token')?tokenData:{sub:'google-subject',email:'private@example.test'}};
 };
 return {key,browserProof,authorizeUrl,pending,state,calls,consumePending,fetchImpl};
}
test('consent is separate, least privilege and PKCE; proof, secret and verifier never in URL',async()=>{
 const x=await setup(),q=new URL(x.authorizeUrl).searchParams;
 assert.deepEqual(q.get('scope').split(' '),GOOGLE_CALENDAR_SCOPES);
 assert.equal(q.get('access_type'),'offline');assert.equal(q.get('code_challenge_method'),'S256');
 assert.equal(q.get('include_granted_scopes'),'false');assert.equal(q.get('redirect_uri'),config.redirectUri);
 assert.equal(x.authorizeUrl.includes(x.browserProof),false);assert.equal(x.authorizeUrl.includes(config.clientSecret),false);
 assert.equal(x.pending.stateHash,await hashSecret(x.state));assert.equal(JSON.stringify(x.pending).includes(x.state),false);
 assert.equal(JSON.stringify(x.pending).includes(x.browserProof),false);
 await assert.rejects(prepareCalendarAuthorization({config:{...config,redirectUri:'http://evil.example/callback'},key:x.key,teacherId:'t1',generation:3,browserProof:x.browserProof,now}),/redirect URI/);
});
test('wrong teacher, wrong browser, expired or replayed state cannot exchange code',async()=>{
 const x=await setup(),args={...x,config,teacherId:'t1',code:'test-code',now};
 await assert.rejects(finishCalendarAuthorization({...args,teacherId:'t2'}),/invalid_or_expired_state/);
 await assert.rejects(finishCalendarAuthorization({...args,browserProof:randomSecret()}),/invalid_or_expired_state/);
 await assert.rejects(finishCalendarAuthorization({...args,now:now+600000}),/invalid_or_expired_state/);
 assert.equal(x.calls.length,0);
 const grant=await finishCalendarAuthorization(args);
 assert.equal(grant.googleSubject,'google-subject');assert.equal(grant.generation,3);
 assert.equal(JSON.stringify(grant).includes('refresh-test'),false);assert.equal(JSON.stringify(grant).includes('access-test'),false);
 assert.equal(await openSecret(x.key,grant.refreshBox,grantContext('t1','google-subject')),'refresh-test');
 assert.equal(x.calls[0].options.body.get('code'),'test-code');
 assert.equal(await hashSecret(x.calls[0].options.body.get('code_verifier')),new URL(x.authorizeUrl).searchParams.get('code_challenge'));
 assert.equal(x.calls[1].options.headers.Authorization,'Bearer access-test');
 await assert.rejects(finishCalendarAuthorization(args),/invalid_or_expired_state/);
 assert.equal(x.calls.length,2);
});
test('credential ciphertext cannot be replayed across teachers or altered',async()=>{
 const k=await makeKey(),context=grantContext('t1','sub'),box=await sealSecret(k,'secret',context);
 assert.equal(await openSecret(k,box,context),'secret');
 await assert.rejects(openSecret(k,box,grantContext('t2','sub')));
 await assert.rejects(openSecret(k,{...box,ciphertext:(box.ciphertext[0]==='A'?'B':'A')+box.ciphertext.slice(1)},context));
 const b=await sealSecret(k,'secret',context);assert.notEqual(b.iv,box.iv);
});
test('partial consent, unexpected wider scopes and missing offline grant fail closed',async()=>{
 for(const data of [{...tokenData,scope:'openid'},{...tokenData,scope:tokenData.scope+' https://www.googleapis.com/auth/calendar'},{...tokenData,refresh_token:undefined}]){
  const x=await setup();let calls=0;
  await assert.rejects(finishCalendarAuthorization({...x,config,teacherId:'t1',code:'test-code',now,fetchImpl:async()=>{calls++;return {ok:true,json:async()=>data};}}),/calendar_scope_mismatch|offline_access_required/);
  assert.equal(calls,1);
 }
});
test('refresh encrypts rotated refresh token, distinguishes revoked consent and does not leak provider text',async()=>{
 const key=await makeKey(),googleSubject='sub',teacherId='t1',refreshBox=await sealSecret(key,'old',grantContext(teacherId,googleSubject));
 const args={config,key,teacherId,googleSubject,refreshBox,now};
 const r=await refreshCalendarAccess({...args,fetchImpl:async(url,opts)=>{
  assert.equal(url,'https://oauth2.googleapis.com/token');assert.equal(opts.body.get('refresh_token'),'old');
  return {ok:true,json:async()=>({...tokenData,refresh_token:'new',scope:undefined})};
 }});
 assert.equal(r.accessToken,'access-test');assert.equal(r.expiresAt,now+3600000);
 assert.equal(await openSecret(key,r.refreshBox,grantContext(teacherId,googleSubject)),'new');
 await assert.rejects(refreshCalendarAccess({...args,fetchImpl:async()=>({ok:false,status:400,json:async()=>({error:'invalid_grant',error_description:'PRIVATE'})})}),/^GoogleCalendarOAuthError: reconnect_required$/);
 await assert.rejects(refreshCalendarAccess({...args,fetchImpl:async()=>{throw Error('PRIVATE')}}),/^GoogleCalendarOAuthError: provider_unavailable$/);
});
test('revoke sends token only to Google in POST body and reports failures safely',async()=>{
 const key=await makeKey(),teacherId='t1',googleSubject='sub',refreshBox=await sealSecret(key,'secret',grantContext(teacherId,googleSubject));
 const args={key,teacherId,googleSubject,refreshBox};
 const r=await revokeCalendarGrant({...args,fetchImpl:async(url,opts)=>{assert.equal(url,'https://oauth2.googleapis.com/revoke');assert.equal(opts.method,'POST');assert.equal(opts.body.get('token'),'secret');return {ok:true};}});
 assert.deepEqual(r,{revoked:true});assert.deepEqual(await revokeCalendarGrant({...args,fetchImpl:async()=>{throw Error('PRIVATE')}}),{revoked:false});
});
