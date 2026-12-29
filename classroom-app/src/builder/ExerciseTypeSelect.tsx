import {localizedExerciseType} from './exerciseTypeMessages';
import {BuilderDropdown,DropdownChevron} from './BuilderDropdown';
import {t,useLanguage} from '../i18n';
import type {BuilderExerciseType} from './choiceData';

// Shared line icons, independent of OS fonts and native option rendering.
export const gameTypes:readonly BuilderExerciseType[]=['game','word_puzzle','spot'];
const paths:Record<BuilderExerciseType|'group',string>={
 group:'M8 5h8q4 0 5 6l1 6q0 4-4 1l-3-3H9l-3 3q-4 3-4-1l1-6q1-6 5-6z M6 10h4M8 8v4 M15 11h.2M18 9h.2',
 free_board:'M3 4h8v6H3z M13 13h8v7h-8z M15 3h6v6h-6z M3 14h6v6H3z',
 spot:'M3 8V5q0-2 2-2h3m8 0h3q2 0 2 2v3M3 16v3q0 2 2 2h3m8 0h3q2 0 2-2v-3 M5 12q7-10 14 0-7 10-14 0 M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0',

 word_puzzle:'M9 4H5v5a2.5 2.5 0 1 0 0 5v5h5a2.5 2.5 0 1 0 5 0h4v-5a2.5 2.5 0 1 1 0-5V4h-5a2.5 2.5 0 1 0-5 0z',
 game:'M3 3h18v18H3z M9 3v18 M15 3v18 M3 9h18 M3 15h18',
 sentence:'M2 5h5v4H2z M10 5h5v4h-5z M18 5h4v4h-4z M2 14h20 M2 18h14',
 letters:'M2 18 7 6l5 12 M4 14h6 M15 7h3a3 3 0 0 1 0 6h-3z M15 13h4a3 3 0 0 1 0 6h-4z',
 free_columns:'M3 3h7v18H3z M14 3h7v18h-7z M6 12h12 M15 9l3 3-3 3',
 gaps:'M2 12h4 M9 8h6v8H9z M18 12h4',
 gallery:'M3 4h18v16H3z M7 8h.1 M3 17l6-6 4 4 3-3 5 5',
 image_gap:'M3 4h18v16H3z M6 16h12v-5H6z M9 13h.1 M12 13h.1 M15 13h.1 M9 8h.1',
 image_labeling:'M3 4h18v16H3z M6 16l4-4 3 3 M13 7v7l2-2 2 4 2-1-2-4h3z',
 inline_choice:'M3 5h18v14H3z M7 15l3-6 3 6 M8 13h4 M16 10l2 3 2-3',
 matching:'M3 5h5 M3 12h5 M3 19h5 M16 5h5 M16 12h5 M16 19h5 M8 5l8 14 M8 12l8-7 M8 19l8-7',
 video:'M3 5h18v14H3z M10 9l5 3-5 3z',
 multiple_choice:'M3 3h5v5H3z M4 12l2 2 4-5 M3 18h5v4H3z M12 5h9 M12 12h9 M12 20h9',
 ranking:'M4 20V4m-3 3 3-3 3 3 M12 4v16m-3-3 3 3 3-3 M18 5h4 M18 12h4 M18 19h4',
 columns:'M3 4h18v16H3z M9 4v16 M15 4v16 M3 9h18',
 text:'M4 3h16v18H4z M7 7h10 M7 11h10 M7 15h10 M7 18h6',
 true_false:'M3 7l4 4 6-7 M15 14l6 6 M21 14l-6 6',
 typed_gap:'M3 16 8 5l5 11 M5 12h6 M15 16h6 M17 6v6',
 vocabulary_list:'M3 5h3 M3 12h3 M3 19h3 M10 5h11 M10 12h11 M10 19h11',
 questions:'M4 4h16v12h-9l-5 4v-4H4z M9 8a3 3 0 0 1 6 0c0 2-3 2-3 4 M12 14h.01',
 writing:'M4 16 16 4l4 4L8 20H4z M13 7l4 4 M12 20h9',
};
export function TypeIcon({type}:{type:BuilderExerciseType|'group'}){
 return <svg className="mb-exercise-type-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[type]||paths.text}/></svg>;
}
export type ExerciseTypeOption={type:BuilderExerciseType;label:string};
export function ExerciseTypeSelect({options,value,onChange}:{options:ExerciseTypeOption[];value:BuilderExerciseType;onChange:(type:BuilderExerciseType)=>void}){
 useLanguage();
 const selected=localizedExerciseType(options.find(o=>o.type===value)?.label||'Exercise type');
 return <div className="mb-exercise-type-picker">
  <BuilderDropdown group={{label:t('games.group'),types:gameTypes,icon:<TypeIcon type="group"/>}} label={t('exercise.type')+': '+selected} value={value} onChange={onChange}
   triggerClass="mb-exercise-type-select" menuClass="mb-exercise-type-menu" minWidth={250}
   options={options.map(o=>({type:o.type,label:localizedExerciseType(o.label),icon:<TypeIcon type={o.type}/>,description:o.type==='image_gap'?t('exerciseType.imageGapDescription'):o.type==='image_labeling'?t('exerciseType.imageLabelingDescription'):undefined}))}>
   <TypeIcon type={value}/><span>{selected}</span><DropdownChevron/>
  </BuilderDropdown>
 </div>;
}
