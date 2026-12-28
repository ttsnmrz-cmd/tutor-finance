import {choiceWithId} from './inlineChoiceMarkers.ts';
import type {ExchangeBlock} from '../exchange/model';
import type {GalleryImage} from './galleryStorage';
import {youtubeId} from './mediaStorage';
import {spotBank} from './spotDifferences';
import {isLessonPuzzle,withPuzzleCards} from './lessonPuzzle';
import {defaultGame,isGame} from './plannedGame';
import {blankLetterWord} from './letterData';
import {blankSentence} from './sentenceData';
import {blankColumns,blankColumnWord} from './ColumnsExercise';
import {blankStatement} from './TrueFalseExercise';
import {isImageGap,isVocabularyList,builderType,setFreeColumnMode,isInlineChoice,isColumns,isSentence,isTypedGap,isLetters,isGallery,isImageLabeling,blankChoiceQuestion,type BuilderExerciseType} from './choiceData';
import type {Block} from '../planning/model';
import {formatOf,formatPatch} from './textFormatting';
type Backup={at:string;block:Block};
type ArchivedBlock=Block&{typeConversionBackups?:Backup[]};
/** Keep the source shape recoverable, but give the new gap editor plain text only. */
export function matchingToGapText(block:Block):Block{
 const {typeConversionBackups=[],...source}=block as ArchivedBlock;
 const pairs=block.items.map((item,i)=>builderType(block)==='multiple_choice'?`${i+1}. ${item.prompt}\n${(item.options||[]).map(option=>'- '+option).join('\n')}`:`${i+1}. ${[...new Set([item.prompt,item.expected||''].filter(Boolean))].join(' — ')}`).join('\n');
 const content=[block.content,pairs].filter(x=>x.trim()).join('\n\n');
 const escaped=document.createElement('div');escaped.textContent=content;
 const next:ArchivedBlock={...block,...formatPatch(block,'content',content,carryImages(block,content)),type:'gaps',content,items:[],typeConversionBackups:[...typeConversionBackups,{at:new Date().toISOString(),block:structuredClone(source)}]};
 return next;
}
export function hasUnconvertedPairs(block:Block){return block.type==='gaps'&&!isTypedGap(block)&&!/_{2,}/.test(block.content)&&block.items.length>0&&block.items.every(i=>!/_{2,}/.test(i.prompt));}

