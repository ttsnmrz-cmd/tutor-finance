// Short, unaccented selections may be ambiguous. Only use nearby exercise
// text as a hint in that case, never the app's display language.
const polishWords=new Set('albo ale oraz jest są jak żeby przez podczas tego tutaj który która które tylko przy dobrze bardzo można nie się sie bez dla robi dlatego kiedy polsku'.split(' '));
const englishWords=new Set('the this that there these those with when what which where your their have were from will should would because about'.split(' '));

function textLanguage(text:string):'pl'|'en'|undefined{
 const words=text.normalize('NFC').toLowerCase().match(/\p{L}+/gu)||[];
 if(!words.length)return;
 const pl=words.filter(word=>polishWords.has(word)).length;
 const en=words.filter(word=>englishWords.has(word)).length;
 if(/[ąćęłńśźż]/iu.test(text.normalize('NFC'))&&pl+2>en)return 'pl';
 if(pl>=2&&pl>en)return 'pl';
 if(en>pl)return 'en';
}

export function selectionSpeechLanguage(text:string,nearby=''):'pl'|'en'{
 return textLanguage(text)||textLanguage(nearby.slice(0,800))||'en';
}
