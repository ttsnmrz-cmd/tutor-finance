import {spotBank} from './spotDifferences.ts';
import {isLessonPuzzle} from './lessonPuzzle';
import {defaultGame,isGame} from './plannedGame';
import {blankLetterWord} from './letterData';
import {blankSentence} from './sentenceData';
import {blankColumns,blankColumnWord} from './ColumnsExercise';
import {blankStatement} from './TrueFalseExercise';
import {isImageGap,isVocabularyList,isMultipleChoice,isInlineChoice,isColumns,isSentence,isTypedGap,isLetters,isGallery,isImageLabeling,blankChoiceQuestion,type BuilderExerciseType} from './choiceData';
import type {Block,Plan,Stage} from '../planning/model';
import {transferVisibility} from '../planning/reservePreview';

export function addSection(plan:Plan,name:string,homework=name.trim().toLowerCase()==='homework'):{plan:Plan;section:Stage}{
 const section:Stage={id:crypto.randomUUID(),name,purpose:'',minutes:0,notes:'',reflection:false,homework};
 return {plan:{...plan,stages:[...plan.stages,section]},section};
}
export function addExercise(plan:Plan,stage:string,type:BuilderExerciseType,title:string):{plan:Plan;block:Block}{
 if(!plan.stages.some(s=>s.id===stage))throw Error('Choose an existing section.');
 const block:Block={id:crypto.randomUUID(),stage,type:type==='spot'?'text':type==='game'?'text':type==='vocabulary_list'?'text':(type==='image_labeling'||type==='image_gap')?'text':(type==='gallery'||type==='free_board')?'text':(type==='typed_gap'||type==='word_puzzle')?'gaps':type==='letters'?'ranking':type==='sentence'?'ranking':(type==='columns'||type==='free_columns')?'text':type==='inline_choice'?'text':type==='multiple_choice'?'questions':type,...(type==='spot'?{choiceMode:'image_labeling',labelImageWidth:100,spotDifferences:true,labelZones:[],labelDistractors:spotBank([],true)}:type==='game'?{choiceMode:'game',game:defaultGame()}:type==='vocabulary_list'?{choiceMode:'vocabulary_list',vocabularyWords:[],wordsPerColumn:5}:(type==='image_labeling'||type==='image_gap')?{choiceMode:type,labelZones:[],labelDistractors:[]}:type==='free_board'?{choiceMode:'gallery',freeBoard:true,galleryImages:[]}:type==='gallery'?{choiceMode:'gallery',galleryImages:[]}:type==='word_puzzle'?{choiceMode:'typed',puzzle:{cards:[]}}:type==='typed_gap'?{choiceMode:'typed'}:type==='letters'?{choiceMode:'letters'}:type==='sentence'?{choiceMode:'sentence'}:(type==='columns'||type==='free_columns')?{choiceMode:type,columns:blankColumns()}:type==='inline_choice'?{choiceMode:'inline'}:type==='multiple_choice'?{choiceMode:'single'}:{}),title,instructions:'',content:'',items:type==='letters'?[blankLetterWord()]:type==='sentence'?[blankSentence()]:type==='matching'?[{prompt:'',expected:''}]:type==='multiple_choice'?[blankChoiceQuestion()]:type==='true_false'?[blankStatement()]:type==='ranking'?[{prompt:''},{prompt:''}]:[],objectives:[],role:'practice',scope:plan.stages.find(s=>s.id===stage)?.homework?'homework':'lesson',minutes:0};
 if(type==='columns')block.items=[blankColumnWord((block as Block&{columns:{id:string}[]}).columns[0].id)];
 return {plan:{...plan,blocks:[...plan.blocks,block]},block};
}
export function copyExercise(plan:Plan,id:string,title:string):{plan:Plan;block:Block}{
 const index=plan.blocks.findIndex(b=>b.id===id);if(index<0)throw Error('Exercise not found.');
 const block={...structuredClone(plan.blocks[index]),id:crypto.randomUUID(),title};
 const blocks=[...plan.blocks];blocks.splice(index+1,0,block);return {plan:{...plan,blocks},block};
}
// A transferred copy belongs to its destination section, never the source scope.
export function copyExerciseToStage(original:Block,stage:Stage):Block{
 const copied={...structuredClone(original),id:crypto.randomUUID(),stage:stage.id,...transferVisibility(original,stage.homework),joinPrevious:false};
 return copied;
}
export function moveExercise(plan:Plan,id:string,stage:string,before?:string):Plan{
 const block=plan.blocks.find(b=>b.id===id);if(!block)throw Error('Exercise not found.');
 if(!plan.stages.some(s=>s.id===stage))throw Error('Choose an existing section.');
 if(before===id)return plan;
 const blocks=plan.blocks.filter(b=>b.id!==id);
 let index=blocks.length;
 if(before){index=blocks.findIndex(b=>b.id===before&&b.stage===stage);if(index<0)throw Error('Invalid move destination.');}
 else{for(let i=blocks.length-1;i>=0;i--)if(blocks[i].stage===stage){index=i+1;break;}}
 blocks.splice(index,0,{...block,stage,...transferVisibility(block,!!plan.stages.find(s=>s.id===stage)?.homework)});return {...plan,blocks};
}
export function reorderSection(plan:Plan,id:string,before?:string):Plan{
 if(id===before)return plan;
 const section=plan.stages.find(s=>s.id===id);
 const stages=plan.stages.filter(s=>s.id!==id);
 const index=before?stages.findIndex(s=>s.id===before):stages.length;
 if(!section||index<0)throw Error('Invalid move destination.');
 stages.splice(index,0,section);
 return {...plan,stages};
}
export function deleteExercise(plan:Plan,id:string):Plan{
 if(!plan.blocks.some(b=>b.id===id))throw Error('Exercise not found.');
 return {...plan,blocks:plan.blocks.filter(b=>b.id!==id)};
}
// Describes existing legacy shapes only. No new interaction schema or conversion.
export function exerciseLabel(b:Block):string{
 if(isLessonPuzzle(b))return 'Word Puzzle';
 if(isGame(b))return 'Bingo';
 if(isImageLabeling(b)&&(b as Block&{spotDifferences?:boolean}).spotDifferences)return 'Spot the difference';
 if(isVocabularyList(b))return 'Vocabulary List';
 if(isImageGap(b))return 'Image Gap Fill';
 if(isImageLabeling(b))return 'Image Labeling';
 if(isGallery(b)&&b.freeBoard)return 'Free Board';
 if(isGallery(b))return 'Image / Gallery';
 if(isTypedGap(b))return 'Type in gaps';
 if(isLetters(b))return 'Build a Word';
 if(isSentence(b))return 'Build a Sentence';
 if(isColumns(b))return 'Sort into Columns';
 if(isInlineChoice(b))return 'Inline Choice';
 if(isMultipleChoice(b))return 'Multiple Choice';
 if(b.type==='gaps'){
  const bank=b.items.length>0&&b.items.every(i=>!!i.options?.length)&&((b.content.match(/_{2,}/g)||[]).length===b.items.length||!b.content.trim()&&b.items.every(i=>(i.prompt.match(/_{2,}/g)||[]).length===1));
  return bank?'Drag & Drop · legacy':b.items.some(i=>!!i.options?.length)?'Dropdown · legacy':'Drag into gaps';
 }
 return {text:'Text / Reading',questions:'Speaking / Discussion',matching:'Matching',true_false:'True / False',video:'Add media',ranking:'Ordering',writing:'Writing'}[b.type];
}

