export function pronounceBritish(text:string,study?:string|null){
 if(!text||!('speechSynthesis' in window))return false;
 const utterance=new SpeechSynthesisUtterance(text);
 utterance.lang=study==='pl'?'pl-PL':'en-GB';
 const voice=speechSynthesis.getVoices().find(item=>item.lang.toLowerCase()===utterance.lang.toLowerCase());
 if(voice)utterance.voice=voice;
 speechSynthesis.cancel();
 speechSynthesis.speak(utterance);
 return true;
}
