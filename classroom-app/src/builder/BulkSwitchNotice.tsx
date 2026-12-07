import {getLanguage} from '../i18n';
type Kind='format'|'syntax'|'formatPreview'|'syntaxPreview'|'assets'|'assetsPreview';
export function bulkSwitchMessage(kind:Kind){
 const messages:Record<Kind,[string,string,string]>={
 format:['Changes applied. Some original formatting could not be retained.','Изменения применены. Часть исходного оформления не удалось сохранить.','Zmiany zastosowano. Nie udało się zachować części formatowania.'],
 syntax:['Manual Input shows the last valid version. Your unfinished draft is retained in Bulk Edit.','В ручном вводе показана последняя корректная версия. Незавершённый черновик сохранён в массовом вводе.','Tryb ręczny pokazuje ostatnią poprawną wersję. Szkic pozostał w edycji zbiorczej.'],
 formatPreview:['Manual Input will apply these changes; some original formatting may be lost.','При переходе изменения применятся. Часть оформления может потеряться.','Przejście do trybu ręcznego zastosuje zmiany; część formatowania może zostać utracona.'],
 assets:['Manual Input opened without removing images or answer fields. Your changes remain in the Bulk Edit draft.','Ручной ввод открыт без удаления картинок и полей ответов. Изменения остались в черновике массового ввода.','Tryb ręczny otwarto bez usuwania obrazów i pól odpowiedzi. Zmiany pozostały w szkicu.'],
 assetsPreview:['Switching is available. To protect images and answer fields, changes will remain in the Bulk Edit draft.','Переключение доступно. Чтобы не потерять картинки и поля ответов, изменения останутся в черновике массового ввода.','Przełączenie jest dostępne. Zmiany pozostaną w szkicu, aby chronić obrazy i pola odpowiedzi.'],
 syntaxPreview:['Manual Input is available. If you switch now, this unfinished draft will remain in Bulk Edit.','Ручной ввод доступен. При переходе незавершённый черновик останется в массовом вводе.','Tryb ręczny jest dostępny. Po przełączeniu niedokończony szkic pozostanie w edycji zbiorczej.']
 };
 return messages[kind][getLanguage()==='ru'?1:getLanguage()==='pl'?2:0];
}
export function BulkSwitchNotice({message,onDismiss}:{message:string;onDismiss?:()=>void}){
 return <div role="alert" className="mb-bulk-switch-notice" style={{display:'flex',alignItems:'center',gap:8,padding:'8px 10px',margin:'4px 0',border:'1px solid #a66b00',borderRadius:8,fontSize:14,fontWeight:600,lineHeight:1.4}}><span aria-hidden="true">⚠</span><span style={{flex:1}}>{message}</span>{onDismiss&&<button type="button" aria-label="OK" onClick={onDismiss}>×</button>}</div>;
}
