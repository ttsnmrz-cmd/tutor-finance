import {useLayoutEffect,useMemo,useState} from 'react';
import {t} from '../i18n';
import {ContextTip} from '../ui/ContextTip';

const controls=[
 ['.mb-preview-top .mb-builder-nav-toggle,#teacher-header #pp-mobile-menu','onboarding.demoMenu'],
 ['.mb-preview-top .pp-lesson-breadcrumb button','onboarding.demoMaterials'],
 ['.mb-preview-top .mb-teacher-prompts-button','onboarding.demoPrompts'],
 ['.mb-preview-top .mb-teacher-hints-toggle','onboarding.demoHints'],
 ['.mb-preview-top [data-lesson-follow],.mb-preview-top .mb-bring-here','onboarding.demoFollow'],
 ['.mb-preview-top .mb-fillers-toggle','onboarding.demoGames'],
 ['.mb-preview-top .pp-lesson-time-button','onboarding.demoTimer'],
 ['.mb-preview-top .mb-start-lesson','onboarding.demoStart'],
 ['#teacher-header .mb-preview-back,.mb-preview-top .mb-preview-back','onboarding.demoBuilder'],
 ['.mb-preview-top .mb-notes-mobile-toggle','onboarding.demoNotes'],
 ['.mb-preview-text-size button[aria-label="100%"]','onboarding.demoText100'],
 ['.mb-preview-text-size button[aria-label="120%"]','onboarding.demoText120'],
 ['.mb-preview-text-size button[aria-label="140%"]','onboarding.demoText140'],
 ['.mb-preview-notes .mb-notes-format>button:nth-of-type(1)','format.bold'],
 ['.mb-preview-notes .mb-notes-format>button:nth-of-type(2)','format.underline'],
 ['.mb-preview-notes .mb-notes-format>button:nth-of-type(3)','format.bulletedList'],
 ['.mb-preview-notes .mb-notes-format>[data-transcription-tool]','format.transcription'],
 ['.mb-preview-notes .mb-notes-mobile-close','live.closeNotes'],
] as const;
type Step={index:number;node:HTMLElement};
function visible(node:HTMLElement){
 if(!node.getClientRects().length||getComputedStyle(node).visibility!=='visible'||node.closest('[hidden]'))return false;
 const rect=node.getBoundingClientRect();
 return rect.right>0&&rect.left<innerWidth&&rect.width>0&&rect.height>0;
}

export function DemoToolbarTour({onDismiss}:{onDismiss:()=>void}){
 const [steps,setSteps]=useState<Step[]>([]),[cursor,setCursor]=useState(0);
 useLayoutEffect(()=>{
  const root=document.getElementById('teacher-app');
  if(!root)return;
  const collect=()=>{
   const next=controls.flatMap(([selector],index)=>{
    const node=Array.from(root.querySelectorAll<HTMLElement>(selector)).find(visible);
    return node?[{index,node}]:[];
   });
   setSteps(old=>next.length===old.length&&next.every((step,i)=>step.index===old[i].index&&step.node===old[i].node)?old:next);
  };
  let frame=0;
  const schedule=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(collect);};
  const observer=new MutationObserver(schedule);
  observer.observe(root,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden','data-open','class']});
  window.addEventListener('resize',schedule);
  collect();
  return ()=>{observer.disconnect();cancelAnimationFrame(frame);window.removeEventListener('resize',schedule);};
 },[]);
 const current=steps.find(step=>step.index>=cursor);
 const anchor=useMemo(()=>({current:current?.node??null}),[current?.node]);
 useLayoutEffect(()=>{
  const node=anchor.current;
  if(!node)return;
  const rect=node.getBoundingClientRect();
  if(rect.top<0||rect.bottom>innerHeight)node.scrollIntoView({block:'nearest',inline:'nearest'});
 },[anchor]);
 if(!current)return null;
 const later=steps.some(step=>step.index>current.index);
 return <ContextTip anchor={anchor} preferBelow onDismiss={onDismiss}
  action={<button type="button" className="pp-context-tour-next" onClick={()=>later?setCursor(current.index+1):onDismiss()}>{t(later?'onboarding.demoNext':'common.done')}</button>}>
  <span aria-live="polite">{t(controls[current.index][1])}</span>
 </ContextTip>;
}
