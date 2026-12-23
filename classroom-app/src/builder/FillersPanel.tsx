import {BuilderDropdown,DropdownChevron} from './BuilderDropdown';
import {ItemMenu,LibraryTools} from '../materials/LibraryTools';
import {useTrashMove} from '../materials/MaterialTrash';
import {useState,useEffect,useRef,useCallback} from 'react';
import {bingoRoundComplete,MAX_MISTAKES} from './plannedGame';
import {supabase} from '../supabase';
import {t} from '../i18n';
import {Bingo,newBingo,type BingoState} from './Bingo';
import {isPicture} from './vocabularyModel';
import {VocabularySets} from './VocabularySets';
import {FillerCelebration} from './FillerCelebration';
import './fillers.css';
import {PuzzleEditor} from './PuzzleEditor';
import {WordPuzzle} from './WordPuzzle';
import {newPuzzle,type Puzzle} from './wordPuzzle';
import {resolveFillerBank,isQuestionGame} from './fillerQuestionDefaults';

type FillerKind='puzzle'|'code'|'dice'|'would'|'question'|'memory'|'roll'|'missing'|'bingo';
const gamePaths={
 dice:'M5 4h11a2 2 0 0 1 2 2v4M3 6a2 2 0 0 1 2-2M3 6v11a2 2 0 0 0 2 2h5M7 8h.1M7 15h.1M14 8h.1M12 16l3 3 6-7',
 would:'M3 8h18l-4-4m4 4-4 4M21 16H3l4 4m-4-4 4-4',
 question:'M21 14a4 4 0 0 1-4 4H9l-6 4V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4zM10 8a2 2 0 1 1 3 1.7q-1 .6-1 1.8M12 14h.01',
 memory:'M3 4h8v13H3zM14 7h7v13h-7zM6 10h2m9 3h1',
 roll:'M6 3h12a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3zM7 7h.1M17 7h.1M12 12h.1M7 17h.1M17 17h.1',
 missing:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM15 16a2 2 0 1 1 3 1.7l-1 1M17 21h.1',
 bingo:'M3 3h18v18H3zM9 3v18m6-18v18M3 9h18M3 15h18M5 5l2 2m4 4 2 2m4 4 2 2',
 code:'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3M12 14v3',
 puzzle:'M4 5h5a3 3 0 1 1 6 0h4v5a3 3 0 1 1 0 6v5h-5a3 3 0 1 0-6 0H4v-5a3 3 0 1 0 0-6z',
 restart:'M3 5v6h6M3 11a9 9 0 1 1 2 7',
 settings:'M10 2h4l.6 2.7 2 .9 2.5-1.1 2 3.5-2 1.9v4.2l2 1.9-2 3.5-2.5-1.1-2 .9L14 22h-4l-.6-2.7-2-.9-2.5 1.1-2-3.5 2-1.9V9.9L2.9 8l2-3.5 2.5 1.1 2-.9zM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
 info:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 7.5h.01M11 11h1v5h1',
};
function GameIcon({name}:{name:keyof typeof gamePaths}){
 return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={gamePaths[name]}/></svg>;
}
const questions=[
 'What made you smile today?','What would you do with one completely free day?','What is something you are really good at?','What is the best thing about your week?','If you could learn any skill instantly, what would it be?','What is one thing you would like to change about your daily routine?'
];
const woulds=[
 ['live by the sea','live in the mountains'],['travel to the past','travel to the future'],['always be 10 minutes early','always be 20 minutes late'],['give up your phone for a week','give up sweets for a month'],['be able to fly','be able to become invisible'],['work four long days','work five short days']
];
const dice=[
 'Name 3 things connected with today’s topic.','Describe something without saying its name.','Ask your teacher a question.','Make a sentence using a word from today’s lesson.','Tell a short story in 30 seconds.','Choose one new word and explain it in English.'
];
const pick=<T,>(items:T[],old?:T)=>{const pool=items.length>1?items.filter(x=>x!==old):items;return pool[Math.floor(Math.random()*pool.length)]||items[0];};