function convertBlockType(block:Block,type:BuilderExerciseType):Block{
 if(type===builderType(block))return block;
 if(isLessonPuzzle(block)){
  const {puzzle,choiceMode,...plain}=block;
  block={...plain,type:'text',items:[]};
 }
 if(type==='spot'||type==='image_labeling'&&builderType(block)==='spot'){
  const image=block as Block&{labelDistractors?:string[];labelImageWidth?:number};
  return {...block,type:'text',choiceMode:'image_labeling',items:[],spotDifferences:type==='spot',
   labelImageWidth:image.labelImageWidth??100,labelDistractors:spotBank(image.labelDistractors,type==='spot')} as Block;
 }
 if(type==='game')return {...block,type:'text',choiceMode:'game',game:defaultGame(),items:[]} as Block;
 if(isGame(block)){const {game,choiceMode,...plain}=block;block=plain;}
 if(type==='word_puzzle')return withPuzzleCards(block,[]);
 if(isVocabularyList(block))block={...block,choiceMode:undefined} as Block;
 if(isImageGap(block)||isImageLabeling(block))block={...block,choiceMode:undefined} as Block;
 if(isGallery(block))block={...block,choiceMode:undefined} as Block;
 if(isTypedGap(block))block={...block,choiceMode:undefined} as Block;
 if(isLetters(block)){const {typeConversionBackups=[],...source}=block as ArchivedBlock;const content=[block.content,...block.items.map(i=>[i.expected,i.prompt].filter(Boolean).join(' — '))].filter(Boolean).join('\n');block={...block,...formatPatch(block,'content',content,carryImages(block,content)),content,items:[],choiceMode:undefined,typeConversionBackups:[...typeConversionBackups,{at:new Date().toISOString(),block:structuredClone(source)}]} as Block;}
 if(isSentence(block)){const {typeConversionBackups=[],...source}=block as ArchivedBlock;const content=[block.content,...block.items.map(i=>i.prompt)].filter(Boolean).join('\n');block={...block,...formatPatch(block,'content',content,escapeText(content)),content,items:[],choiceMode:undefined,typeConversionBackups:[...typeConversionBackups,{at:new Date().toISOString(),block:structuredClone(source)}]} as Block;}
 if(isColumns(block)&&type==='free_columns')return {...block,choiceMode:'free_columns'} as Block;
 if(isColumns(block)){const {typeConversionBackups=[],...source}=block as ArchivedBlock;const cols=(block as Block&{columns:{id:string;title:string}[]}).columns||[];const list=cols.map(c=>c.title+'\n'+block.items.filter(i=>i.expected===c.id).map(i=>'- '+i.prompt).join('\n')).join('\n\n');const content=[block.content,builderType(block)==='free_columns'?block.items.map(i=>i.prompt).join('\n'):list].filter(Boolean).join('\n\n');block={...block,...formatPatch(block,'content',content,escapeText(content)),content,items:[],choiceMode:undefined,typeConversionBackups:[...typeConversionBackups,{at:new Date().toISOString(),block:structuredClone(source)}]} as Block;}
 if(isInlineChoice(block)){const original=structuredClone(block),items=block.items as (Block['items'][number]&{inlineChoiceId?:string})[];const replace=(value:string,html=false)=>value.replace(choiceWithId,(_,id)=>{const item=items.find(i=>i.inlineChoiceId===id),text=item?[(item.options||[]).join(' / ')].join(''):'';return html?escapeText(text):text;});const content=replace(block.content),html=replace(formatOf(block,'content',block.content)||escapeText(block.content),true);block={...block,...formatPatch(block,'content',content,html),content,items:[],choiceMode:undefined,typeConversionBackups:[...((block as ArchivedBlock).typeConversionBackups||[]),{at:new Date().toISOString(),block:original}]} as Block;}
 if(type==='vocabulary_list')return {...block,type:'text',choiceMode:'vocabulary_list',wordsPerColumn:5} as Block;
 if(type==='image_labeling'||type==='image_gap'){const {typeConversionBackups=[],...source}=block as ArchivedBlock;return {...block,type:'text',choiceMode:type,spotDifferences:undefined,labelZones:[],labelDistractors:[],items:[],typeConversionBackups:[...typeConversionBackups,{at:new Date().toISOString(),block:structuredClone(source)}]} as Block;}
 if(type==='gallery'){const {typeConversionBackups=[],...source}=block as ArchivedBlock;const flattened=block.items.length?matchingToGapText(block):block;return {...flattened,type:'text',choiceMode:'gallery',galleryImages:(block as Block&{galleryImages?:unknown[]}).galleryImages||[],items:[],typeConversionBackups:[...typeConversionBackups,{at:new Date().toISOString(),block:structuredClone(source)}]} as Block;}
 if(type==='typed_gap'){const next=switchBlockType(block,'gaps');return {...next,choiceMode:'typed'} as Block;}
 if(type==='letters'){const {typeConversionBackups=[],...source}=block as ArchivedBlock;const flattened=block.items.length?matchingToGapText(block):block;return {...flattened,type:'ranking',choiceMode:'letters',items:[blankLetterWord()],typeConversionBackups:[...typeConversionBackups,{at:new Date().toISOString(),block:structuredClone(source)}]} as Block;}
 if(type==='sentence'){const {typeConversionBackups=[],...source}=block as ArchivedBlock;const flattened=block.items.length?matchingToGapText(block):block;return {...flattened,type:'ranking',choiceMode:'sentence',items:[blankSentence()],typeConversionBackups:[...typeConversionBackups,{at:new Date().toISOString(),block:structuredClone(source)}]} as Block;}
 if(type==='columns'||type==='free_columns'){const {typeConversionBackups=[],...source}=block as ArchivedBlock;const flattened=block.items.length?matchingToGapText(block):block;const columns=blankColumns();return {...flattened,type:'text',choiceMode:type,columns,items:type==='free_columns'?[]:[blankColumnWord(columns[0].id)],typeConversionBackups:[...typeConversionBackups,{at:new Date().toISOString(),block:structuredClone(source)}]} as Block;}
 if(type==='inline_choice'){const {typeConversionBackups=[],...source}=block as ArchivedBlock;const flattened=block.items.length?matchingToGapText(block):block;return {...flattened,type:'text',choiceMode:'inline',items:[],typeConversionBackups:[...typeConversionBackups,{at:new Date().toISOString(),block:structuredClone(source)}]} as Block;}
 if(type==='multiple_choice'){const {typeConversionBackups=[],...source}=block as ArchivedBlock;const next:ArchivedBlock&{choiceMode:'single'}={...block,type:'questions',choiceMode:'single',items:block.items.length?block.items.map(i=>({...i,options:i.options?.length?[...i.options]:['','']})):[blankChoiceQuestion()],typeConversionBackups:[...typeConversionBackups,{at:new Date().toISOString(),block:structuredClone(source)}]};return next;}
 if(type==='gaps'){const valid=builderType(block)!=='multiple_choice'&&block.type!=='matching'&&(block.content.match(/_{2,}/g)||[]).length===block.items.length&&block.items.every(i=>!!i.expected&&!i.options?.length);return valid?{...block,type}:matchingToGapText(block);}
 const {choiceMode:unused,...plain}=block as Block&{choiceMode?:string};block=plain;
 const archived=(block as ArchivedBlock).typeConversionBackups||[];
 const matching=type==='matching'?[...archived].reverse().find(entry=>entry.block.type==='matching'):undefined;
 if(matching){const {typeConversionBackups:ignored,...source}=block as ArchivedBlock;const next:ArchivedBlock={...block,type,content:matching.block.content,items:structuredClone(matching.block.items),...formatPatch(block,'content',matching.block.content,formatOf(matching.block,'content',matching.block.content)||escapeText(matching.block.content)),typeConversionBackups:[...archived,{at:new Date().toISOString(),block:structuredClone(source)}]};return next;}
 return {...block,type,items:!block.items.length?(type==='matching'?[{prompt:'',expected:''}]:type==='true_false'?[blankStatement()]:block.items):block.items};
}
function escapeText(text:string){const el=document.createElement('div');el.textContent=text;return el.innerHTML;}

