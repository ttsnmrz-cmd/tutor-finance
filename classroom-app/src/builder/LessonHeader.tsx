import {useState,type ReactNode,type HTMLAttributes} from 'react';
import {t} from '../i18n';

type Heading={
 title:string;
 titleControl:ReactNode;
 breadcrumb:ReactNode;
 section?:string;
 cefr?:string;
 duration:number;
 collapsed?:boolean;
 extra?:ReactNode;
};

export function LessonHeader({heading,children,className,...props}:HTMLAttributes<HTMLDivElement>&{heading?:Heading}){
 if(!heading)return <div className={className} {...props}>{children}</div>;
 const {title,titleControl,breadcrumb,section,cefr,duration,collapsed,extra}=heading;
 return <div className={className+' pp-lesson-header'} {...props}>
  <div className="mb-preview-heading-row pp-lesson-heading">
   <div className="pp-lesson-heading-copy">
    <h1 title={title}>{titleControl}</h1>
    {!collapsed&&<LessonPath>
     {breadcrumb}{section&&<span title={section}>{section}</span>}
     {cefr&&<span>· {cefr}</span>}
     {duration>0&&<span>· {duration} {t('calendar.minutes')}</span>}
    </LessonPath>}
   </div>
   {extra}
  </div>
  {children}
 </div>;
}

function LessonPath({children}:{children:ReactNode}){
 const [open,setOpen]=useState(false);
 const label=t('materials.breadcrumbs');
 return <div className="pp-lesson-path" data-open={open}
  onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setOpen(false);}}
  onKeyDown={e=>{if(e.key==='Escape'){setOpen(false);e.currentTarget.querySelector('button')?.focus();}}}>
  <button type="button" aria-expanded={open} title={label} aria-label={label} onClick={()=>setOpen(!open)}>
   <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>
  </button>
  <div className="pp-lesson-breadcrumb">{children}</div>
 </div>;
}
