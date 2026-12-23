import type {Exercise} from './model';

// Only replace display text. Keys reference option IDs, including multi-answer keys.
export function editQuestion(exercise:Exercise, unitId:string, text:string, optionId?:string):Exercise {
  return {...exercise,units:exercise.units.map(unit=>{
    if (unit.id!==unitId) return unit;
    if (optionId===undefined) return {...unit,prompt:text};
    return {...unit,options:unit.options?.map(option=>option.id===optionId?{...option,label:text}:option)};
  })};
}
