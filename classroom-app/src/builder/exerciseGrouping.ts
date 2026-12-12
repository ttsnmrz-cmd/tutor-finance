import type {Block,Plan} from '../planning/model';
import {isReserveExercise} from '../planning/reservePreview';

// The teacher's builder and student-facing preview must agree about the
// preceding visible exercise. Keep separately assigned homework sections isolated.
export function orderedPreviewBlocks(plan:Plan,homeworkPreview:boolean,teacherReservePreview=false):Block[]{
 const visible=(b:Block)=>!b.hiddenFromStudent||(!homeworkPreview&&teacherReservePreview&&isReserveExercise(plan,b));
 return [...plan.stages.filter(s=>homeworkPreview?s.homework:!s.homework).flatMap(s=>plan.blocks.filter(b=>b.stage===s.id&&visible(b))),...plan.blocks.filter(b=>!homeworkPreview&&visible(b)&&b.scope!=='homework'&&!plan.stages.some(s=>s.id===b.stage))];
}
function isHomework(plan:Plan,block:Block){return !!plan.stages.find(s=>s.id===block.stage)?.homework||block.scope==='homework';}
export function mayJoin(plan:Plan,previous:Block|undefined,current:Block){
 if(!previous||previous.hiddenFromStudent||current.hiddenFromStudent)return false;
 const a=isHomework(plan,previous),b=isHomework(plan,current);
 return a===b&&(!a||previous.stage===current.stage);
}
export function canJoinExercise(plan:Plan,block:Block){
 const ordered=orderedPreviewBlocks(plan,!!plan.stages.find(s=>s.id===block.stage)?.homework);
 const i=ordered.findIndex(b=>b.id===block.id);
 return i>0&&mayJoin(plan,ordered[i-1],block);
}
export function groupPreviewBlocks(plan:Plan,ordered:Block[],teacherReservePreview=false):Block[][]{
 const steps:Block[][]=[];
 for(const block of ordered){
  const last=steps[steps.length-1];
  if(last&&(!teacherReservePreview||(!isReserveExercise(plan,block)&&!isReserveExercise(plan,last[last.length-1])))&&!block.reserveRevealedForLesson&&!last[last.length-1].reserveRevealedForLesson&&(block as Block&{joinPrevious?:boolean}).joinPrevious&&mayJoin(plan,last[last.length-1],block))last.push(block);
  else steps.push([block]);
 }
 return steps;
}
