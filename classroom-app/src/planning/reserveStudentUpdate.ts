import type {Plan} from './model';
/** The sole live in-place update supported here: insert server-projected reserves.
 * Ordinary revisions, edits, removals and snapshot switches keep their old path. */
export function isReserveOnlyStudentUpdate(previous:Plan,next:Plan):boolean{
 const split=(p:Plan)=>{const {blocks,stages,duration,...rest}=p;return {blocks,stages,duration,rest};};
 const a=split(previous),b=split(next);
 const equal=(x:unknown,y:unknown)=>JSON.stringify(x)===JSON.stringify(y);
 if(!equal(a.rest,b.rest)||!equal(a.stages.map(({minutes,...s})=>s),b.stages.map(({minutes,...s})=>s)))return false;
 const ids=new Set(a.blocks.map(x=>x.id));
 if(ids.size!==a.blocks.length||new Set(b.blocks.map(x=>x.id)).size!==b.blocks.length)return false;
 const added=b.blocks.filter(x=>!ids.has(x.id));
 return added.length>0&&added.every(x=>x.reserveRevealedForLesson===true&&x.hiddenFromStudent===false&&x.scope==='lesson'&&x.reserveForLesson===false)
   &&equal(a.blocks,b.blocks.filter(x=>ids.has(x.id)));
}
