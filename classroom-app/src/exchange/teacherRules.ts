export function readRules(user:string){
 if(!user)return '';
 try{return localStorage.getItem('profiprofit:ai-rules:'+user)??'';}
 catch{return null;}
}

export function saveRules(user:string,value:string){
 if(!user)return false;
 const key='profiprofit:ai-rules:'+user;
 try{
  if(value.trim())localStorage.setItem(key,value);
  else localStorage.removeItem(key);
  return true;
 }catch{return false;}
}

export function instructionText(guide:string,rules:string){
 if(!rules.trim())return guide;
 return guide.trimEnd()+'\n\n## Личные правила преподавателя\n\n'+
  'Эти правила относятся к содержанию и оформлению урока. Обязательные требования к формату JSON сохраняют приоритет.\n\n'+rules.trim()+'\n';
}
