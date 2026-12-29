import type {ReactNode} from 'react';
import type {BuilderExerciseType} from './choiceData';

// Static illustrative examples: no exercise state, network, media playback or subscriptions.
const chip=(label:string)=><span className="pp-mini-chip" key={label}>{label}</span>;
const tiles=(words:string[])=><span className="pp-mini-row">{words.map(chip)}</span>;
const field=(label='')=><span className="pp-mini-field">{label||'\u00a0'}</span>;
const column=(title:string,word:string)=><span className="pp-mini-column"><b>{title}</b>{chip(word)}</span>;
const picture=(kind:'gallery'|'gap'|'label')=><svg viewBox="0 0 120 62" className="pp-mini-picture" aria-hidden="true"><rect x="1" y="1" width="118" height="60" rx="5" fill="var(--soft,#eee7f6)" stroke="currentColor"/><circle cx="23" cy="14" r="6" fill="#d5aa45"/><path d="M3 57 30 25 48 43 70 17 117 57Z" fill="#8cae9c"/>{kind!=='gallery'&&<><path d="M70 17 88 8" stroke="currentColor"/><rect x="83" y="2" width="34" height="15" rx="3" fill="var(--card,#fff)" stroke="currentColor"/><text x="100" y="13" fontSize="10" textAnchor="middle" fill="currentColor">{kind==='gap'?'___':'1'}</text></>}</svg>;
const examples:Record<BuilderExerciseType,()=>ReactNode>={
 free_board:()=> <span className="pp-mini-row">{chip('Hi!')}{picture('label')}{chip('Hello!')}</span>,
 spot:()=> <span className="pp-mini-row">{picture('label')}{chip('A ①')}{chip('B ②')}</span>,
 word_puzzle:()=> <span className="pp-mini-row">🤖 r{field()}b{field()}t</span>,
 game:()=> <span className="pp-mini-row">{tiles(['cat','dog ✓','bird'])}{tiles(['fish','lion','frog'])}</span>,
 text:()=> <span>Could you help me, please?</span>,
 vocabulary_list:()=> <span className="pp-mini-row"><b>delay</b><span>/dɪˈleɪ/</span><span>♫</span><span>— late arrival</span></span>,
 matching:()=> <span className="pp-mini-row">{chip('delay')}<svg className="pp-mini-link" viewBox="0 0 42 22" aria-hidden="true"><path d="M2 11H40" stroke="currentColor" strokeDasharray="3 2"/></svg>{chip('late arrival')}</span>,
 multiple_choice:()=> <span className="pp-mini-row">☐ Could you…? <span>☐ Give me…</span></span>,
 inline_choice:()=> <span className="pp-mini-row"><span>I</span>{chip('have lived')}<span aria-hidden="true">/</span>{chip('lived')}<span>here since 2020.</span></span>,
 columns:()=> <span className="pp-mini-row">{column('Formal','Good morning')}{column('Informal','Hi!')}</span>,
 free_columns:()=> <span className="pp-mini-row">{column('Enjoy','Reading')}{column('Avoid','Running')}</span>,
 sentence:()=> tiles(['help','Could','me','you','?']),
 typed_gap:()=> <span className="pp-mini-row">She {field()} (work) here.</span>,
 letters:()=> tiles(['T','A','C']),
 video:()=> <span className="pp-mini-player"><span>▶</span><span className="pp-mini-track"/><span>0:00 / 1:38</span></span>,
 gallery:()=> <span className="pp-mini-row">{picture('gallery')}{picture('gallery')}</span>,
 image_gap:()=> <span className="pp-mini-row">{picture('gap')}{field('mountain')}</span>,
 image_labeling:()=> <span className="pp-mini-row">{picture('label')}{chip('1. mountain')}</span>,
 true_false:()=> <span className="pp-mini-row">The flight was late. {chip('True')}{chip('False')}</span>,
 gaps:()=> <span className="pp-mini-row">I {field()} tea. {chip('drink')}</span>,
 ranking:()=> tiles(['↕ Check in','↕ Board']),
 questions:()=> <span className="pp-mini-row">Why was the flight late? {field()}</span>,
 writing:()=> <span className="pp-mini-row">Dear Alex, {field('…')}</span>,
};
export function ExerciseTypeMiniPreview({type,label}:{type:BuilderExerciseType;label:string}){
 return <div className="pp-exercise-mini-preview" data-preview-type={type}><small>{label}</small><div className="pp-mini-example" aria-label={label}>{examples[type]()}</div></div>;
}
