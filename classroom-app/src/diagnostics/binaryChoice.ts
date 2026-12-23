import type {Unit} from './model';

const pairs = [['tak','nie'], ['true','false'], ['да','нет']];

export function isBinaryChoice(unit:Pick<Unit,'kind'|'options'> & {choiceCount?:number}) {
  if (unit.kind!=='choice' || unit.choiceCount!==1 || unit.options?.length!==2) return false;
  const [first,second]=unit.options.map(option=>option.label.trim().toLowerCase());
  return pairs.some(([a,b])=>(first===a && second===b) || (first===b && second===a));
}
