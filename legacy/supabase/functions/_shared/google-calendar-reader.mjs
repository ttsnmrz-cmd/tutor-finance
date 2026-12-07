// Caller authenticates teacher, obtains server token and checks saved calendar ID.
// No secrets in URL, browser, logs or output.
export async function listCalendarWindow({accessToken,calendarId,timeMin,timeMax,fetchImpl=fetch,signal,maxPages=20}){
 if(typeof accessToken!=='string'||!accessToken.trim()||typeof calendarId!=='string'||!calendarId.trim())throw Error('Calendar authorization required');
 const from=Date.parse(timeMin),to=Date.parse(timeMax);
 if(!Number.isFinite(from)||!Number.isFinite(to)||to<=from||to-from>90*86400000)throw Error('Invalid calendar window');
 if(!Number.isInteger(maxPages)||maxPages<1||maxPages>50)throw Error('Invalid page limit');
 const endpoint='https://www.googleapis.com/calendar/v3/calendars/'+encodeURIComponent(calendarId)+'/events';
 const fields='nextPageToken,items(id,status,summary,eventType,etag,recurringEventId,originalStartTime,start,end,hangoutLink,conferenceData(entryPoints(entryPointType,uri)))';
 const query='singleEvents=true&showDeleted=true&maxResults=250&timeMin='+encodeURIComponent(new Date(from).toISOString())+'&timeMax='+encodeURIComponent(new Date(to).toISOString())+'&fields='+encodeURIComponent(fields);
 const events=[],seen=new Set();let pageToken=null;
 for(let page=0;page<maxPages;page++){
  const res=await fetchImpl(endpoint+'?'+query+(pageToken?'&pageToken='+encodeURIComponent(pageToken):''),{method:'GET',headers:{Authorization:'Bearer '+accessToken,Accept:'application/json'},redirect:'error',signal});
  if(!res.ok)throw Error('Calendar API request failed ('+res.status+')');
  const payload=await res.json();
  if(!Array.isArray(payload.items))throw Error('Invalid Calendar response');
  // Explicit field allowlist, including when a mock or unexpected provider returns extra fields.
  events.push(...payload.items.map(e=>({id:e.id,status:e.status,summary:e.summary,eventType:e.eventType,etag:e.etag,recurringEventId:e.recurringEventId,originalStartTime:e.originalStartTime,start:e.start,end:e.end,hangoutLink:e.hangoutLink,conferenceData:e.conferenceData?{entryPoints:e.conferenceData.entryPoints?.map(p=>({entryPointType:p.entryPointType,uri:p.uri}))}:undefined})));
  if(!payload.nextPageToken)return events;
  if(typeof payload.nextPageToken!=='string'||seen.has(payload.nextPageToken))throw Error('Invalid Calendar pagination');
  pageToken=payload.nextPageToken;seen.add(pageToken);
 }
 throw Error('Calendar page limit exceeded');
}
