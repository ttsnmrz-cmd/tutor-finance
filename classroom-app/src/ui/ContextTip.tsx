import {useLayoutEffect,useRef,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {t} from '../i18n';
import {classroomTooltipPosition} from './classroomTooltips';
import './context-tip.css';

export function ContextTip({children,onDismiss,action,anchorSelector}:{children:ReactNode;onDismiss:()=>void;action?:ReactNode;anchorSelector?:string}){
 const marker=useRef<HTMLTemplateElement>(null),tip=useRef<HTMLElement>(null);
 const dismiss=useRef(onDismiss);
 dismiss.current=onDismiss;
 useLayoutEffect(()=>{
  const panel=tip.current,reference=marker.current;
  const anchor=anchorSelector?reference?.parentElement?.querySelector(anchorSelector):reference?.nextElementSibling;
  if(!panel||!anchor)return;
  const place=()=>{
   const r=anchor.getBoundingClientRect();
   const visible=r.width>0&&r.height>0&&r.bottom>0&&r.top<innerHeight&&r.right>0&&r.left<innerWidth;
   panel.style.visibility=visible?'visible':'hidden';
   if(!visible)return;
   const {side,left,top}=classroomTooltipPosition(r,panel.offsetWidth,panel.offsetHeight,innerWidth,innerHeight,false);
   panel.dataset.side=side;
   panel.style.left=left+'px';
   panel.style.top=top+'px';
   panel.style.setProperty('--pp-context-caret',Math.max(14,Math.min(panel.offsetWidth-14,(r.left+r.right)/2-left))+'px');
  };
  const key=(e:KeyboardEvent)=>{if(e.key==='Escape'&&!e.defaultPrevented&&panel.style.visibility==='visible'&&!document.querySelector('dialog[open]'))dismiss.current();};
  const observer=new ResizeObserver(place);
  observer.observe(panel);
  observer.observe(anchor);
  place();
  window.addEventListener('resize',place);
  window.addEventListener('scroll',place,true);
  window.addEventListener('keydown',key);
  return ()=>{
   observer.disconnect();
   window.removeEventListener('resize',place);
   window.removeEventListener('scroll',place,true);
   window.removeEventListener('keydown',key);
  };
 },[anchorSelector]);
 return <><template ref={marker}/>{createPortal(
  <aside ref={tip} className="pp-classroom-control-tooltip pp-context-tip" aria-label={t('onboarding.contextTip')}>
   <div><p>{children}</p>{action}</div>
   <button className="pp-context-tip-close" type="button" aria-label={t('teacherIntro.close')} onClick={onDismiss}>×</button>
  </aside>,document.body)}</>;
}
