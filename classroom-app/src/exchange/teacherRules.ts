export function readRules(user:string){
 if(!user)return '';
 try{return localStorage.getItem('profiprofit:ai-rules:'+user)??'';}
 catch{return null;}
}

export function instructionText(guide:string,rules:string){
 if(!rules.trim())return guide;
 return guide.trimEnd()+'\n\n## Личные правила преподавателя\n\n'+
  'Эти правила относятся к содержанию и оформлению урока. Обязательные требования к формату JSON сохраняют приоритет.\n\n'+rules.trim()+'\n';
}
