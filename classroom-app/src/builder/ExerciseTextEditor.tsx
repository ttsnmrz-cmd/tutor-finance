import {useState,type ComponentProps} from 'react';
import {blockExchangeMarkdown} from '../exchange/inlineMarkdown';
import {t,useLanguage} from '../i18n';
import {RichTextField} from './RichTextField';
import {FormattedText,sanitizeHtml} from './textFormatting';

type EditorProps=ComponentProps<typeof RichTextField>;
const protectedNodes='table,[data-answer-field],[data-mec-image],[data-choice],[data-gap],[contenteditable="false"]';
const boundary='P,DIV,H1,H2,H3,PRE,BLOCKQUOTE,UL,OL,LI,HR'.split(',');
const escapeInline=(text:string)=>text.replace(/[\\*_=~|`\[\]]/g,'\\$&');

/** Export ordinary text formatting to the same Markdown subset as paste and Exchange. */
function sourceFor(value:string,html?:string){
 if(!html)return {source:value,protected:false,simplified:false};
 const content=document.createElement('template');content.innerHTML=sanitizeHtml(html);
 if(content.content.querySelector(protectedNodes))return {source:'',protected:true,simplified:false};
 let simplified=false;
 const mark=(body:string,delimiter:string)=>{
  const m=/^(\s*)(\S(?:[\s\S]*\S)?)(\s*)$/.exec(body);
  return m?m[1]+delimiter+m[2]+delimiter+m[3]:body;
 };
 function children(node:Node):string{
  const parts:string[]=[];let line='';
  for(const child of node.childNodes){
   if(child instanceof HTMLElement&&boundary.includes(child.tagName)){
    if(line){parts.push(line);line='';}parts.push(emit(child));
   }else line+=emit(child);
  }
  if(line)parts.push(line);
  return parts.join('\n');
 }
 function emit(node:Node):string{
  if(node.nodeType===Node.TEXT_NODE)return escapeInline(node.textContent||'');
  if(!(node instanceof HTMLElement))return '';
  const tag=node.tagName;
  if(tag==='BR')return '\n';
  if(tag==='HR')return '---';
  if(tag==='PRE'){
   const raw=node.textContent||'';
   const longest=Math.max(2,...Array.from(raw.matchAll(/`+/g),m=>m[0].length));
   const fence='`'.repeat(longest+1);return fence+'\n'+raw+'\n'+fence;
  }
  if(tag==='UL'||tag==='OL'){
   if(node.attributes.length)simplified=true;
   return Array.from(node.children).filter(el=>el.tagName==='LI').map((el,i)=>{
    if(el.attributes.length)simplified=true;
    const prefix=tag==='UL'?'- ':String(i+1)+'. ';
    return prefix+children(el).replaceAll('\n','\n  ');
   }).join('\n');
  }
  const body=children(node);
  if(node.dataset.spoiler==='true')return mark(body,'||');
  if(node.attributes.length){
   if(tag==='SPAN'&&node.attributes.length===1&&node.style.length===1&&node.style.backgroundColor==='rgb(243, 223, 171)')return body.split('\n').map(line=>mark(line,'==')).join('\n');
   if(tag==='A'&&node.attributes.length===1&&/^https?:\/\/[^\s()]+$/.test(node.getAttribute('href')||'')&&!/[\[\]\n]/.test(body))return '['+body+']('+node.getAttribute('href')+')';
   simplified=true;
  }
  const delimiters:Record<string,string>={B:'**',STRONG:'**',I:'*',EM:'*',U:'__',S:'~~',STRIKE:'~~'};
  if(delimiters[tag])return body.split('\n').map(line=>mark(line,delimiters[tag])).join('\n');
  if(tag==='CODE'&&!/[`\n]/.test(node.textContent||''))return mark(node.textContent||'','`');
  if(/^H[1-3]$/.test(tag))return '#'.repeat(Number(tag[1]))+' '+body;
  if(tag==='BLOCKQUOTE')return body.split('\n').map(line=>'> '+line).join('\n');
  if(!['SPAN','FONT','DIV','P','LI'].includes(tag))simplified=true;
  return (tag==='DIV'||tag==='P')&&body==='\n'?'':body;
 }
 return {source:children(content.content),protected:false,simplified};
}
function parseSource(source:string){
 const normalized=source.replace(/\r\n?/g,'\n');
 const rich=blockExchangeMarkdown(normalized);
 if(rich)return {...rich,html:sanitizeHtml(rich.html)};
 const fragment=document.createElement('div');fragment.textContent=normalized;
 return {plain:normalized,html:fragment.innerHTML.replaceAll('\n','<br>')};
}

export function ExerciseTextEditor(props:EditorProps){
 useLanguage();
 const {value,html,onChange,label}=props;
 const [draft,setDraft]=useState<{text:string;original:string;value:string;html?:string;simplified:boolean}>();
 const [warning,setWarning]=useState(false),[preview,setPreview]=useState(false);
 const changed=!!draft&&(draft.value!==value||draft.html!==html);
 function open(){
  if(draft)return;
  const entry=sourceFor(value,html);
  if(entry.protected){setWarning(true);return;}
  setWarning(false);setPreview(false);
  setDraft({text:entry.source,original:entry.source,value,html,simplified:entry.simplified});
 }
 function close(){setDraft(undefined);setPreview(false);setWarning(false);}
 function apply(){
  if(!draft||changed)return;
  if(draft.text!==draft.original){
   const next=parseSource(draft.text);onChange(next.plain,next.html);
  }
  close();
 }
 const parsed=draft&&preview?parseSource(draft.text):undefined;
 return <div className="mb-exercise-text-modes">
  <div className="mb-tf-buttons" role="group" aria-label={label}>
   <button type="button" aria-pressed={!draft} onClick={close}>{t('vocabulary.manual')}</button>
   <button type="button" aria-pressed={!!draft} onClick={open}>{t('format.markdownMode')}</button>
  </div>
  {!draft?<>{warning&&<p role="status" className="mb-help">{t('format.markdownProtected')}</p>}<RichTextField {...props}/></>:<section className="mb-inline-bulk">
   <p>{t('format.markdownHint')}</p>
   {draft.simplified&&<p role="status" className="mb-help">{t('format.markdownSimplified')}</p>}
   {changed&&<p role="alert">{t('format.markdownChanged')}</p>}
   <textarea rows={9} autoFocus aria-label={t('format.markdownMode')} value={draft.text} onChange={event=>{setDraft({...draft,text:event.target.value});setPreview(false);}}/>
   <div className="mb-dialog-actions">
    <button type="button" aria-expanded={preview} onClick={()=>setPreview(v=>!v)}>{t('builder.preview')}</button>
    <button type="button" onClick={close}>{t('common.cancel')}</button>
    <button type="button" className="primary" disabled={changed||draft.text===draft.original} onClick={apply}>{t('common.apply')}</button>
   </div>
   {parsed&&<section aria-label={t('builder.preview')} className="mb-inline-bulk-preview"><FormattedText text={parsed.plain} html={parsed.html}/></section>}
  </section>}
 </div>;
}
