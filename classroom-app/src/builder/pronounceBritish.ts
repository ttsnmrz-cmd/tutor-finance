export function pronounceBritish(text:string,study?:string|null){
 if(!text||!('speechSynthesis' in window))return false;
 const utterance=new SpeechSynthesisUtterance(text);
 utterance.lang=study==='pl'?'pl-PL':'en-GB';
 const voices=speechSynthesis.getVoices();
 const voice=voices.find(item=>item.lang.toLowerCase()===utterance.lang.toLowerCase())??
  (study==='pl'?voices.find(item=>/^pl(?:[-_]|$)/i.test(item.lang)):undefined);
 if(voice)utterance.voice=voice;
 speechSynthesis.cancel();
 speechSynthesis.speak(utterance);
 return true;
}
