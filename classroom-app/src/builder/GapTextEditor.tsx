import {compactTypedGaps} from './typedGapLayout';
import {AuthorHelp} from './AuthorHelp';
import {trimEditorTail} from './trimEditorTail';
import {formatEditorSafely,formattingInProgress,handleListLevelKey} from './safeEditorFormatting';
import {insertRichClipboard,literalPasteKey} from './richClipboard';
import {editRichTextTable,useTableResize} from './richTextTable';
import {toggleTextSpoiler} from './spoilerSelection';
import {editTextCallout} from './calloutSelection';
import {TextImageTools} from './inlineImages';
import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import type {Block,Item} from '../planning/model';
import {ui} from '../i18n';
import {FormattingToolbar} from './RichTextField';
import {editableText,formatOf,formatPatch,sanitizeHtml,storedHtml,sanitizeChoiceLabelHtml} from './textFormatting';
import {isTypedGap} from './choiceData';
import {SelectionPopup} from './SelectionPopup';
import {ChoiceLabelEditor} from './ChoiceLabelEditor';

// Unanswered placeholders are valid during authoring. Keep legacy option banks and orphan items intact.
export function supportsGapAuthoring(block:Block){return isTypedGap(block)||block.type==='gaps'&&!block.items.some(i=>i.options?.length)&&(block.content.match(/_{2,}/g)||[]).length>=block.items.length;}
export function GapTextEditor({block,onChange,hideFormatting=false}:{block:Block;onChange:(block:Block)=>void;hideFormatting?:boolean}){
 const root=useRef<HTMLDivElement>(null),range=useRef<Range|null>(null),items=useRef(new Map<string,Item>()),signature=useRef(''),literalPaste=useRef(false);
 const [formatError,setFormatError]=useState(false);
 const [selection,setSelection]=useState(false),[active,setActive]=useState<string|null>(null);
 const [,refreshGapSize]=useState(0);
 const gapSize:NonNullable<Item["gapSize"]>=active?items.current.get(active)?.gapSize||'short':'short';
 const html=formatOf(block,'content',block.content);
 const key=JSON.stringify([block.content,block.items,html]);
 useLayoutEffect(()=>{
  if(signature.current===key)return;signature.current=key;const el=root.current;if(!el)return;
  el.replaceChildren();items.current.clear();if(html)el.innerHTML=sanitizeHtml(html);else el.textContent=block.content;
  const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT),nodes:Text[]=[];let n;while(n=walker.nextNode())nodes.push(n as Text);let index=0;
  nodes.forEach(node=>{const parts=(node.textContent||'').split(/_{2,}/g);if(parts.length<2)return;const fragment=document.createDocumentFragment();parts.forEach((part,i)=>{if(i){const id=crypto.randomUUID(),item=block.items[index++];items.current.set(id,item||{prompt:'',expected:''});fragment.append(gap(id,item?.expected||'____',item));}fragment.append(document.createTextNode(part));});node.replaceWith(fragment);});
  if(isTypedGap(block)){
   const compact=compactTypedGaps(block.content,block.items);
   el.querySelectorAll<HTMLElement>('[data-gap]').forEach((chip,i)=>chip.toggleAttribute('data-word-part',compact[i]));
  }
  range.current=null;setSelection(false);setActive(null);
 },[key]);
 function gap(id:string,word:string,item?:Item){const span=document.createElement('span');span.dataset.gap=id;span.contentEditable='false';span.className='mb-authored-gap';const rich=!isTypedGap(block)&&item?formatOf(item,'bank',word):undefined;if(rich)span.innerHTML=sanitizeChoiceLabelHtml(rich);else span.textContent=word;span.setAttribute('role','button');span.tabIndex=0;span.setAttribute('aria-label',ui('Gap')+': '+word);return span;}
 useTableResize(root,()=>commit());
 function commit(keepPopup=false){const el=root.current;if(!el)return;const ordered:Item[]=[];
  const chips:HTMLElement[]=[];
  // Include raw underscores pasted or typed into the editor, in DOM order.
  // They remain editable until the teacher assigns an answer or reopens the editor.
  function collect(node:Node){if(node instanceof HTMLElement&&node.dataset.gap){const item=items.current.get(node.dataset.gap);if(item){chips[ordered.length]=node;ordered.push({...item});}return;}if(node.nodeType===Node.TEXT_NODE){for(const _ of (node.textContent||'').match(/_{2,}/g)||[])ordered.push({prompt:'',expected:''});return;}if(node instanceof HTMLElement&&(node.dataset.mecImage||node.dataset.answerField))return;node.childNodes.forEach(collect);}
  el.childNodes.forEach(collect);
  const content=editableText(el),html=storedHtml(el);
  if(isTypedGap(block)){
   const compact=compactTypedGaps(content,ordered);
   chips.forEach((chip,i)=>chip.toggleAttribute('data-word-part',compact[i]??false));
  }
  signature.current=JSON.stringify([content,ordered,html]);onChange({...block,...formatPatch(block,'content',content,html),content,items:ordered});if(!keepPopup){setSelection(false);setActive(null);}
 }
 // Chromium can delete a neighboring non-editable gap together with a line break.
 function safeDelete(event:Event,backward:boolean){const el=root.current,sel=getSelection();if(!el||!sel?.rangeCount)return;const caret=sel.getRangeAt(0);if(!caret.collapsed||!el.contains(caret.startContainer))return;
  const node=caret.startContainer,offset=caret.startOffset;
  if(node.nodeType===Node.TEXT_NODE){const text=node.textContent||'',at=backward?offset-1:offset;if(at>=0&&at<text.length&&/[\r\n]/.test(text[at])){event.preventDefault();const r=caret.cloneRange();r.setStart(node,at);r.setEnd(node,at+1);r.deleteContents();const space=document.createTextNode(' ');r.insertNode(space);r.setStartAfter(space);r.collapse(true);sel.removeAllRanges();sel.addRange(r);commit();return;}}
  let adjacent:Node|null=node,boundary=offset;while(adjacent&&adjacent!==el){if(adjacent.nodeType===3){if(backward?boundary>0:boundary<(adjacent.textContent||'').length)break;}else if(backward?boundary>0:boundary<adjacent.childNodes.length){const child=adjacent.childNodes[backward?boundary-1:boundary];if(child instanceof HTMLBRElement){event.preventDefault();const space=document.createTextNode(' ');child.replaceWith(space);const r=document.createRange();r.setStartAfter(space);r.collapse(true);sel.removeAllRanges();sel.addRange(r);commit();return;}break;}const neighbor=backward?adjacent.previousSibling:adjacent.nextSibling;if(neighbor){if(neighbor instanceof HTMLBRElement){event.preventDefault();const space=document.createTextNode(' ');neighbor.replaceWith(space);const r=document.createRange();r.setStartAfter(space);r.collapse(true);sel.removeAllRanges();sel.addRange(r);commit();return;}break;}const parent:Node|null=adjacent.parentNode;if(!parent)break;boundary=Array.prototype.indexOf.call(parent.childNodes,adjacent)+(backward?0:1);adjacent=parent;}
  // Markdown may split a numbered prompt and its full-width gap into an
  // OL/LI followed by a separate P/DIV. Join only that adjacent pair, keeping
  // the actual chip node, its ID, formatting and answer intact.
  if(isTypedGap(block)){
   const blockSelector='p,div,li';
   const line=(node instanceof HTMLElement?node:node.parentElement)?.closest<HTMLElement>(blockSelector);
   if(line&&line!==el&&el.contains(line)){
    const edge=caret.cloneRange();edge.selectNodeContents(line);
    if(backward)edge.setEnd(caret.startContainer,caret.startOffset);else edge.setStart(caret.startContainer,caret.startOffset);
    const atEdge=!edge.toString().trim()&&!edge.cloneContents().querySelector('[data-gap],[data-mec-image],[data-answer-field]');
    const gapOnly=(part:HTMLElement)=>{const chips=part.querySelectorAll<HTMLElement>('[data-gap]');if(chips.length!==1||part.querySelector('[data-mec-image],[data-answer-field],ol,ul,table,[data-callout]'))return false;const copy=part.cloneNode(true) as HTMLElement;copy.querySelector('[data-gap]')?.remove();const item=items.current.get(chips[0].dataset.gap||'');return !copy.textContent?.trim()&&!!item?.gapSize&&item.gapSize!=='short';};
    function neighbor(part:HTMLElement,previous:boolean):HTMLElement|null{
     let current:Node=part;
     const sibling=(n:Node)=>previous?n.previousSibling:n.nextSibling;
     while(current!==el){
      let next=sibling(current);
      while(next?.nodeType===Node.TEXT_NODE&&!next.textContent?.trim())next=sibling(next);
      if(next){if(!(next instanceof HTMLElement))return null;if(next.matches('ol,ul')){const child=previous?next.lastElementChild:next.firstElementChild;return child instanceof HTMLElement&&child.tagName==='LI'?child:null;}return next.matches(blockSelector)?next:null;}
      if(current.parentElement?.matches('ol,ul'))current=current.parentElement;else break;
     }
     return null;
    }
    const prompt=backward?neighbor(line,true):line,answer=backward?line:neighbor(line,false);
    if(atEdge&&prompt&&answer&&prompt!==answer&&gapOnly(answer)&&!gapOnly(prompt)&&!prompt.querySelector('[data-gap],[data-mec-image],[data-answer-field],ol,ul,table,[data-callout]')&&prompt.textContent?.trim()&&prompt.closest('td,th,[data-callout]')===answer.closest('td,th,[data-callout]')){
     event.preventDefault();
     const join=document.createTextNode(' '),parent=answer.parentElement;
     // A terminal BR in the prompt is a browser filler, not part of the gap.
     if(prompt.lastChild instanceof HTMLBRElement)prompt.lastChild.remove();
     prompt.append(join,...Array.from(answer.childNodes));answer.remove();
     if(parent?.matches('ol,ul')&&!parent.children.length)parent.remove();
     const r=document.createRange();r.setStartAfter(join);r.collapse(true);sel.removeAllRanges();sel.addRange(r);commit();return;
    }
   }
  }
  let line:HTMLElement|null=node instanceof HTMLElement?node:node.parentElement;while(line&&line!==el&&!['DIV','P','LI','H1','H2','H3'].includes(line.tagName))line=line.parentElement;
  if(line&&line!==el){const edge=caret.cloneRange();edge.selectNodeContents(line);if(backward)edge.setEnd(caret.startContainer,caret.startOffset);else edge.setStart(caret.startContainer,caret.startOffset);if(!edge.toString()&&!edge.cloneContents().querySelector('[data-gap],[data-mec-image]')){const other=backward?line.previousSibling:line.nextSibling;if(other){event.preventDefault();const destination=backward&&other instanceof HTMLElement&&['DIV','P','LI','H1','H2','H3'].includes(other.tagName)?other:line;const join=document.createTextNode(' ');if(backward&&destination===other){destination.append(join,...Array.from(line.childNodes));line.remove();}else if(backward){line.before(join,...Array.from(line.childNodes));line.remove();}else{line.append(join);if(other instanceof HTMLElement&&['DIV','P','LI','H1','H2','H3'].includes(other.tagName)){line.append(...Array.from(other.childNodes));other.remove();}else line.append(other);}const r=document.createRange();r.setStartAfter(join);r.collapse(true);sel.removeAllRanges();sel.addRange(r);commit();return;}}}
  // At a soft-wrap/atomic boundary there is no line break to remove. Keep the gap.
  const original=caret.cloneRange();sel.modify('extend',backward?'backward':'forward','character');const candidate=sel.rangeCount?sel.getRangeAt(0):null;const touches=candidate&&Array.from(el.querySelectorAll('[data-gap],[data-mec-image]')).some(g=>candidate.intersectsNode(g));sel.removeAllRanges();sel.addRange(original);if(touches)event.preventDefault();
 }
 useEffect(()=>{const el=root.current;if(!el)return;const keys=(e:KeyboardEvent)=>{if(e.key==='Backspace'||e.key==='Delete')safeDelete(e,e.key==='Backspace');};const before=(e:InputEvent)=>{if(e.inputType==='deleteContentBackward'||e.inputType==='deleteContentForward')safeDelete(e,e.inputType==='deleteContentBackward');};el.addEventListener('keydown',keys);el.addEventListener('beforeinput',before);return()=>{el.removeEventListener('keydown',keys);el.removeEventListener('beforeinput',before);};});
 function capture(){if(document.activeElement?.closest(".mb-selection-popup"))return;const sel=window.getSelection();if(!sel||!sel.rangeCount){setSelection(false);return;}const r=sel.getRangeAt(0),el=root.current;
  if(el?.contains(r.startContainer)&&el.contains(r.endContainer))range.current=r.cloneRange();
  if(!el?.contains(r.startContainer)||!el.contains(r.endContainer)||!r.toString().trim()||Array.from(el.querySelectorAll('[data-gap],[data-mec-image]')).some(g=>r.intersectsNode(g))){setSelection(false);return;}
  range.current=r.cloneRange();setActive(null);setSelection(true);
 }
 function format(command:string,value?:string){const el=root.current;if(!el)return;el.focus();const sel=getSelection();const saved=range.current?.cloneRange();if(saved&&el.contains(saved.commonAncestorContainer)){sel?.removeAllRanges();sel?.addRange(saved);}if(command==='spoiler'){if(saved&&sel&&toggleTextSpoiler(el,saved,sel))commit();return;}if(command==="table"){editRichTextTable(el,saved,sel,range,value,commit);return;}if(command==='callout'){setFormatError(false);if(editTextCallout(el,saved&&el.contains(saved.commonAncestorContainer)?saved:sel?.rangeCount?sel.getRangeAt(0).cloneRange():undefined,sel,value)){commit();capture();}return;}if(command==='answerField'){if(!sel?.rangeCount)return;const rr=sel.getRangeAt(0).cloneRange();if(!el.contains(rr.commonAncestorContainer))return;const cell=(n:Node)=>(n instanceof Element?n:n.parentElement)?.closest('td,th');if(cell(rr.startContainer)!==cell(rr.endContainer))return;const marker=document.createElement('span');const existing=(rr.startContainer instanceof Element?rr.startContainer:rr.startContainer.parentElement)?.closest<HTMLElement>('[data-answer-field]');const size=['long','multiline'].includes(value||'')?value!:'short';if(existing){existing.dataset.answerSize=size;commit();return;}marker.dataset.answerField=crypto.randomUUID();marker.dataset.answerSize=size;marker.contentEditable='false';marker.textContent='□';rr.deleteContents();rr.insertNode(marker);rr.setStartAfter(marker);rr.collapse(true);sel.removeAllRanges();sel.addRange(rr);commit();return;}setFormatError(false);if(formatEditorSafely(el,command,value)){commit();capture();}else setFormatError(true);}
 useEffect(()=>{const changed=()=>capture();document.addEventListener('selectionchange',changed);return()=>document.removeEventListener('selectionchange',changed);},[]);
 function makeGap(){const r=range.current;if(!r||!root.current?.contains(r.commonAncestorContainer))return;const raw=r.toString(),word=raw.trim();if(!word)return;
  const answer=/^_{2,}$/.test(word)?'':word;
  const id=crypto.randomUUID();items.current.set(id,{prompt:answer,expected:answer});r.deleteContents();const fragment=document.createDocumentFragment(),prefix=raw.match(/^\s*/)?.[0]||'',suffix=raw.match(/\s*$/)?.[0]||'';if(prefix)fragment.append(document.createTextNode(prefix));const chip=gap(id,answer||'____');fragment.append(chip);if(suffix)fragment.append(document.createTextNode(suffix));r.insertNode(fragment);window.getSelection()?.removeAllRanges();range.current=null;commit();if(!answer)setActive(id);else root.current?.focus();
 }
 function editAnswer(id:string,value:string,size:string,html?:string){const item=items.current.get(id);if(!item)return;const answer=value.trim();if(!answer)return;const rich=!isTypedGap(block)&&html&&value===answer?sanitizeChoiceLabelHtml(html):'';const updated:Item={...item,...(!isTypedGap(block)?formatPatch(item,'bank',answer,rich):{}),prompt:answer,expected:answer,gapSize:size==='long'||size==='multiline'?size:'short'};items.current.set(id,updated);const chip=Array.from(root.current?.querySelectorAll<HTMLElement>('[data-gap]')||[]).find(n=>n.dataset.gap===id);if(chip)chip.replaceWith(gap(id,answer,updated));commit();}
 function remove(id:string){const chip=Array.from(root.current?.querySelectorAll<HTMLElement>('[data-gap]')||[]).find(n=>n.dataset.gap===id),item=items.current.get(id);if(!chip||!item)return;chip.replaceWith(document.createTextNode(item.expected||''));commit();}
 return <div className="mb-gap-author"><div className="mb-gap-surface">
 {!hideFormatting?<FormattingToolbar onFormat={format} answerFields><TextImageTools root={root} rangeRef={range} onChange={commit}/><AuthorHelp text={ui('Select a word or phrase and click Make gap. Click a gap to restore the word.')}/></FormattingToolbar>:<div className="mb-text-image-only"><TextImageTools root={root} rangeRef={range} onChange={commit}/><AuthorHelp text={ui('Select a word or phrase and click Make gap. Click a gap to restore the word.')}/></div>}
 {(selection&&range.current||active)&&<SelectionPopup onDismiss={()=>{setSelection(false);setActive(null);}} anchor={selection?range.current!:Array.from(root.current?.querySelectorAll<HTMLElement>('[data-gap]')||[]).find(n=>n.dataset.gap===active)!}><div role="toolbar" aria-label={ui('Text selection actions')}>{selection?<button type="button" className="mb-make-gap" onClick={makeGap}>▧ {ui('Make gap')}</button>:<><form key={active} style={{display:'flex',alignItems:'center',gap:6}} onSubmit={e=>{e.preventDefault();if(active)editAnswer(active,String(new FormData(e.currentTarget).get('answer')||''),items.current.get(active)?.gapSize||gapSize,String(new FormData(e.currentTarget).get('bankHtml')||''));}}>{isTypedGap(block)&&<div role="group" aria-label="Answer size" style={{display:'flex',gap:4}}><input type="hidden" name="size" value={gapSize}/>{(['short','long','multiline'] as const).map(size=>{const label=document.documentElement.lang==='ru'?({short:'Короткое поле',long:'Длинное поле',multiline:'Многострочное поле'}[size]):({short:'Short',long:'Long',multiline:'Multiline'}[size]);return <button key={size} type="button" title={label} aria-label={label} className="mb-gap-size-option" aria-pressed={gapSize===size} onClick={()=>{if(active){const item=items.current.get(active);if(item){items.current.set(active,{...item,gapSize:size});refreshGapSize(v=>v+1);commit(true);}}}} style={{width:32,height:32,padding:4,display:'grid',placeItems:'center',border:gapSize===size?'2px solid #B59ADD':'1px solid currentColor',background:gapSize===size?'rgba(146,98,206,.16)':undefined,borderRadius:8}}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">{size==='multiline'?<><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M6 8h12M6 12h12M6 16h8"/></>:<rect x={size==='short'?7:2} y="8" width={size==='short'?10:20} height="8" rx="2"/>}</svg></button>;})}</div>}{isTypedGap(block)?<input autoFocus name="answer" aria-label={ui('Correct answer')} placeholder={ui('Correct answer')} defaultValue={active?items.current.get(active)?.expected||'':''} required style={{width:150,minWidth:0,padding:'6px 8px',border:'1px solid #b9aecb',borderRadius:8}} onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();setActive(null);}}}/>:<GapBankAnswer key={active} item={active?items.current.get(active):undefined}/>}<button type="submit">✓ {ui('Save')}</button></form><button type="button" onClick={()=>active&&remove(active)}>{ui('Remove gap')}</button></>}</div></SelectionPopup>}
 <div ref={root} className="mb-gap-editable" contentEditable suppressContentEditableWarning role="textbox" aria-multiline="true" aria-label={ui('Exercise text')} onInput={()=>{if(formattingInProgress(root.current))return;setFormatError(false);commit();}} onKeyDown={e=>{literalPaste.current=literalPasteKey(e);if(root.current)handleListLevelKey(root.current,e,()=>{setFormatError(false);commit();capture();});}} onMouseUp={capture} onTouchEnd={capture} onKeyUp={e=>{literalPaste.current=false;if(e.key==='Enter'&&(e.target as HTMLElement).dataset.gap){setActive((e.target as HTMLElement).dataset.gap!);return;}capture();}} onClick={e=>{const chip=(e.target as HTMLElement).closest<HTMLElement>('[data-gap]');if(chip){const r=document.createRange();r.selectNode(chip);range.current=r;setActive(chip.dataset.gap!);setSelection(false);}}} onBlur={e=>{literalPaste.current=false;const target=e.relatedTarget as Element|null;if(target?.closest('.mb-selection-popup,.mb-format-toolbar'))return;if(trimEditorTail(root.current))commit();}} onPaste={e=>{e.preventDefault();const mode=hideFormatting||literalPaste.current?'literal':'interactive';literalPaste.current=false;if(insertRichClipboard(root.current,e.clipboardData,mode)){trimEditorTail(root.current);commit();}}}/>
 {formatError&&<p role="alert" className="mb-help">{document.documentElement.lang==='ru'?'Не удалось безопасно применить форматирование. Текст и ответы не изменены.':'Could not safely apply formatting. Your text and answers are unchanged.'}</p>}
 </div></div>;
}

function GapBankAnswer({item}:{item?:Item}){
 const initial=item?.expected??item?.prompt??'';
 const [value,setValue]=useState(initial),[html,setHtml]=useState<string|undefined>(()=>item?formatOf(item,'bank',initial):undefined);
 const label=ui('Correct answer');
 return <><input type="hidden" name="answer" value={value}/><input type="hidden" name="bankHtml" value={html||''}/><ChoiceLabelEditor plainOnly label={label} value={value} html={html} onChange={(v,h)=>{setValue(v);setHtml(h);}} plainInput={<input autoFocus aria-label={label} placeholder={label} value={value} onChange={e=>{setValue(e.target.value);setHtml(undefined);}} style={{width:150,minWidth:0}}/>}/></>;
}
