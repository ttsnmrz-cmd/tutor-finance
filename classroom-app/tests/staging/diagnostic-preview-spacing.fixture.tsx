import {flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';
import {DiagnosticExerciseView} from '../../src/diagnostics/DiagnosticExerciseView';
import '../../src/diagnostics/diagnostics.css';

const names=['may already be waiting','might already be waiting','can to be waiting'];
const options=names.map((label,i)=>({id:String(i),label}));
const unit=(id:string,prompt:string)=>({id,number:id,prompt,kind:'inline-choice' as const,options,choiceCount:2});
const units=[unit('1','The visitors __ (2).'),unit('2','The visitors __ by now (2).'),unit('3','The visitors __ (42).'),unit('4','The visitors __.')];
const selected={id:'preview-options',number:'1',prompt:'Study guide 1. Choose the correct option.',units};
const root=document.querySelector<HTMLElement>('#root')!;
const output=document.querySelector('#result')!;
const query=new URLSearchParams(location.search);
document.documentElement.dataset.theme=query.get('theme')==='dark'?'dark':'light';
const fixture=createRoot(root);
try{
 flushSync(()=>fixture.render(<>
  <div className="pp-diagnostic-teacher-preview"><div className="pp-tests-body"><DiagnosticExerciseView exercise={selected} onChange={()=>{}} valueFor={()=>''}/></div></div>
  <div id="pp-student-tests-dialog"><div className="pp-tests-body"><DiagnosticExerciseView exercise={selected} onChange={()=>{}} valueFor={()=>''}/></div></div>
 </>));
 for(const section of root.children){
  const blocks=section.querySelectorAll('.pp-tests-inline-gaps');
  const occurrences=[...blocks].map(block=>block.textContent?.match(/\(2\)/g)?.length);
  if(occurrences.join(',')!=='1,1,1,1')throw Error('Each question must show one choice count: '+occurrences);
  if(section.querySelector('.pp-tests-instruction strong')?.textContent!=='Choose the correct option.'||
     section.querySelector('.pp-tests-instruction')?.textContent?.includes('Study guide 1'))
   throw Error('Use one exercise title and a bold instruction');
  if(!blocks[2].textContent?.includes('(42)'))throw Error('An unrelated authored number was changed');
 }
 const teacher=root.querySelector('.pp-diagnostic-teacher-preview fieldset')!;
 const student=root.querySelector('#pp-student-tests-dialog fieldset')!;
 const teacherSize=parseFloat(getComputedStyle(teacher).fontSize),studentSize=parseFloat(getComputedStyle(student).fontSize);
 if(teacherSize!==17||teacherSize>studentSize)throw Error('Only teacher preview should use a smaller font');
 const option=teacher.querySelector('.mb-inline-answer-option')!;
 if(parseFloat(getComputedStyle(option).marginBlockStart)<2)throw Error('Wrapped inline options need vertical spacing');
 const wrapRow=student.querySelector<HTMLElement>('.pp-tests-inline-gaps')!;
 wrapRow.style.maxInlineSize='250px';
 const rows=[...wrapRow.querySelectorAll('.mb-inline-answer-option')]
  .map(button=>button.getBoundingClientRect()).sort((a,b)=>a.top-b.top);
 if(rows.length!==3||rows.slice(1).some((row,i)=>row.top-rows[i].bottom<6))
  throw Error('Learner options touching after wrapping: '+rows.map(row=>[row.top,row.bottom]));
 output.textContent='PASS diagnostic preview spacing and choice counts';
}catch(error){output.textContent='FAIL '+(error as Error).message;}
