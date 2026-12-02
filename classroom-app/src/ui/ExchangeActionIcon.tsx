/** Shared exchange icon geometry for the library and material editor. */
export function ExchangeActionIcon({kind}:{kind:'import'|'export'}){
 return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
  <path d={kind==='import'?'M12 3v12m-5-5 5 5 5-5':'M12 15V3m-5 5 5-5 5 5'}/>
  <path d="M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>
 </svg>;
}
