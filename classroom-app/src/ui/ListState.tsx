import type {ReactNode} from 'react';
import './list-state.css';

type Props =
  | {kind:'loading'; label:string}
  | {kind:'error'|'empty'|'filtered'; title:string; description?:string; icon?:ReactNode;
     action?:{label:string; icon?:ReactNode; onClick:()=>void}};

export function ListState(props:Props){
  if(props.kind==='loading')return (
    <div className="pp-content-skeleton" role="status" aria-label={props.label}>
      <div className="pp-skeleton-visual" aria-hidden="true">
        <div className="pp-skeleton-list">
          {[0,1,2].map(row=><div className="pp-skeleton-row" key={row}>
            <div className="pp-skeleton-bar"/><div className="pp-skeleton-bar"/>
          </div>)}
        </div>
      </div>
    </div>
  );
  const {kind,title,description,icon,action}=props;
  return <div className="pp-list-state" data-state={kind}>
    {icon&&<span aria-hidden="true">{icon}</span>}
    <div role={kind==='error'?'alert':'status'}>
      <h4>{title}</h4>
      {description&&<p>{description}</p>}
    </div>
    {action&&<button type="button" className="native-add-button" onClick={action.onClick}>{action.icon}{action.label}</button>}
  </div>;
}
