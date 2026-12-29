import {tones,patterns} from '../builder/boardStyle.ts';
import {spotBank} from '../builder/spotDifferences.ts';
import {unmatchedChoiceGaps} from '../builder/inlineChoiceMarkers.ts';
import {sharedMessages} from '../i18n/shared-messages.generated.ts';
type ExchangeLocale=keyof typeof sharedMessages;
import {validHintIcon} from '../planning/hintIcon.ts';
import {isLessonPuzzle,MAX_PUZZLE_CARDS,validPuzzleCard,withPuzzleCards} from '../builder/lessonPuzzle.ts';
import {isGame,validConfig,gameConfig} from '../builder/plannedGame.ts';
import {normalizeExchangeContent,inlineExchangeMarkdown} from './inlineMarkdown.ts';
import {IMAGE_MIME_TYPES,MEDIA_MIME_TYPES,MAX_IMAGE_BYTES,MAX_AUDIO_BYTES,MAX_VIDEO_BYTES,MAX_BLOCK_MEDIA_FILES,MAX_GALLERY_IMAGES,MAX_PACKAGE_BYTES,MAX_PACKAGE_MEDIA_BYTES,PACKAGE_LIMIT_MESSAGE} from '../planning/assetLimits.ts';
import {blockTypes, coverIcons, type Block, type LessonCover, type Plan} from '../planning/model.ts';
import {answerIndex, answerIndices, builderType, withChoiceKeys, type ChoiceItem} from '../builder/choiceData.ts';

export type MediaRequest = {
 id:string;
 kind:'image'|'audio'|'video';
 name:string;
 caption?:string;
 widthPercent?:number;
 target:'gallery'|'label'|'media'|'inline';
 source?:{textbook:string;level?:string;edition?:string;unit?:string;lesson?:string;exercise?:string;page?:string;track?:string};
};
export type ExchangeBlock = Block & {mediaRequests?:MediaRequest[];labelPendingAnswers?:string[]};
export type Exchange = {format:'profiprofit-exchange';version:1} & (
 {kind:'lesson';plan:Plan} | {kind:'exercises';blocks:Block[]}
);

