// Server-only primitives for separate Google Calendar OAuth (not Supabase login).
// Never import this module into the browser bundle. Configuration and keys are
// injected by the trusted Edge Function, not derived from incoming requests.
export const GOOGLE_CALENDAR_SCOPES=Object.freeze([
 'openid',
 'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
 'https://www.googleapis.com/auth/calendar.events.readonly'
]);
const authorizeEndpoint='https://accounts.google.com/o/oauth2/v2/auth';
const tokenEndpoint='https://oauth2.googleapis.com/token';
const userinfoEndpoint='https://openidconnect.googleapis.com/v1/userinfo';
const encoder=new TextEncoder(),decoder=new TextDecoder();
const b64url=bytes=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const unb64=v=>Uint8Array.from(atob(v.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(v.length/4)*4,'=')),c=>c.charCodeAt(0));
const opaque=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{43}$/.test(v);
const nonempty=v=>typeof v==='string'&&!!v.trim();
export const randomSecret=()=>b64url(crypto.getRandomValues(new Uint8Array(32)));
export async function hashSecret(value){
 if(!opaque(value))throw Error('Invalid OAuth proof');
 return b64url(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(value))));
}
function configChecked(config){
 if(!nonempty(config?.clientId)||!nonempty(config?.clientSecret)||!nonempty(config?.redirectUri))throw Error('Google Calendar is not configured');
 const u=new URL(config.redirectUri);
 if((u.protocol!=='https:'&&!(config.allowLocalhost===true&&u.protocol==='http:'&&['127.0.0.1','localhost'].includes(u.hostname)))||u.username||u.password||u.search||u.hash)throw Error('Invalid configured redirect URI');
 return config;
}
export async function importCredentialKey(raw){
 if(!(raw instanceof Uint8Array)||raw.length!==32)throw Error('Invalid encryption key');
 return crypto.subtle.importKey('raw',raw,{name:'AES-GCM'},false,['encrypt','decrypt']);
}
// Authenticated encryption binds the ciphertext to the teacher, purpose and row.
// Unique random IV for each encryption. The raw key is a server-side secret.
export async function sealSecret(key,value,context){
 if(!nonempty(value)||!nonempty(context))throw Error('Invalid credential envelope');
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encoder.encode(context)},key,encoder.encode(value));
 return {version:1,iv:b64url(iv),ciphertext:b64url(new Uint8Array(encrypted))};
}
export async function openSecret(key,box,context){
 if(box?.version!==1||!nonempty(box.iv)||!nonempty(box.ciphertext)||!nonempty(context))throw Error('Invalid credential envelope');
 const iv=unb64(box.iv);if(iv.length!==12)throw Error('Invalid credential envelope');
 const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:encoder.encode(context)},key,unb64(box.ciphertext));
 return decoder.decode(bytes);
}
const pendingContext=(teacherId,stateHash)=>JSON.stringify(['google-calendar-pkce-v1',teacherId,stateHash]);
export const grantContext=(teacherId,subject)=>JSON.stringify(['google-calendar-grant-v1',teacherId,subject]);

// browserProof is generated in the initiating browser, stored in sessionStorage,
// and NOT included in the Google URL. It binds finalize to that same browser.
// Persist pending before returning authorizeUrl. Caller holds the teacher mode lock.
export async function prepareCalendarAuthorization({config,key,teacherId,generation,browserProof,now=Date.now()}){
 configChecked(config);
 if(!nonempty(teacherId)||!Number.isSafeInteger(generation)||generation<0||!Number.isFinite(now))throw Error('Invalid teacher authorization context');
 const proofHash=await hashSecret(browserProof),state=randomSecret(),verifier=randomSecret();
 const stateHash=await hashSecret(state),challenge=await hashSecret(verifier);
 const pending={teacherId,generation,stateHash,proofHash,expiresAt:now+10*60*1000,verifierBox:await sealSecret(key,verifier,pendingContext(teacherId,stateHash))};
 const query=new URLSearchParams({client_id:config.clientId,redirect_uri:config.redirectUri,response_type:'code',scope:GOOGLE_CALENDAR_SCOPES.join(' '),state,code_challenge:challenge,code_challenge_method:'S256',access_type:'offline',prompt:'consent select_account',include_granted_scopes:'false'});
 return {authorizeUrl:authorizeEndpoint+'?'+query.toString(),pending};
}