const themes:Record<string,string[][]>={Animals:[['dog','🐶'],['cat','🐱'],['frog','🐸'],['bird','🐦'],['fish','🐟'],['rabbit','🐰'],['horse','🐴'],['duck','🦆']],Food:[['apple','🍎'],['banana','🍌'],['bread','🍞'],['cheese','🧀'],['carrot','🥕'],['egg','🥚'],['pizza','🍕'],['pear','🍐']],Transport:[['car','🚗'],['bus','🚌'],['train','🚆'],['plane','✈️'],['bike','🚲'],['boat','⛵'],['truck','🚚'],['taxi','🚕']],School:[['book','📕'],['pencil','✏️'],['scissors','✂️'],['backpack','🎒'],['ruler','📏'],['pen','🖊️'],['computer','💻'],['globe','🌍']]};
type MissingState={theme:string;pairs:string[][];pool:string[][];hidden:number;phase:'study'|'guess'|'answer'};
function cardPairs(pairs:string[][]){return pairs.map(([word,image,translation])=>[word,image||translation||word]);}
function newMissing(theme='Animals',pool=themes[theme]||themes.Animals,count=6):MissingState{const pairs=[...pool];for(let i=pairs.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[pairs[i],pairs[j]]=[pairs[j],pairs[i]];}const selected=pairs.slice(0,count);return {theme,pairs:selected,pool,hidden:Math.floor(Math.random()*selected.length),phase:'study'};}
const rules:Record<FillerKind,string>={puzzle:'Combine the clues or fill the missing letters. Tap a blank to correct it, then check your answer.',code:'Use the alphabet key to decode the secret word. Type one letter in each box below its number.',bingo:'Call words aloud. Mark matching cells. Complete a line or the whole board.',dice:'Roll the die and complete the challenge.',roll:'Roll the die to choose a number from 1 to 6. Use it for any speaking task or game.',would:'Choose one option and explain why.',question:'Answer the question in English.',memory:'Turn over two cards. Match each word to its picture.',missing:'Show the pictures and give the student time to remember them. Hide one picture and ask the student to name it in English. Reveal the answer to check.'};
type MemoryCard={word:string;picture:string;image:boolean};
type MemoryState={theme:string;count:number;cards:MemoryCard[];open:number[];matched:number[];moves:number;customPairs?:string[][]};
function newMemory(theme='Animals',count=5,customPairs?:string[][]):MemoryState{const pairs=customPairs||themes[theme]||themes.Animals;count=Math.min(count,pairs.length);const cards=pairs.slice(0,count).flatMap(([word,picture])=>[{word,picture,image:false},{word,picture,image:true}]);for(let i=cards.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[cards[i],cards[j]]=[cards[j],cards[i]];}return {theme,count,cards,open:[],matched:[],moves:0,customPairs};}
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const codeSets:Record<string,string[]>={Animals:['PARROT','PANTHER','RABBIT','HORSE','MONKEY'],Food:['HONEY','CABBAGE','APPLE','SAUSAGE','NUTS'], 'Daily Routine':['WAKE','WASH','READ','PLAY','SLEEP']};
type CodeState={theme:string;words:string[];hard:boolean;key:string;index:number;answer:string;checked:boolean;hint:boolean};
function newCode(theme='Animals',words=codeSets[theme],hard=false):CodeState{const key=alphabet.split('');if(hard)for(let i=25;i>0;i--){const j=Math.floor(Math.random()*(i+1));[key[i],key[j]]=[key[j],key[i]];}return {theme,words,hard,key:key.join(''),index:0,answer:'',checked:false,hint:false};}
function CodeGame({code,studentMode,showSettings,onChange}:{code:CodeState;studentMode:boolean;showSettings:boolean;onChange:(c:CodeState)=>void}){
 const [custom,setCustom]=useState(''),[setsOpen,setSetsOpen]=useState(false),[setError,setSetError]=useState('');const word=code.words[code.index]||'';const correct=!!word&&code.checked&&code.answer===word;
 const letterInputs=useRef<Array<HTMLInputElement|null>>([]);
 function focusLetter(index:number){const input=letterInputs.current[index];if(input){input.focus();input.select();}}
 function setLetters(index:number,value:string){
  const letters=value.toUpperCase().replace(/[^A-Z]/g,'').slice(0,word.length-index);
  if(value&&!letters)return;
  const cells=Array.from({length:word.length},(_,i)=>code.answer[i]||' ');
  if(letters){for(let i=0;i<letters.length;i++)cells[index+i]=letters[i];}
  else cells[index]=' ';
  onChange({...code,answer:cells.join('').trimEnd(),checked:false});
  if(letters)focusLetter(Math.min(index+letters.length,word.length-1));
 }

 return <div className="mb-code-game">
 {!studentMode&&<div hidden={!showSettings} className="mb-filler-settings mb-filler-config" style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'center'}}><select aria-label="Word set" value={code.theme} onChange={e=>onChange(newCode(e.target.value,codeSets[e.target.value],code.hard))}>{Object.keys(codeSets).map(t=><option key={t}>{t}</option>)}{!Object.keys(codeSets).includes(code.theme)&&<option value={code.theme} disabled>{code.theme}</option>}</select><select aria-label="Difficulty" value={code.hard?'hard':'easy'} onChange={e=>onChange(newCode(code.theme,code.words,e.target.value==='hard'))}><option value="easy">Easy</option><option value="hard">Hard</option></select><button onClick={()=>setSetsOpen(!setsOpen)}>{t('game.sets')} {setsOpen?'▴':'▾'}</button>{setsOpen&&<div style={{flexBasis:'100%'}}><VocabularySets onPlay={set=>{const words=[...new Set(set.pairs.map(p=>p[0].trim().toUpperCase()).filter(w=>/^[A-Z]{1,24}$/.test(w)))];if(!words.length){setSetError('This set has no compatible English words.');return;}setSetError('');onChange(newCode(set.name,words,code.hard));setSetsOpen(false);}}/>{setError&&<p role="alert">{setError}</p>}</div>}<details className="mb-filler-custom" style={{flexBasis:'100%'}}><summary>Custom words</summary><textarea rows={4} value={custom} onChange={e=>setCustom(e.target.value)} placeholder="One English word per line" style={{width:'100%',boxSizing:'border-box',padding:12,border:'1px solid var(--line)',borderRadius:10,background:'var(--card)',color:'var(--ink)'}}/><button disabled={!custom.split(/\s+/).some(w=>/^[a-z]{1,24}$/i.test(w))} onClick={()=>{const words=[...new Set(custom.toUpperCase().split(/\s+/).filter(w=>/^[A-Z]{1,24}$/.test(w)))];if(words.length)onChange(newCode('Custom',words,code.hard));}}>Start</button></details></div>}
 <div className="mb-code-heading"><strong>🔐 Decode the secret word!</strong><span className="mb-code-counter">{code.index+1} / {code.words.length}</span></div>
 <div className="mb-code-alphabet">{alphabet.split('').map(letter=><div key={letter} className="mb-code-key"><strong>{letter}</strong><div style={{opacity:.8}}>{code.key.indexOf(letter)+1}</div></div>)}</div>
 <p className="mb-code-instruction">{document.documentElement.lang.startsWith('ru')?'Введи букву в каждую клетку под числом.':'Type one letter in each box below its number.'}</p>
 <div role="group" aria-label="Secret word" className="mb-code-answer" data-correct={correct} key={code.index+':'+word}>{word.split('').map((letter,i)=><div key={i} className="mb-code-letter"><strong>{code.key.indexOf(letter)+1}</strong><input className="mb-code-input" ref={el=>{letterInputs.current[i]=el;}} aria-label={'Letter '+(i+1)+' of '+word.length+', code '+(code.key.indexOf(letter)+1)} autoComplete="off" autoCapitalize="characters" spellCheck={false} value={(code.answer[i]||'').trim()} onFocus={e=>e.currentTarget.select()} onChange={e=>setLetters(i,e.currentTarget.value)} onPaste={e=>{e.preventDefault();const pasted=e.clipboardData.getData('text');if(pasted)setLetters(i,pasted);}} onKeyDown={e=>{if(e.nativeEvent.isComposing)return;if(e.key==='Enter'){e.preventDefault();onChange({...code,checked:true});}else if(e.key==='Backspace'){e.preventDefault();if((code.answer[i]||'').trim())setLetters(i,'');else if(i>0){setLetters(i-1,'');focusLetter(i-1);}}else if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();focusLetter(Math.max(0,Math.min(word.length-1,i+(e.key==='ArrowLeft'?-1:1))));}}} style={{boxSizing:'border-box',width:'100%',minWidth:0,minHeight:44,padding:4,textAlign:'center',fontSize:24,fontWeight:600,border:'2px solid var(--purple)',borderRadius:8,background:'var(--card)',color:'var(--ink)'}}/></div>)}</div>
 <div className="mb-code-controls">
 <div className="mb-code-actions"><button type="button" aria-label="Reset current word" title="Reset current word" onClick={()=>onChange({...code,answer:'',checked:false,hint:false})}>↻</button><button type="button" onClick={()=>onChange({...code,hint:true})}>Hint</button><button type="button" className="mb-filler-primary" onClick={()=>onChange({...code,checked:true})}>Check</button></div>
 {!studentMode&&<div className="mb-code-next"><button type="button" className={correct?'mb-filler-primary':''} disabled={code.index+1>=code.words.length} onClick={()=>onChange({...code,index:code.index+1,answer:'',checked:false,hint:false})}>Next word →</button></div>}
 </div>
 <div className="mb-code-feedback">
  <FillerCelebration success={correct}/>
  {code.hint&&<div role="status">First letter: {word[0]}</div>}
  {code.checked&&<strong className={correct?'mb-filler-success':'mb-code-retry'} role="status">{correct?'🎉 Excellent! You cracked the code!':'Try again, detective!'}</strong>}
 </div>
 </div>;
}
export type FillerState={kind:FillerKind;question:string;would:string[];roll:number;diceChallenge?:string;memory?:MemoryState;missing?:MissingState;bingo?:BingoState;puzzle?:Puzzle;code?:CodeState};