export function deleteSection(plan:Plan,id:string,destination?:string,deleteContents=false):Plan{
 if(!plan.stages.some(s=>s.id===id))throw Error('Section not found.');
 const target=plan.stages.find(s=>s.id===destination&&s.id!==id);
 const contents=plan.blocks.filter(b=>b.stage===id);
 if(contents.length&&!target&&!deleteContents)throw Error('Choose a destination or confirm deletion of exercises.');
 const remaining=plan.blocks.filter(b=>b.stage!==id);
 const moved=target?contents.map((b,i)=>({...b,stage:target.id,...transferVisibility(b,target.homework),joinPrevious:i===0?false:(b as Block&{joinPrevious?:boolean}).joinPrevious})):[];
 return {...plan,stages:plan.stages.filter(s=>s.id!==id),blocks:[...remaining,...moved]};
}

// A new destination and its exercise are saved in one plan revision. IDs are
// allocated by the dialog once, so a save retry cannot duplicate either.
export type TransferSection={id:string;copyId:string;name:string;homework:boolean};
export function prepareNewSectionTransfer(plan:Plan,original:Block,target:TransferSection,moveWithin:boolean):Plan{
 const name=target.name.trim();if(!name||name.length>160)throw Error('Choose a section name.');
 const existing=plan.stages.find(s=>s.id===target.id);
 if(existing&&(existing.name!==name||!!existing.homework!==target.homework))throw Error('Destination changed. Reopen the dialog.');
 const section:Stage=existing??{id:target.id,name,purpose:'',minutes:0,notes:'',reflection:false,homework:target.homework};
 const current=existing?plan:{...plan,stages:[...plan.stages,section]};
 const id=moveWithin?original.id:target.copyId;
 const stored=current.blocks.find(b=>b.id===id);
 if(stored?.stage===target.id)return current;
 if(moveWithin)return moveExercise(current,original.id,section.id);
 if(stored)throw Error('Destination changed. Reopen the dialog.');
 return {...current,blocks:[...current.blocks,{...copyExerciseToStage(original,section),id}]};
}
