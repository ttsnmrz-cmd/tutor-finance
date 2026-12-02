import {blockTypes, type Block, type Plan} from '../planning/model.ts';
import {answerIndices, builderType, type ChoiceItem} from '../builder/choiceData.ts';

export type MediaRequest = {
 id:string;
 kind:'image'|'audio'|'video';
 name:string;
 caption?:string;
 target:'gallery'|'label'|'media'|'inline';
 source?:{textbook:string;level?:string;edition?:string;unit?:string;lesson?:string;exercise?:string;page?:string;track?:string};
};
export type ExchangeBlock = Block & {mediaRequests?:MediaRequest[];labelPendingAnswers?:string[]};
export type Exchange = {format:'profiprofit-exchange';version:1} & (
 {kind:'lesson';plan:Plan} | {kind:'exercises';blocks:Block[]}
);

const modes:Partial<Record<Block['type'],string[]>> = {
 text:['inline','columns','free_columns','gallery','image_labeling','image_gap','vocabulary_list'],
 questions:['single'], gaps:['typed'], ranking:['sentence','letters']
};
function record(value:unknown):value is Record<string,unknown>{
 return !!value && typeof value==='object' && !Array.isArray(value);
}
function requireFields(value:unknown,path:string,strings:string[],arrays:string[]=[],numbers:string[]=[],booleans:string[]=[]){
 if(!record(value))throw Error(path+': expected an object');
 for(const key of strings)if(typeof value[key]!=='string')throw Error(path+'.'+key+': expected text');
 for(const key of arrays)if(!Array.isArray(value[key]))throw Error(path+'.'+key+': expected an array');
 for(const key of numbers)if(typeof value[key]!=='number'||!Number.isFinite(value[key])||Number(value[key])<0)throw Error(path+'.'+key+': expected a non-negative number');
 for(const key of booleans)if(typeof value[key]!=='boolean')throw Error(path+'.'+key+': expected true or false');
 return value;
}
function unique(rows:{id:string}[],path:string){
 if(rows.some(row=>!row.id.trim())||new Set(rows.map(row=>row.id)).size!==rows.length)throw Error(path+': IDs must be nonempty and unique');
}
function validateBlocks(rows:unknown[]){
 for(const [index,row] of rows.entries()){
  const path='blocks['+index+']';
  const block=requireFields(row,path,['id','stage','title','type','instructions','content','role','scope'],['items','objectives'],['minutes']);
  const type=block.type as Block['type'];
  if(!blockTypes.includes(type)||(block.choiceMode!==undefined&&!modes[type]?.includes(String(block.choiceMode))))throw Error(path+': unknown exercise type or mode');
  if(!['presentation','practice','assessment'].includes(String(block.role))||!['lesson','homework','reserve'].includes(String(block.scope)))throw Error(path+': unknown role or scope');
  if((block.objectives as unknown[]).some(id=>typeof id!=='string'))throw Error(path+'.objectives: expected IDs');
  for(const [i,item] of (block.items as unknown[]).entries()){
   const value=requireFields(item,path+'.items['+i+']',['prompt']);
   if(value.sentenceTiles!==undefined){
    if(!Array.isArray(value.sentenceTiles))throw Error(path+": invalid sentence tiles");
    for(const tile of value.sentenceTiles){const data=requireFields(tile,path+".sentenceTiles",["id"],["parts"]);if((data.parts as unknown[]).some(part=>typeof part!=="string"))throw Error(path+": invalid sentence tile text");}
   }
   if(value.expected!==undefined&&typeof value.expected!=='string')throw Error(path+': expected answer text');
   if(value.options!==undefined&&(!Array.isArray(value.options)||value.options.some(option=>typeof option!=='string')))throw Error(path+': invalid answer options');
  }
  for(const [key,fields,numbers] of [
   ['columns',['id','title'],[]],['galleryImages',['id','name','caption'],[]],
   ['mediaFiles',['id','name','mime','kind','caption'],[]],['mediaLinks',['id','videoId','caption'],[]],
   ['externalMedia',['id','url','kind','caption'],[]],
   ['labelZones',['id','answer'],['x','y','w','h']],['vocabularyWords',['word','ipa','translation'],[]]
  ] as const){
   const entries=block[key];
   if(entries===undefined)continue;
   if(!Array.isArray(entries))throw Error(path+'.'+key+': expected an array');
   entries.forEach(entry=>requireFields(entry,path+'.'+key,[...fields],[],[...numbers]));
  }
  if(block.labelPendingAnswers!==undefined&&(!Array.isArray(block.labelPendingAnswers)||block.labelPendingAnswers.some(answer=>typeof answer!=="string")))throw Error(path+": invalid pending image answers");
  if(block.labelImage!==undefined)requireFields(block.labelImage,path+'.labelImage',['id','name','caption']);
  if(block.labelImage!==undefined||['galleryImages','mediaFiles'].some(key=>(block[key] as unknown[]|undefined)?.length))throw Error(path+': upload files through media requests or import a portable package');
  for(const owner of [block,...block.items as Record<string,unknown>[]]){
   if(owner.editorFormatting===undefined)continue;
   if(!record(owner.editorFormatting))throw Error(path+': invalid formatting');
   for(const entry of Object.values(owner.editorFormatting)){
    const formatting=requireFields(entry,path+'.editorFormatting',['plain','html']);
    if(typeof document!=='undefined'){
     const template=document.createElement('template');
     template.innerHTML=String(formatting.html);
     if(template.content.querySelector('[data-storage-path]'))throw Error(path+': inline images must use a media request or a portable package');
    }
   }
  }
  if(block.exchangeFiles!==undefined){
   if(!record(block.exchangeFiles))throw Error(path+": invalid packaged files");
   for(const file of Object.values(block.exchangeFiles))requireFields(file,path+".exchangeFiles",["name","mime","base64"]);
  }
  if(block.mediaRequests!==undefined){
   if(!Array.isArray(block.mediaRequests))throw Error(path+'.mediaRequests: expected an array');
   for(const request of block.mediaRequests){
    const media=requireFields(request,path+'.mediaRequests',['id','kind','name','target']);
    if(!(media.kind==='image'&&(media.target==='gallery'||media.target==='label'||media.target==='inline')||['audio','video'].includes(String(media.kind))&&media.target==='media'))throw Error(path+': invalid media request');
    if(media.source!==undefined)requireFields(media.source,path+'.mediaRequests.source',['textbook']);
   }
   unique(block.mediaRequests,path+'.mediaRequests');
  }
 }
 unique(rows as Block[],'blocks');
}

