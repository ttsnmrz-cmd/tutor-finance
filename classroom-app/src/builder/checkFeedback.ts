/** Presentation-only feedback. No key, score, or new server authority. */
type Values=Record<string,unknown>;
type Dirty=Record<string,Record<string,true>>;
type Feedback={version:1;dirty:Dirty};
const fields=new Set(['answers','placements','order','imageGapAnswers','imageGapPlaced']);
const flags=['checked','imageGapChecked'];
const map=(v:unknown):Values=>v&&typeof v==='object'&&!Array.isArray(v)?v as Values:{};
const empty=():Feedback=>({version:1,dirty:{}});
const key=(block:string)=>block+':check-feedback';
function read(values:Values,block:string):Feedback|undefined{
 const data=map(values[key(block)]);
 if(data.version===1&&data.dirty&&typeof data.dirty==='object'&&!Array.isArray(data.dirty))return data as Feedback;
 if(flags.some(f=>values[block+':'+f]===true))return empty();
}
export function unitWasChecked(values:Values,block:string,field:string,unit:string|number,fallback=false){
 const feedback=read(values,block);
 return feedback?!Object.hasOwn(map(feedback.dirty[field]),String(unit)):fallback;
}
export function beginCheckFeedback(values:Values,block:string):Values{
 return {...values,[key(block)]:empty()};
}
function equal(a:unknown,b:unknown):boolean{
 if(a===b)return true;
 if(Array.isArray(a)||Array.isArray(b))return Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((v,i)=>equal(v,b[i]));
 if(!a||!b||typeof a!=='object'||typeof b!=='object')return false;
 const x=map(a),y=map(b),keys=Object.keys(x);
 return keys.length===Object.keys(y).length&&keys.every(k=>Object.hasOwn(y,k)&&equal(x[k],y[k]));
}
/** Invalidate all changed units, including displaced items. Never restore a
 * dirty unit merely because its answer was changed back. */
export function retainCheckFeedback(before:Values,after:Values,block:string,field:string,touched?:string):Values{
 if(!fields.has(field))return after;
 const feedback=read(before,block);if(!feedback)return after;
 const a=before[block+':'+field],b=after[block+':'+field];
 const x=map(a),y=map(b);
 const changed=field==='order'?(equal(a,b)?[]:['$sequence']):Array.from(new Set([...Object.keys(x),...Object.keys(y)])).filter(k=>Object.hasOwn(x,k)!==Object.hasOwn(y,k)||!equal(x[k],y[k]));
 // A coalesced shared set is an explicit edit even if its final value
 // matches the confirmed value. Never restore its previous feedback.
 if(touched!==undefined&&!changed.includes(touched))changed.push(touched);
 const dirty={...feedback.dirty,[field]:{...map(feedback.dirty[field]),...Object.fromEntries(changed.map(k=>[k,true]))}};
 return {...after,[key(block)]:{version:1,dirty},...(changed.length?Object.fromEntries(flags.map(f=>[block+':'+f,false])):{})};
}
/** Non-operation transports use the same presentation contract. Reset removes
 * the complete block prefix via the existing reset path. */
export function writeWithCheckFeedback(before:Values,answerKey:string,value:unknown):Values{
 const after={...before,[answerKey]:value};
 const split=answerKey.indexOf(':');if(split<1)return after;
 const block=answerKey.slice(0,split),field=answerKey.slice(split+1);
 if(flags.includes(field)){
  if(value===true)return beginCheckFeedback(after,block);
  const old=read(before,block);
  return old?{...after,[key(block)]:old}:after;
 }
 return retainCheckFeedback(before,after,block,field);
}
