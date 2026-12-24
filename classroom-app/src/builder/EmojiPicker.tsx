import {isPicture} from './vocabularyModel';
import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {emojiCatalog} from './emojiCatalog';
import {t,useLanguage} from '../i18n';
import type {SharedMessageId} from '../i18n/shared-messages.generated';
const categoryIds:Record<string,SharedMessageId>={All:'game.emojiAll',Animals:'game.emojiAnimals',Food:'game.emojiFood',Transport:'game.emojiTransport',Objects:'game.emojiObjects',Nature:'game.emojiNature',People:'game.emojiPeople',Clothes:'game.emojiClothes',Sports:'game.emojiSports'};
const groups:Record<string,string>={Animals:'🐶 dog puppy|🐕 dog|🐩 dog poodle|🐱 cat kitten|🐈 cat|🐭 mouse|🐹 hamster|🐰 rabbit bunny|🦊 fox|🐻 bear|🐼 panda|🐨 koala|🐯 tiger|🦁 lion|🐮 cow|🐷 pig|🐸 frog|🐵 monkey|🐔 chicken|🐦 bird|🐧 penguin|🦆 duck|🦉 owl|🐴 horse|🦄 unicorn|🐝 bee|🦋 butterfly|🐌 snail|🐢 turtle|🐍 snake|🐘 elephant|🦒 giraffe|🦓 zebra|🐟 fish|🐬 dolphin|🐳 whale|🦈 shark|🐙 octopus|🦀 crab',Food:'🍎 apple|🍏 apple green|🍐 pear|🍊 orange|🍋 lemon|🍌 banana|🍉 watermelon|🍇 grapes|🍓 strawberry|🍒 cherry|🍑 peach|🍍 pineapple|🥝 kiwi|🍅 tomato|🥕 carrot|🥔 potato|🥒 cucumber|🥦 broccoli|🌽 corn|🍞 bread|🥐 croissant|🧀 cheese|🥚 egg|🍗 chicken|🍔 burger hamburger|🍟 fries|🍕 pizza|🌭 hot dog|🥪 sandwich|🍝 pasta|🍚 rice|🍦 ice cream|🍰 cake|🍪 cookie biscuit|🍫 chocolate|🥛 milk|☕ coffee tea|🧃 juice|💧 water',Transport:'🚗 car|🚙 car|🚕 taxi|🚌 bus|🚎 trolleybus|🚐 van|🚚 truck|🚑 ambulance|🚒 fire engine|🚓 police car|🚲 bicycle bike|🛴 scooter|🏍️ motorcycle|🚆 train|🚇 subway metro|🚋 tram|✈️ plane airplane|🚁 helicopter|🚀 rocket|🚢 ship|⛵ boat',Objects:'🏠 house home|🏡 house garden|🏫 school|🏥 hospital|🏪 shop|🏰 castle|🛏️ bed|🪑 chair|🛋️ sofa couch|🚪 door|🪟 window|🛁 bath|🚿 shower|🪥 toothbrush|🧼 soap|🪞 mirror|🕰️ clock|⌚ watch|📱 phone|💻 computer laptop|📺 television tv|📷 camera|📕 book|📖 book read|📚 books|✏️ pencil|🖊️ pen|📏 ruler|✂️ scissors|🎒 backpack bag|🖍️ crayon|🔑 key|☂️ umbrella|💡 lamp light|🎁 present gift|🧸 teddy bear toy|⚽ ball football|🎈 balloon',Nature:'☀️ sun sunny|🌙 moon night|⭐ star|☁️ cloud cloudy|🌧️ rain rainy|❄️ snow|⛈️ storm|🌈 rainbow|🌳 tree|🌲 tree|🌷 flower|🌻 sunflower|🍂 leaf autumn|🌱 plant|🏔️ mountain|🏖️ beach|🌊 sea ocean|🔥 fire|🌍 earth world',People:'😀 happy smile|😊 happy|😢 sad cry|😡 angry|😨 scared afraid|😴 sleep tired|🤔 think|😮 surprised|🤒 sick|👦 boy|👧 girl|👨 man father|👩 woman mother|👶 baby|👵 grandmother|👴 grandfather|👪 family|👋 wave hello|🏃 run running|🚶 walk walking|🏊 swim swimming|💃 dance dancing|🎤 sing singing|🍽️ eat eating|🛌 sleep sleeping|🧑‍🍳 cook cooking|🧹 clean sweep',Clothes:'👕 shirt t-shirt|👖 trousers pants jeans|👗 dress|🧥 coat jacket|🧦 socks|👟 shoes sneakers|👢 boots|🧢 cap hat|🎩 hat|🧣 scarf|🧤 gloves|👓 glasses|🩳 shorts',Sports:'⚽ football soccer|🏀 basketball|🎾 tennis|🏐 volleyball|🏓 table tennis|🏸 badminton|🏒 hockey|🥊 boxing|⛸️ skating|🎿 skiing|🏆 trophy|🎨 paint art|🎸 guitar|🎹 piano|🎮 video game'};
const curated=Object.entries(groups).flatMap(([group,list])=>list.split('|').map(item=>{const [emoji,...words]=item.split(' ');return {group,emoji,keywords:words.join(' ')};}));
const catalogGroups:Record<string,string>={'Smileys & Emotion':'People','People & Body':'People','Animals & Nature':'Animals','Food & Drink':'Food','Travel & Places':'Transport','Activities':'Sports','Objects':'Objects','Symbols':'Symbols','Flags':'Flags'};
const entries=(()=>{const map=new Map(curated.map(e=>[e.emoji,{...e,search:e.keywords}]));for(const [emoji,category,keywords] of emojiCatalog){const old=map.get(emoji),group=catalogGroups[category]||'Objects';const extra=emoji==='🐆'?' panther jaguar big cat':emoji==='🐈‍⬛'?' black cat panther':'';map.set(emoji,{emoji,group:old?.group||group,keywords:old?.keywords||keywords,search:(old?.search||'')+' '+keywords+extra});}return [...map.values()];})();
const categories=['All',...Object.keys(groups),'Symbols','Flags'];
function matches(query:string,keywords:string){const q=query.trim().toLowerCase();return !!q&&(keywords.includes(q)||keywords.split(' ').some(w=>q===w+'s'||q===w+'es'));}
function PictureThumbnail({src,size=32,reportError=false}:{src:string;size?:number;reportError?:boolean}){
 const [failed,setFailed]=useState(false);
 return failed?<span role={reportError?'alert':undefined} title={t('media.accessError')} style={{fontSize:reportError?13:24}}>⚠ {reportError?t('media.accessError'):''}</span>:<img src={src} alt="" referrerPolicy="no-referrer" onError={()=>setFailed(true)} style={{width:size,height:size,objectFit:'contain',verticalAlign:'middle',flexShrink:0}}/>;
}
const isImage=(v:string)=>isPicture(v.trim());
const emojiGlyph=(v:string)=><span style={{fontSize:28,lineHeight:1.2,display:'inline-block'}}>{v}</span>;
export function EmojiPicker({word,value,onChange,emojiOnly=false}:{emojiOnly?:boolean;word:string;value:string;onChange:(value:string)=>void}){
 const lang=useLanguage();
 const [open,setOpen]=useState(false),[search,setSearch]=useState(''),[category,setCategory]=useState('All'),[preview,setPreview]=useState(value.trim()),[limit,setLimit]=useState(120);
 const root=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null),panel=useRef<HTMLDivElement>(null);
 useEffect(()=>{const timer=window.setTimeout(()=>setPreview(value.trim()),300);return()=>window.clearTimeout(timer);},[value]);
 useLayoutEffect(()=>{
  if(!open||!panel.current||!trigger.current)return;
  const el=panel.current,anchor=trigger.current;
  if(typeof el.showPopover==='function')el.showPopover();
  function position(){
   const rect=anchor.getBoundingClientRect(),width=Math.min(420,window.innerWidth-24),height=Math.min(520,window.innerHeight-24);
   const left=Math.max(12,Math.min(rect.left,window.innerWidth-width-12));
   const below=window.innerHeight-rect.bottom-12,above=rect.top-12;
   const useBelow=below>=Math.min(height,el.offsetHeight)||below>=above;
   const available=useBelow?below:above;
   const maxHeight=Math.min(height,Math.max(120,available-6));
   el.style.width=width+'px';el.style.maxHeight=maxHeight+'px';
   el.style.left=left+'px';
   el.style.top=Math.max(12,Math.min(useBelow?rect.bottom+6:rect.top-6-el.offsetHeight,window.innerHeight-el.offsetHeight-12))+'px';
  }
  position();
  window.addEventListener('resize',position);
  window.addEventListener('scroll',position,true);
  return()=>{window.removeEventListener('resize',position);window.removeEventListener('scroll',position,true);if(typeof el.hidePopover==='function'&&el.matches(':popover-open'))el.hidePopover();};
 },[open]);
 useEffect(()=>{
  if(!open)return;
  function outside(e:PointerEvent){if(e.target instanceof Node&&!root.current?.contains(e.target))setOpen(false);}
  function escape(e:KeyboardEvent){if(e.key==='Escape'){e.preventDefault();e.stopPropagation();setOpen(false);trigger.current?.focus();}}
  document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',escape,true);
  return()=>{document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',escape,true);};
 },[open]);
 const related=entries.filter(e=>(emojiOnly||e.emoji!==value)&&matches(word,e.search)).slice(0,6);
 const suggested=emojiOnly?related.slice(0,5).map(e=>e.emoji):[];
 if(emojiOnly&&suggested.length<5){
  const group=related[0]?.group??entries.find(e=>e.emoji===value)?.group??'Objects';
  for(const entry of entries){
   if(entry.group===group&&!suggested.includes(entry.emoji))suggested.push(entry.emoji);
   if(suggested.length===5)break;
  }
 }
 if(emojiOnly&&value&&!suggested.includes(value))suggested.splice(4,1,value);
 const shown=open?entries.filter(e=>(category==='All'||e.group===category)&&(!search.trim()||matches(search,e.search))):[];
 function choose(v:string){if(!emojiOnly||v)onChange(v);setOpen(false);trigger.current?.focus();}
 const buttonStyle={minHeight:44,minWidth:44,padding:4};
 return <div ref={root} className="vocab-emoji" style={{display:'grid',gap:5,minWidth:0}}>
  <div style={{display:'flex',gap:4,alignItems:'center',flexWrap:'wrap'}}>
   <button ref={trigger} type="button" aria-expanded={open} onClick={()=>{setOpen(!open);setSearch('');setLimit(120);}} title={t('game.emojiChoose')} aria-label={value?t('game.emojiChange'):t('game.emojiChoose')} data-picture-missing={!value||undefined} style={buttonStyle}>{emojiOnly?'＋':<>{value?(isImage(value)?(preview===value.trim()?<PictureThumbnail key={preview} src={preview}/>:emojiGlyph('🖼️')):emojiGlyph(value)):t('game.emojiChoose')} ▾</>}</button>
   {emojiOnly?suggested.map(symbol=><button type="button" key={symbol} aria-pressed={value===symbol} style={buttonStyle} onClick={()=>choose(symbol)}>{emojiGlyph(symbol)}</button>):related.map(e=><button type="button" key={e.emoji} title={e.keywords} aria-pressed={value===e.emoji} style={buttonStyle} onClick={()=>choose(e.emoji)}>{emojiGlyph(e.emoji)}</button>)}
  </div>
  {open&&<div ref={panel} popover="manual" className="pp-emoji-popover" style={{position:'fixed',inset:'auto',margin:0,boxSizing:'border-box',border:'1px solid var(--line,#dfe3e8)',padding:10,borderRadius:10,display:'grid',gap:6,minWidth:0,overflowY:'auto',zIndex:10000,background:'var(--card,light-dark(#fff,#302a3d))',color:'var(--ink,light-dark(#24212b,#f0edf5))',boxShadow:'0 8px 28px #0003'}}>
   <input placeholder={t('game.emojiSearch')} aria-label={t('game.emojiSearch')} value={search} onChange={e=>{setSearch(e.target.value);setLimit(120);}}/>
   <select aria-label={t('game.emojiCategory')} value={category} onChange={e=>{setCategory(e.target.value);setLimit(120);}}>{categories.map(g=><option key={g} value={g}>{g==='Symbols'?({en:'Symbols',ru:'Символы',pl:'Symbole'}[lang]):g==='Flags'?({en:'Flags',ru:'Флаги',pl:'Flagi'}[lang]):t(categoryIds[g])}</option>)}</select>
   <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(48px,1fr))',gap:3,maxHeight:240,overflowY:'auto'}}>{shown.slice(0,limit).map((e,i)=><button type="button" key={i} title={e.keywords} aria-label={e.keywords} aria-pressed={value===e.emoji} style={buttonStyle} onClick={()=>choose(e.emoji)}>{emojiGlyph(e.emoji)}</button>)}</div>
   {shown.length>limit&&<button type="button" onClick={()=>setLimit(n=>n+120)}>{({en:'Show more',ru:'Показать ещё',pl:'Pokaż więcej'}[lang])} ({shown.length-limit})</button>}
   {!shown.length&&<small>{t('game.emojiNone')}</small>}
   {!emojiOnly&&<input aria-label={t('game.emojiCustom')} placeholder={t('game.emojiCustom')} value={value} maxLength={512} onChange={e=>onChange(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();choose(value.trim());}}}/>}
   <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,flexWrap:'wrap'}}>{isImage(value)&&preview===value.trim()?<PictureThumbnail key={preview} src={preview} size={48} reportError/>:<span/>}<button type="button" onClick={()=>choose(value.trim())}>{t('common.done')}</button></div>
  </div>}
 </div>;
}