export class GoogleCalendarOAuthError extends Error{
 constructor(kind){super(kind);this.name='GoogleCalendarOAuthError';this.kind=kind;}
}
async function requestToken(config,body,fetchImpl,signal){
 configChecked(config);
 let res;
 try{res=await fetchImpl(tokenEndpoint,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json'},body:new URLSearchParams({...body,client_id:config.clientId,client_secret:config.clientSecret}),redirect:'error',signal});}
 catch{throw new GoogleCalendarOAuthError('provider_unavailable');}
 let data;try{data=await res.json();}catch{throw new GoogleCalendarOAuthError('invalid_provider_response');}
 if(!res.ok){
  // Never copy provider error_description or raw response to logs/UI.
  throw new GoogleCalendarOAuthError(data?.error==='invalid_grant'?'reconnect_required':res.status>=500||res.status===429?'provider_unavailable':'authorization_failed');
 }
 if(!nonempty(data.access_token)||String(data.token_type).toLowerCase()!=='bearer'||!Number.isFinite(data.expires_in)||data.expires_in<=0||data.expires_in>86400)throw new GoogleCalendarOAuthError('invalid_provider_response');
 return data;
}
function assertScopes(scope){
 const got=new Set(typeof scope==='string'?scope.trim().split(/\s+/):[]);
 if(GOOGLE_CALENDAR_SCOPES.some(s=>!got.has(s))||[...got].some(s=>!GOOGLE_CALENDAR_SCOPES.includes(s)))throw new GoogleCalendarOAuthError('calendar_scope_mismatch');
}

// consumePending must atomically match teacherId, stateHash, proofHash,
// unexpired pending generation and native authorizing mode, then DELETE the row.
// It is a trusted repository method, NOT an endpoint accepting client teacher IDs.
// finalize is called by the authenticated original teacher browser with code/state
// from the fixed callback and the separate sessionStorage proof.
export async function finishCalendarAuthorization({config,key,teacherId,state,browserProof,code,consumePending,fetchImpl=fetch,now=Date.now(),signal}){
 configChecked(config);
 if(!nonempty(teacherId)||!nonempty(code)||code.length>8192||typeof consumePending!=='function'||!Number.isFinite(now))throw Error('Invalid callback');
 const stateHash=await hashSecret(state),proofHash=await hashSecret(browserProof);
 const row=await consumePending({teacherId,stateHash,proofHash,now});
 if(!row||row.teacherId!==teacherId||row.stateHash!==stateHash||row.proofHash!==proofHash||!(row.expiresAt>now)||!Number.isSafeInteger(row.generation))throw new GoogleCalendarOAuthError('invalid_or_expired_state');
 const verifier=await openSecret(key,row.verifierBox,pendingContext(teacherId,stateHash));
 const data=await requestToken(config,{code,code_verifier:verifier,redirect_uri:config.redirectUri,grant_type:'authorization_code'},fetchImpl,signal);
 assertScopes(data.scope);
 if(!nonempty(data.refresh_token))throw new GoogleCalendarOAuthError('offline_access_required');
 // Trust the subject obtained from Google's authenticated HTTPS userinfo
 // endpoint, not an unverified decoded ID token or a user-supplied email.
 let identity;
 try{
  const res=await fetchImpl(userinfoEndpoint,{method:'GET',headers:{Authorization:'Bearer '+data.access_token,Accept:'application/json'},redirect:'error',signal});
  if(!res.ok)throw Error('identity');identity=await res.json();
 }catch{throw new GoogleCalendarOAuthError('identity_unavailable');}
 if(!nonempty(identity?.sub)||identity.sub.length>255)throw new GoogleCalendarOAuthError('identity_unavailable');
 // Return encrypted grant to the server orchestration only. The caller must
 // recheck mode generation under lock when storing it. Do not send to browser.
 return {teacherId,generation:row.generation,googleSubject:identity.sub,refreshBox:await sealSecret(key,data.refresh_token,grantContext(teacherId,identity.sub))};
}

export async function refreshCalendarAccess({config,key,teacherId,googleSubject,refreshBox,fetchImpl=fetch,signal,now=Date.now()}){
 if(!nonempty(teacherId)||!nonempty(googleSubject)||!Number.isFinite(now))throw Error('Invalid credential context');
 const context=grantContext(teacherId,googleSubject),refreshToken=await openSecret(key,refreshBox,context);
 const data=await requestToken(config,{refresh_token:refreshToken,grant_type:'refresh_token'},fetchImpl,signal);
 // Scope may be omitted on refresh when unchanged. Reject explicit scope drift.
 if(data.scope!==undefined)assertScopes(data.scope);
 return {accessToken:data.access_token,expiresAt:now+data.expires_in*1000,refreshBox:nonempty(data.refresh_token)?await sealSecret(key,data.refresh_token,context):refreshBox};
}

// Server calls this only after committing native mode and deleting the grant.
// Provider failure cannot undo the local disconnect. Never log the token.
export async function revokeCalendarGrant({key,teacherId,googleSubject,refreshBox,fetchImpl=fetch,signal}){
 const token=await openSecret(key,refreshBox,grantContext(teacherId,googleSubject));
 try{
  const res=await fetchImpl('https://oauth2.googleapis.com/revoke',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({token}),redirect:'error',signal});
  return {revoked:res.ok===true};
 }catch{return {revoked:false};}
}
