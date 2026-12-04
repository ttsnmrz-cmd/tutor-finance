// Exchange-only inline Markdown subset. Never interpret raw HTML or answer keys.
type RichEntry = {plain:string;html:string};
type Token = {plain:string;html:string;changed:boolean};
type Frame = {marker:string;parts:Token[];start:number};
const tags:Record<string,[string,string]> = {
 '**':['<strong>','</strong>'], '*':['<em>','</em>'],
 '***':['<strong><em>','</em></strong>'],
 '__':['<u>','</u>'], '~~':['<s>','</s>'],
 '==':['<span style="background-color:#F3DFAB">','</span>'],
 '||':['<span data-spoiler="true">','</span>']
};
const escapeHtml=(text:string)=>text.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]!)).replace(/\r\n?|\n/g,'<br>');
const literal=(plain:string):Token=>({plain,html:escapeHtml(plain),changed:false});
function combine(parts:Token[]):Token{return {plain:parts.map(p=>p.plain).join(''),html:parts.map(p=>p.html).join(''),changed:parts.some(p=>p.changed)};}
const isWord=(c:string|undefined)=>!!c&&/[\p{L}\p{N}]/u.test(c);
const nonSpace=(c:string|undefined)=>!!c&&!/\s/u.test(c);

export function inlineExchangeMarkdown(source:string):RichEntry|undefined{
 // Cap nesting; larger or ambiguous constructs can still be supplied as explicit HTML.
 const frames:Frame[]=[{marker:'',parts:[],start:0}];
 const active=()=>frames[frames.length-1];
 const add=(part:Token)=>active().parts.push(part);
 // Whole underscore runs protect ____ gap markers; entire backtick spans stay literal.
 const tokens=/\\[\\*_=~|\x60]|(\x60+)[^\r\n]*?\1(?!\x60)|\*+|_+|~+|=+|\|+/g;
 let offset=0;
 for(const match of source.matchAll(tokens)){
  const marker=match[0],start=match.index!,end=start+marker.length;
  if(start>offset)add(literal(source.slice(offset,start)));
  offset=end;
  if(marker.startsWith('\\')){const part=literal(marker.slice(1));add({...part,changed:true});continue;}
  if(!Object.hasOwn(tags,marker)){add(literal(marker));continue;}
  const before=source[start-1],after=source[end];
  const canOpen=nonSpace(after)&&(marker!=='__'||!isWord(before));
  const canClose=nonSpace(before)&&(marker!=='__'||!isWord(after));
  const frame=active();
  if(frame.marker===marker&&canClose){
   const parts=combine(frame.parts);
   frames.pop();
   const [open,close]=tags[marker];
   if(parts.plain.trim()&&(marker==='||'||!/[\r\n]/.test(parts.plain))){
    add({plain:parts.plain,html:open+parts.html+close,changed:true});
   }else add(literal(source.slice(frame.start,end)));
  }else if(canOpen&&frames.length<16&&!frames.some(f=>f.marker===marker)){
   frames.push({marker,parts:[],start});
  }else add(literal(marker));
 }
 if(offset<source.length)add(literal(source.slice(offset)));
 while(frames.length>1){
  const frame=frames.pop()!;
  // Unclosed delimiters must survive literally, including their contents.
  add(literal(source.slice(frame.start)));
  // A parent ending before EOF is impossible once this frame is unclosed.
 }
 const result=combine(frames[0].parts);
 return result.changed?{plain:result.plain,html:result.html}:undefined;
}

export function normalizeExchangeContent<T extends {content:string}>(block:T):T{
 const owner=block as T&{editorFormatting?:Record<string,RichEntry>};
 // An explicit entry is authoritative, even if stale; do not silently replace it.
 if(owner.editorFormatting?.content!==undefined||/^https?:\/\/\S+$/i.test(block.content.trim()))return block;
 const rich=inlineExchangeMarkdown(block.content);
 if(!rich)return block;
 return {...block,content:rich.plain,editorFormatting:{...owner.editorFormatting,content:rich}};
}
