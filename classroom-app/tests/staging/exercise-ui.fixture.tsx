import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {setLanguage} from '../../src/i18n';
import {ExercisePreview} from '../../src/builder/ExercisePreview';
import {GapTextEditor} from '../../src/builder/GapTextEditor';
import {ImageLabelingPreview} from '../../src/builder/ImageLabelingExercise';
import {OrderingPreview} from '../../src/builder/OrderingExercise';
import '../../src/builder/builder.css';

setLanguage('en');
const base={id:'e',stage:'s',type:'gaps',choiceMode:'typed',title:'Test',instructions:'',content:'',items:[],objectives:[],role:'practice',scope:'lesson',minutes:5};
const holder=document.getElementById('target'), root=createRoot(holder);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const check=(condition,msg)=>{if(!condition)throw Error(msg);};
const until=async (fn,msg)=>{for(let i=0;i<50;i++){const result=fn();if(result)return result;await sleep(45);}throw Error(msg);};
const mount=element=>root.render(<section className="mb-builder" style={{'--ink':'#252235','--card':'#fff','--line':'#ccc','--soft':'#eee'}}>{element}</section>);
let stored=base;
function Editor({value}){const [b,set]=useState(value);return <GapTextEditor block={b} onChange={next=>{stored=next;set(next);}}/>;}
function chooser(node){const range=document.createRange();range.selectNodeContents(node);const selection=getSelection();selection.removeAllRanges();selection.addRange(range);document.dispatchEvent(new Event('selectionchange'));return range;}
function point(node){const rect=node.getBoundingClientRect();return {clientX:rect.left+rect.width/2,clientY:rect.top+rect.height/2};}
function touch(source,target){
 source.setPointerCapture=()=>{};
 const event=(type,pos)=>new PointerEvent(type,{bubbles:true,isPrimary:true,pointerType:'touch',pointerId:1,...pos});
 source.dispatchEvent(event('pointerdown',point(source)));
 source.dispatchEvent(event('pointermove',point(target)));
 source.dispatchEvent(event('pointerup',point(target)));
}
(async()=>{
 mount(<Editor key="start" value={base}/>);
 const editor=await until(()=>holder.querySelector('.mb-gap-editable'),'gap editor');
 editor.focus();chooser(editor).collapse(true);
 window.prompt=()=> '2';
 holder.querySelector('button[aria-label="Table"]').click();await sleep(70);
 (await until(()=>[...holder.querySelectorAll('button')].find(b=>b.textContent.trim()==='Insert table'),'insert table menu')).click();
 const cell=await until(()=>editor.querySelector('td'),'table command did not insert a table');
 cell.textContent='word';
 cell.dispatchEvent(new InputEvent('input',{bubbles:true}));
 chooser(cell);
 (await until(()=>document.querySelector('.mb-make-gap'),'gap selection inside cell')).click();
 await until(()=>editor.querySelector('td [data-gap]'),'gap missing inside table');
 check(stored.items[0].expected==='word','gap answer not stored');
 mount(<Editor key="reopened" value={stored}/>);
 await until(()=>holder.querySelector('td [data-gap]')?.textContent==='word','gap not restored on reopen');
 const editorAgain=holder.querySelector('.mb-gap-editable');
 const clipboard=new DataTransfer();clipboard.setData('text/html','<table><tr><td>pasted cell</td></tr></table>');
 editorAgain.focus();const r=document.createRange();r.selectNodeContents(editorAgain);r.collapse(false);
 getSelection().removeAllRanges();getSelection().addRange(r);
 editorAgain.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,clipboardData:clipboard}));
 await until(()=>holder.querySelectorAll('table').length===2,'pasted table missing');
 const plain=stored.content+' Hidden';
 const formatted={...stored,content:plain,editorFormatting:{content:{plain,html:stored.editorFormatting.content.html+' <span data-spoiler="true">Hidden</span>'}}};
 const plan={schemaVersion:1,title:'Fixture',blocks:[formatted,{...base,id:'next',title:'Second exercise',content:'Second'}],stages:[{id:'s',homework:false}],objectives:[]};
 let writes=0;
 mount(<ExercisePreview plan={plan} selected="e" scopeKey="homework:review:fixture" studentMode homework={{answers:{'e:answers':{0:'Saved word'}},readOnly:true,onChange:()=>writes++}} onBack={()=>{}}/>);
 const spoiler=await until(()=>holder.querySelector('[data-review-spoiler]'),'review spoiler missing');
 check(holder.querySelector('table input')?.value==='Saved word','saved answer in preview table missing');
 check(!!holder.querySelector('table input').closest('[inert]'),'read-only answer became interactive');
 spoiler.click();
 await until(()=>spoiler.getAttribute('aria-pressed')==='true','review spoiler did not open');
 check(writes===0,'reading spoiler wrote homework answers');
 holder.querySelector('.mb-preview-footer .primary').click();
 await until(()=>holder.querySelector('[data-preview-element="next"]'),'next exercise did not open');
 mount(<ImageLabelingPreview block={{...base,labelImageWidth:100,labelZones:[{id:'z',answer:'Word',x:0,y:0,w:100,h:100,shape:'rectangle'}]}} scope="" />);
 const bank=await until(()=>holder.querySelector('.mb-image-label-bank button'),'image label bank');
 const stage=holder.querySelector('.mb-image-label-stage');
 touch(bank,stage);
 await until(()=>holder.querySelector('.mb-image-label-placed')?.textContent==='Word','touch image label was not placed');
 mount(<OrderingPreview block={{...base,id:'order',items:[{prompt:'First'},{prompt:'Second'}]}}/>);
 const first=await until(()=>holder.querySelector('.mb-order-row'),'order rows');
 const old=first.dataset.orderItem;
 const last=holder.querySelector('.mb-order-row:last-of-type')||holder.querySelectorAll('.mb-order-row')[1];
 const rect=last.getBoundingClientRect();
 const grip=first.querySelector('.mb-order-preview-grip');grip.setPointerCapture=()=>{};
 grip.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerType:'touch',pointerId:2,isPrimary:true,...point(grip)}));
 grip.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,pointerType:'touch',pointerId:2,isPrimary:true,clientX:rect.left+10,clientY:rect.bottom-3}));
 await until(()=>holder.querySelector('.mb-order-row')?.dataset.orderItem!==old,'touch order was not changed');
 document.getElementById('result').textContent='PASS tables, gaps, review, navigation and pointer touch';
})().catch(e=>{document.getElementById('result').textContent='FAIL '+e.message;});
