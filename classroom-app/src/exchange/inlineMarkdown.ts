// Shared Markdown subset for Exchange and ordinary rich-text clipboard input.
// Never interpret raw HTML or answer keys; interactive editors retain context-specific parsing.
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

export function inlineExchangeMarkdown(source:string,mode:'full'|'emphasis'='full'):RichEntry|undefined{
 // Cap nesting; larger or ambiguous constructs can still be supplied as explicit HTML.
 const frames:Frame[]=[{marker:'',parts:[],start:0}];
 const active=()=>frames[frames.length-1];
 const add=(part:Token)=>active().parts.push(part);
 // Whole underscore runs protect ____ gap markers; backtick spans are parsed atomically.
 const tokens=mode==='emphasis'?/\\\*|\*+/g:/\\[\\*_=~|\x60\[\]]|(\x60+)[^\r\n]*?\1(?!\x60)|\[[^\[\]\r\n]+\]\([^\s()\r\n]+\)|\*+|_+|~+|=+|\|+/g;
 let offset=0;
 for(const match of source.matchAll(tokens)){
  const marker=match[0],start=match.index!,end=start+marker.length;
  if(start>offset)add(literal(source.slice(offset,start)));
  offset=end;
  if(marker.startsWith('\\')){const part=literal(marker.slice(1));add({...part,changed:true});continue;}
  if(match[1]){
   const ticks=match[1].length,value=marker.slice(ticks,-ticks);
   // Reserved interactive placeholders remain literal rather than being hidden in code.
   if(value.trim()&&!/_{2,}|⟦choice:/.test(value)){add({plain:value,html:'<code>'+escapeHtml(value)+'</code>',changed:true});continue;}
   add(literal(marker));continue;
  }
  if(marker.startsWith('[')){
   const link=/^\[([^\[\]\r\n]+)\]\(([^\s()]+)\)$/.exec(marker);
   if(link){
    const [,label,href]=link;
    // Links may not consume gap markers, choice tokens or interactive spoilers.
    let safe=false;
    try{const url=new URL(href);safe=['https:','http:'].includes(url.protocol)&&!url.username&&!url.password;}catch{}
    if(safe&&source[start-1]!=='!'&&!frames.some(f=>f.marker==='||')&&!/_{2,}|⟦choice:|\|\|/.test(label+' '+href)&&!/[<>"\x60]/.test(href)){
     const rich=inlineExchangeMarkdown(label);
     add({plain:rich?.plain??label,html:'<a href="'+escapeHtml(href)+'">'+(rich?.html??escapeHtml(label))+'</a>',changed:true});continue;
    }
    add(literal(marker));continue;
   }
  }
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


// Structural syntax is deliberately limited to the editor's existing HTML dialect.
type LineItem={indent:number;start?:number;text:string};
const listItem=(line:string):LineItem|undefined=>{
 const m=/^([ \t]*)([-+*]|\d{1,6}\.)[ \t]+(.+)$/.exec(line);
 return m?{indent:m[1].replace(/\t/g,'    ').length,start:m[2].endsWith('.')?Number(m[2].slice(0,-1)):undefined,text:m[3]}:undefined;
};
const inline=(text:string):RichEntry=>inlineExchangeMarkdown(text)??{plain:text,html:escapeHtml(text)};

// Split explicit pipe rows without splitting paired spoilers, code spans or escaped pipes.
// Unsupported/ambiguous tables remain literal rather than dropping cells.
function pipeCells(line:string):string[]|undefined{
 const value=line.trim();
 if(!value.startsWith('|')||!value.endsWith('|')||value.endsWith('\\|'))return;
 const cells:string[]=[];let cell='',spoiler=false;
 for(let i=1;i<value.length-1;i++){
  const c=value[i];
  if(c==='\\'&&i+1<value.length-1){cell+=c+value[++i];continue;}
  if(c==='\x60'){
   let n=1;while(value[i+n]==='\x60')n++;
   const ticks='\x60'.repeat(n),end=value.indexOf(ticks,i+n);
   if(end>=0&&end+n<value.length){cell+=value.slice(i,end+n);i=end+n-1;continue;}
  }
  if(c==='|'&&value[i+1]==='|'&&i+1<value.length-1){spoiler=!spoiler;cell+='||';i++;continue;}
  if(c==='|'&&!spoiler){cells.push(cell.trim());cell='';}
  else cell+=c;
 }
 if(spoiler)return;
 cells.push(cell.trim());
 return cells.length>=2&&cells.length<=50?cells:undefined;
}

export function blockExchangeMarkdown(source:string,joinStandaloneGaps=false):RichEntry|undefined{
 const lines=source.replace(/\r\n?/g,'\n').split('\n');
 // Rectangular standalone TSV (e.g. pasted spreadsheet cells). Avoid treating
 // indented prose or a mixed-content exercise as a table.
 const tsvLines=source.replace(/\r\n?/g,'\n').replace(/^\n+|\n+$/g,'').split('\n');
 if(tsvLines.length>=2&&tsvLines.length<=500&&tsvLines.every(line=>line.includes('\t')&&!/^\s*(?:\x60{3,}|~{3,})/.test(line))){
  const rows=tsvLines.map(line=>line.split('\t'));
  const width=rows[0].length;
  if(width>=2&&width<=50&&rows.every(row=>row.length===width)&&rows[0].every(cell=>cell.trim())){
   const parsed=rows.map(row=>row.map(cell=>inline(cell.trim())));
   return {plain:parsed.map(row=>row.map(cell=>cell.plain).join('\n')).join('\n'),html:'<table data-table-width="85" data-table-borders="visible"><tbody>'+parsed.map(row=>'<tr>'+row.map(cell=>'<td>'+cell.html+'</td>').join('')+'</tr>').join('')+'</tbody></table>'};
  }
 }

 // The first-stage inline parser handles multiline spoilers. Do not split their contents
 // into headings or lists. Only closed, non-interactive code fences become code blocks.
 const protectedLines=new Set<number>(),fencedLines=new Set<number>(),closedFences=new Map<number,number>();let fence='',fenceStart=-1,spoiler=false;
 for(let i=0;i<lines.length;i++){
  const line=lines[i],mark=/^\s*(\x60{3,}|~{3,})/.exec(line)?.[1];
  if(fence){protectedLines.add(i);fencedLines.add(i);if(mark&&mark[0]===fence[0]&&mark.length>=fence.length&&line.trim()===mark){closedFences.set(fenceStart,i);fence='';}continue;}
  if(mark&&!spoiler){fence=mark;fenceStart=i;protectedLines.add(i);fencedLines.add(i);continue;}
  const wasOpen=spoiler;
  // Only balanced-looking spoiler delimiters, not pipes in a table separator.
  const markers=line.matchAll(/\\.|(\x60+)[^\r\n]*?\1(?!\x60)|\|\|/g);
  for(const match of markers){if(match[0]==='||')spoiler=!spoiler;}
  if(wasOpen||spoiler)protectedLines.add(i);
 }
 const out:RichEntry[]=[];let pending:string[]=[],structural=false,inlineChanged=false;
 const flush=()=>{if(pending.length){const value=pending.join('\n'),rich=inlineExchangeMarkdown(value);out.push(rich??{plain:value,html:escapeHtml(value)});inlineChanged||=!!rich;pending=[];}};
 function readList(start:number,first:LineItem,depth:number):{entry:RichEntry;next:number}{
  const {indent}=first,ordered=first.start!==undefined;
  let i=start;const children:RichEntry[]=[];
  while(i<lines.length&&!protectedLines.has(i)){
   const item=listItem(lines[i]);
   if(!item||item.indent!==indent||(item.start!==undefined)!==ordered)break;
   const task=!ordered?/^\[([ xX])\][ \t]+(.+)$/.exec(item.text):null;
   const content=inline(task?(task[1]===' '?'☐ ':'☑ ')+task[2]:item.text);let plain=content.plain,html=content.html;i++;
   // A standalone answer marker immediately following a numbered prompt is
   // part of that list item for full-width typed answers, not a new block.
   if(joinStandaloneGaps&&ordered&&!/_{2,}/.test(item.text)&&!protectedLines.has(i)&&/^\s*_{2,}\s*$/.test(lines[i]??'')){
    const marker=lines[i].trim();plain+=' '+marker;html+=' '+marker;i++;
   }
   // The reply belongs under A. End this list so the next dialogue keeps its own number.
   const reply=lines[i]?.trimStart();
   const dialogue=/^A:\s/.test(item.text)&&reply&&/^B:\s/.test(reply);
   // Leave multi-option sequences A. / B. / C. alone.
   const comparison=/^A\.\s/.test(item.text)&&reply&&/^B\.\s/.test(reply)&&!/^\s*C\.\s/.test(lines[i+1]??'');
   if(ordered&&reply&&(dialogue||comparison)&&!protectedLines.has(i)){
    const answer=inline(reply);
    children.push({plain:plain+'\n'+answer.plain,html:'<li>'+html+'<br>'+answer.html+'</li>'});
    i++;break;
   }
   const nested=listItem(lines[i]??'');
   if(depth<8&&nested&&nested.indent>indent&&!protectedLines.has(i)){
    const child=readList(i,nested,depth+1);
    plain+='\n'+child.entry.plain;html+=child.entry.html;i=child.next;
   }
   children.push({plain,html:'<li>'+html+'</li>'});
  }
  const tag=ordered?'ol':'ul';
  const attr=first.start!==undefined&&first.start!==1?` start="${first.start}"`:'';
  return {entry:{plain:children.map(c=>c.plain).join('\n'),html:'<'+tag+attr+'>'+children.map(c=>c.html).join('')+'</'+tag+'>'},next:i};
 }
 for(let i=0;i<lines.length;){
  const line=lines[i];
  if(fencedLines.has(i)){
   flush();const end=closedFences.get(i);
   if(end!==undefined){
    const value=lines.slice(i+1,end).join('\n');
    if(!/_{2,}|⟦choice:/.test(value)){
     out.push({plain:value,html:'<pre><code>'+escapeHtml(value).replaceAll('<br>','\n')+'</code></pre>'});
     structural=true;i=end+1;continue;
    }
    const literal=lines.slice(i,end+1).join('\n');out.push({plain:literal,html:escapeHtml(literal)});i=end+1;continue;
   }
   let j=i+1;while(fencedLines.has(j)&&!closedFences.has(j))j++;
   const value=lines.slice(i,j).join('\n');out.push({plain:value,html:escapeHtml(value)});i=j;continue;
  }
  if(protectedLines.has(i)){pending.push(line);i++;continue;}
  if(/^ {0,3}(?:-{3,}|\*{3,})[ \t]*$/.test(line)){
   flush();out.push({plain:'---',html:'<hr>'});structural=true;i++;continue;
  }
  if(/^ {0,3}>[ \t]+/.test(line)){
   flush();const quoted:RichEntry[]=[];let j=i;
   while(j<lines.length&&!protectedLines.has(j)&&/^ {0,3}>[ \t]+/.test(lines[j])){
    quoted.push(inline(lines[j].replace(/^ {0,3}>[ \t]+/,'')));j++;
   }
   out.push({plain:quoted.map(q=>q.plain).join('\n'),html:'<blockquote>'+quoted.map(q=>q.html).join('<br>')+'</blockquote>'});structural=true;i=j;continue;
  }
  const head=/^ {0,3}(#{1,3})[ \t]+(\S.*)$/.exec(line);
  if(head){flush();const value=inline(head[2]);const tag='h'+head[1].length;out.push({plain:value.plain,html:'<'+tag+'>'+value.html+'</'+tag+'>'});structural=true;i++;continue;}
  const header=pipeCells(line),separator=pipeCells(lines[i+1]??'');
  if(header&&separator&&separator.length===header.length&&separator.every(c=>/^:?-{3,}:?$/.test(c))&&!protectedLines.has(i+1)){
   const rows=[header];let j=i+2,valid=true;
   while(j<lines.length&&lines[j].trim().startsWith('|')){
    const cells=pipeCells(lines[j]);if(protectedLines.has(j)||!cells||cells.length!==header.length){valid=false;break;}rows.push(cells);j++;
   }
   if(valid){
    flush();const parsed=rows.map(row=>row.map(inline));
    const alignment=separator.map(c=>c.startsWith(':')&&c.endsWith(':')?'center':c.endsWith(':')?'right':c.startsWith(':')?'left':'');
    const row=(cells:RichEntry[],tag:string)=>'<tr>'+cells.map((cell,n)=>'<'+tag+(alignment[n]?' style="text-align:'+alignment[n]+'"':'')+'>'+cell.html+'</'+tag+'>').join('')+'</tr>';
    out.push({plain:parsed.map(cells=>cells.map(c=>c.plain).join('\n')).join('\n'),html:'<table data-table-width="85" data-table-borders="visible"><thead>'+row(parsed[0],'th')+'</thead><tbody>'+parsed.slice(1).map(cells=>row(cells,'td')).join('')+'</tbody></table>'});
    structural=true;i=j;continue;
   }
  }
  const item=listItem(line);
  if(item&&item.indent<=3){
   flush();const list=readList(i,item,0);out.push(list.entry);structural=true;i=list.next;continue;
  }
  pending.push(line);i++;
 }
 flush();
 if(!structural&&!fencedLines.size)return inlineExchangeMarkdown(source);
 if(!structural&&!inlineChanged)return undefined;
 return {plain:out.map(p=>p.plain).join('\n'),html:out.map(p=>p.html).join('<br>')};
}

export function normalizeExchangeContent<T extends {content:string;instructions?:string;teacherNote?:string}>(block:T):T{
 const owner=block as T&{editorFormatting?:Record<string,RichEntry>};
 let result=owner;
 // Answer keys remain literal. Teacher note HTML is protected by the server projection.
 for(const field of ['content','instructions','teacherNote'] as const){
  const value=result[field];
  if(typeof value!=='string'||result.editorFormatting?.[field]!==undefined||/^https?:\/\/\S+$/i.test(value.trim()))continue;
  const typed=result as typeof result&{type?:string;choiceMode?:string;items?:{gapSize?:string}[]};
  const fullWidth=field==='content'&&typed.type==='gaps'&&typed.choiceMode==='typed'&&!!typed.items?.length&&typed.items.every(item=>item.gapSize==='long'||item.gapSize==='multiline');
  const rich=blockExchangeMarkdown(value,fullWidth);
  if(!rich)continue;
  result={...result,[field]:rich.plain,editorFormatting:{...result.editorFormatting,[field]:rich}};
 }
 return result;
}
