// Original inline vector artwork. No system emoji font, external request or new dependency.
import {useState} from 'react';
export function monsterKind(value:string):'noun'|'verb'|null{
 const match=value.trim().match(/^👾\uFE0F?\s*(Noun|Verb)(?:\s+Monster)?$/i);
 return match?match[1].toLowerCase() as 'noun'|'verb':null;
}
export function ColumnMonster({kind,title}:{kind:'noun'|'verb';title:string}){
 const noun=kind==='noun';
 return <span data-game-monster={kind} style={{display:'inline-flex',flexDirection:'column',alignItems:'center',gap:4,lineHeight:1.2}}>
  <svg aria-hidden="true" viewBox="0 0 96 84" width="70" height="62" style={{display:'block',maxWidth:'100%',flexShrink:0}}>
   {noun?<><path fill="#377FB4" d="M17 25 10 5 31 16 65 16 86 5 79 25Q92 39 90 59Q89 80 66 80H30Q7 80 6 59Q4 39 17 25Z"/><circle cx="30" cy="39" r="13" fill="#fff"/><circle cx="66" cy="39" r="13" fill="#fff"/><circle cx="30" cy="39" r="5" fill="#173B55"/><circle cx="66" cy="39" r="5" fill="#173B55"/><path d="M31 59Q48 76 65 59" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round"/></>:<><path fill="#8860BA" d="M4 67V48Q4 14 48 5Q92 14 92 48V67L76 59 64 72 48 58 32 72 20 59Z"/><circle cx="48" cy="32" r="19" fill="#fff"/><circle cx="48" cy="32" r="9" fill="#432D62"/><path d="M32 54Q48 68 64 54" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round"/></>}
  </svg><span>{title.replace(/^👾\uFE0F?\s*/, '')}</span>
 </span>;
}
export function GamePicture({value}:{value:string}){
 const [failed,setFailed]=useState(false);
 const symbol=value.trim().replace(/\uFE0F/g,'');
 if(symbol==='🎴'||symbol==='🖼')return <svg data-game-picture="postcard" aria-hidden="true" viewBox="0 0 84 84" width="72" height="72" style={{display:'inline-block',verticalAlign:'middle',maxWidth:'100%'}}><rect x="15" y="5" width="54" height="74" rx="8" fill="#DF3C74"/><rect x="21" y="11" width="42" height="62" rx="4" fill="#F28CA3"/><circle cx="42" cy="30" r="12" fill="#FFF2CD"/><path d="M21 64 35 46 46 59 54 49 63 63V73H21Z" fill="#554775"/><path d="M21 73 38 60 49 68 63 57V73Z" fill="#302C54"/></svg>;
 if(/^https:\/\//i.test(value)&&!failed)return <img src={value} alt="" onError={()=>setFailed(true)} style={{width:'100%',height:84,objectFit:'contain'}}/>;
 if(failed)return <span aria-label="Image unavailable" role="img"><svg viewBox="0 0 32 32" width="40" height="40" aria-hidden="true"><rect x="3" y="5" width="26" height="22" rx="4" fill="none" stroke="currentColor" strokeWidth="2"/><circle cx="11" cy="12" r="3" fill="currentColor"/><path d="m5 24 8-8 5 5 5-7 5 10" fill="none" stroke="currentColor" strokeWidth="2"/></svg></span>;
 return <>{value}</>;
}
