import {MatchingMode,PictureMatchingEditor,readyPicture} from './PictureMatching';
import {AuthorHelp} from './AuthorHelp';
import {ExerciseResetButton} from './ExerciseResetButton';
import {LiveAnswerContext,useLiveAnswer,seededShuffle,useShuffleSeed,useAnswerIntent,useCheckedUnit} from './liveAnswers';
import {useContext,useState} from 'react';
import type {Block} from '../planning/model';
import {t} from '../i18n';
import {FormattedText,formatOf,formatPatch} from './textFormatting';
import {ChoiceLabelEditor} from './ChoiceLabelEditor';
import {bulkLabel,reconcileBulkLabels} from './structuredBulkMarkdown';
export {CompactTextInput} from './ChoiceLabelEditor';

export function MatchingEditor({block,onChange}:{block:Block;onChange:(next:Block)=>void}){
 const [bulk,setBulk]=useState(false),[leftText,setLeftText]=useState(''),[rightText,setRightText]=useState('');
 const ru=document.documentElement.lang==='ru';
 const lines=(v:string)=>v.trim()?v.replace(/\r\n?/g,'\n').trim().split('\n').map(x=>x.trim()):[];
 const left=lines(leftText),right=lines(rightText),valid=left.length>0&&left.length===right.length&&left.every(Boolean)&&right.every(Boolean);
 const openBulk=()=>{setLeftText(block.items.map(i=>i.prompt).join('\n'));setRightText(block.items.map(i=>i.expected||'').join('\n'));setBulk(true);};
 const syncBulk=(l:string,r:string)=>{
  const a=l.replace(/\r\n?/g,'\n').split('\n'),b=r.replace(/\r\n?/g,'\n').split('\n');
  const available=[...block.items],length=Math.max(a.length,b.length);
  const leftRows=reconcileBulkLabels(Array.from({length},(_,i)=>a[i]||''),block.items.map(i=>bulkLabel(i,'prompt',i.prompt)),false);
  const rightRows=reconcileBulkLabels(Array.from({length},(_,i)=>b[i]||''),block.items.map(i=>bulkLabel(i,'expected',i.expected||'')),false);
  onChange({...block,items:Array.from({length},(_,i)=>{
   const left=leftRows[i],right=rightRows[i],prompt=left.plain,expected=right.plain;
   const j=available.findIndex(x=>x.prompt===prompt&&(x.expected||'')===expected);
   const original=j>=0?available.splice(j,1)[0]:undefined;
   const editorFormatting={...((original as typeof original&{editorFormatting?:Record<string,{plain:string;html:string}>})?.editorFormatting||{})};
   delete editorFormatting.prompt;delete editorFormatting.expected;
   const leftHtml=left.html,rightHtml=right.html;
   if(leftHtml!==undefined)editorFormatting.prompt={plain:prompt,html:leftHtml};
   if(rightHtml!==undefined)editorFormatting.expected={plain:expected,html:rightHtml};
   return {...original,prompt,expected,...(Object.keys(editorFormatting).length?{editorFormatting}:original&&'editorFormatting' in original?{editorFormatting:{}}:{})};
  })});
 };
 const update=(index:number,field:'prompt'|'expected',value:string,html?:string)=>onChange({...block,items:block.items.map((item,i)=>i===index?{...item,...formatPatch(item,field,value,html||''),[field]:value}:item)});
 const grid={gridTemplateColumns:'minmax(0,1fr) 32px minmax(0,1fr) 28px',alignItems:'center',gap:6};
 const flip=(index?:number)=>onChange({...block,items:block.items.map((item,i)=>{if(index!==undefined&&i!==index)return item;const prompt=item.expected||'',expected=item.prompt;const formatting=(item as typeof item & {editorFormatting?:Record<string,{plain:string;html:string}>}).editorFormatting;const swapped={...formatting};delete swapped.prompt;delete swapped.expected;if(formatting?.expected)swapped.prompt=formatting.expected;if(formatting?.prompt)swapped.expected=formatting.prompt;return {...item,prompt,expected,...(formatting?{editorFormatting:swapped}:{})};})});
 const flipButton=(index?:number)=>{const label=document.documentElement.lang==='ru'?(index===undefined?'Поменять колонки местами':'Поменять местами пару'):(index===undefined?'Flip columns':'Flip pair');return <button type="button" title={label} aria-label={label} onClick={()=>flip(index)} style={{width:32,minWidth:0,padding:0,height:32,minHeight:0,fontSize:20}}>⇄</button>;};
 const mode=<MatchingMode block={block} onChange={onChange}/>;
 if(block.matchingPictures)return <div className="mb-matching-editor">{mode}<PictureMatchingEditor key={block.id} block={block} onChange={onChange}/></div>;
 return <div className="mb-matching-editor">{mode}<div className="mb-tf-buttons" role="group"><button type="button" aria-pressed={!bulk} onClick={()=>setBulk(false)}>{ru?'Ручной ввод':'Manual Input'}</button><button type="button" aria-pressed={bulk} onClick={()=>{if(!bulk)openBulk();}}>{ru?'Массовый ввод':'Bulk Edit'}</button>{bulk&&<AuthorHelp text={ru?'Вставьте два списка. Одна строка — один элемент. Строки с одинаковым номером образуют пару.':'Paste two lists, one item per line. Lines with the same number form a pair.'}/>}</div>{bulk?<div style={{display:'grid',gap:10}}><div style={{display:'grid',gridTemplateColumns:'repeat(2,minmax(0,1fr))',gap:12}}><label>{t('matching.wordOrPhrase')} ({left.length})<textarea rows={10} style={{width:'100%',boxSizing:'border-box',resize:'vertical'}} value={leftText} onChange={e=>{setLeftText(e.target.value);syncBulk(e.target.value,rightText);}}/></label><label>{t('matching.translationOrMatch')} ({right.length})<textarea rows={10} style={{width:'100%',boxSizing:'border-box',resize:'vertical'}} value={rightText} onChange={e=>{setRightText(e.target.value);syncBulk(leftText,e.target.value);}}/></label></div>{!valid&&<p className="mb-help">{ru?'Количество строк должно совпадать. Пустые строки не допускаются.':'Both lists must have the same number of non-empty lines.'}</p>}</div>:<><div className="mb-matching-labels" style={grid}><span>{t('matching.wordOrPhrase')}</span>{flipButton()}<span>{t('matching.translationOrMatch')}</span><span/></div>{block.items.map((item,i)=><div className="mb-matching-row" style={grid} key={i}><ChoiceLabelEditor plainOnly label={t('matching.leftText')+' '+(i+1)} value={item.prompt} html={formatOf(item,'prompt',item.prompt)} onChange={(value,html)=>update(i,'prompt',value,html)}/>{flipButton(i)}<ChoiceLabelEditor plainOnly label={t('matching.rightText')+' '+(i+1)} value={item.expected||''} html={formatOf(item,'expected',item.expected||'')} onChange={(value,html)=>update(i,'expected',value,html)}/><button type="button" aria-label={t('matching.deletePair')+' '+(i+1)} onClick={()=>{if(confirm(t('matching.deleteConfirm')))onChange({...block,items:block.items.filter((_,n)=>n!==i)});}}>×</button></div>)}<button type="button" onClick={()=>onChange({...block,items:[...block.items,{prompt:'',expected:''}]})}>+ {t('matching.addPair')}</button>{block.items.some(i=>!i.prompt.trim()||!i.expected?.trim())&&<p className="mb-help">{t('matching.authorHint')}</p>}</>}</div>;
}
function shuffled(ids:number[]){const next=[...ids];for(let i=next.length-1;i>0;i--){const values=new Uint32Array(1);crypto.getRandomValues(values);const j=values[0]%(i+1);[next[i],next[j]]=[next[j],next[i]];}return next;}
export function MatchingPreview({block,teacherHints=false}:{block:Block;teacherHints?:boolean}){
 const submit=useAnswerIntent(block.id);
 const readOnly=!!useContext(LiveAnswerContext)?.readOnly;
 const ru=document.documentElement.lang==='ru';
 const unlinkLabel=ru?'Разъединить пару':'Unmatch pair';
 const valid=block.items.map((item,id)=>({item,id})).filter(({item})=>item.prompt.trim()&&(block.matchingPictures?readyPicture(block,item):item.expected?.trim()));
 const seed=useShuffleSeed(block.id);
 const [order]=useState(()=>{const ids=valid.map(p=>p.id),left=block.matchingPictures?ids:seededShuffle(ids,seed+':left');let right=seededShuffle(ids,seed+':right');if(right.length>1&&right.every((id,i)=>id===left[i]))right=[...right.slice(1),right[0]];return {left,right};});
 const [selected,setSelected]=useLiveAnswer<number|null>(block.id+':selected',null),[matches,setMatches]=useLiveAnswer<Record<number,number>>(block.id+':answers',{}),[checked,setChecked]=useLiveAnswer(block.id+':checked',false);
 const unitChecked=useCheckedUnit(block.id,'answers',checked);
 const [matchOrder,setMatchOrder]=useLiveAnswer<number[]>(block.id+':match-order',[]);
 // Existing saved attempts without order keep their previous display order.
 const pairedOrder=[...new Set([...(Array.isArray(matchOrder)?matchOrder:[]),...order.left])].filter(id=>order.left.includes(id)&&matches[id]!==undefined&&order.right.includes(matches[id]));
 const norm=(text:string)=>text.normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase();
 const correct=(id:number)=>block.matchingPictures?matches[id]===id:matches[id]!==undefined&&norm(block.items[matches[id]]?.expected||'')===norm(block.items[id].expected||'');
 const score=valid.reduce((n,{id})=>n+(correct(id)?1:0),0);
 function link(right:number){if(readOnly||selected===null)return;const left=selected;if(matches[left]===right){setSelected(null);return;}const next={...matches};for(const k of Object.keys(next))if(next[+k]===right)delete next[+k];next[left]=right;submit({kind:'place',field:'answers',item:String(left),value:right,exclusive:'value'},()=>{setMatchOrder([...pairedOrder.filter(id=>id!==left&&next[id]!==undefined),left]);setMatches(next);});setSelected(null);setChecked(false);}
 function unlink(left:number){if(readOnly)return;submit({kind:'remove',field:'answers',item:String(left),exclusive:'value'},()=>{setMatchOrder(pairedOrder.filter(id=>id!==left));setMatches(old=>{const next={...old};delete next[left];return next;});});setSelected(null);}
 function card(id:number,side:'left'|'right'){const left=side==='left'?id:Number(Object.keys(matches).find(k=>matches[+k]===id)??-1),paired=side==='left'?matches[id]!==undefined:left>=0,result=unitChecked(left)&&paired?(correct(left)?'correct':'incorrect'):undefined,item=block.items[id],text=side==='left'?item.prompt:item.expected||'';
  return <span className="mb-teacher-hint-anchor mb-match-hint-anchor" style={{display:"block",margin:0,padding:0,alignSelf:"stretch",verticalAlign:"top"}} key={`${side}:${id}`}><button type="button" data-match-side={side} data-match-id={id} data-result={result} style={{margin:0,width:"100%",display:"block",...(paired&&!result?{borderColor:"#9262CE",backgroundColor:"rgba(146,98,206,0.16)"}:{})}} aria-pressed={side==='left'?selected===id:paired} className={'mb-match-card'+(side==='left'&&selected===id?' selected':'')+(paired?' paired':'')} onClick={()=>{if(readOnly)return;if(side==='right'){if(selected!==null)link(id);else if(left>=0)unlink(left);}else if(selected===id)setSelected(null);else setSelected(id);}} >{block.matchingPictures&&side==='left'?text:<FormattedText text={text} html={formatOf(item,side==='left'?'prompt':'expected',text)}/>}{paired&&result&&<span className="mb-match-badge" aria-hidden="true">{result==='correct'?'✓':'×'}</span>}</button>{!block.matchingPictures&&teacherHints&&side==='left'&&item.expected?.trim()&&<span className="mb-teacher-answer-hint" role="tooltip"><strong>{item.expected}</strong></span>}</span>;
 }
 return <section className="mb-matching-preview" data-pictures={block.matchingPictures||undefined} aria-label={t('matching.title')}>
 {(block.content||formatOf(block,'content',block.content))&&<div className="mb-student-text"><FormattedText text={block.content} html={formatOf(block,'content',block.content)}/></div>}
 <div className="mb-matching-columns mb-matching-paired-grid" style={{display:'grid',gridTemplateColumns:'minmax(0,1fr) 32px minmax(0,1fr)',alignItems:'stretch',columnGap:6,rowGap:'var(--pp-answer-row-gap,.5em)',marginBottom:order.left.some(id=>matches[id]!==undefined)?10:0}}>{pairedOrder.map(id=><div key={'pair:'+id} style={{display:'contents'}}>{card(id,'left')}{readOnly?<span aria-hidden="true"/>:<button type="button" className="mb-match-unlink" data-unlink-id={id} title={unlinkLabel} aria-label={unlinkLabel+': '+block.items[id].prompt} onClick={()=>unlink(id)}><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10 13.5 8.5 15a4 4 0 0 1-5.7-5.7l3-3a4 4 0 0 1 5.7 0"/><path d="m14 10.5 1.5-1.5a4 4 0 0 1 5.7 5.7l-3 3a4 4 0 0 1-5.7 0"/><path d="m3 3 3 3m12 12 3 3M9 2l1 3m4 14 1 3"/></svg></button>}{card(matches[id],'right')}</div>)}</div>
 <div className="mb-matching-columns mb-matching-paired-grid" style={{display:"grid",gridTemplateColumns:"minmax(0,1fr) 32px minmax(0,1fr)",alignItems:"stretch",columnGap:6,rowGap:"var(--pp-answer-row-gap,.5em)"}}>{order.left.filter(id=>matches[id]===undefined||!order.right.includes(matches[id])).map((id,i)=>{const right=order.right.filter(r=>!order.left.some(left=>matches[left]===r))[i];return <div key={"free:"+id} style={{display:"contents"}}>{card(id,"left")}<span aria-hidden="true"/>{right!==undefined?card(right,"right"):<span/>}</div>;})}</div>
 {valid.length<block.items.length&&<p className="mb-help">{t('matching.incomplete')}</p>}
 <div className="mb-check-actions"><ExerciseResetButton available={!!valid.length}/><button type="button" disabled={!valid.length} onClick={()=>setChecked(true)}>{t('exercise.check')}</button><span role="status">{checked?score+' / '+valid.length+' '+t('exercise.correctCount'):''}</span></div>
 </section>;
}
