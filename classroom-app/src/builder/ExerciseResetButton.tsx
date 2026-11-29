import {useContext} from 'react';
import {LiveAnswerContext,LiveAnswerBlock} from './liveAnswers';
import {ui} from '../i18n';

/** Reset belongs to the interactive exercise action row, not the text wrapper. */
export function ExerciseResetButton({available=true}:{available?:boolean}){
 const context=useContext(LiveAnswerContext),id=useContext(LiveAnswerBlock);
 if(!available||!id||!context?.reset)return null;
 const reset=context.reset;
 const touched=Object.keys(context.values).some(key=>key.startsWith(id+':')&&!key.endsWith(':reset-epoch'));
 if(!touched)return null;
 return <button type="button" className="mb-exercise-reset-button" onClick={()=>reset(id)}><span aria-hidden="true">↺ </span>{ui('Reset')}</button>;
}