export function applyFillerBingoTurn(state:FillerState,turn:Partial<BingoState>|null|undefined):FillerState {
 const bingo=state.bingo;
 if(state.kind!=='bingo'||!bingo||turn?.round!==bingo.round)return state;
 const called=bingo.called??[],mistakes=bingo.studentMistakes??0;
 if(bingoRoundComplete(called,bingo.pool,bingo.student,bingo.studentMarks,bingo.finished,mistakes)
  ||!Array.isArray(turn.called)||turn.called.length!==called.length
  ||!turn.called.every((word,i)=>word===called[i])||!Array.isArray(turn.studentMarks))return state;
 const latest=called.at(-1),correct=bingo.student.findIndex(pair=>pair[0]===latest);
 if(correct>=0&&turn.studentMarks.includes(correct)&&!bingo.studentMarks.includes(correct)){
  return {...state,bingo:{...bingo,studentMarks:[...bingo.studentMarks,correct]}};
 }
 if(latest&&turn.studentMistakes===mistakes+1){
  return {...state,bingo:{...bingo,studentMistakes:mistakes+1}};
 }
 return state;
}
export const initialFillerState: FillerState={kind:'dice',question:questions[0],would:woulds[0],roll:0};
export function FillersPanel({library=false,studentMode=false,live=false,onClose,state,onState,bingoReadyRound,onBingoStartedChange}:{library?:boolean;studentMode?:boolean;live?:boolean;onClose?:()=>void;state?:FillerState;onState?:(state:FillerState)=>void;bingoReadyRound?:string|null;onBingoStartedChange?:(round:string,ready:boolean)=>void}){
 const [local,setLocal]=useState<FillerState>(initialFillerState);const current=state||local,kind=current.kind,question=current.question,would=current.would,roll=current.roll;const update=(next:FillerState)=>{setLocal(next);onState?.(next);};
 const bingoRound=current.bingo?.round;
 const reportBingoStarted=useCallback((ready:boolean)=>{if(bingoRound)onBingoStartedChange?.(bingoRound,ready);},[bingoRound,onBingoStartedChange]);
 const memory=current.memory,missing=current.missing;const [rolling,setRolling]=useState(false);useEffect(()=>{if(!rolling)return;const timer=setTimeout(()=>setRolling(false),450);return()=>clearTimeout(timer);},[rolling]);const [libraryOpen,setLibraryOpen]=useState(false);
 const flip=(i:number)=>{if(!memory||memory.open.length>=2||memory.open.includes(i)||memory.matched.includes(i))return;const open=[...memory.open,i];const match=open.length===2&&memory.cards[open[0]].word===memory.cards[i].word;update({...current,memory:{...memory,open:match?[]:open,matched:match?[...memory.matched,...open]:memory.matched,moves:memory.moves+(open.length===2?1:0)}});if(memory.cards[i].image&&typeof speechSynthesis!=='undefined'){const utterance=new SpeechSynthesisUtterance(memory.cards[i].word);utterance.lang='en-GB';speechSynthesis.speak(utterance);}};
 useEffect(()=>{if(studentMode||kind!=='memory'||!memory||memory.open.length!==2)return;const timer=setTimeout(()=>update({...current,memory:{...memory,open:[]}}),1100);return()=>clearTimeout(timer);},[memory,kind,studentMode]);
 const [category,setCategory]=useState('General English'),[level,setLevel]=useState('All'),[bank,setBank]=useState<string[]>(questions),[editing,setEditing]=useState(false),[draft,setDraft]=useState(''),[loading,setLoading]=useState(false),[saving,setSaving]=useState(false),[bankError,setBankError]=useState('');
 // Keep draft text separate from the playable bank, including intentionally empty drafts.
 const questionDrafts=useRef(new Map<string,string>());
 const bankKey=kind+':'+category+':'+level;
 const used=useRef(new Set<string>());
 const [bankId,setBankId]=useState<string|null>(null);
 const [bankVersion,reloadBank]=useState(0);
 const trash=useTrashMove('filler',()=>{if(!editing&&!live)reloadBank(value=>value+1);});
 const [builtIn,setBuiltIn]=useState(false);
 const currentRef=useRef(current);currentRef.current=current;
 const updateRef=useRef(update);updateRef.current=update;
 function displayBankItem(list:string[],game:typeof kind){const c=currentRef.current;if(c.kind!==game||!list.length)return;const previous=game==='would'?c.would.join(' | '):game==='dice'?(c.diceChallenge||dice[c.roll]):c.question;if(list.includes(previous))return;const q=list[0];used.current.add(q);updateRef.current(game==='would'?{...c,would:q.split('|').map(p=>p.trim())}:game==='dice'?{...c,diceChallenge:q}:{...c,question:q});}
 useEffect(()=>{
  if(studentMode||!isQuestionGame(kind))return;
  let cancelled=false;setBankId(null);setLoading(true);setBankError('');used.current.clear();
  const apply=(saved:unknown)=>{const resolved=resolveFillerBank(saved,category,level,kind);setBank(resolved.list);setDraft(questionDrafts.current.get(bankKey)??resolved.list.join('\n'));setBuiltIn(resolved.builtIn);displayBankItem(resolved.list,kind);};
  void (async()=>{try{
   const {data,error}=await supabase.from('filler_question_banks').select('id,questions').eq('category',category).eq('game',kind).eq('level',level).maybeSingle();
   if(cancelled)return;if(error)throw error;setBankId(data?.id??null);apply(data?.questions);
  }catch(e){if(!cancelled){apply(null);setBankError((document.documentElement.lang==='ru'?'Не удалось загрузить сохранённые вопросы. Используется встроенный набор. ':'Saved questions could not be loaded. Using the built-in set. ')+(e as Error).message);}}
  finally{if(!cancelled)setLoading(false);}})();
  return()=>{cancelled=true;};
 },[category,level,kind,studentMode,bankVersion,bankKey]);
 function switchBank(change:()=>void){
  if(editing&&kind==='question'){
   if(draft===bank.join('\n'))questionDrafts.current.delete(bankKey);
   else questionDrafts.current.set(bankKey,draft);
   setDraft('');
  }else if(editing){
   if(draft!==bank.join('\n')&&!window.confirm('Discard unsaved question changes?'))return;
   setEditing(false);
  }
  setLoading(true);change();
 }
 function closeBankEditor(){questionDrafts.current.delete(bankKey);setEditing(false);}
 async function saveBank(){if(!isQuestionGame(kind))return;setSaving(true);setBankError('');try{const list=[...new Set(draft.split('\n').map(x=>x.trim()).filter(Boolean))];if(kind==='would'&&list.some(x=>x.split('|').length!==2||x.split('|').some(p=>!p.trim())))throw Error('Use two options separated by | on each line.');const {data:{user},error:authError}=await supabase.auth.getUser();if(authError||!user)throw Error('Sign in first');
 const banks=supabase.from('filler_question_banks');
 const query=bankId?banks.update({questions:list}).eq('id',bankId):banks.insert({teacher_id:user.id,category,level,game:kind,questions:list});
 const {data,error}=await query.select('id').single();
 if(error?.code==='23505')throw Error(t('trash.bankExists'));if(error)throw error;
 setBankId(data.id);
 const resolved=resolveFillerBank(list,category,level,kind);setBank(resolved.list);setDraft(resolved.list.join('\n'));setBuiltIn(resolved.builtIn);used.current.clear();displayBankItem(resolved.list,kind);closeBankEditor();}catch(e){setBankError((e as Error).message);}finally{setSaving(false);}}
 function nextQuestion(){if(!bank.length)return;const previous=kind==='would'?would.join(' | '):kind==='dice'?(current.diceChallenge||dice[roll]):question;used.current.add(previous);let pool=bank.filter(q=>!used.current.has(q));if(!pool.length){used.current.clear();pool=bank.length>1?bank.filter(q=>q!==previous):bank;}const q=pick(pool);used.current.add(q);update(kind==='would'?{...current,would:q.split('|').map(p=>p.trim())}:kind==='dice'?{...current,diceChallenge:q,roll:Math.floor(Math.random()*6)}:{...current,question:q});}
 const next=()=>nextQuestion();
 const canRestart=!!(kind==='code'&&current.code||kind==='memory'&&memory||kind==='missing'&&missing||kind==='bingo'&&current.bingo);
 function restartGame(){
  if(kind==='code'&&current.code){const c=current.code;update({...current,code:newCode(c.theme,c.words,c.hard)});}
  else if(kind==='memory'&&memory)update({...current,memory:newMemory(memory.theme,memory.count,memory.customPairs)});
  else if(kind==='missing'&&missing)update({...current,missing:newMissing(missing.theme,missing.pool,missing.pairs.length)});
  else if(kind==='bingo'&&current.bingo){const b=current.bingo;update({...current,bingo:{...newBingo(b.pool,b.size,b.mode,b.goal),listenOnly:b.listenOnly,sources:b.sources}});}
 }
 const [showSettings,setShowSettings]=useState(false),[showHelp,setShowHelp]=useState(false);
 const games:Record<FillerKind,string>={
  dice:t('games.diceChallenge'),would:t('games.wouldRather'),question:t('games.randomQuestion'),
  memory:t('games.memory'),roll:t('games.roll'),missing:t('games.missing'),
  bingo:t('games.bingo'),code:t('games.code'),puzzle:t('games.puzzle'),
 };
 function chooseGame(nextKind:FillerKind){if(nextKind===kind)return;if(editing&&!loading&&draft!==bank.join('\n')&&!window.confirm('Discard unsaved question changes?'))return;if(editing&&!loading)questionDrafts.current.delete(bankKey);setEditing(false);setLibraryOpen(false);setShowSettings(false);setShowHelp(false);update({...current,kind:nextKind,...(nextKind==='puzzle'?{puzzle:newPuzzle()}:nextKind==='memory'?{memory:current.memory||newMemory()}:nextKind==='missing'?{missing:current.missing||newMissing()}:nextKind==='bingo'?{bingo:current.bingo||newBingo()}:nextKind==='code'?{code:current.code||newCode()}:{})});}
 const controls=<>
  <BuilderDropdown label={t('games.choose')+' · '+games[kind]} value={kind} disabled={kind==='question'&&saving} onChange={chooseGame}
   triggerClass="mb-filler-picker" menuClass="mb-filler-menu" minWidth={252}
   options={(Object.keys(games) as FillerKind[]).map(type=>({type,label:games[type],icon:<GameIcon name={type}/>}))}>
   <GameIcon name={kind}/><span>{games[kind]}</span><DropdownChevron/>
  </BuilderDropdown>
  <div className="mb-filler-toolbar-actions">
   {canRestart&&kind!=='bingo'&&<button type="button" className="mb-filler-restart" title={t('games.new')} aria-label={t('games.new')} onClick={restartGame}><GameIcon name="restart"/></button>}
   {kind!=='roll'&&<button type="button" title={t('settings.title')} aria-label={t('settings.title')} aria-expanded={showSettings} onClick={()=>{setShowSettings(v=>!v);setShowHelp(false);}}><GameIcon name="settings"/></button>}
   <button type="button" title={t('games.rules')} aria-label={t('games.rules')} aria-expanded={showHelp} onClick={()=>{setShowHelp(v=>!v);setShowSettings(false);}}><GameIcon name="info"/></button>
   {onClose&&<button type="button" onClick={onClose}>← {t('games.back')}</button>}
  </div>
 </>;
 const move=bankId&&!studentMode&&!live&&!editing&&<button type="button" className="ml-trash-danger" disabled={trash.busy||loading||saving} onClick={()=>trash.move(bankId)}>{t('trash.move')}</button>;
 return <>
  {library&&!studentMode&&<LibraryTools title={t('live.fillers')} actions={controls}/>}
  <section className="mb-fillers" aria-label={t('live.fillers')}>
  {!library&&!studentMode&&<header className="mb-filler-toolbar">{controls}</header>}
  {!studentMode&&showHelp&&<div className="mb-filler-help" role="note">{rules[kind]}</div>}
  {!studentMode&&['question','would','dice'].includes(kind)&&<div hidden={!showSettings} className="mb-question-bank mb-filler-config" style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'center'}}><select aria-label="Question category" value={category} disabled={saving||loading} onChange={e=>{const value=e.target.value;switchBank(()=>setCategory(value));}}>{['General English','Kids','Business English'].map(c=><option key={c}>{c}</option>)}</select><select aria-label="Question level" value={level} disabled={saving||loading} onChange={e=>{const value=e.target.value;switchBank(()=>setLevel(value));}}>{['All','A1','A2','B1','B2','C1'].map(l=><option key={l}>{l}</option>)}</select><button type="button" disabled={loading||saving||editing} onClick={()=>{setDraft(questionDrafts.current.get(bankKey)??bank.join('\n'));setEditing(true);}}>⚙ {kind==='dice'?'Edit challenges':'Edit questions'} ({bank.length})</button>{library&&move?<ItemMenu label={t('materials.actionsFor')+' '+games[kind]}>{move}</ItemMenu>:move}{trash.notice}{builtIn&&!loading&&<small>{document.documentElement.lang==='ru'?'Встроенный набор':'Built-in set'}</small>}{bankError&&<span role="alert">{bankError}</span>}{editing&&<div style={{flexBasis:'100%',display:'grid',gap:8}}><label>{kind==='would'?'One pair per line: option A | option B':kind==='dice'?'One challenge per line':'One question per line'}<textarea disabled={loading||saving} rows={12} value={draft} onChange={e=>setDraft(e.target.value)} style={{width:'100%',boxSizing:'border-box',color:'inherit',background:'var(--card-bg,transparent)'}}/></label><div style={{display:'flex',gap:8}}><button type="button" className="mb-question-save" disabled={saving||loading} onClick={()=>void saveBank()}>{kind==='dice'?'Save challenges':'Save questions'}</button><button type="button" disabled={saving} onClick={closeBankEditor}>Cancel</button></div></div>}</div>}
  
  {kind==='puzzle'&&current.puzzle&&!studentMode&&showSettings?
    <PuzzleEditor active={current.puzzle.deck} onPlay={(deck,index)=>{setShowSettings(false);update({...current,puzzle:newPuzzle(index,false,deck)});}}/>
   :kind==='puzzle'&&current.puzzle?<WordPuzzle key={current.puzzle.round} game={current.puzzle} studentMode={studentMode} onChange={puzzle=>update({...current,puzzle})}/>
   :kind==='code'&&current.code?<CodeGame code={current.code} studentMode={studentMode} showSettings={showSettings} onChange={code=>update({...current,code})}/>:kind==='bingo'&&current.bingo?<Bingo closeSettings={()=>setShowSettings(false)} state={current.bingo} studentMode={studentMode} mirrorStudent={live&&!studentMode} showSettings={showSettings} studentReady={live&&!studentMode?bingoReadyRound===current.bingo.round:undefined} onStartedChange={reportBingoStarted} mistakes={live?(current.bingo.studentMistakes??0):undefined} onMistake={()=>{const b=current.bingo;if(live&&studentMode&&b&&(b.studentMistakes??0)<MAX_MISTAKES)update({...current,bingo:{...b,studentMistakes:(b.studentMistakes??0)+1}});}} onNewRound={restartGame} onChange={bingo=>update({...current,bingo})}/>:kind==='missing'&&missing?<div style={{display:'grid',gap:12}}>
  {!studentMode&&<div hidden={!showSettings} className="mb-filler-config"><div className="mb-filler-settings" style={{display:'flex',gap:8,flexWrap:'wrap'}}><select aria-label="Vocabulary set" value={Object.keys(themes).includes(missing.theme)&&missing.pool===themes[missing.theme]?missing.theme:'custom'} onChange={e=>update({...current,missing:newMissing(e.target.value)})}><option value="custom" disabled>{missing.theme}</option>{Object.keys(themes).map(t=><option key={t}>{t}</option>)}</select><button onClick={()=>setLibraryOpen(!libraryOpen)}>{t('game.sets')}</button><select aria-label="Number of pictures" value={missing.pairs.length} onChange={e=>update({...current,missing:newMissing(missing.theme,missing.pool,Number(e.target.value))})}>{[...new Set([missing.pairs.length,3,4,5,6,8])].filter(n=>n<=missing.pool.length).sort((a,b)=>a-b).map(n=><option key={n}>{n}</option>)}</select></div>{libraryOpen&&<VocabularySets onPlay={set=>{update({...current,missing:newMissing(set.name,cardPairs(set.pairs))});setLibraryOpen(false);}}/>}</div>}
  <strong>{missing.phase==='study'?'Remember the pictures!':missing.phase==='guess'?"What's missing?":'The answer is: '+missing.pairs[missing.hidden][0]}</strong>
  <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(90px,1fr))',gap:10}}>{missing.pairs.map((p,i)=><div key={i} style={{minHeight:100,display:'grid',placeItems:'center',fontSize:42,border:'1px solid #d9d0e5',borderRadius:12}}>{missing.phase==='guess'&&i===missing.hidden?'❓':isPicture(p[1])?<img src={p[1]} alt="" referrerPolicy="no-referrer" style={{width:'100%',height:76,objectFit:'contain'}}/>:p[1]}</div>)}</div>
  {!studentMode&&<button onClick={()=>update({...current,missing:{...missing,phase:missing.phase==='study'?'guess':missing.phase==='guess'?'answer':'study'}})}>{missing.phase==='study'?'Hide a picture':missing.phase==='guess'?'Reveal answer':'Show pictures'}</button>}
  </div>:kind==='roll'?<div className="mb-filler-stage"><div className="mb-filler-die" style={{transform:rolling?'rotate(360deg)':'rotate(0deg)',transition:'transform 400ms'}} aria-label={String(roll+1)}>{['⚀','⚁','⚂','⚃','⚄','⚅'][roll]}</div>{!studentMode&&<button disabled={rolling} onClick={()=>{setRolling(true);update({...current,roll:Math.floor(Math.random()*6)});}}>Roll the dice ↻</button>}</div>:kind==='memory'&&memory?<div style={{display:'grid',gap:12}}>
  {!studentMode&&<div hidden={!showSettings} className="mb-filler-config"><div className="mb-filler-settings" style={{display:'flex',gap:8,flexWrap:'wrap'}}><select aria-label="Theme" value={memory.customPairs?"__custom":memory.theme} onChange={e=>update({...current,memory:newMemory(e.target.value,memory.count)})}>{memory.customPairs&&<option value="__custom" disabled>{memory.theme}</option>}{Object.keys(themes).map(t=><option key={t}>{t}</option>)}</select><select aria-label="Pairs" value={memory.count} onChange={e=>update({...current,memory:newMemory(memory.theme,Number(e.target.value),memory.customPairs)})}>{[...new Set([memory.count,4,5,6,8])].filter(n=>n<=(memory.customPairs?.length||8)).sort((a,b)=>a-b).map(n=><option key={n} value={n}>{n} pairs</option>)}</select><button onClick={()=>setLibraryOpen(!libraryOpen)}>{t('game.sets')} {libraryOpen?'▴':'▾'}</button></div>
  {libraryOpen&&<VocabularySets onPlay={set=>{update({...current,memory:newMemory(set.name,Math.min(5,set.pairs.length),cardPairs(set.pairs))});setLibraryOpen(false);}}/>}</div>}
  <div role="status">Find the pairs · {memory.matched.length/2}/{memory.count} · Moves: {memory.moves}</div>
  <div style={{display:'grid',gridTemplateColumns:'repeat('+Math.min(memory.count,4)+',minmax(0,1fr))',gap:10}}>{memory.cards.map((card,i)=>{const matched=memory.matched.includes(i),visible=matched||memory.open.includes(i);return <button type="button" key={i} disabled={matched||memory.open.length===2||memory.open.includes(i)} className="mb-memory-cell" data-state={matched?'matched':visible?'open':'closed'} aria-label={visible?(card.image&&!isPicture(card.picture)?card.picture:card.word):'Card '+(i+1)} onClick={()=>flip(i)} style={{minHeight:100,borderRadius:12,border:matched?'2px solid #26965b':'1px solid #d9d0e5',background:matched?'#e6f7ec':visible?'#f4f5f7':'#4e2a84',color:visible?'#1f242d':'white',fontSize:visible&&!card.image?18:36,opacity:1}}>{visible?(card.image&&isPicture(card.picture)?<img src={card.picture} alt="" referrerPolicy="no-referrer" style={{width:'100%',height:76,objectFit:'contain'}}/>:card.image?card.picture:card.word):'?'}</button>;})}</div>
  <div className="mb-filler-feedback"><FillerCelebration success={memory.cards.length>0&&memory.matched.length===memory.cards.length}/>{memory.matched.length===memory.cards.length&&<strong className="mb-filler-success" role="status">🎉 Well done!</strong>}</div></div>:<div className="mb-filler-stage">
   {kind==='dice'&&<><div className="mb-filler-die" aria-label={(roll+1).toString()}>{['⚀','⚁','⚂','⚃','⚄','⚅'][roll]}</div><p>{current.diceChallenge||dice[roll]}</p></>}
   {kind==='would'&&<><span className="mb-filler-label">{t('games.wouldRatherPrompt')}</span><div className="mb-filler-choice"><strong>{would[0]}</strong><span>{t('guide.disconnect.or')}</span><strong>{would[1]}?</strong></div><p>{t('games.explainChoice')}</p></>}
   {kind==='question'&&<><span className="mb-filler-label">{t('games.answerEnglish')}</span><p className="mb-filler-question">{question}</p></>}
  </div>}
  {!studentMode&&kind!=='memory'&&kind!=='missing'&&kind!=='roll'&&kind!=='bingo'&&kind!=='code'&&kind!=='puzzle'&&<button type="button" className="mb-filler-next" disabled={['question','would','dice'].includes(kind)&&(loading||editing||!bank.length)} onClick={next}>{kind==='dice'?t('games.rollAgain'):t('games.another')} ↻</button>}
 </section></>;
}
