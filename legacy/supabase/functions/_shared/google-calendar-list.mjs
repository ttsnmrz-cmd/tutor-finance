// Calendar picker reads only the calendar list, not events. Server-side access token only.
export async function listTeachingCalendars({accessToken,fetchImpl=fetch,signal,maxPages=20}){
 if(typeof accessToken!=='string'||!accessToken.trim())throw Error('Calendar authorization required');
 if(!Number.isInteger(maxPages)||maxPages<1||maxPages>50)throw Error('Invalid page limit');
 const endpoint='https://www.googleapis.com/calendar/v3/users/me/calendarList?maxResults=250&showHidden=false&minAccessRole=reader&fields='+encodeURIComponent('nextPageToken,items(id,summary,summaryOverride,timeZone,primary,accessRole,deleted)');
 const calendars=[],seen=new Set(),ids=new Set();let pageToken=null;
 for(let page=0;page<maxPages;page++){
  const res=await fetchImpl(endpoint+(pageToken?'&pageToken='+encodeURIComponent(pageToken):''),{method:'GET',headers:{Authorization:'Bearer '+accessToken,Accept:'application/json'},redirect:'error',signal});
  if(!res.ok)throw Error('Calendar list request failed ('+res.status+')');
  const data=await res.json();if(!Array.isArray(data.items))throw Error('Invalid Calendar list response');
  for(const item of data.items){
   if(item.deleted||!['reader','writer','owner'].includes(item.accessRole)||typeof item.id!=='string'||!item.id.trim())continue;
   if(ids.has(item.id))throw Error('Duplicate calendar identity');ids.add(item.id);
   calendars.push({id:item.id,title:typeof item.summaryOverride==='string'&&item.summaryOverride.trim()?item.summaryOverride:typeof item.summary==='string'?item.summary:'',timeZone:typeof item.timeZone==='string'?item.timeZone:null,primary:item.primary===true});
  }
  if(!data.nextPageToken)return calendars;
  if(typeof data.nextPageToken!=='string'||seen.has(data.nextPageToken))throw Error('Invalid Calendar list pagination');
  pageToken=data.nextPageToken;seen.add(pageToken);
 }
 throw Error('Calendar list page limit exceeded');
}
