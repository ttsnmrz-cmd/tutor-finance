export const diagnosticSchema = 'profiprofit-diagnostic';
export const unitKinds = ['choice', 'inline-choice', 'text', 'manual'] as const;
export const provenances = ['official', 'AI-generated', 'teacher-verified'] as const;
export type UnitKind = typeof unitKinds[number];
export type Provenance = typeof provenances[number];
export type Option = {id:string;label:string};
export type Topic = {id:string;number:string;title:string;rule:string;example:string;source:string};
export type AnswerKey = {provenance:Provenance;accepted:string[];caseSensitive:boolean;ignorePunctuation:boolean;ignoreDiacritics:boolean};
export type Unit = {id:string;number:string;prompt:string;kind:UnitKind;topicIds?:string[];options?:Option[];key?:AnswerKey;explanation?:string};
export type Sentence = {number:string;prompt:string;topicIds?:string[]};
export type Exercise = {id:string;number:string;prompt:string;topicIds:string[];sentences?:Sentence[];units:Unit[]};
export type DiagnosticTest = {title:string;description?:string;language:string;explanationLanguage:string;catalogId:string;difficultyId:string;topics:Topic[];exercises:Exercise[]};
export type DiagnosticPackage = {schema:typeof diagnosticSchema;version:1;test:DiagnosticTest};
export type DiagnosticStatus = 'assigned'|'in_progress'|'submitted'|'completed';
export type Grade = 'correct'|'incorrect'|'unanswered'|'manual';
export type Stats = Record<Grade|'total',number>;
export type TopicResult = Topic & Stats;
export type ResultUnit = Pick<Unit,'id'|'number'|'prompt'|'options'|'explanation'> & {
  exerciseRef?:number;
  sentencePrompt?:string;
  topicIds:string[];status:Grade;answer:string|null;accepted:string[];
};
export type TopicSummary = Pick<TopicResult,'id'|'number'|'title'> & Stats;
export type AttemptSummary = {
  id:string;title:string;status:DiagnosticStatus;attemptNumber:number;assignedAt:string;completedAt:string|null;
  stats:Stats|null;topics:TopicSummary[]|null;language:string;catalogId:string;difficultyId:string;
};
export type DiagnosticResult = Omit<AttemptSummary,'topics'> & {
  topics:TopicResult[];units:ResultUnit[];exercises?:{ref:number;prompt:string}[];
};
export type DiagnosticIssue = {path:string;code:'invalid'|'duplicate'|'reference'|'unclassified'|'unverified'|'noTopics'};

const stableId = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,79}$/;
const languageTag = /^[A-Za-z]{2,8}(?:-[A-Za-z0-9]{1,8})*$/;
const maxBytes = 256 * 1024;
const keys = {
  root:['schema','version','test'],
  test:['title','description','language','explanationLanguage','catalogId','difficultyId','topics','exercises'],
  topic:['id','number','title','rule','example','source'],
  exercise:['id','number','prompt','topicIds','sentences','units'],
  sentence:['number','prompt','topicIds'],
  unit:['id','number','prompt','kind','topicIds','options','key','explanation'],
  key:['provenance','accepted','caseSensitive','ignorePunctuation','ignoreDiacritics'],
  option:['id','label'],
};

export function newDiagnostic():DiagnosticPackage {
  return {schema:diagnosticSchema,version:1,test:{title:'',language:'',explanationLanguage:'',catalogId:crypto.randomUUID(),difficultyId:'',topics:[],exercises:[]}};
}

export function normalizeAnswer(value:string, key:AnswerKey):string {
  let answer = value.normalize('NFC');
  if (!key.caseSensitive) answer = answer.toLowerCase();
  if (key.ignoreDiacritics) answer = answer.normalize('NFD').replace(/\p{M}/gu,'').replace(/[łŁ]/g,letter=>letter==='ł'?'l':'L');
  if (key.ignorePunctuation) answer = answer.replace(/\p{P}/gu,'');
  return answer.normalize('NFC').replace(/\p{White_Space}+/gu,' ').trim();
}

