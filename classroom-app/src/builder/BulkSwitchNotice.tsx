import {getLanguage} from '../i18n';
type Kind='format'|'syntax'|'formatPreview'|'syntaxPreview';
export function bulkSwitchMessage(kind:Kind){
 const messages:Record<Kind,[string,string,string]>={
 format:['Changes applied. Some original formatting or embedded elements could not be retained.','Изменения применены. Часть исходного оформления или встроенных элементов не удалось сохранить.','Zmiany zastosowano. Nie udało się zachować części formatowania lub osadzonych elementów.'],
 syntax:['Manual Input shows the last valid version. Your unfinished draft is retained in Bulk Edit.','В ручном вводе показана последняя корректная версия. Незавершённый черновик сохранён в массовом вводе.','Tryb ręczny pokazuje ostatnią poprawną wersję. Szkic pozostał w edycji zbiorczej.'],
 formatPreview:['Manual Input will apply these changes; some original formatting or embedded elements may be lost.','При переходе изменения применятся. Часть оформления или встроенных элементов может потеряться.','Przejście do trybu ręcznego zastosuje zmiany; część formatowania lub osadzonych elementów może zostać utracona.'],
 syntaxPreview:['Manual Input is available. If you switch now, this unfinished draft will remain in Bulk Edit.','Ручной ввод доступен. При переходе незавершённый черновик останется в массовом вводе.','Tryb ręczny jest dostępny. Po przełączeniu niedokończony szkic pozostanie w edycji zbiorczej.']
 };
 return messages[kind][getLanguage()==='ru'?1:getLanguage()==='pl'?2:0];
}
export function BulkSwitchNotice({message,onDismiss}:{message:string;onDismiss?:()=>void}){
 return <div role="alert" className="mb-bulk-switch-notice" style={{display:'flex',alignItems:'center',gap:8,padding:'8px 10px',margin:'4px 0',border:'1px solid #a66b00',borderRadius:8,fontSize:14,fontWeight:600,lineHeight:1.4}}><span aria-hidden="true">⚠</span><span style={{flex:1}}>{message}</span>{onDismiss&&<button type="button" aria-label="OK" onClick={onDismiss}>×</button>}</div>;
}