const modes:Partial<Record<Block['type'],string[]>> = {
 text:['inline','columns','free_columns','gallery','image_labeling','image_gap','vocabulary_list','game'],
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
const allowedValues={role:['presentation','practice','assessment'],scope:['lesson','homework','reserve']};
function validPuzzle(block:Block){
 if(!isLessonPuzzle(block)||!record(block.puzzle))return false;
 const {cards}=block.puzzle;
 if(!Array.isArray(cards)||!cards.length||cards.length>MAX_PUZZLE_CARDS||
    cards.length!==block.items.length||!cards.every(validPuzzleCard))return false;
 // Reject mismatched keys rather than silently changing the imported answer model.
 const expected=withPuzzleCards(block,cards).items;
 return block.items.every((item,i)=>item.prompt===''&&!item.options?.length&&item.expected===expected[i].expected);
}
function validateBlocks(rows:unknown[],locale:ExchangeLocale,kind:Exchange['kind']){
 const messages=sharedMessages[locale];
 for(const [index,row] of rows.entries()){
  const title=record(row)&&typeof row.title==='string'?row.title.trim():'';
  const path=messages['exchange.importError.exercise']+' '+(index+1)+(title?' · '+title:'');
  const block=requireFields(row,path,['id',...(kind==='lesson'?['stage']:[]),'title','type','instructions','content'],['items','objectives'],['minutes']);
  if('lessonCover' in block||'lessonCoverAsset' in block)throw Error(path+': lessonCover belongs on the lesson plan only');
  const type=block.type as Block['type'];
  if(!blockTypes.includes(type)||(block.choiceMode!==undefined&&(typeof block.choiceMode!=='string'||!modes[type]?.includes(block.choiceMode))))throw Error(path+': unknown exercise type or mode');
  if(block.choiceMode==='game'&&!validConfig(block.game,false))throw Error(path+': invalid game configuration');
  for(const key of ['teacherNote','legacyMediaCaption'])if(block[key]!==undefined&&typeof block[key]!=='string')throw Error(path+': invalid '+key);
  for(const key of ['hiddenFromStudent','reserveForLesson','joinPrevious','freeOrdering','freeBoard','boardCheck','boardBackground','mediaContentIsText'])if(block[key]!==undefined&&typeof block[key]!=='boolean')throw Error(path+': invalid '+key);
  if(block.boardPattern!==undefined&&!patterns.some(v=>v===block.boardPattern))throw Error(path+': invalid boardPattern');
  if(block.labelDistractors!==undefined&&(!Array.isArray(block.labelDistractors)||block.labelDistractors.some(value=>typeof value!=='string')))throw Error(path+': invalid distractors');
  if(block.spotDifferences!==undefined&&typeof block.spotDifferences!=='boolean')throw Error(path+': invalid spotDifferences');
  if(block.spotDifferences===true){
   if(block.choiceMode!=='image_labeling'||(block.items as unknown[]).length)throw Error(path+': invalid Spot the difference mode');
   const requests=block.mediaRequests;
   if(!Array.isArray(requests)||requests.filter(r=>record(r)&&r.target==='label'&&r.kind==='image').length!==1)throw Error(path+': expected one A/B image');
   // Restore placement slots once, including re-imports from the native editor.
   block.labelDistractors=spotBank(spotBank(block.labelDistractors as string[]|undefined,false),true);
  }
  if(block.matchingPictures!==undefined&&(type!=='matching'||typeof block.matchingPictures!=='boolean'))throw Error(path+': invalid matchingPictures');
  if(block.imageGapMode!==undefined&&(block.imageGapMode!=='type'&&block.imageGapMode!=='drag'))throw Error(path+': invalid image gap mode');
  for(const field of ['role','scope'] as const){
   const value=block[field];
   if(typeof value==='string'&&allowedValues[field].includes(value))continue;
   const shown=value===undefined?messages['exchange.importError.missingField']:
    typeof value==='string'&&/^[a-zA-Z0-9_-]+$/.test(value)?value:JSON.stringify(value);
   const hint=field==='role'&&value==='warm_up'?' '+messages['exchange.importError.warmUp']:'';
   throw Error(path+' → '+field+': '+shown+' '+messages['exchange.importError.invalidValue']+hint+
    ' '+messages['exchange.importError.allowedValues']+': '+allowedValues[field].join(', ')+'.');
  }
  if((block.objectives as unknown[]).some(id=>typeof id!=='string'))throw Error(path+'.objectives: expected IDs');
  for(const [i,item] of (block.items as unknown[]).entries()){
   const value=requireFields(item,path+'.items['+i+']',['prompt']);
   if(value.boardTone!==undefined&&!tones.some(v=>v===value.boardTone))throw Error(path+': invalid boardTone');
   if(value.hintIcon!==undefined&&!validHintIcon(value.hintIcon))throw Error(path+'.items['+i+']: invalid hintIcon');
   if(value.sentenceTiles!==undefined){
    if(!Array.isArray(value.sentenceTiles))throw Error(path+": invalid sentence tiles");
    for(const tile of value.sentenceTiles){const data=requireFields(tile,path+".sentenceTiles",["id"],["parts"]);if((data.parts as unknown[]).some(part=>typeof part!=="string"))throw Error(path+": invalid sentence tile text");}
   }
   for(const key of ['inlineChoiceId','columnWordId','letterWordId','sentenceId']){
    if(value[key]!==undefined&&(typeof value[key]!=='string'||!String(value[key]).trim()))throw Error(path+': invalid '+key);
   }
   if(value.choiceAnswerIndex!==undefined&&(!Number.isInteger(value.choiceAnswerIndex)||Number(value.choiceAnswerIndex)<0))throw Error(path+': invalid answer index');
   if(value.choiceAnswerIndices!==undefined&&(!Array.isArray(value.choiceAnswerIndices)||value.choiceAnswerIndices.some(index=>!Number.isInteger(index)||index<0)||new Set(value.choiceAnswerIndices).size!==value.choiceAnswerIndices.length))throw Error(path+': invalid answer indices');
   if(value.sentenceTiles)unique(value.sentenceTiles as {id:string}[],path+'.sentenceTiles');
   if(value.gapSize!==undefined&&value.gapSize!=='short'&&value.gapSize!=='long'&&value.gapSize!=='multiline')throw Error(path+': invalid gap size');
   if(value.expected!==undefined&&typeof value.expected!=='string')throw Error(path+': expected answer text');
   if(value.options!==undefined&&(!Array.isArray(value.options)||value.options.some(option=>typeof option!=='string')))throw Error(path+': invalid answer options');
  }
  if(block.puzzle!==undefined&&!validPuzzle(block as Block))throw Error(path+': '+messages['exchange.warning.puzzle']);
  for(const key of ['inlineChoiceId','columnWordId','letterWordId','sentenceId']){
   if(key==='inlineChoiceId'&&block.choiceMode==='inline')continue; // Report by gap in blockWarnings.
   const ids=(block.items as Record<string,unknown>[]).map(item=>item[key]).filter((id):id is string=>typeof id==='string');
   if(new Set(ids).size!==ids.length)throw Error(path+': duplicate '+key);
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
   if(key==='galleryImages'&&entries.some(e=>e.boardTone!==undefined&&!tones.some(v=>v===e.boardTone)))throw Error(path+': invalid boardTone');
   if(fields.some(field=>field==='id'))unique(entries,path+'.'+key);
   if(key==='labelZones'&&entries.some(zone=>zone.x+zone.w>100.000001||zone.y+zone.h>100.000001||zone.w<=0||zone.h<=0||zone.shape!==undefined&&!['oval','rectangle'].includes(zone.shape)))throw Error(path+': invalid image zone geometry');
   if(key==='mediaLinks'&&entries.some(entry=>!/^[A-Za-z0-9_-]{11}$/.test(entry.videoId)))throw Error(path+': invalid YouTube video ID');
   if(key==='externalMedia'&&entries.some(entry=>{
    try{const u=new URL(entry.url);return u.protocol!=='https:'||!!u.username||!!u.password||!['audio','video'].includes(entry.kind);}
    catch{return true;}
   }))throw Error(path+': invalid media link');
  }
  if(block.labelPendingAnswers!==undefined&&(!Array.isArray(block.labelPendingAnswers)||block.labelPendingAnswers.some(answer=>typeof answer!=="string")))throw Error(path+": invalid pending image answers");
  if(block.labelImage!==undefined)requireFields(block.labelImage,path+'.labelImage',['id','name','caption']);
  if(block.labelImage!==undefined||['galleryImages','mediaFiles'].some(key=>(block[key] as unknown[]|undefined)?.length))throw Error(path+': upload files through media requests or import a portable package');
  const tiles=(block.items as Record<string,unknown>[]).flatMap(item=>Array.isArray(item.sentenceTiles)?item.sentenceTiles as Record<string,unknown>[]:[]);
  for(const owner of [block,...block.items as Record<string,unknown>[],...(block.columns||[]) as Record<string,unknown>[],...(block.labelZones||[]) as Record<string,unknown>[],...tiles]){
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
  if(block.matchingPictures){
   const requests=Array.isArray(block.mediaRequests)?block.mediaRequests.filter(record):[];
   const seen=new Set<string>();
   for(const [index,item] of (block.items as Record<string,unknown>[]).entries()){
    const formatting=item.editorFormatting as Record<string,{html:string;plain:string}>|undefined;
    const entry=formatting?.expected;
    const id=entry?.html.match(/^<span\s+[^>]*?data-mec-image=["']([a-f0-9-]{36})["'][^>]*><\/span>$/i)?.[1];
    if(!id||seen.has(id)||entry?.plain!==item.expected||!requests.some(r=>r.target==='inline'&&r.id===id))
     throw Error(path+'.items['+index+']: expected one distinct inline picture');
    seen.add(id);
   }
  }
  if(block.exchangeFiles!==undefined){
   if(!Array.isArray(block.mediaRequests))throw Error(path+': packaged files need media requests');
   if(!record(block.exchangeFiles))throw Error(path+": invalid packaged files");
   for(const file of Object.values(block.exchangeFiles))requireFields(file,path+".exchangeFiles",["name","mime","base64"]);
  }
  if(block.mediaRequests!==undefined){
   if(!Array.isArray(block.mediaRequests))throw Error(path+'.mediaRequests: expected an array');
   for(const request of block.mediaRequests){
    const media=requireFields(request,path+'.mediaRequests',['id','kind','name','target']);
    if(!(media.kind==='image'&&(media.target==='gallery'||media.target==='label'||media.target==='inline')||(media.kind==='audio'||media.kind==='video')&&media.target==='media'))throw Error(path+': invalid media request');
    if(media.target==='gallery'&&block.choiceMode!=='gallery'||media.target==='label'&&!['image_gap','image_labeling'].includes(String(block.choiceMode))||media.target==='media'&&block.type!=='video')throw Error(path+': media request does not match the exercise');
    if(media.widthPercent!==undefined&&(media.target!=='gallery'||typeof media.widthPercent!=='number'||!Number.isFinite(media.widthPercent)||media.widthPercent<30||media.widthPercent>100))throw Error(path+': invalid gallery image width');
    if(media.target==='inline'&&!/^[a-f0-9-]{36}$/i.test(String(media.id)))throw Error(path+': invalid inline image ID');
    if(!String(media.name).trim())throw Error(path+': missing media name');
    if(media.source!==undefined){
     const source=requireFields(media.source,path+'.mediaRequests.source',['textbook']);
     if(!String(source.textbook).trim()||Object.values(source).some(value=>typeof value!=='string'))throw Error(path+': invalid textbook source');
    }
   }
   unique(block.mediaRequests,path+'.mediaRequests');
   const requests=block.mediaRequests as MediaRequest[];
   const owners=[block,...block.items as Record<string,unknown>[]];
   const html=owners.flatMap(owner=>Object.values((owner.editorFormatting||{}) as Record<string,{html:string}>).map(entry=>entry.html)).join('\n');
   const markers=[...html.matchAll(/data-mec-image=["']([a-f0-9-]{36})["']/gi)].map(match=>match[1]);
   if(requests.some(request=>request.target==='inline'&&!markers.includes(request.id)))throw Error(path+': inline image request is missing its formatted marker');
   for(const [target,limit] of [['gallery',MAX_GALLERY_IMAGES],['media',MAX_BLOCK_MEDIA_FILES],['label',1]] as const){
    if(requests.filter(request=>request.target===target).length>limit)throw Error(path+': too many '+target+' files (maximum '+limit+')');
   }
   for(const [id,file] of Object.entries((block.exchangeFiles||{}) as Record<string,{base64:string;mime:string}>)){
    const request=requests.find(request=>request.id===id);
    const size=decodedSize(file.base64);
    if(request&&(request.kind==='image'?!IMAGE_MIME_TYPES.has(file.mime)||size>MAX_IMAGE_BYTES:!MEDIA_MIME_TYPES.has(file.mime)||size>(request.kind==='audio'?MAX_AUDIO_BYTES:MAX_VIDEO_BYTES)))throw Error(path+': packaged file format or size exceeds editor limits');
    if(!request||!file.mime.startsWith(request.kind+'/')||!file.base64.length||file.base64.length%4||/[^A-Za-z0-9+/]/.test(file.base64.replace(/={1,2}$/,'')))throw Error(path+': invalid packaged media');
   }
  }
 }
 unique(rows as Block[],'blocks');
}

function decodedSize(base64:string){return base64.length*3/4-(base64.endsWith('==')?2:base64.endsWith('=')?1:0);}

function checkPrivateData(value:unknown){
 if(Array.isArray(value)){for(const entry of value)checkPrivateData(entry);return;}
 if(!record(value))return;
 for(const [key,entry] of Object.entries(value)){
  if(/^(?:__proto__|constructor|prototype|password|credentials?|access_?token|refresh_?token|student_?id|student_?answers|teacher_?id|answer_?history)$/i.test(key))throw Error('Exchange contains private or unsupported fields');
  if(typeof entry==='string'&&/\/storage\/v1\/object\/sign\//i.test(entry))throw Error('Replace temporary signed links with portable media');
  if(key!=='exchangeFiles')checkPrivateData(entry);
 }
}

// The cover is student-visible before the first activity. Keep a closed,
// plain-text contract instead of forwarding arbitrary plan metadata.
function lessonCover(value:unknown,blocks:ExchangeBlock[],title:string):LessonCover{
 function text(field:string,value:unknown,limit:number){
  if(typeof value!=='string'||!value.trim()||Array.from(value.trim()).length>limit||value.includes('\0'))
   throw Error('plan.lessonCover.'+field+': expected 1–'+limit+' characters');
  return value.trim();
 }
 if(!record(value)||!Object.keys(value).length||Object.keys(value).some(key=>!['intro','goals','image','phrases','goalIcons','highlight'].includes(key)))
  throw Error('plan.lessonCover: expected only supported cover fields');
 const cover:LessonCover={};
 if('intro' in value)cover.intro=text('intro',value.intro,300);
 if('goals' in value){
  if(!Array.isArray(value.goals)||!value.goals.length||value.goals.length>4)throw Error('plan.lessonCover.goals: expected 1–4 goals');
  cover.goals=value.goals.map(goal=>text('goals',goal,120));
 }
 if('goalIcons' in value){
  if(!cover.goals||!Array.isArray(value.goalIcons)||value.goalIcons.length!==cover.goals.length||
     value.goalIcons.some(icon=>!coverIcons.includes(icon)))throw Error('plan.lessonCover.goalIcons: expected one supported icon per goal');
  cover.goalIcons=value.goalIcons;
 }
 if('phrases' in value){
  if(!Array.isArray(value.phrases)||!value.phrases.length||value.phrases.length>3)throw Error('plan.lessonCover.phrases: expected 1–3 phrases');
  cover.phrases=value.phrases.map(phrase=>text('phrases',phrase,60));
 }
 if('highlight' in value){
  cover.highlight=text('highlight',value.highlight,120);
  if(!title.includes(cover.highlight))throw Error('plan.lessonCover.highlight: expected exact text from lesson title');
 }
 if('image' in value){
  const image=requireFields(value.image,'plan.lessonCover.image',['id','name']);
  if(Object.keys(image).some(key=>!['id','name','alt','width'].includes(key)))throw Error('plan.lessonCover.image: only id, name, alt and width are supported');
  const id=text('image.id',image.id,64),name=text('image.name',image.name,160);
  const alt='alt' in image?text('image.alt',image.alt,160):undefined;
  if(!/^[a-zA-Z0-9_-]+$/.test(id)||blocks.some(block=>block.mediaRequests?.some(request=>request.id.trim()===id)))
   throw Error('plan.lessonCover.image.id: expected a unique request ID');
  if(/[\\/:?#\x00-\x1f]/.test(name)||/^\.\.?$/.test(name))throw Error('plan.lessonCover.image.name: expected a local filename');
  const width=image.width;
  if(width!==undefined&&(typeof width!=='number'||!Number.isInteger(width)||width<20||width>45))throw Error('plan.lessonCover.image.width: expected an integer from 20 to 45');
  cover.image={id,name,...(width?{width}:{}),...(alt?{alt}:{})};
 }
 return cover;
}

export function parseExchange(text:string,locale:ExchangeLocale='en'):Exchange{
 if(text.length>MAX_PACKAGE_BYTES||new Blob([text]).size>MAX_PACKAGE_BYTES)throw Error(PACKAGE_LIMIT_MESSAGE);
 let input:unknown;
 try{input=JSON.parse(text.replace(/^\uFEFF/,''));}catch{throw Error('Invalid JSON');}
 if(!record(input)||input.format!=='profiprofit-exchange'||input.version!==1)throw Error('Unknown exchange format or version');
 const allowed=['format','version','kind',input.kind==='lesson'?'plan':'blocks'];
 if(Object.keys(input).some(key=>!allowed.includes(key)))throw Error('Unknown exchange envelope field');
 if(input.kind==='exercises'){
  if(!Array.isArray(input.blocks)||!input.blocks.length)throw Error('Expected at least one exercise');
  validateBlocks(input.blocks,locale,input.kind);
 }else if(input.kind==='lesson'){
  const plan=requireFields(input.plan,'plan',['title','cefr','age','framework','vocabulary','grammar','outcomes'],['objectives','stages','blocks'],['duration']);
  if(plan.topicTags!==undefined&&(!Array.isArray(plan.topicTags)||plan.topicTags.some(tag=>typeof tag!=='string')))throw Error('Invalid lesson metadata');
  if(plan.readiness!==undefined&&(plan.readiness!=='draft'&&plan.readiness!=='ready')||plan.source!==undefined&&typeof plan.source!=='string')throw Error('Invalid lesson metadata');
  if(plan.schemaVersion!==1||!String(plan.title).trim()||!['PPP','TTT','TBL','Guided Discovery','Custom'].includes(String(plan.framework)))throw Error('Invalid lesson version, title or framework');
  const stages=plan.stages as Plan['stages'],objectives=plan.objectives as Plan['objectives'];
  stages.forEach(stage=>requireFields(stage,'stages',['id','name','purpose','notes'],[],['minutes'],['reflection','homework']));
  objectives.forEach(objective=>requireFields(objective,'objectives',['id','text','criterion']));
  if(stages.some(stage=>'lessonCover' in stage||'lessonCoverAsset' in stage))throw Error('lessonCover belongs on the lesson plan only');
  unique(stages,'stages');
  unique(objectives,'objectives');
  validateBlocks(plan.blocks as unknown[],locale,input.kind);
  if('lessonCoverAsset' in plan)throw Error('plan.lessonCoverAsset: private attachments are not portable');
  if('lessonCover' in plan)plan.lessonCover=lessonCover(plan.lessonCover,plan.blocks as ExchangeBlock[],String(plan.title));
  if((plan.blocks as Block[]).some(block=>!stages.some(stage=>stage.id===block.stage)||block.objectives.some(id=>!objectives.some(objective=>objective.id===id))))throw Error('An exercise refers to an unknown section or objective');
 }else throw Error('Unknown exchange kind');
 const blocks=(input.kind==='lesson'?(input.plan as Plan).blocks:input.blocks) as (Block&{exchangeFiles?:Record<string,{base64:string}>})[];
 const mediaSize=blocks.reduce((sum,block)=>sum+Object.values(block.exchangeFiles||{}).reduce((bytes,file)=>bytes+decodedSize(file.base64),0),0);
 if(mediaSize>MAX_PACKAGE_MEDIA_BYTES)throw Error(PACKAGE_LIMIT_MESSAGE);
 checkPrivateData(input);
 return input as Exchange;
}

export function blockWarnings(block:ExchangeBlock,locale:ExchangeLocale|boolean=false,attached?:(request:MediaRequest)=>boolean):string[]{
 const messages=sharedMessages[typeof locale==='boolean'?(locale?'ru':'en'):locale];
 const kind=builderType(block);
 const warnings=(repairLinkedMediaRequests(block).mediaRequests||[]).filter(request=>!attached?.(request)).map(request=>messages['exchange.warning.missingMedia'] + ': '+[request.name,...Object.values(request.source||{})].join(' · '));
 if(isLessonPuzzle(block)&&!validPuzzle(block))warnings.push(messages['exchange.warning.puzzle']);
 if(isGame(block)&&!validConfig(gameConfig(block)))warnings.push(messages['exchange.warning.bingo']);
 if(kind==='matching'&&block.matchingPictures&&block.items.some(item=>{
  const entry=(item as typeof item&{editorFormatting?:Record<string,{plain:string;html:string}>}).editorFormatting?.expected;
  return !entry||entry.plain!==item.expected||!entry.html.includes('data-mec-image=');
 }))warnings.push(messages['exchange.warning.matchingImage']);
 const missing=block.items.some(item=>!item.expected?.trim());
 if((['matching','typed_gap','gaps','letters','columns'].includes(kind)&&(!block.items.length||missing))
  ||kind==='true_false'&&(!block.items.length||block.items.some(item=>!/^(true|false)$/i.test(item.expected?.trim()||'')))
  ||(kind==='multiple_choice'||kind==='inline_choice')&&(!block.items.length||block.items.some(item=>!answerIndices(item as ChoiceItem).length)))warnings.push(messages['exchange.warning.answerKey']);
 const extended=block as Block&{columns?:{id:string;title:string}[];labelZones?:{answer:string}[];mediaLinks?:unknown[];externalMedia?:unknown[];mediaFiles?:unknown[];labelImage?:unknown;galleryImages?:unknown[];vocabularyWords?:{word:string}[];editorFormatting?:{content?:{plain:string;html:string}}};
 const choices=block.items as (ChoiceItem&{inlineChoiceId?:string})[];
 if(['multiple_choice','inline_choice'].includes(kind)&&choices.some(item=>(item.options?.length||0)<2||item.options?.some(option=>!option.trim())||(item.choiceAnswerIndices??(item.choiceAnswerIndex===undefined?[]:[item.choiceAnswerIndex])).some(index=>index>=(item.options?.length||0))))warnings.push(messages['exchange.warning.answerIndex']);
 if(kind==='inline_choice'){
  const formatted=extended.editorFormatting?.content;
  const html=formatted?.plain===block.content?formatted.html:undefined;
  const gaps=unmatchedChoiceGaps(block.content,html,choices);
  if(gaps.length)warnings.push(messages['exchange.warning.choiceMarkers'].replace('{gaps}',gaps.join(', ')));
 }
 if((kind==='gaps'||kind==='typed_gap')&&block.items.some(item=>item.options?.length&&!item.options.includes(item.expected||'')))warnings.push(messages['exchange.warning.gapAnswer']);
 if(kind==='matching'&&block.items.some(item=>!item.prompt.trim())||kind==='true_false'&&block.items.some(item=>!item.prompt.trim())||kind==='ranking'&&(block.items.length<2||block.items.some(item=>!item.prompt.trim())))warnings.push(messages['exchange.warning.items']);
 if(kind==='sentence'&&(!block.items.length||block.items.some(item=>!(item as {sentenceTiles?:{parts:string[]}[]}).sentenceTiles?.length)))warnings.push(messages['exchange.warning.tiles']);
 if(['text','writing','questions'].includes(kind)&&!block.content.trim()&&!block.instructions.trim()&&!extended.editorFormatting?.content?.html)warnings.push(messages['exchange.warning.text']);
 if(kind==='vocabulary_list'&&!extended.vocabularyWords?.some(word=>word.word.trim()))warnings.push(messages['exchange.warning.vocabulary']);
 if(kind==='gallery'&&!extended.galleryImages?.length&&!block.mediaRequests?.some(request=>request.target==='gallery'))warnings.push(messages['exchange.warning.gallery']);
 if(kind==='video'&&!extended.mediaLinks?.length&&!extended.externalMedia?.length&&!extended.mediaFiles?.length&&!block.content.trim()&&!block.mediaRequests?.some(request=>request.target==='media'))warnings.push(messages['exchange.warning.mediaSource']);
 if((kind==='columns'||kind==='free_columns')&&((extended.columns?.length||0)<2||extended.columns?.some(column=>!column.title.trim())||!block.items.length||block.items.some(item=>!item.prompt.trim())))warnings.push(messages['exchange.warning.columns']);
 const spot=kind==='spot';
 if(!spot&&(kind==='image_gap'||kind==='image_labeling')&&extended.labelZones?.some(zone=>!zone.answer.trim()))warnings.push(messages['exchange.warning.zoneAnswer']);
 const columns=(block as Block&{columns?:{id:string}[]}).columns||[];
 if(kind==='columns'&&block.items.some(item=>item.expected&&!columns.some(column=>column.id===item.expected)))warnings.push(messages['exchange.warning.unknownColumn']);
 if(kind==='typed_gap'&&(block.content.match(/_{2,}/g)||[]).length!==block.items.length)warnings.push(messages['exchange.warning.gapCount']);
 if(!spot&&['image_labeling','image_gap'].includes(kind)&&!(block as Block&{labelZones?:unknown[]}).labelZones?.length)warnings.push(messages['exchange.warning.imageZones']);
 if(block.labelPendingAnswers?.length)warnings.push(messages['exchange.warning.unplacedAnswers'] + ': '+block.labelPendingAnswers.join(', '));
 return warnings;
}

// Choice labels can use inline emphasis but must not contain interactive markup.
function normalizeChoiceLabels(block:Block):Block{
 const mode=builderType(block);
 if(!['multiple_choice','true_false','matching','ranking','inline_choice','columns','free_columns','letters'].includes(mode))return block;
 const rich=(value:string)=>!/\|\||[\r\n]|⟦choice:|\]\(|https?:\/\//i.test(value)?inlineExchangeMarkdown(value):undefined;
 const items=block.items.map(base=>{
  const item=base as ChoiceItem&{editorFormatting?:Record<string,{plain:string;html:string}>};
  let next={...item},format={...item.editorFormatting},changed=false,optionsChanged=false;
  if(mode!=='inline_choice'&&format.prompt===undefined){
   const entry=rich(item.prompt);
   if(entry){next.prompt=entry.plain;format.prompt=entry;changed=true;}
  }
  // A Matching expected value is a visible right-hand card, not a hidden typed answer.
  if(mode==='matching'&&typeof item.expected==='string'&&format.expected===undefined){
   const entry=rich(item.expected);
   if(entry){next.expected=entry.plain;format.expected=entry;changed=true;}
  }
  if((mode==='multiple_choice'||mode==='inline_choice'&&answerIndex(item)!==undefined)&&item.options){
   next.options=item.options.map((value,i)=>{
    const key='option:'+i,entry=format[key]===undefined?rich(value):undefined;
    if(!entry)return value;
    format[key]=entry;changed=true;optionsChanged=true;return entry.plain;
   });
   if(optionsChanged){
    const keys=answerIndices(item);
    // Resolve the legacy text key BEFORE normalizing labels; never guess a key.
    if(mode==='inline_choice'){const index=answerIndex(item)!;next={...next,choiceAnswerIndex:index,expected:next.options?.[index]};}
    else next=keys.length?withChoiceKeys(next,keys):{...next,choiceAnswerIndices:[]};
    // Match the serialized Exchange shape immediately; optional undefined keys
    // are not representable in JSON and must not appear only on the first import.
    if(next.choiceAnswerIndex===undefined)delete next.choiceAnswerIndex;
    if(next.expected===undefined)delete next.expected;
   }
  }
  return changed?{...next,editorFormatting:format}:item;
 });
 if(mode==='columns'||mode==='free_columns'){
  const source=block as Block&{columns?:{id:string;title:string;editorFormatting?:Record<string,{plain:string;html:string}>}[]};
  const columns=source.columns?.map(column=>{
   const entry=column.editorFormatting?.title===undefined?rich(column.title):undefined;
   return entry?{...column,title:entry.plain,editorFormatting:{...column.editorFormatting,title:entry}}:column;
  });
  return {...block,items,...(columns?{columns}:{})};
 }
 return {...block,items};
}

function remapBlock(block:Block):Block{
 const copy=normalizeChoiceLabels(normalizeExchangeContent(structuredClone(block))) as Block&{columns?:{id:string}[];labelZones?:{id:string}[];editorFormatting?:Record<string,{plain:string;html:string}>;mediaRequests?:MediaRequest[]};
 const columns=new Map(copy.columns?.map(column=>[column.id,crypto.randomUUID()]));
 copy.columns?.forEach(column=>{column.id=columns.get(column.id)!;});
 copy.labelZones?.forEach(zone=>{zone.id=crypto.randomUUID();});
 for(const request of copy.mediaRequests||[]){
  const previous=request.id;
  request.id=crypto.randomUUID();
  if(request.target!=='inline')continue;
  for(const owner of [copy,...copy.items]){
   const formatting=(owner as {editorFormatting?:Record<string,{html:string}>}).editorFormatting;
   for(const entry of Object.values(formatting||{}))entry.html=entry.html.replaceAll('data-mec-image="'+previous+'"','data-mec-image="'+request.id+'"').replaceAll("data-mec-image='"+previous+"'","data-mec-image='"+request.id+"'");
  }
 }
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
 if(isGame(copy)&&copy.game.sources){copy.game=gameConfig(copy);delete copy.game.sources;}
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
  id:crypto.randomUUID(),stage:stageId,objectives:[],scope:stage.homework?'homework' as const:block.scope==='homework'?'lesson' as const:block.scope,reserveForLesson:stage.homework?false:block.reserveForLesson,
  ...(index===0?{joinPrevious:false}:{})
 }))]};
}

export function portableExchange(content:{kind:'lesson';plan:Plan}|{kind:'exercises';blocks:Block[]}){
 const exchange:Exchange=structuredClone({format:'profiprofit-exchange',version:1,...content});
 if(exchange.kind==='lesson'){
  delete exchange.plan.lessonCoverAsset;
  const {lessonCover:cover,title,blocks}=exchange.plan;
  // A rename outside the cover editor can invalidate a previously selected title fragment.
  if(cover?.highlight&&!title.includes(cover.highlight)){
   delete cover.highlight;
   if(!Object.keys(cover).length)delete exchange.plan.lessonCover;
  }
  if(exchange.plan.lessonCover!==undefined)exchange.plan.lessonCover=lessonCover(exchange.plan.lessonCover,blocks,title);
 }
 for(const block of exchange.kind==='lesson'?exchange.plan.blocks:exchange.blocks){
  if(isGame(block)&&block.game.sources){
   block.game=gameConfig(block);
   delete block.game.sources;
  }
  if(builderType(block)==='spot'){
   const image=block as Block&{labelDistractors?:string[]};
   image.labelDistractors=spotBank(image.labelDistractors,false);
  }
 }
 checkPrivateData(exchange);
 return exchange;
}

export function downloadExchange(content:Parameters<typeof portableExchange>[0]){
 const exchange=portableExchange(content);
 const blob=new Blob([JSON.stringify(exchange,null,2)],{type:'application/json'});
 if(blob.size>MAX_PACKAGE_BYTES)throw Error(PACKAGE_LIMIT_MESSAGE);
 const url=URL.createObjectURL(blob);
 const link=document.createElement('a');
 link.href=url;
 link.download=content.kind==='lesson'?'lesson.profi.json':'exercises.profi.json';
 link.click();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
}

type LinkedAsset={id:string;caption:string;kind?:'audio'|'video';exchangeRequestId?:string;exchangeSource?:MediaRequest['source']};
type LinkedBlock=ExchangeBlock&{externalMedia?:(LinkedAsset&{url:string;kind:'audio'|'video'})[];mediaLinks?:(LinkedAsset&{videoId:string})[];mediaFiles?:(LinkedAsset&{name:string;kind:'audio'|'video'})[]};
export function mediaRequestAccept(request:MediaRequest){return request.target==='media'?'audio/*,video/*':'image/*';}
export function acceptsRequestedMedia(request:MediaRequest,mime:string){return request.target==='media'?/^(audio|video)\//.test(mime):mime.startsWith('image/');}
function fulfillLinkedAsset<T extends LinkedAsset>(entry:T,request:MediaRequest):T{
 return {...entry,caption:entry.caption||request.caption||'',exchangeRequestId:request.id,exchangeSource:request.source};
}
/** A/V requests are interchangeable slots. Prefer the suggested kind, then
 * use the newly attached media as a substitute. Old unmarked assets are
 * recovered only when the pairing is unambiguous. */
export function repairLinkedMediaRequests(block:ExchangeBlock,previous?:ExchangeBlock):ExchangeBlock{
 const old=block as LinkedBlock,before=previous as LinkedBlock|undefined;
 if(!old.mediaRequests?.some(r=>r.target==='media'))return block;
 const remaining=[...old.mediaRequests];
 const fields=['mediaFiles','externalMedia','mediaLinks'] as const;
 const candidates=fields.flatMap(field=>(old[field]||[]).flatMap(entry=>{
  if(entry.exchangeRequestId)return [];
  const kind=field==='mediaLinks'?'video':entry.kind;
  if(kind!=='video'&&kind!=='audio')return [];
  const name='name' in entry?entry.name:undefined;
  const fresh=!!before&&!before[field]?.some(prior=>prior.id===entry.id&&prior.kind===entry.kind);
  return [{field,entry,kind,name,fresh}];
 }));
 let result=old;
 const used=new Set<(typeof candidates)[number]>();
 const pending=()=>remaining.filter(r=>r.target==='media');
 function attach(candidate:(typeof candidates)[number],request:MediaRequest){
  remaining.splice(remaining.indexOf(request),1);
  used.add(candidate);
  const {field,entry}=candidate;
  result={...result,[field]:result[field]!.map(asset=>asset.id===entry.id?fulfillLinkedAsset(asset,request):asset)};
 }
 const normalized=(name:string)=>name.normalize('NFKC').trim().replace(/\.[a-z0-9]{2,5}$/i,'').toLocaleLowerCase();
 for(const candidate of candidates.filter(c=>c.fresh)){
  const same=pending().filter(r=>r.kind===candidate.kind);
  const request=(candidate.name&&same.find(r=>normalized(r.name)===normalized(candidate.name!)))||same[0];
  if(request)attach(candidate,request);
 }
 for(const kind of ['audio','video'] as const){
  const same=pending().filter(r=>r.kind===kind);
  const available=candidates.filter(c=>!c.fresh&&!used.has(c)&&c.kind===kind);
  if(same.length===1&&available.length===1)attach(available[0],same[0]);
 }
 for(const candidate of candidates.filter(c=>c.fresh&&!used.has(c))){
  const request=pending()[0];
  if(request)attach(candidate,request);
 }
 const unmatched=candidates.filter(c=>!used.has(c));
 const options=pending();
 if(options.length===1&&unmatched.length===1)attach(unmatched[0],options[0]);
 return result===old?block:{...result,mediaRequests:remaining};
}

export function reconcileMediaRequests(previous:ExchangeBlock,next:ExchangeBlock):ExchangeBlock{
 const zones=(next as Block&{labelZones?:{answer:string}[]}).labelZones||[];
 const pending=next.labelPendingAnswers?.filter(answer=>!zones.some(zone=>zone.answer.trim()===answer.trim()));
 if(pending&&pending.length!==next.labelPendingAnswers?.length)next={...next,labelPendingAnswers:pending};
 if(!next.mediaRequests?.length)return next;
 // An explicitly fulfilled request (e.g. an inline marker) is already reconciled.
 if(previous.mediaRequests?.some(request=>!next.mediaRequests?.some(remaining=>remaining.id===request.id)))return next;
 type Entry={id:string;kind?:string;name?:string;caption?:string;widthPercent?:number;exchangeSource?:MediaRequest['source']};
 type AssetBlock=LinkedBlock&{labelImage?:Entry;galleryImages?:Entry[]};
 const before=previous as AssetBlock;
 const after={...next} as AssetBlock;
 const remaining=[...next.mediaRequests];
 function added(entry:Entry,target:MediaRequest['target']):Entry{
  const eligible=(request:MediaRequest)=>request.target===target&&request.kind===(entry.kind||'image');
  const normalized=(name:string)=>name.normalize('NFKC').trim().replace(/\.[a-z0-9]{2,5}$/i,'').toLocaleLowerCase();
  const named=entry.name?remaining.findIndex(request=>eligible(request)&&normalized(request.name)===normalized(entry.name!)):-1;
  const index=named>=0?named:remaining.findIndex(eligible);
  if(index<0)return entry;
  const [request]=remaining.splice(index,1);
  return {...entry,caption:entry.caption||request.caption||'',exchangeSource:request.source,...(target==='gallery'&&request.widthPercent!==undefined?{widthPercent:request.widthPercent}:{})};
 }
 if(after.labelImage&&after.labelImage.id!==before.labelImage?.id)after.labelImage=added(after.labelImage,'label');
 if(after.galleryImages)after.galleryImages=after.galleryImages.map(entry=>before.galleryImages?.some(old=>old.id===entry.id)?entry:added(entry,'gallery'));
 after.mediaRequests=remaining;
 return repairLinkedMediaRequests(after,previous);
}