function checkPrivateData(value:unknown){
 if(Array.isArray(value)){for(const entry of value)checkPrivateData(entry);return;}
 if(!record(value))return;
 for(const [key,entry] of Object.entries(value)){
  if(/^(?:__proto__|constructor|prototype|password|credentials?|access_?token|refresh_?token|student_?id|student_?answers|teacher_?id|answer_?history)$/i.test(key))throw Error('Exchange contains private or unsupported fields');
  if(typeof entry==='string'&&/\/storage\/v1\/object\/sign\//i.test(entry))throw Error('Replace temporary signed links with portable media');
  if(key!=='exchangeFiles')checkPrivateData(entry);
 }
}

export function parseExchange(text:string):Exchange{
 let input:unknown;
 try{input=JSON.parse(text.replace(/^\uFEFF/,''));}catch{throw Error('Invalid JSON');}
 if(!record(input)||input.format!=='profiprofit-exchange'||input.version!==1)throw Error('Unknown exchange format or version');
 if(input.kind==='exercises'){
  if(!Array.isArray(input.blocks)||!input.blocks.length)throw Error('Expected at least one exercise');
  validateBlocks(input.blocks);
 }else if(input.kind==='lesson'){
  const plan=requireFields(input.plan,'plan',['title','cefr','age','framework','vocabulary','grammar','outcomes'],['objectives','stages','blocks'],['duration']);
  if(plan.schemaVersion!==1||!String(plan.title).trim()||!['PPP','TTT','TBL','Custom'].includes(String(plan.framework)))throw Error('Invalid lesson version, title or framework');
  const stages=plan.stages as Plan['stages'],objectives=plan.objectives as Plan['objectives'];
  stages.forEach(stage=>requireFields(stage,'stages',['id','name','purpose','notes'],[],['minutes'],['reflection','homework']));
  objectives.forEach(objective=>requireFields(objective,'objectives',['id','text','criterion']));
  unique(stages,'stages');
  unique(objectives,'objectives');
  validateBlocks(plan.blocks as unknown[]);
  if((plan.blocks as Block[]).some(block=>!stages.some(stage=>stage.id===block.stage)||block.objectives.some(id=>!objectives.some(objective=>objective.id===id))))throw Error('An exercise refers to an unknown section or objective');
 }else throw Error('Unknown exchange kind');
 checkPrivateData(input);
 return input as Exchange;
}

export function blockWarnings(block:ExchangeBlock,ru=false):string[]{
 const label=(en:string,translated:string)=>ru?translated:en;
 const kind=builderType(block);
 const warnings=(block.mediaRequests||[]).map(request=>label('Missing media: ','Нет медиафайла: ')+[request.name,...Object.values(request.source||{})].join(' · '));
 const missing=block.items.some(item=>!item.expected?.trim());
 if((['matching','typed_gap','gaps','letters','columns'].includes(kind)&&(!block.items.length||missing))
  ||kind==='true_false'&&(!block.items.length||block.items.some(item=>!/^(true|false)$/i.test(item.expected?.trim()||'')))
  ||(kind==='multiple_choice'||kind==='inline_choice')&&(!block.items.length||block.items.some(item=>!answerIndices(item as ChoiceItem).length)))warnings.push(label('Missing answer key','Нет правильного ответа'));
 const columns=(block as Block&{columns?:{id:string}[]}).columns||[];
 if(kind==='columns'&&block.items.some(item=>item.expected&&!columns.some(column=>column.id===item.expected)))warnings.push(label('Answer refers to an unknown column','Ответ ссылается на отсутствующую колонку'));
 if(kind==='typed_gap'&&(block.content.match(/_{2,}/g)||[]).length!==block.items.length)warnings.push(label('Gap count does not match the answer count','Число пропусков и ответов различается'));
 if(['image_labeling','image_gap'].includes(kind)&&!(block as Block&{labelZones?:unknown[]}).labelZones?.length)warnings.push(label('Image zones are missing','Нет зон на изображении'));
 if(block.labelPendingAnswers?.length)warnings.push(label('Answers without zones: ','Ответы без зон: ')+block.labelPendingAnswers.join(', '));
 return warnings;
}

function remapBlock(block:Block):Block{
 const copy=structuredClone(block) as Block&{columns?:{id:string}[];labelZones?:{id:string}[];editorFormatting?:Record<string,{plain:string;html:string}>;mediaRequests?:MediaRequest[]};
 const columns=new Map(copy.columns?.map(column=>[column.id,crypto.randomUUID()]));
 copy.columns?.forEach(column=>{column.id=columns.get(column.id)!;});
 copy.labelZones?.forEach(zone=>{zone.id=crypto.randomUUID();});
 // Inline requests keep the ID used by their rich-text markers.
 for(const request of copy.mediaRequests||[])if(request.target!=="inline")request.id=crypto.randomUUID();
 for(const base of copy.items){
  const item=base as Block['items'][number]&{columnWordId?:string;letterWordId?:string;sentenceId?:string;sentenceTiles?:{id:string}[];inlineChoiceId?:string};
  if(item.columnWordId){item.columnWordId=crypto.randomUUID();if(item.expected&&columns.has(item.expected))item.expected=columns.get(item.expected);}
  if(item.letterWordId)item.letterWordId=crypto.randomUUID();
  if(item.sentenceId)item.sentenceId=crypto.randomUUID();
  item.sentenceTiles?.forEach(tile=>{tile.id=crypto.randomUUID();});
  if(item.inlineChoiceId){
   const old='⟦choice:'+item.inlineChoiceId+'⟧';
   item.inlineChoiceId=crypto.randomUUID();
   const token='⟦choice:'+item.inlineChoiceId+'⟧';
   copy.content=copy.content.replaceAll(old,token);
   for(const format of Object.values(copy.editorFormatting||{})){
    format.plain=format.plain.replaceAll(old,token);
    format.html=format.html.replaceAll(old,token);
   }
  }
 }
 return copy;
}

export function importedPlan(plan:Plan):Plan{
 const stages=new Map(plan.stages.map(stage=>[stage.id,crypto.randomUUID()]));
 const objectives=new Map(plan.objectives.map(objective=>[objective.id,crypto.randomUUID()]));
 return {...plan,readiness:'draft',
  stages:plan.stages.map(stage=>({...stage,id:stages.get(stage.id)!})),
  objectives:plan.objectives.map(objective=>({...objective,id:objectives.get(objective.id)!})),
  blocks:plan.blocks.map(block=>({...remapBlock(block),id:crypto.randomUUID(),stage:stages.get(block.stage)!,objectives:block.objectives.map(id=>objectives.get(id)!)}))
 };
}

export function appendExercises(plan:Plan,stageId:string,blocks:Block[]):Plan{
 const stage=plan.stages.find(stage=>stage.id===stageId);
 if(!stage)throw Error('Select an existing section');
 return {...plan,blocks:[...plan.blocks,...blocks.map((block,index)=>({...remapBlock(block),
  id:crypto.randomUUID(),stage:stageId,objectives:[],scope:stage.homework?'homework' as const:block.scope==='homework'?'lesson' as const:block.scope,
  ...(index===0||blocks[index-1].stage!==block.stage?{joinPrevious:false}:{})
 }))]};
}

export function downloadExchange(content:{kind:'lesson';plan:Plan}|{kind:'exercises';blocks:Block[]}){
 const exchange:Exchange={format:'profiprofit-exchange',version:1,...content};
 checkPrivateData(exchange);
 const blob=new Blob([JSON.stringify(exchange,null,2)],{type:'application/json'});
 const url=URL.createObjectURL(blob);
 const link=document.createElement('a');
 link.href=url;
 link.download=content.kind==='lesson'?'lesson.profi.json':'exercises.profi.json';
 link.click();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
}

export function reconcileMediaRequests(previous:ExchangeBlock,next:ExchangeBlock):ExchangeBlock{
 const zones=(next as Block&{labelZones?:{answer:string}[]}).labelZones||[];
 const pending=next.labelPendingAnswers?.filter(answer=>!zones.some(zone=>zone.answer.trim()===answer.trim()));
 if(pending&&pending.length!==next.labelPendingAnswers?.length)next={...next,labelPendingAnswers:pending};
 if(!next.mediaRequests?.length)return next;
 type Entry={id:string;kind?:string;exchangeSource?:MediaRequest['source']};
 type AssetBlock=ExchangeBlock&{labelImage?:Entry;galleryImages?:Entry[];mediaFiles?:Entry[]};
 const before=previous as AssetBlock;
 const after={...next} as AssetBlock;
 const remaining=[...next.mediaRequests];
 function added(entry:Entry,target:MediaRequest['target']):Entry{
  const index=remaining.findIndex(request=>request.target===target&&request.kind===(entry.kind||'image'));
  if(index<0)return entry;
  const [request]=remaining.splice(index,1);
  return {...entry,exchangeSource:request.source};
 }
 if(after.labelImage&&after.labelImage.id!==before.labelImage?.id)after.labelImage=added(after.labelImage,'label');
 if(after.galleryImages)after.galleryImages=after.galleryImages.map(entry=>before.galleryImages?.some(old=>old.id===entry.id)?entry:added(entry,'gallery'));
 if(after.mediaFiles)after.mediaFiles=after.mediaFiles.map(entry=>before.mediaFiles?.some(old=>old.id===entry.id)?entry:added(entry,'media'));
 after.mediaRequests=remaining;
 return after;
}
