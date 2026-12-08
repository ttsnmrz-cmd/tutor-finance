import type {Block} from '../planning/model';
import {repairLinkedMediaRequests,type MediaRequest} from './model';
import {getLanguage} from '../i18n';
import './exchange.css';

/** A request is an instruction for the teacher, not a second upload field. */
export function RequiredMediaNotice({block,target}:{block:Block;target:MediaRequest['target']}){
 const requests=repairLinkedMediaRequests(block).mediaRequests?.filter(request=>request.target===target)||[];
 if(!requests.length)return null;
 const ru=getLanguage()==='ru';
 return <aside className="pp-required-media" aria-label={ru?'Необходимые файлы':'Required files'}>
  <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M21 11.5 12 20.5a5 5 0 0 1-7-7L15 3.5a3.5 3.5 0 0 1 5 5l-10 10a2 2 0 0 1-3-3l9-9"/></svg>
  <div><span className="pp-required-media-label">{ru?'Нужно прикрепить':'Required attachment'}{requests.length>1?' · '+requests.length:''}</span>
   {requests.map(request=><div key={request.id} className="pp-required-media-item"><strong>{request.name}</strong><small>{ru?(request.kind==='audio'?'Аудио':request.kind==='video'?'Видео':'Изображение'):(request.kind==='audio'?'Audio':request.kind==='video'?'Video':'Image')}{request.source?' · '+Object.values(request.source).filter(Boolean).join(' · '):''}</small></div>)}
  </div>
 </aside>;
}