export function inspectDiagnostic(value:unknown):{package:DiagnosticPackage|null;errors:DiagnosticIssue[];warnings:DiagnosticIssue[]} {
  const errors:DiagnosticIssue[] = [];
  const warnings:DiagnosticIssue[] = [];
  const issue = (path:string,code:DiagnosticIssue['code']='invalid') => errors.push({path,code});
  const asObject = (input:unknown,path:string,allowed:string[]) => {
    if (!input || typeof input !== 'object' || Array.isArray(input)) { issue(path); return {}; }
    const object = input as Record<string,unknown>;
    if (Object.keys(object).some(key=>!allowed.includes(key))) issue(path);
    return object;
  };
  const asArray = (input:unknown,path:string,min:number,max:number):unknown[] => {
    if (!Array.isArray(input) || input.length<min || input.length>max) { issue(path); return []; }
    return input;
  };
  const string = (input:unknown,path:string,max=5000,required=true) => {
    if (typeof input!=='string' || (required&&!input.trim()) || input.length>max || input.includes('\u0000')) { issue(path); return ''; }
    return input;
  };
  const id = (input:unknown,path:string,seen?:Set<string>) => {
    const key = string(input,path,80);
    if (!stableId.test(key)) issue(path);
    if (seen?.has(key)) issue(path,'duplicate');
    seen?.add(key);
    return key;
  };
  const root = asObject(value,'$',keys.root);
  if (root.schema!==diagnosticSchema || root.version!==1) issue('$');
  if (new TextEncoder().encode(JSON.stringify(value) ?? '').length>maxBytes) issue('$');
  const test = asObject(root.test,'test',keys.test);
  string(test.title,'test.title',200);
  if(test.description!==undefined)string(test.description,'test.description',2000,false);
  for (const prop of ['language','explanationLanguage']) {
    if (!languageTag.test(string(test[prop],'test.'+prop,63))) issue('test.'+prop);
  }
  id(test.catalogId,'test.catalogId');
  id(test.difficultyId,'test.difficultyId');
  const topics = new Set<string>();
  const topicNumbers = new Set<string>();
  const catalog = asArray(test.topics,'test.topics',0,100);
  if (!catalog.length) warnings.push({path:'test.topics',code:'noTopics'});
  const number = (input:unknown,path:string,seen:Set<string>) => {
    const label = string(input,path,80);
    if (seen.has(label)) issue(path,'duplicate');
    seen.add(label);
  };
  catalog.forEach((value,i)=>{
    const path = `test.topics[${i}]`;
    const topic = asObject(value,path,keys.topic);
    id(topic.id,path+'.id',topics);
    number(topic.number,path+'.number',topicNumbers);
    for (const field of ['title','rule','example','source']) string(topic[field],path+'.'+field,2000);
  });
  const references = (input:unknown,path:string) => {
    const seen = new Set<string>();
    asArray(input,path,0,100).forEach((value,i)=>{
      const location = `${path}[${i}]`;
      if (!topics.has(id(value,location,seen))) issue(location,'reference');
    });
    return seen.size;
  };
  const exerciseIds = new Set<string>(), exerciseNumbers = new Set<string>(), unitIds = new Set<string>();
  asArray(test.exercises,'test.exercises',1,100).forEach((value,i)=>{
    const path = `test.exercises[${i}]`;
    const exercise = asObject(value,path,keys.exercise);
    id(exercise.id,path+'.id',exerciseIds);
    number(exercise.number,path+'.number',exerciseNumbers);
    string(exercise.prompt,path+'.prompt',5000,false);
    const inherited = references(exercise.topicIds,path+'.topicIds');
    const unitNumbers = new Set<string>();
    const units=asArray(exercise.units,path+'.units',1,100);
    const sentenceTopics:number[]=[];
    const sentenceNumbers=new Set<string>();
    if (exercise.sentences!==undefined) {
      asArray(exercise.sentences,path+'.sentences',1,100).forEach((value,j)=>{
        const loc=`${path}.sentences[${j}]`;
        const sentence=asObject(value,loc,keys.sentence);
        number(sentence.number,loc+'.number',sentenceNumbers);
        const count=gapCount(string(sentence.prompt,loc+'.prompt'));
        const topics=sentence.topicIds===undefined?inherited:references(sentence.topicIds,loc+'.topicIds');
        if (!count) issue(loc+'.prompt');
        for(let i=0;i<count&&sentenceTopics.length<=units.length;i++) sentenceTopics.push(topics);
      });
      if (sentenceTopics.length!==units.length) issue(path+'.sentences');
    }
    units.forEach((value,j)=>{
      const loc = `${path}.units[${j}]`;
      const unit = asObject(value,loc,keys.unit);
      id(unit.id,loc+'.id',unitIds);
      number(unit.number,loc+'.number',unitNumbers);
      string(unit.prompt,loc+'.prompt');
      if (unit.explanation!==undefined) string(unit.explanation,loc+'.explanation',2000,false);
      if (!(unit.topicIds===undefined?(sentenceTopics[j]??inherited):references(unit.topicIds,loc+'.topicIds'))) warnings.push({path:loc,code:'unclassified'});
      const choice = unit.kind==='choice'||unit.kind==='inline-choice';
      if (!unitKinds.includes(unit.kind as UnitKind)) issue(loc+'.kind');
      if (exercise.sentences!==undefined&&unit.kind!=='text') issue(loc+'.kind');
      const optionIds = new Set<string>(), labels = new Set<string>();
      if (choice) asArray(unit.options,loc+'.options',2,20).forEach((value,k)=>{
        const optionPath = `${loc}.options[${k}]`;
        const option = asObject(value,optionPath,keys.option);
        id(option.id,optionPath+'.id',optionIds);
        const label = string(option.label,optionPath+'.label',500).normalize('NFC').replace(/\p{White_Space}+/gu,' ').trim();
        if (labels.has(label)) issue(optionPath+'.label','duplicate');
        labels.add(label);
      });
      else if (unit.options!==undefined) issue(loc+'.options');
      if (unit.kind==='manual') {
        if (unit.key!==undefined) issue(loc+'.key');
        return;
      }
      const key = asObject(unit.key,loc+'.key',keys.key);
      if (!provenances.includes(key.provenance as Provenance)) issue(loc+'.key.provenance');
      if (key.provenance==='AI-generated') warnings.push({path:loc,code:'unverified'});
      for (const field of ['caseSensitive','ignorePunctuation','ignoreDiacritics']) {
        if (typeof key[field]!=='boolean' || choice&&key[field]!== (field==='caseSensitive')) issue(loc+'.key.'+field);
      }
      const answers = new Set<string>();
      asArray(key.accepted,loc+'.key.accepted',1,20).forEach((answer,k)=>{
        const answerPath = `${loc}.key.accepted[${k}]`;
        const text = string(answer,answerPath,1000);
        const normalized = choice?text:normalizeAnswer(text,key as AnswerKey);
        if (!normalized) issue(answerPath);
        if (choice&&!optionIds.has(text)) issue(answerPath,'reference');
        if (answers.has(normalized)) issue(answerPath,'duplicate');
        answers.add(normalized);
      });
    });
  });
  if (unitIds.size>200) issue('test.exercises');
  return {package:errors.length?null:value as DiagnosticPackage,errors,warnings};
}