function carryImages(block:Block,content:string){const html=formatOf(block,'content',block.content);return html?.includes('data-mec-image')&&content.startsWith(block.content)?html+escapeText(content.slice(block.content.length)):escapeText(content);}

export function switchBlockType(block:Block,type:BuilderExerciseType):Block{
 const next:ExchangeBlock=convertWithBackup(block,type);
 if(next===block||!next.mediaRequests?.length)return next;
 const kind=builderType(next);
 // Inline images belong to rich text. Other requests belong to a specific editor.
 const mediaRequests=next.mediaRequests.filter(({target})=>{
  if(target==='media')return kind==='video';
  if(target==='gallery')return kind==='gallery';
  if(target==='label')return kind==='image_gap'||kind==='image_labeling'||kind==='spot';
  return target==='inline';
 });
 return {...next,mediaRequests} as ExchangeBlock;
}

function convertWithBackup(block:Block,type:BuilderExerciseType):Block{
 if(type===builderType(block))return block;
 if(isColumns(block)&&(type==='columns'||type==='free_columns'))return setFreeColumnMode(block,type==='free_columns');
 const {typeConversionBackups=[],...source}=block as ArchivedBlock;
 const from=builderType(block);
 // Both editors share the same passage. Keep formatting, notes and stored file references.
 if(from==='video'&&type==='text'||from==='text'&&type==='video'){
  if(!block.items.length)return {...block,type};
  return {...block,type,items:[],typeConversionBackups:[...typeConversionBackups,{at:new Date().toISOString(),block:structuredClone(source)}]} as ArchivedBlock;
 }
 if(from==='text'&&!block.items.length&&(type==='typed_gap'||type==='gaps'||type==='inline_choice'))return {...block,type:type==='inline_choice'?'text':'gaps',choiceMode:type==='typed_gap'?'typed':type==='inline_choice'?'inline':undefined} as Block;
 if(from==='typed_gap'||from==='gaps'){
 if(type==='typed_gap'||type==='gaps')return {...block,type:'gaps',choiceMode:type==='typed_gap'?'typed':undefined} as Block;
 if(['text','inline_choice'].includes(type)){
 const fill=(value:string,html=false)=>{let index=0;return value.replace(/_{2,}/g,marker=>{const answer=block.items[index++]?.expected;return answer?html?escapeText(answer):answer:marker;});};
 const content=fill(block.content),html=fill(formatOf(block,'content',block.content)||escapeText(block.content),true);
 return {...block,...formatPatch(block,'content',content,html),type:'text',choiceMode:type==='inline_choice'?'inline':undefined,content,items:[],typeConversionBackups:block.items.length?[...typeConversionBackups,{at:new Date().toISOString(),block:structuredClone(source)}]:typeConversionBackups} as ArchivedBlock;
 }
 }
 const converted=convertBlockType(block,type);
 // Only copy authored content. The intermediate conversion can flatten keys into text.
 const passage=(from==='inline_choice'||from==='typed_gap'||from==='gaps')&&(/_{2,}|⟦choice:/.test(block.content)||block.items.length>0);
 const legacyVideo=from==='video'&&!(block as Block&{mediaContentIsText?:boolean}).mediaContentIsText&&youtubeId(block.content);
 const keepText=!passage&&!legacyVideo;
 const text=keepText?block.content:'';
 const html=keepText?formatOf(block,'content',text):undefined;
 const next:ArchivedBlock={...converted,matchingPictures:undefined,freeOrdering:undefined,content:text,...formatPatch(block,'content',text,html??escapeText(text)),typeConversionBackups:[...typeConversionBackups,{at:new Date().toISOString(),block:structuredClone(source)}]};
 // A literal blank in Add text must not create a new answer slot.
 if(keepText&&['gaps','typed_gap','inline_choice'].includes(type)&&/_{2,}|⟦choice:|\|\||data-answer-field|data-spoiler/i.test(text+' '+(html||''))){
  const prefix=block.instructions||'';
  const instructions=[prefix,text].filter(Boolean).join('\n');
  const body=[prefix&&(formatOf(block,'instructions',prefix)??escapeText(prefix)),html??escapeText(text)].filter(Boolean).join('<br>');
  Object.assign(next,{content:'',instructions},formatPatch(block,'instructions',instructions,body));
 }
 // A single gallery picture can be reused as the composite A/B board.
 if(from==='gallery'&&type==='spot'){
  const image=next as ExchangeBlock&{galleryImages?:GalleryImage[];labelImage?:GalleryImage};
  const requests=image.mediaRequests?.filter(r=>r.target==='gallery')||[];
  if(image.galleryImages?.length===1&&!requests.length)image.labelImage=image.galleryImages[0];
  if(!image.galleryImages?.length&&requests.length===1){
   image.mediaRequests=image.mediaRequests?.map(r=>{
    if(r.target!=='gallery')return r;
    const {widthPercent,...request}=r;
    return {...request,target:'label'};
   });
  }
  delete image.galleryImages;
 }
 if(from==='spot'&&type!=='image_labeling'){
  const image=next as ArchivedBlock&{spotDifferences?:boolean;labelDistractors?:string[]};
  delete image.spotDifferences;
  image.labelDistractors=spotBank(image.labelDistractors,false);
 }
 if(type==='free_columns'&&builderType(block)!=='free_columns'&&block.items.length){next.items=block.items.filter(i=>i.prompt.trim()).map(i=>({...blankColumnWord(''),prompt:i.prompt}));}
 return next;
}
export function recoveredVersions(block:Block){return (block as ArchivedBlock).typeConversionBackups||[];}
export function restoreRecovered(block:Block,index:number):Block{const versions=recoveredVersions(block),entry=versions[index];if(!entry)return block;const source=entry.block;const current=builderType(block);const original=builderType(source);
 if(original==='text'&&!source.items.length&&['text','typed_gap','gaps','inline_choice'].includes(current)){
 if(block.content.trim()||block.items.length){if(!confirm('Replace current text with recovered text?'))return block;}
 return {...block,...formatPatch(block,'content',source.content,formatOf(source,'content',source.content)||escapeText(source.content)),content:source.content,items:[],typeConversionBackups:versions.filter((_,i)=>i!==index)} as ArchivedBlock;
 }
 return block;}
export function removeRecovered(block:Block,index:number):Block{return {...block,typeConversionBackups:recoveredVersions(block).filter((_,i)=>i!==index)} as ArchivedBlock;}
