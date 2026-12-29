import {createRoot} from 'react-dom/client';
import raw from '../../../docs/profiprofit-exchange-v1.fixture.json?raw';
import {appendExercises,parseExchange} from '../../src/exchange/model';
import {ExerciseTextEditor} from '../../src/builder/ExerciseTextEditor';
import {TypedGapPreview} from '../../src/builder/TypedGapExercise';
import {sanitizeHtml,storedHtml} from '../../src/builder/textFormatting';

const key='fixture-dialogue-numbering';
const base=parseExchange(raw);
if(base.kind!=='lesson')throw Error('Missing fixture lesson');
const {plan}=base;
const items=['was','is'].map(expected=>({prompt:expected,expected}));
const input={...plan.blocks[0],editorFormatting:undefined,type:'gaps' as const,choiceMode:'typed' as const,
 content:'5. A: It ____ cold.\nB: Yesterday.\n6. A: It ____ warm.\nB: Today.',items};
const saved=sessionStorage.getItem(key);
const data=parseExchange(saved??JSON.stringify({format:'profiprofit-exchange',version:1,kind:'exercises',blocks:[input]}));
const lesson=data.kind==='lesson'?data.plan:appendExercises(plan,plan.stages[0].id,data.blocks);
const block=lesson.blocks.at(-1)!;
const rich=block.editorFormatting!.content;
function save(){
 rich.html=storedHtml(document.querySelector<HTMLElement>('.mb-rich-input')!);
 sessionStorage.setItem(key,JSON.stringify({format:'profiprofit-exchange',version:1,kind:'lesson',plan:lesson}));
}
if(sanitizeHtml('<ol start="5" onclick="bad()"></ol><ol start="5x"></ol><ul start="6"></ul>')!=='<ol start="5"></ol><ol></ol><ul></ul>')throw Error('Unsafe list attributes');
createRoot(document.getElementById('root')!).render(<>
 <h2>Builder</h2>
 <ExerciseTextEditor label="Builder" value={block.content} html={rich.html} onChange={()=>{}}/>
 <button onClick={save}>Save fixture</button>
 <button onClick={()=>{sessionStorage.removeItem(key);location.reload();}}>Import again</button>
 <p>{saved?'Reopened from session storage':'Imported from Markdown'}</p>
 <h2>Student Preview</h2>
 <TypedGapPreview block={block}/>
</>);
