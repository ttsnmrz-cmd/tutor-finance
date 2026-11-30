export function pronounceBritish(text:string){
 if(!text||!('speechSynthesis' in window))return false;
 const utterance=new SpeechSynthesisUtterance(text);
 utterance.lang='en-GB';
 const voice=speechSynthesis.getVoices().find(item=>item.lang.toLowerCase()==='en-gb');
 if(voice)utterance.voice=voice;
 speechSynthesis.cancel();
 speechSynthesis.speak(utterance);
 return true;
}
