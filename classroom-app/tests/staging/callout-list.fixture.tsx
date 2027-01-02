import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {RichTextField} from '../../src/builder/RichTextField';
import {FormattedText,editableText} from '../../src/builder/textFormatting';
import {setLanguage} from '../../src/i18n';
import '../../../legacy/css/design-system.css';
import '../../../legacy/css/classroom-redesign.css';
import '../../src/materials/materials-library.css';
import '../../src/builder/builder.css';
import '../../src/builder/preview-shared.css';
import '../../src/builder/editor-and-role.css';
import '../../src/builder/preview-layout.css';

const params=new URLSearchParams(location.search);
const lang=params.get('lang');setLanguage(lang==='ru'||lang==='pl'?lang:'en');
let theme=params.get('theme')==='dark'?'dark':'light';document.documentElement.dataset.theme=theme;document.body.style.background='var(--bg)';
const samples:Record<string,string>={
 whole:'<p><strong>Useful language</strong></p><ul><li>The goal of the project was…</li><li>The tool helps people…</li><li>My role in the team was…</li><li>During the project, we…</li><li>We learned that…</li><li>To address the issue, we…</li></ul>',
 ordered:'<p>First paragraph.</p><ol start="5"><li>First example</li><li>Second example</li><li>Third example</li></ol><p>Following paragraph.</p>',
 partial:'<p>Start here.</p><ol start="5"><li>First example</li><li>Second example</li><li>Third example</li></ol><p>Following paragraph.</p>',
 blank:'<p>First paragraph.</p><ul><li>First example</li><li><strong>Second example</strong></li><li><br></li></ul><p>Following paragraph.</p>',
 nested:'<p>First paragraph.</p><ul><li>A parent item<ul><li>A nested <em>example</em></li></ul></li></ul>',
};
const html=samples[params.get('sample')||'whole']||samples.whole;
const container=document.createElement('div');container.innerHTML=html;
const initial={value:editableText(container),html};
function Fixture(){
 const [saved,setSaved]=useState(initial),[preview,setPreview]=useState(false),[revision,setRevision]=useState(0),[dark,setDark]=useState(theme==='dark');
 return <div id="classroom-materials-root" className="local-materials-preview ml-preview" data-theme={dark?'dark':'light'} style={{minHeight:'100vh',padding:12,boxSizing:'border-box',fontFamily:'system-ui,sans-serif',background:'var(--bg)',color:'var(--ink)'}}>
  <div style={{maxWidth:820,margin:'0 auto'}}><div className="mb-builder ml-builder-host"><div style={{display:'flex',gap:12,flexWrap:'wrap',marginBottom:12}}><button type="button" onClick={()=>{theme=dark?'light':'dark';document.documentElement.dataset.theme=theme;setDark(v=>!v);}}>Theme</button><button type="button" onClick={()=>{setPreview(false);setRevision(v=>v+1);}}>Reopen</button><button type="button" onClick={()=>setPreview(v=>!v)}>Preview</button><button type="button" onClick={()=>{setSaved(initial);setPreview(false);setRevision(v=>v+1);}}>Reset</button></div>
  {preview?<div className="mb-student-preview"><div className="mb-student-text mb-student-body" data-callout-preview><FormattedText text={saved.value} html={saved.html}/></div></div>:<RichTextField key={revision} label="Text" value={saved.value} html={saved.html} onChange={(value,html)=>setSaved({value,html})} readingPaste/>}
  <output id="saved" hidden>{JSON.stringify(saved)}</output></div></div>
 </div>;
}
createRoot(document.getElementById('root')!).render(<Fixture/>);
