import {InlineTitle} from './InlineTitle';
import {PuzzleEditor} from './PuzzleEditor';
import {isLessonPuzzle,withPuzzleCards} from './lessonPuzzle';
import {PlannedGameEditor} from './PlannedGameExercise';
import {isGame} from './plannedGame';
import {localizedExerciseType} from './exerciseTypeMessages';
import {MissingMedia} from '../exchange/ExchangeDialogs';
import type {ReactNode} from 'react';
import {AuthorHelp} from './AuthorHelp';
import {ExerciseTypeSelect} from './ExerciseTypeSelect';
import {VocabularyListEditor} from './VocabularyListExercise';
import {MediaEditor,legacyYoutubeId} from './MediaExercise';
import {ImageLabelingEditor} from './ImageLabelingExercise';
import {GalleryEditor} from './GalleryExercise';
import {LettersEditor} from './LettersExercise';
import {SentenceEditor} from './SentenceExercise';
import {ColumnsEditor} from './ColumnsExercise';
import {InlineChoiceEditor} from './InlineChoiceExercise';
import {TrueFalseEditor} from './TrueFalseExercise';
import {MultipleChoiceEditor} from './MultipleChoiceExercise';
import {isImageGap,isVocabularyList,builderType,editorExerciseType,isMultipleChoice,isInlineChoice,isColumns,isSentence,isTypedGap,isLetters,isGallery,isImageLabeling,type BuilderExerciseType} from './choiceData';
import {useEffect,useId,useState} from 'react';
import {matchingToGapText,hasUnconvertedPairs,switchBlockType,recoveredVersions,restoreRecovered,removeRecovered} from './typeConversion';
import {MatchingEditor} from './MatchingExercise';
import type {Block,Item} from '../planning/model';
import {blockTypes} from '../planning/model';
import {RichTextField,FormattingToolbar} from './RichTextField';
import {ExerciseTextEditor} from './ExerciseTextEditor';
import {ChoiceLabelEditor} from './ChoiceLabelEditor';
import {formatOf,formatPatch,type FormatEntry} from './textFormatting';
import {bulkLabel,reconcileBulkLabels} from './structuredBulkMarkdown';
import {t} from '../i18n';
import {exerciseLabel} from './commands';
import {GapTextEditor,supportsGapAuthoring} from './GapTextEditor';
import {TypedGapBulkEditor} from './TypedGapBulkEditor';

function exerciseTypeLabel(type:BuilderExerciseType,block:Block):string{return type==='free_board'?'Free Board':type==='word_puzzle'?'Word Puzzle':type==='spot'?'Spot the difference':type==='game'?'Bingo':type==='vocabulary_list'?'Vocabulary List':type==='image_gap'?'Image Gap Fill':type==='image_labeling'?'Image Labeling':type==='gallery'?'Image / Gallery':type==='typed_gap'?'Type in gaps':type==='letters'?'Build a Word':type==='sentence'?'Build a Sentence':(type==='free_columns'||type==='columns')?'Sort into Columns':type==='inline_choice'?'Inline Choice':type==='multiple_choice'?'Multiple Choice':type==='questions'?'Speaking / Discussion':type==='gaps'?'Drag into gaps':exerciseLabel({...block,type,choiceMode:undefined} as Block);}

