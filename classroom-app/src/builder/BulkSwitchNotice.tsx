import {t} from '../i18n';
type Kind='format'|'syntax'|'formatPreview'|'syntaxPreview'|'assets'|'assetsPreview';
export function bulkSwitchMessage(kind:Kind){
 return {format:t('bulk.switch.format'),syntax:t('bulk.switch.syntax'),formatPreview:t('bulk.switch.formatPreview'),assets:t('bulk.switch.assets'),assetsPreview:t('bulk.switch.assetsPreview'),syntaxPreview:t('bulk.switch.syntaxPreview')}[kind];
}
export function BulkSwitchNotice({message,onDismiss}:{message:string;onDismiss?:()=>void}){
 return <div role="alert" className="mb-bulk-switch-notice" style={{display:'flex',alignItems:'center',gap:8,padding:'8px 10px',margin:'4px 0',border:'1px solid #a66b00',borderRadius:8,fontSize:14,fontWeight:600,lineHeight:1.4}}><span aria-hidden="true">⚠</span><span style={{flex:1}}>{message}</span>{onDismiss&&<button type="button" aria-label="OK" onClick={onDismiss}>×</button>}</div>;
}
