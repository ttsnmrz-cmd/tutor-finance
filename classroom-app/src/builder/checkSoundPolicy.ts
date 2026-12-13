// #457: local, ephemeral sound policy. No changes to grading or persistence.
export type CheckCue='success'|'try-again';
export type CheckUnit='correct'|'incorrect'|'empty';

export function checkSoundsAllowed(age:string|undefined,eligibleRole:boolean,readOnly:boolean,muted:boolean){
 return age==='Kids'&&eligibleRole&&!readOnly&&!muted;
}

/** Call with the complete existing grade, never inferred DOM marks or a partial response. */
export function cueForGrade(results:readonly unknown[],expectedUnits:number):CheckCue|null{
 if(!Number.isSafeInteger(expectedUnits)||expectedUnits<=0||results.length!==expectedUnits)return null;
 if(!results.every(v=>v==='correct'||v==='incorrect'||v==='empty'))return null;
 return results.every(v=>v==='correct')?'success':'try-again';
}

type Player={prepare:()=>void;play:(cue:CheckCue)=>void|Promise<void>};
type Attempt={finish:(cue:CheckCue|null)=>void;cancel:()=>void};

/** A ticket belongs to one explicit local Check. A newer action or invalidation
 * (navigation, editing, unmount, mute) must cancel the old ticket.
 * No ticket is persisted or reconstructed from synchronized/restored grades. */
export function createCheckSoundController(player:Player,allowed:()=>boolean,onConfirmed?:(cue:CheckCue,block?:string)=>void,eligible:()=>boolean=allowed){
 let generation=0;
 function permitted(test:()=>boolean){try{return test();}catch{return false;}}
 return {
  begin(block?:string):Attempt{
   const id=++generation;
   let finished=false;
   const enabled=permitted(eligible),local=enabled&&permitted(allowed);
   if(local)try{player.prepare();}catch{/* Sound is optional. */}
   return {
    finish(cue){
     if(finished)return;
     finished=true;
     if(!enabled||id!==generation||!cue||!permitted(eligible))return;
     try{onConfirmed?.(cue,block);}catch{/* Peer feedback is optional. */}
     if(local&&permitted(allowed))try{void Promise.resolve(player.play(cue)).catch(()=>{});}catch{/* Never block Check. */}
    },
    cancel(){finished=true;}
   };
  },
  invalidate(){generation++;}
 };
}

/** Existing renderer score, not a second answer evaluator. */
export function cueForScore(score:number,total:number):CheckCue|null{
 if(!Number.isSafeInteger(total)||total<=0||!Number.isSafeInteger(score)||score<0||score>total)return null;
 return score===total?'success':'try-again';
}
const answerFields=new Set(['answers','placements','order','imageGapAnswers','imageGapPlaced','reset-epoch']);
export function isCheckAnswerField(field:string){return answerFields.has(field);}
function canonical(value:unknown):unknown{
 if(Array.isArray(value))return value.map(canonical);
 if(value!==null&&typeof value==='object')return Object.fromEntries(Object.entries(value).sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>[k,canonical(v)]));
 return value;
}
/** Ignore presentation flags and selection, bind to the clicked answers. */
export function checkAnswerSignature(values:Record<string,unknown>,block:string){
 return JSON.stringify(canonical(Object.fromEntries(Object.entries(values).filter(([k])=>k.startsWith(block+':')&&isCheckAnswerField(k.slice(block.length+1))))));
}

/** Snapshot fallback: use only an already confirmed, unchanged Check state. */
export function confirmedSnapshotCheck(values:Record<string,unknown>|null,block:string,signature:string){
 return !!values&&(values[block+':checked']===true||values[block+':imageGapChecked']===true)&&checkAnswerSignature(values,block)===signature;
}

// Ephemeral audio-only envelope inside the existing authorized, targeted
// live-answer channel. It is not a persisted answer or a grade authority.
export const CHECK_SOUND_EVENT_KEY='__pp_check_sound_v1';
export type CheckSoundEvent={id:string;block:string;cue:CheckCue;at:number};
export function readCheckSoundEvent(value:unknown,now:number,seen:Set<string>):CheckSoundEvent|null{
 if(!value||typeof value!=='object')return null;
 const v=value as Partial<CheckSoundEvent>;
 if(typeof v.id!=='string'||v.id.length!==36||typeof v.block!=='string'||!v.block||v.block.length>128||
  (v.cue!=='success'&&v.cue!=='try-again')||typeof v.at!=='number'||!Number.isFinite(v.at)||Math.abs(now-v.at)>10000||seen.has(v.id))return null;
 seen.add(v.id);if(seen.size>256)seen.delete(seen.values().next().value!);
 return v as CheckSoundEvent;
}
