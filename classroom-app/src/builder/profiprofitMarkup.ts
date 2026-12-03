import {sanitizeHtml} from './textFormatting';

type Marker={open:string;close:string;tag:string;color?:string;spoiler?:boolean};
const marks:Marker[]=[
 {open:'[b]',close:'[/b]',tag:'strong'},
 {open:'**',close:'**',tag:'strong'},
 {open:'__',close:'__',tag:'u'},
 {open:'~~',close:'~~',tag:'s'},
 {open:'==',close:'==',tag:'span',color:'#F3DFAB'},
 {open:'||',close:'||',tag:'span',spoiler:true},
 {open:'*',close:'*',tag:'em'},
];
type Frame={marker:Marker|null;node:DocumentFragment};
function inline(source:string,parent:Node){
 const stack:Frame[]=[{marker:null,node:document.createDocumentFragment()}];
 let buffer='';
 const current=()=>stack[stack.length-1];
 const flush=()=>{if(buffer){current().node.append(document.createTextNode(buffer));buffer='';}};
 const literal=(value:string)=>{buffer+=value;};
 for(let i=0;i<source.length;){
  const tail=source.slice(i);
  if(tail[0]==='\\'){
   const escaped=tail.slice(1).match(/^(?:\*\*|__|~~|==|\|\||\[b\]|\[\/b\]|\[color=#[a-fA-F0-9]{6}\]|\[\/color\]|[\\*_[\]~|=#-])/);
   if(escaped){literal(escaped[0]);i+=escaped[0].length+1;continue;}
  }
  // Existing placeholders are reserved even in ordinary rich text.
  if(tail.startsWith('____')){const run=tail.match(/^_+/)![0];literal(run);i+=run.length;continue;}
  const top=current().marker;
  const italicClose=top?.close==='*'&&tail.startsWith('**')&&!(tail.startsWith('***')&&stack[stack.length-2]?.marker?.close==='**');
  if(top&&tail.startsWith(top.close)&&!italicClose){
   flush();const frame=stack.pop()!;
   if(!frame.node.textContent){current().node.append(document.createTextNode(top.open+top.close));}
   else{
    const el=document.createElement(top.tag);
    if(top.spoiler)el.dataset.spoiler='true';
    if(top.color)el.style.setProperty(top.open==='=='?'background-color':'color',top.color);
    el.append(frame.node);current().node.append(el);
   }
   i+=top.close.length;continue;
  }
  const color=tail.match(/^\[color=(#[a-fA-F0-9]{6})\]/);
  const marker:Marker|undefined=color?{open:color[0],close:'[/color]',tag:'span',color:color[1]}:marks.find(m=>tail.startsWith(m.open));
  if(marker&&stack.length<17){
   // Do not reinterpret a symmetric delimiter inside an already open frame of
   // the same kind; malformed/crossed delimiters remain visible.
   if(stack.some(f=>f.marker?.close===marker.close)){literal(marker.open);i+=marker.open.length;continue;}
   flush();stack.push({marker,node:document.createDocumentFragment()});i+=marker.open.length;continue;
  }
  literal(source[i++]);
 }
 flush();
 while(stack.length>1){const frame=stack.pop()!;current().node.append(document.createTextNode(frame.marker!.open),frame.node);}
 parent.appendChild(stack[0].node);
}

/** Explicit ordinary-text markup. No HTML input is ever evaluated.
 * Exercise-specific answer syntax is handled by its own importer, not here. */
export function ordinaryMarkupHtml(source:string):string{
 const root=document.createElement('div');
 if(source.length>50_000){root.textContent=source;return sanitizeHtml(root.innerHTML);}
 let list:HTMLElement|null=null,previousPlain=false;
 for(const line of source.replace(/\r\n?/g,'\n').split('\n')){
  const heading=line.match(/^(#{2,3})[ \t]+(.*)$/),item=line.match(/^(?:([-])|(\d+)\.)[ \t]+(.*)$/);
  if(item){
   const tag=item[1]?'ul':'ol';
   if(!list||list.tagName!==tag.toUpperCase()){list=document.createElement(tag);root.append(list);}
   const li=document.createElement('li');inline(item[3],li);if(!li.childNodes.length)li.append(document.createElement('br'));list.append(li);previousPlain=false;continue;
  }
  list=null;
  if(heading){const el=document.createElement(heading[1].length===2?'h2':'h3');inline(heading[2],el);root.append(el);previousPlain=false;continue;}
  if(previousPlain||(!line&&root.childNodes.length))root.append(document.createElement('br'));
  inline(line,root);previousPlain=true;
 }
 return sanitizeHtml(root.innerHTML);
}
