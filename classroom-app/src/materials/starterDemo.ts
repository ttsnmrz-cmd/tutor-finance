// Canonical title from the invite starter kit. The lightweight library list has
// no lesson body or starter flag; verify the seeded stage before guided preview.
export const starterDemoTitle='Demo · Saturday Plans: Rain or Shine?';
const starterOpeningStage='a6bc8e8e-65c8-556f-b04e-913fc0cc0fd0';
export function visibleStarterDemo<T extends {material:{body:{title:string}}|null}>(rows:readonly T[],ready:boolean,searching:boolean,seen:boolean){
 return ready&&!searching&&!seen?rows.find(row=>row.material?.body.title===starterDemoTitle):undefined;
}
export function starterDemoOpening(plan:{title:string;stages:readonly {id:string}[];blocks:readonly {id:string}[]}){
 return plan.title===starterDemoTitle&&plan.stages.some(stage=>stage.id===starterOpeningStage)?plan.blocks[0]?.id:undefined;
}