export function ExerciseEditor({block,onTitleCancel,onChange,onSave,saveStatus,assetScope='',canJoinPrevious=false,headingStart,headingEnd}:{onTitleCancel?:()=>void;headingStart?:ReactNode;headingEnd?:ReactNode;canJoinPrevious?:boolean;assetScope?:string;block:Block;onChange:(block:Block)=>void;onSave:()=>void;saveStatus:string}){
 useEffect(()=>{if(hasUnconvertedPairs(block))onChange(matchingToGapText(block));},[block.id,block.type,block.content,block.items]);
 const [orderingBulk,setOrderingBulk]=useState(false),[orderingDraft,setOrderingDraft]=useState('');
 const [orderDrag,setOrderDrag]=useState<number|null>(null),[orderTarget,setOrderTarget]=useState<number|null>(null);
 const [noteOpen,setNoteOpen]=useState(false); const visualGaps=supportsGapAuthoring(block);
 const recovered=recoveredVersions(block).map((entry,index)=>({entry,index})).filter(({entry})=>{const b=entry.block as Block&{vocabularyWords?:{word:string;ipa:string;translation:string}[];columns?:{title:string}[]};return !!(b.content.trim()||b.items.some(i=>i.prompt.trim()||i.expected&&!/^(?:[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}|True|False)$/i.test(i.expected)&&i.expected.trim())||b.vocabularyWords?.some(w=>w.word.trim()||w.translation.trim()||w.ipa.trim())||b.columns?.some(c=>c.title.trim())||/data-mec-image|<img/.test(formatOf(b,'content',b.content)||''));}).slice(-1);
 const patch=(p:Partial<Block>)=>onChange({...block,...p});
 const item=(index:number,p:Partial<Item>)=>patch({items:block.items.map((old,i)=>i===index?{...old,...p}:old)});
 const legacyMedia=block.type==='video'?legacyYoutubeId(block):null;
 const hasOptionalText=(isLessonPuzzle(block)||isGame(block)||isVocabularyList(block)||isImageGap(block)||isImageLabeling(block)||isGallery(block)||isLetters(block)||isSentence(block)||isColumns(block)||block.type==='true_false'||isMultipleChoice(block)||block.type==='matching')&&!isInlineChoice(block)||block.type==='ranking'||block.type==='video';
 const separatePassage=!hasOptionalText&&(isInlineChoice(block)||block.type==='gaps');
 // A normal legacy instruction can become the first paragraph of the existing
 // passage. Keep exceptional literal gap markers and live fields separate so
 // opening an old exercise never changes its answer slots or answer namespace.
 const instructionHtml=formatOf(block,'instructions',block.instructions||'');
 const unsafeInstruction=separatePassage&&(/_{2,}|⟦choice:|\|\|/.test(block.instructions||'')||/_{2,}|⟦choice:|data-answer-field|data-spoiler/i.test(instructionHtml||''));
 const keepLegacyInstruction=unsafeInstruction&&!!(block.instructions?.trim()||instructionHtml);
 const optionalTextBlock=keepLegacyInstruction?block:mergedExerciseText(block,!!legacyMedia);
 const passageBlock=separatePassage&&!keepLegacyInstruction&&optionalTextBlock!==block?withoutLegacyInstructions(optionalTextBlock):block;
 const changePassage=(next:Block)=>onChange(passageBlock===block?next:withoutLegacyInstructions(next));
 const changeOptionalText=(value:string,html:string)=>{
  const formatting=formatPatch(block,'content',value,html).editorFormatting;
  delete formatting.instructions;
  const merged={...block,editorFormatting:formatting,instructions:'',content:value};
  if(block.type==='video'){const b=block as Block&{mediaLinks?:{id:string;videoId:string;caption:string}[];legacyMediaCaption?:string;mediaContentIsText?:boolean};onChange({...b,...merged,mediaContentIsText:true,...(legacyMedia?{mediaLinks:[{id:crypto.randomUUID(),videoId:legacyMedia,caption:b.legacyMediaCaption||''},...(b.mediaLinks||[])]}:{})} as Block);}else onChange(merged);
 };
 const joinUnavailable=document.documentElement.lang.startsWith('ru')?'Нет предыдущего видимого упражнения в уроке или в этой секции домашнего задания.':'No previous visible exercise in the lesson or in this homework section.';
 const joinHelpId=useId();
 const joinPrevious=<label className="mb-join-previous" title={!canJoinPrevious?joinUnavailable:undefined} data-unavailable={!canJoinPrevious||undefined}><input type="checkbox" aria-label={t('exercise.showTogether')} aria-describedby={!canJoinPrevious?joinHelpId:undefined} disabled={!canJoinPrevious} checked={canJoinPrevious&&!!(block as Block&{joinPrevious?:boolean}).joinPrevious} onChange={e=>{if(canJoinPrevious)onChange({...block,joinPrevious:e.target.checked} as Block);}}/><span>{t('exercise.showTogether')}</span>{!canJoinPrevious&&<span id={joinHelpId} className="mb-author-help-description">{joinUnavailable}</span>}</label>;
 return <section className={'mb-editor'+(isColumns(block)||block.type==='ranking'&&!isSentence(block)&&!isLetters(block)?' mb-editor-has-free-mode':'')} aria-label={t('exercise.editor')}>
  <div className={"mb-editor-heading"+(headingStart||headingEnd?" mb-material-control-heading":"")}>{headingStart}<h2><InlineTitle onCancel={onTitleCancel} label={t('exercise.title')} placeholder={t('methodology.optionalTitle')} value={block.title} onChange={title=>patch({title})}/></h2><ExerciseTypeSelect value={editorExerciseType(block)} onChange={type=>{if(type===editorExerciseType(block))return;if((isGame(block)||isLessonPuzzle(block)||isImageLabeling(block)||block.content.trim()||block.items.length)&&!confirm(t('exercise.changeTypeConfirm')))return;onChange(switchBlockType(block,type));}} options={([...blockTypes.filter(t=>t!=='writing'&&(t!=='questions'||block.type==='questions'&&!isMultipleChoice(block))),'multiple_choice','inline_choice','columns','sentence','typed_gap','letters','free_board','gallery','image_gap','image_labeling','vocabulary_list','game','word_puzzle','spot',...(builderType(block)==='writing'?['writing']:[])] as BuilderExerciseType[]).filter((type,index,all)=>all.indexOf(type)===index).sort((a,b)=>exerciseTypeLabel(a,block).localeCompare(exerciseTypeLabel(b,block),'en')).map(type=>({type,label:type==='video'?'Media / YouTube':type==='text'?'Text / Reading':type==='gaps'&&block.type==='gaps'?exerciseLabel({...block,type,choiceMode:undefined} as Block):exerciseTypeLabel(type,block)}))}/>{headingEnd}</div>


  <div className="mb-exercise-meta-row"><div className="mb-teacher-note-editor">
   {!noteOpen&&!block.teacherNote?.trim()?<button type="button" className="mb-teacher-note-add" onClick={()=>setNoteOpen(true)}>＋ {t('exercise.addTeacherNote')}</button>:
    <div className={'mb-teacher-note-card mb-foldable-note'+(noteOpen?' is-open':'')}><div className="mb-teacher-note-heading"><button type="button" className="mb-teacher-note-toggle" aria-expanded={noteOpen} onClick={()=>setNoteOpen(v=>!v)}><span aria-hidden="true">{noteOpen?'▾':'▸'}</span><strong>{t('exercise.teacherNote')}</strong>{!!block.teacherNote?.trim()&&!noteOpen&&<span className="mb-teacher-note-summary">{block.teacherNote.trim().replace(/\s+/g,' ')}</span>}</button>{noteOpen&&<><span>{t('exercise.teacherOnly')}</span><button type="button" aria-label={t('exercise.removeTeacherNote')} onClick={()=>{if(!block.teacherNote?.trim()||confirm(document.documentElement.lang==='ru'?'Удалить заметку преподавателя?':'Delete teacher note?')){patch({...formatPatch(block,'teacherNote','',''),teacherNote:''});setNoteOpen(false);}}}>×</button></>}</div>{noteOpen&&<RichTextField privateNote compact hideLabel label={t('exercise.teacherNote')} value={block.teacherNote||''} html={formatOf(block,'teacherNote',block.teacherNote||'')} onChange={(value,html)=>patch({...formatPatch(block,'teacherNote',value,html),teacherNote:value})}/>}</div>}
  </div>{joinPrevious}</div>
  {keepLegacyInstruction&&<ExerciseInstructionsEditor key={block.id+":supporting-text"} block={block} onChange={(value,html)=>patch({...formatPatch(block,'instructions',value,html),instructions:value})}/>}
  <MissingMedia key={`missing-media:${block.id}`} block={block} include={request=>request.target==='inline'||!(request.target==='media'&&block.type==='video'||request.target==='gallery'&&isGallery(block)||request.target==='label'&&(isImageGap(block)||isImageLabeling(block)))} onChange={onChange}/>
  {hasOptionalText?<OptionalExerciseContent key={block.id+":optional-content"} block={optionalTextBlock} onChange={changeOptionalText}/>:null}
  {isLessonPuzzle(block)?<div className="mb-fillers">
   <PuzzleEditor key={block.id} lesson={{cards:block.puzzle.cards,onChange:cards=>onChange(withPuzzleCards(block,cards))}}/>
  </div>:isGame(block)?<PlannedGameEditor key={block.id} block={block} onChange={onChange}/>:isVocabularyList(block)?<VocabularyListEditor block={block} onChange={onChange}/>:block.type==='video'?<MediaEditor block={block} onChange={onChange} scope={assetScope}/>:(isImageGap(block)||isImageLabeling(block))?<ImageLabelingEditor block={block} onChange={onChange} scope={assetScope}/>:isGallery(block)?<GalleryEditor block={block} onChange={onChange} scope={assetScope}/>:isLetters(block)?<LettersEditor block={block} onChange={onChange}/>:isSentence(block)?<SentenceEditor block={block} onChange={onChange}/>:isColumns(block)?<ColumnsEditor key={block.id} block={block} onChange={onChange}/>:isInlineChoice(block)?<InlineChoiceEditor block={passageBlock} onChange={changePassage}/>:block.type==='true_false'?<TrueFalseEditor block={block} onChange={onChange}/>:isMultipleChoice(block)?<MultipleChoiceEditor block={block} onChange={onChange}/>:block.type==='matching'?<MatchingEditor block={block} onChange={onChange}/>:visualGaps?<TypedGapBulkEditor key={block.id+':'+builderType(block)} block={passageBlock} onChange={changePassage} manual={<GapTextEditor block={passageBlock} onChange={changePassage}/>}/>:block.type==='ranking'?null:<ExerciseTextEditor readingPaste={builderType(block)==='text'} key={block.id} label={t('exercise.content')} hideLabel value={optionalTextBlock.content} html={formatOf(optionalTextBlock,'content',optionalTextBlock.content)} onChange={keepLegacyInstruction?(value,html)=>patch({...formatPatch(block,'content',value,html),content:value}):changeOptionalText}/>}


  {!isLessonPuzzle(block)&&!visualGaps&&!isImageLabeling(block)&&!isGallery(block)&&!isLetters(block)&&!isSentence(block)&&!['true_false','matching','questions','text','video','writing'].includes(block.type)&&<div className="mb-items">{block.type==='ranking'?<><div className="mb-free-mode-toolbar"><div className="mb-tf-buttons" role="group"><button type="button" aria-pressed={!orderingBulk} onClick={()=>setOrderingBulk(false)}>{document.documentElement.lang==='ru'?'Ручной ввод':'Manual Input'}</button><button type="button" aria-pressed={orderingBulk} onClick={()=>{if(!orderingBulk){setOrderingDraft(block.items.map(i=>i.prompt).join('\n'));setOrderingBulk(true);}}}>{document.documentElement.lang==='ru'?'Массовый ввод':'Bulk Edit'}</button></div><div className="mb-free-mode-controls"><label className="mb-join-previous mb-free-mode-setting mb-free-order-setting"><input type="checkbox" checked={block.freeOrdering===true} onChange={e=>patch({freeOrdering:e.target.checked})}/><span>{document.documentElement.lang==='ru'?'Любой порядок':'Accept any order'}</span></label><AuthorHelp text={document.documentElement.lang==='ru'?'Любой порядок допустим. Ответы не оцениваются.':'Any order is accepted. Answers are not graded.'}/></div></div></>:<div className="mb-author-help-row"><h3>{t('exercise.items')}</h3>{block.type==='gaps'&&<AuthorHelp text={t('exercise.existingGaps')}/>}</div>}
   {block.type==='ranking'&&orderingBulk?<label className="mb-field">{block.freeOrdering?(document.documentElement.lang==='ru'?'Элементы в начальном порядке — по одному на строку':'Items in initial order · one per line'):(document.documentElement.lang==='ru'?'Элементы в правильном порядке — по одному на строку':'Items in correct order · one per line')}<textarea rows={8} value={orderingDraft} onChange={e=>{const value=e.target.value;setOrderingDraft(value);const rows=reconcileBulkLabels(value.split('\n'),block.items.map(i=>bulkLabel(i,'prompt',i.prompt)),false);patch({items:rows.map(row=>{const old=block.items[row.oldIndex]??{prompt:''};return {...old,prompt:row.plain,...(row.html!==undefined?formatPatch(old,'prompt',row.plain,row.html):{})};})});}}/></label>:<>
   {block.items.map((it,index)=><div className={"mb-item-fields"+(block.type==='ranking'?" mb-order-editor-item":"")} key={index} style={block.type==='ranking'?{gridTemplateColumns:"24px minmax(0,1fr) 34px",alignItems:"center",gap:8,paddingInline:"12px",opacity:orderDrag===index?0.55:1,boxShadow:orderTarget===index&&orderDrag!==null&&orderDrag!==index?(orderDrag<index?"0 3px 0 #9262CE":"0 -3px 0 #9262CE"):undefined}:undefined} onDragOver={e=>{if(block.type==='ranking'&&orderDrag!==null){e.preventDefault();e.dataTransfer.dropEffect='move';setOrderTarget(index);}}} onDrop={e=>{if(block.type!=='ranking')return;e.preventDefault();setOrderDrag(null);setOrderTarget(null);const raw=e.dataTransfer.getData('application/x-profiprofit-order');if(!raw)return;const from=Number(raw);if(!Number.isInteger(from)||from<0||from>=block.items.length||from===index)return;const next=[...block.items];const [moved]=next.splice(from,1);next.splice(index,0,moved);patch({items:next});}}>{block.type==='ranking'?<div style={{gridColumn:2,gridRow:1,minWidth:0}}><ChoiceLabelEditor plainOnly label={t('exercise.prompt')+' '+(index+1)} value={it.prompt} html={formatOf(it,'prompt',it.prompt)} onChange={(value,html)=>item(index,{...formatPatch(it,'prompt',value,html||''),prompt:value})}/></div>:<RichTextField label={t('exercise.prompt')} compact value={it.prompt} html={formatOf(it,'prompt',it.prompt)} onChange={(value,html)=>item(index,{...formatPatch(it,'prompt',value,html),prompt:value})}/>}
    {block.type!=='ranking'&&<label className="mb-field">{t('exercise.correctAnswer')}<input value={it.expected||''} onChange={e=>item(index,{expected:e.target.value})}/></label>}
    {(!!it.options?.length||['matching','true_false'].includes(block.type))&&<label className="mb-field">{t('exercise.optionsPerLine')}<textarea rows={3} value={(it.options||[]).join('\n')} readOnly={block.type==='gaps'} onChange={e=>item(index,{options:e.target.value.split('\n')})}/>{block.type==='gaps'&&<small>{t('exercise.legacyBank')}</small>}</label>}
    {block.type==='ranking'&&<span className="mb-order-editor-grip" style={{order:-1,gridColumn:1,gridRow:1,justifySelf:"center",position:"static",inset:"auto",transform:"none",opacity:1,cursor:"grab"}} title="Перетащить для изменения порядка" aria-label="Перетащить для изменения порядка" draggable onDragEnd={()=>{setOrderDrag(null);setOrderTarget(null);}} onDragStart={e=>{setOrderDrag(index);setOrderTarget(null);e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('application/x-profiprofit-order',String(index));}} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();const from=Number(e.dataTransfer.getData('application/x-profiprofit-order'));if(!Number.isInteger(from)||from<0||from>=block.items.length||from===index)return;const next=[...block.items];const [moved]=next.splice(from,1);next.splice(index,0,moved);patch({items:next});}}>⠿</span>}
    <button type="button" className="mb-item-remove" aria-label={t('exercise.deleteItem')} title={t('exercise.deleteItem')} style={{width:34,minWidth:34,height:34,padding:0,alignSelf:'center',...(block.type==='ranking'?{gridColumn:3,gridRow:1}:{})}} onClick={()=>{if(confirm(t('exercise.deleteItemConfirm')))patch({items:block.items.filter((_,i)=>i!==index)});}}>×</button>
   </div>)}
   <button onClick={()=>patch({items:[...block.items,{prompt:'',...(block.type==='true_false'?{options:['True','False']}:{} )}]})}>+ {t('exercise.addItem')}</button>
  </>}</div>}
  {recovered.length>0&&<details className="mb-teacher-note-card" style={{position:"relative"}}><summary style={{paddingRight:112,minHeight:34}}>{document.documentElement.lang==='ru'?'Сохранённое содержимое':'Recovered Content'}</summary><button type="button" style={{position:"absolute",right:16,top:12,border:"1px solid #B86B70",color:"#B86B70",background:"transparent",padding:"6px 12px"}} onClick={()=>{if(confirm(document.documentElement.lang==='ru'?'Удалить все сохранённые копии?':'Delete all recovery copies?'))onChange({...block,typeConversionBackups:[]} as Block);}}>{document.documentElement.lang==='ru'?'Удалить все':'Delete all'}</button>{recovered.map(({entry,index})=>{const preview=[entry.block.content,...entry.block.items.map(i=>[i.prompt,...(i.options||[]),i.expected].filter(v=>v&&!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(v)).join(' — '))].filter(Boolean).join('\n');return <details key={index} style={{marginTop:8}}><summary>{localizedExerciseType(exerciseTypeLabel(builderType(entry.block),entry.block))} · {entry.at.slice(0,10)}</summary><textarea readOnly rows={3} value={preview}/><div style={{display:'flex',gap:8,flexWrap:'wrap',marginTop:8}}><button type="button" style={{background:"#4E2A84",color:"#fff",border:"1px solid #4E2A84",padding:"8px 14px"}} onClick={()=>{const next=restoreRecovered(block,index);if(next!==block)onChange(next);else if(!['text','typed_gap','gaps','inline_choice'].includes(builderType(block))||builderType(entry.block)!=='text')alert('This content cannot be restored into the current exercise type. Use Copy all.');}}>Restore</button><button type="button" style={{border:"1px solid #9262CE",padding:"8px 14px"}} onClick={()=>void navigator.clipboard.writeText(preview).catch(()=>alert('Copy failed. Select the text and copy manually.'))}>Copy all</button><button type="button" style={{marginLeft:"auto",border:"1px solid #B86B70",color:"#B86B70",background:"transparent",padding:"8px 14px"}} onClick={()=>{if(confirm('Delete recovery copy?'))onChange(removeRecovered(block,index));}}>Delete</button></div></details>;})}</details>}
 </section>;
}

