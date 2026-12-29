import {useLayoutEffect,useRef,type ReactNode,type RefObject} from 'react';
import {createPortal} from 'react-dom';
import {t} from '../i18n';
import {classroomTooltipPosition} from './classroomTooltips';
import './context-tip.css';

export function ContextTip({children,onDismiss,anchor,anchorSelector,preferBelow=false}:{children:ReactNode;onDismiss:()=>void;anchor:RefObject<HTMLElement|null>;anchorSelector?:string;preferBelow?:boolean}){
 const tip=useRef<HTMLElement>(null);
 const dismiss=useRef(onDismiss);
 dismiss.current=onDismiss;
 useLayoutEffect(()=>{
  const panel=tip.current,node=anchorSelector?anchor.current?.querySelector(anchorSelector):anchor.current;
  if(!panel||!node)return;
  const place=()=>{
   const r=node.getBoundingClientRect();
   const visible=r.width>0&&r.height>0&&r.bottom>0&&r.top<innerHeight&&r.right>0&&r.left<innerWidth;
   panel.style.visibility=visible?'visible':'hidden';
   if(!visible)return;
   const {side,left,top}=classroomTooltipPosition(r,panel.offsetWidth,panel.offsetHeight,innerWidth,innerHeight,false,preferBelow);
   panel.dataset.side=side;
   panel.style.left=left+'px';
   panel.style.top=top+'px';
   panel.style.setProperty('--pp-context-caret',Math.max(14,Math.min(panel.offsetWidth-14,(r.left+r.right)/2-left))+'px');
  };
  const key=(e:KeyboardEvent)=>{if(e.key==='Escape'&&!e.defaultPrevented&&panel.style.visibility==='visible'&&!document.querySelector('dialog[open]'))dismiss.current();};
  const observer=new ResizeObserver(place);
  observer.observe(panel);
  observer.observe(node);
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
 },[anchor,anchorSelector,preferBelow]);
 return createPortal(
  <aside ref={tip} className="pp-classroom-control-tooltip pp-context-tip" aria-label={t('onboarding.contextTip')}>
   <p>{children}</p>
   <button className="pp-context-tip-close" type="button" aria-label={t('teacherIntro.close')} onClick={onDismiss}>×</button>
  </aside>,document.body);
}
