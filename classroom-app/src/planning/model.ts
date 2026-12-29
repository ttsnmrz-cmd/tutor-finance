export type Framework='PPP'|'TTT'|'TBL'|'Guided Discovery'|'Custom';
export const frameworks:{id:Framework;name:string;description:string}[]=[{id:'PPP',name:'PPP · Presentation, Practice, Production',description:'Для новой лексики или грамматики: знакомство в контексте → практика с опорами → самостоятельное применение.'},{id:'TTT',name:'TTT · Test, Teach, Test',description:'Для повторения и пробелов: диагностическое задание → разбор трудностей → новое задание для проверки. Test не обязательно означает экзамен.'},{id:'TBL',name:'Task-Based Learning',description:'Для общения через практическую задачу: принять решение, договориться или решить проблему, затем разобрать нужный язык.'},{id:'Guided Discovery',name:'Guided Discovery',description:'Самостоятельное выявление языковых закономерностей на основе примеров.'},{id:'Custom',name:'Custom',description:'Своя последовательность этапов под цель урока. Цели, время и итоговая проверка остаются видимыми.'}];
export type Objective={id:string;text:string;criterion:string};
export type Item={prompt:string;boardTone?:import('../builder/boardStyle').BoardTone;hintIcon?:string;options?:string[];expected?:string;gapSize?:'short'|'long'|'multiline'};
export type Block={freeBoard?:boolean;boardCheck?:boolean;boardPattern?:typeof import('../builder/boardStyle').patterns[number];boardBackground?:boolean;matchingPictures?:boolean;id:string;stage:string;title:string;teacherNote?:string;hiddenFromStudent?:boolean;reserveForLesson?:boolean;reserveRevealedForLesson?:boolean;freeOrdering?:boolean;type:'text'|'questions'|'matching'|'true_false'|'gaps'|'video'|'ranking'|'writing';instructions:string;content:string;items:Item[];objectives:string[];role:'presentation'|'practice'|'assessment';scope:'lesson'|'homework'|'reserve';minutes:number};
export type Stage={id:string;name:string;purpose:string;minutes:number;notes:string;reflection:boolean;homework:boolean};
export const coverIcons=['auto', 'none', 'chat', 'swap', 'pin', 'book', 'target', 'headphones', 'pencil', 'clock', 'star', 'heart', 'globe', 'camera', 'music', 'check', 'eye', 'flag', 'play', 'lightbulb', 'calendar', 'person'] as const;
export type LessonCover={
 phrases?:string[];
 goalIcons?:string[];
 highlight?:string;
 intro?:string;
 goals?:string[];
 image?:{id:string;name:string;alt?:string;width?:number};
};
export type Plan={schemaVersion:1;lessonCover?:LessonCover;lessonCoverAsset?:import('../builder/galleryStorage').GalleryImage;readiness?:'draft'|'ready';title:string;cefr:string;age:string;duration:number;framework:Framework;vocabulary:string;grammar:string;outcomes:string;objectives:Objective[];stages:Stage[];blocks:Block[];source?:string};
const names:Record<Framework,string[]>= {PPP:['Warm-up / Lead-in','Presentation','Controlled Practice','Freer Practice / Production','Cool-down / Reflection','Homework'],TTT:['Lead-in','Initial task','Language analysis','Targeted practice','Final task','Reflection'],TBL:['Pre-task','Main task','Planning','Report','Language focus','Reflection'],'Guided Discovery':['Warm-up / Lead-in','Context & Exposure','Guided Discovery','Clarification','Controlled Practice','Freer Practice / Production'],Custom:['Introduction','Main task','Reflection']};
export function stagesFor(framework:Framework,duration:number):Stage[]{const rows=names[framework],weights=framework==='PPP'?[10,15,12,18,5,0]:framework==='Custom'?[10,45,5]:[5,12,10,12,16,5];let assigned=0;const last=framework==='PPP'?rows.length-2:rows.length-1;return rows.map((name,i)=>{const homework=name==='Homework',minutes=homework?0:i===last?duration-assigned:Math.round(duration*weights[i]/60);assigned+=minutes;return{id:crypto.randomUUID(),name,purpose:'',minutes,notes:'',reflection:/Reflection/.test(name),homework};});}
export function defaultLessonDuration(){
 return typeof window==='undefined'?60:(window as Window & {getTeacherLessonDuration?:()=>number}).getTeacherLessonDuration?.()??60;
}
export function blankPlan():Plan{return{schemaVersion:1,title:'New lesson',cefr:'B2',age:'Adults',duration:defaultLessonDuration(),framework:'PPP',vocabulary:'',grammar:'',outcomes:'',objectives:[{id:crypto.randomUUID(),text:'',criterion:''}],stages:[{id:crypto.randomUUID(),name:'Warm-up / Lead-in',purpose:'',minutes:0,notes:'',reflection:false,homework:false}],blocks:[]};}
export const blockTypes:Block['type'][]=['text','questions','matching','true_false','gaps','video','ranking','writing'];
export function isPlan(p:any):p is Plan{return p?.schemaVersion===1&&typeof p.title==='string'&&Array.isArray(p.stages)&&Array.isArray(p.blocks)&&Array.isArray(p.objectives);}
