import {ui} from '../i18n';
import type {BuilderExerciseType} from './choiceData';

// Text-mode pictograms work inside native option menus on desktop and touch.
const symbols:Partial<Record<BuilderExerciseType,string>>={
 sentence:'▱▱▱',letters:'A B C',free_columns:'↔ ▥',gaps:'— □ —',
 gallery:'▧',image_gap:'▧ □',image_labeling:'▧ ↗',inline_choice:'A / B',
 matching:'⇄',video:'▷',multiple_choice:'☑',ranking:'↕',
 columns:'▥',text:'▤',true_false:'✓ / ×',typed_gap:'A _',vocabulary_list:'≡',
 questions:'?',writing:'✎',
};
export type ExerciseTypeOption={type:BuilderExerciseType;label:string};
export function ExerciseTypeSelect({options,value,onChange}:{options:ExerciseTypeOption[];value:BuilderExerciseType;onChange:(type:BuilderExerciseType)=>void}){
 return <select className="mb-exercise-type-select" aria-label={ui('Exercise type')} value={value} onChange={e=>onChange(e.target.value as BuilderExerciseType)}>{options.map(({type,label})=><option key={type} value={type}>{(symbols[type]||'◇')+'　'+ui(label)}</option>)}</select>;
}
