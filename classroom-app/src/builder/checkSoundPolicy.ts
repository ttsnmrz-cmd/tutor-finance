// #457: local, ephemeral sound policy. No changes to grading or persistence.
export type CheckCue='success'|'try-again';
export type CheckUnit='correct'|'incorrect'|'empty';

export function checkSoundsAllowed(age:string|undefined,student:boolean,readOnly:boolean,muted:boolean){
 return age==='Kids'&&student&&!readOnly&&!muted;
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
export function createCheckSoundController(player:Player,allowed:()=>boolean){
 let generation=0;
 function isAllowed(){try{return allowed();}catch{return false;}}
 return {
  begin():Attempt{
   const id=++generation;
   let finished=false;
   const enabled=isAllowed();
   if(enabled)try{player.prepare();}catch{/* Sound is optional. */}
   return {
    finish(cue){
     if(finished)return;
     finished=true;
     if(!enabled||id!==generation||!cue||!isAllowed())return;
     try{void Promise.resolve(player.play(cue)).catch(()=>{});}catch{/* Never block Check. */}
    },
    cancel(){finished=true;}
   };
  },
  invalidate(){generation++;}
 };
}
