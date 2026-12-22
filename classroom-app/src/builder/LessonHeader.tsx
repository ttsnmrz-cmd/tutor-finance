import {type ReactNode,type HTMLAttributes} from 'react';
import {t} from '../i18n';

type Heading={
 title:string;
 titleControl:ReactNode;
 breadcrumb:ReactNode;
 section?:string;
 cefr?:string;
 duration:number;
 extra?:ReactNode;
};

export function LessonHeader({heading,children,className,...props}:HTMLAttributes<HTMLDivElement>&{heading?:Heading}){
 if(!heading)return <div className={className} {...props}>{children}</div>;
 const {title,titleControl,breadcrumb,section,cefr,duration,extra}=heading;
 return <div className={className+' pp-lesson-header'} {...props}>
  <div className="mb-preview-heading-row pp-lesson-heading">
   <div className="pp-lesson-heading-copy">
    <h1 title={title}>{titleControl}</h1>
    <div className="pp-lesson-breadcrumb">
     {breadcrumb}{section&&<span title={section}>{section}</span>}
     {cefr&&<span>· {cefr}</span>}
     {duration>0&&<span>· {duration} {t('calendar.minutes')}</span>}
    </div>
   </div>
   {extra}
  </div>
  {children}
 </div>;
}
