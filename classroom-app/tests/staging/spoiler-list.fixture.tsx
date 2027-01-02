import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {FormattedText} from '../../src/builder/textFormatting';
import {blockExchangeMarkdown} from '../../src/exchange/inlineMarkdown';
import '../../src/materials/materials-library.css';
import '../../src/builder/builder.css';
import '../../src/builder/preview-shared.css';
import '../../src/builder/editor-and-role.css';

const samples=[
 'Yesterday we finished the project, checked the final report and sent the summary to our team. These actions happened one after another.',
 'I was writing a message when the meeting started.',
 'The shop was closing when we arrived, so we decided to come back the following morning.',
 'We left the house at noon.',
];
const text='**Sample answers**\n\n'+samples.map((s,i)=>(i+5)+'. ||'+s+'||').join('\n')+'\n\nA short inline spoiler: ||example||.\n\n- ||A bulleted spoiler that also wraps when the reading area is narrow.||';
function Fixture(){
 const [dark,setDark]=useState(true);
 return <div className="local-materials-preview ml-preview" data-theme={dark?'dark':'light'} style={{minHeight:'100vh',padding:12,boxSizing:'border-box',fontFamily:'system-ui,sans-serif'}}>
 <div style={{display:'flex',gap:12,alignItems:'center',marginBottom:8}}><strong>Demo · Sample answers</strong><button type="button" onClick={()=>{document.documentElement.dataset.theme=dark?'light':'dark';setDark(v=>!v);}} style={{background:'var(--card)',color:'var(--ink)',border:'1px solid var(--line)',borderRadius:8,padding:'6px 12px'}}>Theme</button></div>
 <div className="mb-builder mb-student-preview" style={{maxWidth:720,margin:'0 auto'}}>
  <div className="mb-student-card" style={{background:'var(--card)',border:'1px solid var(--line)',borderRadius:12,padding:'12px'}}>
   <div className="mb-student-body" style={{fontSize:20,lineHeight:1.55}}><div className="mb-student-text" data-spoiler-list-example><FormattedText text={text} html={blockExchangeMarkdown(text)?.html}/></div></div>
  </div>
 </div>
 </div>;
}
createRoot(document.getElementById('root')!).render(<Fixture/>);