function withoutLegacyInstructions(block:Block):Block{
 const editorFormatting={...(block as Block&{editorFormatting?:Record<string,FormatEntry>}).editorFormatting};
 delete editorFormatting.instructions;
 return {...block,instructions:"",editorFormatting} as Block;
}

/** Present legacy instructions and body as one authoring field without writing
 * when merely opening an old exercise. The next text edit persists the merge.
 * Tokenized passages may use it only after checking legacy instructions for unsafe markers. */
export function mergedExerciseText(block:Block,legacyMedia=false):Block{
 const formats={...(block as Block&{editorFormatting?:Record<string,FormatEntry>}).editorFormatting};
 const instructions=block.instructions||'',content=legacyMedia?'':block.content;
 const ih=formatOf(block,'instructions',instructions),ch=legacyMedia?undefined:formatOf(block,'content',content);
 const has=(value:string,html?:string)=>!!(value.trim()||html&&/<(?:table|img)\b|data-mec-image|data-answer-field/i.test(html));
 if(!has(instructions,ih)){
  if(!legacyMedia)return block;
  delete formats.content;
  return {...block,content:'',editorFormatting:formats} as Block;
 }
 const asHtml=(value:string)=>{const el=document.createElement('div');el.textContent=value;return el.innerHTML;};
 const parts:{value:string;html?:string}[]=[{value:instructions,html:ih}];
 if(has(content,ch)){
  // Identical text only needs one copy; preserve distinct rich formatting.
  if(instructions===content&&(!ih||!ch||ih===ch))parts[0]={value:content,html:ch||ih};
  else parts.push({value:content,html:ch});
 }
 const value=parts.map(part=>part.value).join('\n\n');
 delete formats.content;
 if(parts.some(part=>part.html!==undefined))formats.content={plain:value,html:parts.map(part=>part.html||asHtml(part.value)).join('<br><br>')};
 return {...block,content:value,editorFormatting:formats} as Block;
}

