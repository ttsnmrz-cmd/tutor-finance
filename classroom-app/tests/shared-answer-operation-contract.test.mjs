// #384: executable contract model only; not production transport or authorization.
function transition(state, op, replay=false) {
  // Pure executable reference model; replay is assigned by the transport, not a wire flag.
  const copy = x => JSON.parse(JSON.stringify(x));
  const path = (...x) => JSON.stringify(x);
  const own = (o,k) => Object.prototype.hasOwnProperty.call(o,k);
  if (state.completed) return {state, status:'completed'};
  if (own(state.receipts,op.id)) return {state,status:state.receipts[op.id],duplicate:true};
  if (!Number.isSafeInteger(op.base) || op.base<0 || op.base>state.revision) throw Error('invalid base revision');
  const next=copy(state), b=op.block, key=b+':'+op.field;
  const versions=state.versions, blockPath=path(b,'block'), resetPath=path(b,'reset');
  const touched=new Set([blockPath]), conflict=new Set([resetPath]);
  let value;
  const target=(...parts)=>{const p=path(b,...parts);touched.add(p);conflict.add(p);};
  if(op.kind==='reset'){
    conflict.add(blockPath);touched.add(resetPath);
    for(const k of Object.keys(next.answers)) if(k.startsWith(b+':')) delete next.answers[k];
  }else if(op.kind==='set'||op.kind==='remove'||op.kind==='place'){
    const map=copy(state.answers[key]??{});
    if(!map||Array.isArray(map)||typeof map!=='object')throw Error('map expected');
    target(op.field,'item',op.item);
    const destination=v=>op.exclusive==='zone'?v?.zone:op.exclusive==='value'?v:null;
    const oldDest=destination(map[op.item]);
    if(oldDest!==null&&oldDest!==undefined)target(op.field,'destination',oldDest);
    if(op.kind==='place'){
      const dest=destination(op.value);
      if(dest!==null&&dest!==undefined){
        target(op.field,'destination',dest);
        for(const [item,previous] of Object.entries(map))if(item!==op.item&&destination(previous)===dest){
          target(op.field,'item',item);delete map[item];
        }
      }
    }
    if(op.kind==='remove')delete map[op.item];else map[op.item]=copy(op.value);
    value=map;
  }else if(op.kind==='move'){
    // A permutation is one coupled field. Moving a tile cannot duplicate or drop it.
    target(op.field,'sequence');
    const order=[...(state.answers[key]??op.initial??[])];
    if(new Set(order).size!==order.length||!order.includes(op.item)||op.before===op.item||op.before!==null&&!order.includes(op.before))throw Error('invalid move');
    order.splice(order.indexOf(op.item),1);
    order.splice(op.before===null?order.length:order.indexOf(op.before),0,op.item);
    value=order;
  }else if(op.kind==='scalar'){
    target(op.field,'scalar');value=copy(op.value);
  }else throw Error('unknown operation');
  if(replay&&[...conflict].some(k=>(versions[k]??0)>op.base)){
    // A superseded operation remains recoverable, but never appears in the shared answer.
    const rejected=copy(state);rejected.receipts[op.id]='superseded';rejected.superseded.push(copy(op));
    return {state:rejected,status:'superseded'};
  }
  if(op.kind!=='reset') next.answers[key]=value;
  delete next.answers[b+':checked'];delete next.answers[b+':imageGapChecked'];
  next.revision++;
  for(const k of touched)next.versions[k]=next.revision;
  next.receipts[op.id]='accepted';
  return {state:next,status:'accepted'};
}

function referenceCases(){
  const initial=()=>({answers:{},revision:0,versions:{},receipts:{},superseded:[],completed:false});
  let s=initial(), n=0;
  const assert=(ok,label)=>{if(!ok)throw Error(label);n++};
  const apply=(op,replay=false)=>{const out=transition(s,op,replay);s=out.state;return out;};
  const set=(id,base,item,value)=>({id,base,block:'gap',field:'answers',item,value,kind:'set'});
  apply(set('student1',0,'a','one'));apply(set('teacher1',0,'b','two'));
  assert(s.answers['gap:answers'].a==='one'&&s.answers['gap:answers'].b==='two','independent items merge');
  apply(set('teacher2',0,'a','latest'));assert(s.answers['gap:answers'].a==='latest','online same item last accepted wins');
  const v=s.revision;
  assert(apply(set('offline1',0,'a','old'),true).status==='superseded'&&s.revision===v&&s.superseded.length===1,'stale replay retained without overwrite');
  assert(apply(set('offline2',0,'c','three'),true).status==='accepted','independent offline edit accepted');
  const revision=s.revision;assert(apply(set('offline2',0,'c','three'),true).duplicate&&s.revision===revision,'idempotent retry');
  const place=(id,base,item,value)=>({id,base,block:'matching',field:'answers',item,value,kind:'place',exclusive:'value'});
  apply(place('m1',revision,'left1',0));apply(place('m2',revision,'left2',0));
  assert(Object.keys(s.answers['matching:answers']).length===1&&s.answers['matching:answers'].left2===0,'matching displacement atomic, destination zero valid');
  assert(apply(place('m3',revision,'left3',0),true).status==='superseded','offline exclusive destination collision');
  const resetBase=s.revision;apply({id:'r1',base:resetBase,block:'gap',kind:'reset'});
  assert(!('gap:answers'in s.answers)&&'matching:answers'in s.answers,'reset is block-local');
  assert(apply(set('stale-after-reset',resetBase,'z','old'),true).status==='superseded','reset invalidates stale edits');
  const imageBase=s.revision;
  const image=(id,item,zone)=>({id,base:imageBase,block:'image',field:'placements',kind:'place',exclusive:'zone',item,value:{x:1,y:2,zone}});
  apply(image('i1','a','zone'));apply(image('i2','b','zone'));apply(image('i3','c',null));apply(image('i4','d',null));
  assert(Object.keys(s.answers['image:placements']).length===3&&!s.answers['image:placements'].a,'image zones exclusive, unplaced labels not exclusive');
  const orderBase=s.revision;
  apply({id:'o1',base:orderBase,block:'order',field:'order',kind:'move',initial:['a','b','c'],item:'c',before:'a'});
  apply({id:'o2',base:orderBase,block:'order',field:'order',kind:'move',item:'b',before:'c'});
  assert(s.answers['order:order'].join('')==='bca','concurrent moves maintain permutation');
  assert(apply({id:'o3',base:orderBase,block:'order',field:'order',kind:'move',item:'a',before:'b'},true).status==='superseded','offline coupled sequence replay rejected');
  const checkedAt=s.versions[JSON.stringify(['gap','block'])];
  apply(set('after-check',s.revision,'new','answer'));
  assert(s.versions[JSON.stringify(['gap','block'])]>checkedAt,'new edit invalidates grade revision');
  const prior=s;s={...s,completed:true};
  assert(apply(set('late',s.revision,'x','late')).status==='completed'&&s.answers===prior.answers,'completed snapshot immutable');
  return n;
}

import {test} from 'node:test';
test('shared answer operation contract',()=>referenceCases());
