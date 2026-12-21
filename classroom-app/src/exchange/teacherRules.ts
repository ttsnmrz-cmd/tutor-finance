export async function readRules(user:string):Promise<string>{
 if(!user)return '';
 const bridge=(window as Window & {ppTeacherRules?:{read:(id:string)=>Promise<string>}}).ppTeacherRules;
 if(!bridge)throw Error('Teacher rules unavailable');
 return bridge.read(user);
}

export function instructionText(guide:string,rules:string){
 if(!rules.trim())return guide;
 return guide.trimEnd()+'\n\n## Личные правила преподавателя\n\n'+
  'Эти правила относятся к содержанию и оформлению урока. Обязательные требования к формату JSON сохраняют приоритет.\n\n'+rules.trim()+'\n';
}
