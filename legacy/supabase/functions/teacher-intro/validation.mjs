import {parseFragment,serialize} from 'npm:parse5@7.3.0';

const segmenter = new Intl.Segmenter(undefined,{granularity:'grapheme'});
const tags = new Set('b strong i em u a br p div ol ul li'.split(' '));
const blocks = new Set('p div ol ul li'.split(' '));
export const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
export class Invalid extends Error {}
export function check(ok){if(!ok)throw new Invalid()}
function noCabinet(value){
  check(!/([?&#;]|%(25)*(3f|26|23))(student|token|access_token|refresh_token|student_id)(=|%(25)*3d)/i.test(value));
}
function text(value,limit){
  check(typeof value==='string' && !value.includes('\0'));
  noCabinet(value);
  let length=0;
  for(const _ of segmenter.segment(value))check(++length<=limit);
  return value;
}
function link(value){
  check(value?.length<=500 && /^https:\/\/[^/@?#\s]+([/?#]\S*)?$/i.test(value) && !value.includes('\\'));
  try{
    const url=new URL(value);
    check(!url.username&&!url.password&&!/(^|\.)profiprofit\.com\.?$/i.test(url.hostname));
    noCabinet(decodeURIComponent(value));
  }catch{throw new Invalid()}
}
export function rich(html,max){
  check(typeof html==='string' && html.length<=64000 && !html.includes('\0'));
  const root=parseFragment(html);
  // Same block-break rules as the limited browser editor. Never accept
  // a caller's "plain text" in lieu of measuring the actual formatted body.
  function visible(node,depth){
    check(depth<=48);
    const kids=node.childNodes;
    let out='', previous=false;
    for(const [i,child] of kids.entries()){
      const tag=child.nodeName, block=blocks.has(tag);
      if(i&&(block||previous))out+='\n';
      if(tag==='#text')out+=child.value;
      else{
        check(tags.has(tag));
        if(tag==='a'){
          check(child.attrs.length===1 && child.attrs[0].name==='href');
          link(child.attrs[0].value);
        }else check(!child.attrs.length);
        if(tag==='br'){if(kids.length>1)out+='\n'}
        else out+=visible(child,depth+1);
      }
      previous=block;
    }
    return out;
  }
  const plain=text(visible(root,0),max);
  return {plain,html:serialize(root)};
}
export async function verifyFile(file,mime){
  check(file instanceof Blob && file.size>0 && file.size<=5242880 && file.type===mime);
  const head=String.fromCharCode(...new Uint8Array(await file.slice(0,16).arrayBuffer()));
  const tail=String.fromCharCode(...new Uint8Array(await file.slice(-1024).arrayBuffer()));
  switch(mime){
    case 'application/pdf':check(/^%PDF-[12]\.\d/.test(head)&&/%%EOF\s*$/.test(tail));break;
    case 'image/png':check(head.startsWith('\x89PNG\r\n\x1a\n')&&head.endsWith('IHDR')&&tail.endsWith('IEND\xaeB\x60\x82'));break;
    case 'image/webp':check(head.startsWith('RIFF')&&head.slice(8,15)==='WEBPVP8'&&new DataView(await file.slice(4,8).arrayBuffer()).getUint32(0,true)+8===file.size);break;
    case 'image/jpeg':check(head.startsWith('\xff\xd8\xff')&&tail.endsWith('\xff\xd9'));break;
    default:throw new Invalid();
  }
}
export async function prepare(form){
  const raw=form.get('profile');
  check(typeof raw==='string'&&raw.length<=800000);
  let input;
  try{input=JSON.parse(raw)}catch{throw new Invalid()}
  check(input && Array.isArray(input.docs)&&input.docs.length<=10);
  const profile={name:text(input.name,100),telegram:input.telegram,photo:input.photo,docs:[]};
  check(profile.name.trim()&&typeof input.telegram==='string'&&/^(@[a-z0-9_]{5,32})?$/i.test(input.telegram));
  check(typeof input.photo==='string'&&input.photo.length<=300000);
  for(const key of ['bio','education']){
    const value=rich(input[key+'Html'],key==='bio'?1500:1000);
    profile[key]=value.plain;
    profile[key+'Html']=value.html;
  }
  const uploads=[];
  for(const [i,item] of input.docs.entries()){
    check(item && typeof item.name==='string' && item.name.trim());
    const {mime,thumbnail}=item;
    check(typeof thumbnail==='string'&&thumbnail.length<=24000);
    if(mime==='application/pdf')check(thumbnail==='');
    else {
      check(/^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+={0,2}$/.test(thumbnail));
      let bytes;
      try{bytes=atob(thumbnail.slice(23))}catch{throw new Invalid()}
      check(bytes.endsWith('\xff\xd9'));
    }
    let id=item.id;
    if(id===undefined){
      const file=form.get('doc'+i);
      await verifyFile(file,mime);
      id=crypto.randomUUID();
      uploads.push({id,file});
    }
    check(typeof id==='string'&&uuid.test(id)&&!profile.docs.some(d=>d.id===id));
    profile.docs.push({id,mime,thumbnail,name:text(item.name,100)});
  }
  check(Array.from(form.keys()).length===2+uploads.length);
  return {profile,uploads};
}