/** Optional supporting text is independent of the exercise items. Folding never clears it. */
export function OptionalExerciseContent({block,onChange,ignoreStoredHtml=false,field="content",supporting=false}:{block:Block;onChange:(value:string,html:string)=>void;ignoreStoredHtml?:boolean;field?:"content"|"instructions";supporting?:boolean}){
 const html=ignoreStoredHtml?undefined:formatOf(block,'content',block.content);
 const hasContent=!!(block.content.trim()||/<(?:table|img)\b|data-mec-image|data-answer-field/i.test(html||''));
 const [open,setOpen]=useState(false);
 const ru=document.documentElement.lang==='ru';
 const label=ru?'Текст упражнения':'Exercise text';
 const summary=block.content.trim().replace(/\s+/g,' ')||(ru?'Встроенное содержимое':'Embedded content');
 return <div className="mb-optional-exercise-content" data-exercise-field={field}>
  {!open&&!hasContent?<div className="mb-exercise-options-row"><button type="button" className="mb-teacher-note-add" aria-expanded={false} onClick={()=>setOpen(true)}>＋ {ru?'Добавить текст':'Add text'}</button></div>:
   <div className={'mb-teacher-note-card mb-foldable-note mb-exercise-text-card'+(open?' is-open':'')}>
    <div className="mb-teacher-note-heading mb-exercise-options-row"><button type="button" className="mb-teacher-note-toggle" aria-expanded={open} onClick={()=>setOpen(v=>!v)}><span aria-hidden="true">{open?'▾':'▸'}</span><strong>{label}</strong>{hasContent&&!open&&<span className="mb-teacher-note-summary">{summary}</span>}</button></div>
    {open&&<ExerciseTextEditor label={t('exercise.content')} hideLabel compact value={block.content} html={html} onChange={onChange} toolbarRender={supporting?format=><FormattingToolbar onFormat={format}/>:undefined}/>}
   </div>}
 </div>;
}

/** Keep the supporting text outside tokenized passages so it cannot change answer keys.
 * The author-facing control is still Add text, never Add instructions. */
export function ExerciseInstructionsEditor({block,onChange}:{block:Block;onChange:(value:string,html:string)=>void}){
 const value=block.instructions||'',html=formatOf(block,'instructions',value);
 const formats={...(block as Block&{editorFormatting?:Record<string,FormatEntry>}).editorFormatting};
 delete formats.content;
 if(html!==undefined)formats.content={plain:value,html};
 const supportingBlock={...block,content:value,editorFormatting:formats} as Block;
 return <OptionalExerciseContent block={supportingBlock} onChange={onChange} field="instructions" supporting/>;
}
