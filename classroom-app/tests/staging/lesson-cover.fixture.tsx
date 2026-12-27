// Local staging only. No Supabase client, live credentials or media provider.
import {createRoot} from 'react-dom/client';
import {useState} from 'react';
import {MaterialSettings} from '../../src/builder/MaterialSettings';
import {ExercisePreview} from '../../src/builder/ExercisePreview';
import {CoverSlide} from '../../src/builder/LessonCover';
import {setLanguage,normalizeLanguage} from '../../src/i18n';
import {importedPlan,parseExchange} from '../../src/exchange/model';
import '../../src/materials/materials-library.css';
import '../../src/builder/builder.css';
import '../../src/builder/preview-layout.css';
import fixture from '../../../docs/profiprofit-exchange-v1.fixture.json';

const params=new URLSearchParams(location.search);
setLanguage(normalizeLanguage(params.get('lang')||'en'));
document.documentElement.dataset.theme=params.get('theme')==='dark'?'dark':'light';
const value=parseExchange(JSON.stringify(fixture));
if(value.kind!=='lesson')throw Error('Missing fixture');
const initial=importedPlan(value.plan);
if(params.has('legacy'))delete initial.lessonCover;

function Demo(){
 const [plan,setPlan]=useState(initial);
 const [mode,setMode]=useState(params.get('mode')||'settings');
 if(mode==='waiting')return <CoverSlide plan={plan}/>;
 if(mode==='preview')return <ExercisePreview builderPreview plan={plan} selected={plan.blocks[0].id} scopeKey="fixture:preview-workspace:150" onBack={()=>setMode('settings')}/>;
 return <div className="mb-builder"><button id="preview" onClick={()=>setMode('preview')}>Preview</button>
 <MaterialSettings plan={plan} onChange={setPlan} notesKey="fixture:150" onSave={()=>{}} saveStatus=""/></div>;
}
createRoot(document.getElementById('root')!).render(<Demo/>);
