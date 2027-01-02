import {createRoot} from 'react-dom/client';
import {useState} from 'react';
// Load the same global theme contract as the production teacher shell.
import '../../../legacy/css/style.p0-20261214.css';
import '../../../legacy/css/classroom-redesign.css';
import '../../../legacy/css/design-system.css';
import {MaterialBuilder} from '../../src/builder/MaterialBuilder';
import {blankPlan,type Block} from '../../src/planning/model';
import type {PlanRow} from '../../src/planning/api';
import type {StudioRepository} from '../../src/materials/repository';
import {setLanguage,type Language} from '../../src/i18n';
import '../../src/materials/materials-library.css';

const query=new URLSearchParams(location.search);
const initialLanguage:Language=query.get('lang')==='ru'?'ru':query.get('lang')==='pl'?'pl':'en';
setLanguage(initialLanguage);
const scope='demo-media-source-v1';
const plan=blankPlan();plan.title='Media links · Demo';plan.framework='Custom';plan.stages[0].name='Presentation';
const block=(id:string,title:string):Block=>({id,stage:plan.stages[0].id,title,type:'video',instructions:'',content:'Listen or watch the example.',items:[],objectives:[],role:'presentation',scope:'lesson',minutes:5});
plan.blocks=[
 {...block('drive-audio','Google Drive audio'),externalMedia:[{id:'audio',kind:'audio',url:'https://drive.google.com/file/d/synthetic-example/view?resourcekey=demo',caption:''}]} as Block,
 {...block('direct-video','Direct video'),externalMedia:[{id:'video',kind:'video',url:'https://example.test/lesson-video.mp4?source=demo',caption:''}]} as Block,
 {...block('youtube','YouTube video'),mediaLinks:[{id:'yt',videoId:'DemoVideo01',caption:''}]} as Block,
 {...block('uploaded','Uploaded audio'),mediaFiles:[{id:'file',name:'sample.wav',mime:'audio/wav',kind:'audio',caption:''}]} as Block,
 {...block('legacy-youtube','Legacy video'),content:'https://youtu.be/DemoVideo01?t=5'} as Block,
];
// A local synthetic file for the upload case. No storage requests or real media.
async function seedFile(){
 const db=await new Promise<IDBDatabase>((resolve,reject)=>{const r=indexedDB.open('mec:local-preview-media:v1',1);r.onupgradeneeded=()=>r.result.createObjectStore('media',{keyPath:['scope','id']});r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
 const bytes=new ArrayBuffer(44+1600),d=new DataView(bytes);
 for(const [offset,label] of [[0,'RIFF'],[8,'WAVE'],[12,'fmt '],[36,'data']] as const)for(let i=0;i<label.length;i++)d.setUint8(offset+i,label.charCodeAt(i));
 d.setUint32(4,bytes.byteLength-8,true);d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,1,true);d.setUint32(24,8000,true);d.setUint32(28,16000,true);d.setUint16(32,2,true);d.setUint16(34,16,true);d.setUint32(40,bytes.byteLength-44,true);
 await new Promise<void>((resolve,reject)=>{const tx=db.transaction('media','readwrite');tx.objectStore('media').put({scope,id:'file',blob:new Blob([bytes],{type:'audio/wav'})});tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);});
 db.close();
}
const initial:PlanRow={id:'demo-media-links',teacher_id:'demo',body:plan,revision:1,updated_at:new Date().toISOString()};
let saved=initial;
try{const old=sessionStorage.getItem(scope);if(old)saved=JSON.parse(old);}catch{}
const repository:StudioRepository={recoveryKey:scope,library:async()=>({drafts:[saved],versions:[]}),loadMaterial:async()=>saved,savePlan:async(_id,next,revision)=>{saved={...saved,body:structuredClone(next),revision:revision+1,updated_at:new Date().toISOString()};sessionStorage.setItem(scope,JSON.stringify(saved));return saved;}};
function Fixture(){
 const [dark,setDark]=useState(true),[lang,setLang]=useState(initialLanguage);
 function theme(){const next=!dark;document.documentElement.dataset.theme=next?'dark':'light';setDark(next);}
 return <div id="teacher-app"><div id="tab-materials"><div id="classroom-materials-root"><div className="ml-preview local-materials-preview ml-builder-host" data-theme={dark?'dark':'light'} style={{minHeight:'100vh',padding:12,boxSizing:'border-box'}}>
 <div style={{display:'flex',gap:10,alignItems:'center',marginBottom:8,flexWrap:'wrap'}}><strong>Demo · Synthetic links</strong><button type="button" onClick={theme}>Theme</button><select aria-label="RU / EN / PL" value={lang} onChange={e=>{const value=e.target.value as Language;setLang(value);setLanguage(value);}}><option value="en">EN</option><option value="pl">PL</option><option value="ru">RU</option></select></div>
 <MaterialBuilder row={saved} repository={repository} folderTitle="Demo" onBack={()=>{}} onLegacy={()=>{}} navigation={{folder:null,material:saved.id,exercise:query.get('exercise')||'drive-audio',preview:query.get('preview')==='1'}}/>
 </div></div></div></div>;
}
void seedFile().then(()=>createRoot(document.getElementById('root')!).render(<Fixture/>));
