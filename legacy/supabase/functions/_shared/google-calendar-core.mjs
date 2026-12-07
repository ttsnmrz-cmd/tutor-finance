// Read-only reconciliation. No database or browser state.
const str=v=>typeof v==='string'&&v.trim()?v.trim():null;
const epoch=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i.test(v)&&Number.isFinite(Date.parse(v))?Date.parse(v):null;
const key=(kind,...parts)=>JSON.stringify([kind,...parts]);

export function meetLink(event){
 const raw=str(event?.hangoutLink)||str(event?.conferenceData?.entryPoints?.find(x=>x.entryPointType==='video')?.uri);
 if(!raw)return {meetUrl:null,meetState:'missing'};
 const code=/^https:\/\/meet\.google\.com\/([a-z]{3}-[a-z]{4}-[a-z]{3})(?:[?#][^\s]*)?$/i.exec(raw)?.[1];
 return code?{meetUrl:'https://meet.google.com/'+code.toLowerCase(),meetState:'available'}:{meetUrl:null,meetState:'invalid'};
}

export function normalizeEvent(raw){
 const eventId=str(raw?.id);if(!eventId)return null;
 const seriesId=str(raw.recurringEventId),original=epoch(raw.originalStartTime?.dateTime);
 const bindingKind=seriesId?'series':'event',bindingId=seriesId||eventId;
 // Cancellation tombstones may contain ONLY id. Use exact ID, never fabricate a series identity.
 const occurrenceKey=seriesId&&original!==null?key('instance',seriesId,new Date(original).toISOString()):seriesId||raw.status==='cancelled'?null:key('event',eventId);
 if(raw.status==='cancelled')return {eventId,seriesId,bindingKind,bindingId,occurrenceKey,status:'cancelled'};
 if(raw.eventType&&raw.eventType!=='default')return null;
 const startMs=epoch(raw.start?.dateTime),endMs=epoch(raw.end?.dateTime);
 if(!occurrenceKey||startMs===null||endMs===null||endMs<=startMs||(endMs-startMs)%60000!==0)return null;
 return {eventId,seriesId,bindingKind,bindingId,occurrenceKey,status:raw.status||'confirmed',startMs,endMs,duration:(endMs-startMs)/60000,title:str(raw.summary)||'',etag:str(raw.etag),...meetLink(raw)};
}

/** Server-scoped input. Lesson timestamps normalized to UTC by caller.
 * hasLiveSession=false must be explicit. Output is proposal only. */
export function previewCalendar({teacherId,connectionId,calendarId,events,bindings=[],links=[],students=[],lessons=[],now=Date.now()}){
 if(!str(teacherId)||!str(connectionId)||!str(calendarId)||!Array.isArray(events)||!Number.isFinite(now))throw Error('Missing calendar scope');
 const scope=r=>r.teacherId===teacherId&&r.connectionId===connectionId&&r.calendarId===calendarId;
 const ownedStudents=students.filter(s=>s.teacherId===teacherId&&!s.archived);
 const ownedLessons=lessons.filter(l=>l.teacherId===teacherId);
 const scopedLinks=links.filter(scope),scopedBindings=bindings.filter(scope);
 const normalized=events.map(normalizeEvent).filter(Boolean),result=[];
 const protectedLesson=l=>!l||l.startMs<=now||!Number.isFinite(l.startMs)||!['pending','scheduled'].includes(l.status)||l.hasLiveSession!==false||l.groupId!=null;
 for(const e of normalized){
  const item={eventId:e.eventId,occurrenceKey:e.occurrenceKey,bindingKind:e.bindingKind,bindingId:e.bindingId};
  const add=(action,extra={})=>result.push({...item,action,...extra});
  if(normalized.filter(x=>x.eventId===e.eventId||(e.occurrenceKey&&x.occurrenceKey===e.occurrenceKey)).length!==1){add('conflict',{reason:'duplicate_google_event'});continue;}
  const existing=scopedLinks.filter(l=>l.eventId===e.eventId||(e.occurrenceKey&&l.occurrenceKey===e.occurrenceKey));
  if(existing.length>1){add('conflict',{reason:'duplicate_link'});continue;}
  const link=existing[0],lesson=link?ownedLessons.find(l=>String(l.id)===String(link.lessonId)):null;
  if(link&&(!lesson||!ownedStudents.some(s=>s.id===lesson.studentId))){add('conflict',{reason:'invalid_link_owner'});continue;}
  if(link&&e.occurrenceKey&&link.occurrenceKey!==e.occurrenceKey){add('conflict',{reason:'identity_changed'});continue;}
  if(e.status==='cancelled'){
   if(!link){add('ignore');continue;}
   if(protectedLesson(lesson)){add('protected',{lessonId:lesson.id,reason:'historical_or_live'});continue;}
   add('review_cancellation',{lessonId:lesson.id});continue;
  }
  if(e.status!=='confirmed'){add('ignore',{reason:'unconfirmed_event'});continue;}
  if(link&&protectedLesson(lesson)){add('protected',{lessonId:lesson.id,reason:'historical_or_live'});continue;}
  if(e.startMs<=now){add(link?'conflict':'ignore',{reason:'event_in_past'});continue;}
  const matches=scopedBindings.filter(b=>b.kind===e.bindingKind&&b.googleId===e.bindingId);
  if(matches.length>1){add('conflict',{reason:'duplicate_binding'});continue;}
  if(!matches.length){add(link?'conflict':'unmapped',{reason:link?'binding_missing':undefined,title:e.title,startMs:e.startMs,duration:e.duration});continue;}
  const binding=matches[0];
  if(binding.ignored===true){add(link?'conflict':'ignore',{reason:link?'linked_binding_ignored':undefined});continue;}
  if(!ownedStudents.some(s=>s.id===binding.studentId)){add('conflict',{reason:'invalid_student'});continue;}
  if(link&&lesson.studentId!==binding.studentId){add('conflict',{reason:'student_changed',lessonId:lesson.id});continue;}
  const proposed={studentId:binding.studentId,startMs:e.startMs,duration:e.duration,meetUrl:e.meetUrl,meetState:e.meetState};
  if(link){
   const changed=lesson.startMs!==e.startMs||lesson.duration!==e.duration||(lesson.meetUrl??null)!==e.meetUrl||link.eventId!==e.eventId;
   add(changed?'review_update':'unchanged',{lessonId:lesson.id,proposed});continue;
  }
  const candidates=ownedLessons.filter(l=>l.studentId===binding.studentId&&!protectedLesson(l)&&l.startMs===e.startMs&&l.duration===e.duration&&!links.some(x=>x.teacherId===teacherId&&String(x.lessonId)===String(l.id)));
  add('review_link_or_import',{proposed,candidateLessonIds:candidates.map(l=>l.id)});
 }
 return result;
}