export function parseDiagnostic(json:string) {
  if (new TextEncoder().encode(json).length>maxBytes) return inspectDiagnostic(null);
  try { return inspectDiagnostic(JSON.parse(json)); }
  catch { return inspectDiagnostic(null); }
}

export function serializeDiagnostic(value:DiagnosticPackage) {
  const formatted = JSON.stringify(value,null,2)+'\n';
  return new TextEncoder().encode(formatted).length<=maxBytes?formatted:JSON.stringify(value);
}

export function topicTimeline(history:AttemptSummary[]) {
  const groups = new Map<string,{key:string;topic:TopicSummary;difficultyId:string;language:string;points:{attemptId:string;date:string;stats:Stats}[]}>();
  for (const attempt of history) {
    if (attempt.status!=='completed' || !attempt.completedAt) continue;
    for (const topic of attempt.topics??[]) {
      if (!topic.total) continue;
      const key = JSON.stringify([attempt.language.toLowerCase(),attempt.catalogId,topic.id,attempt.difficultyId]);
      const group = groups.get(key)??{key,topic,difficultyId:attempt.difficultyId,language:attempt.language,points:[]};
      group.points.push({attemptId:attempt.id,date:attempt.completedAt,stats:topic});
      groups.set(key,group);
    }
  }
  return [...groups.values()].map(group=>({...group,points:group.points.sort((a,b)=>a.date.localeCompare(b.date))}));
}

export function hasInlineTextGaps(exercise:{prompt:string;units:{kind:UnitKind}[]}) {
  return exercise.units.length>0&&exercise.units.every(unit=>unit.kind==='text')
    && gapCount(exercise.prompt)===exercise.units.length;
}

export const gapCount=(prompt:string)=>prompt.match(/_{2,}/g)?.length??0;

export function rulesToReview<T extends Stats>(topics:T[]) {
  return topics.filter(topic=>topic.incorrect>0).sort((a,b)=>
    b.incorrect-a.incorrect||(b.correct+b.incorrect)-(a.correct+a.incorrect));
}

export function revisionPackage(result:DiagnosticResult) {
  const errors = result.units.filter(unit=>unit.status==='incorrect'||unit.status==='unanswered');
  const affected = new Set(errors.map(unit=>unit.exerciseRef));
  const exercises = (result.exercises??[]).filter(exercise=>affected.has(exercise.ref)&&exercise.prompt.trim());
  const exerciseRefs = new Map(exercises.map((exercise,i)=>[exercise.ref,`e${i+1}`]));
  const topicRefs = new Map((result.topics??[]).map((topic,i)=>[topic.id,`t${i+1}`]));
  const display = (unit:ResultUnit,answer:string) => unit.options?answer.split(',').map(id=>unit.options?.find(option=>option.id===id)?.label??id).join(' / '):answer;
  return {
    schema:'profiprofit-diagnostic-revision',version:1,
    testLanguage:result.language,
    stats:result.stats,
    exercises:exercises.map(({ref,prompt})=>({ref:exerciseRefs.get(ref),prompt})),
    topics:(result.topics??[]).map(({id,title,rule,example,source,total,correct,incorrect,unanswered,manual})=>({
      ref:topicRefs.get(id),title,rule,example,source,total,correct,incorrect,unanswered,manual,
    })),
    errors:errors.map(unit=>({
      number:unit.number,status:unit.status,topicRefs:unit.topicIds.map(id=>topicRefs.get(id)),
      prompt:unit.sentencePrompt??unit.prompt,accepted:unit.accepted.map(answer=>display(unit,answer)),
      ...(unit.exerciseRef!==undefined&&exerciseRefs.has(unit.exerciseRef)?{exerciseRef:exerciseRefs.get(unit.exerciseRef)}:{}),
    })),
  };
}
