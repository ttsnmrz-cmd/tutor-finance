// Native dialog element, styled as an app modal; never use browser confirm/alert for in-app decisions.
export type DialogChoice={value:string;label:string;primary?:boolean};
let active:Promise<string>|null=null;
export function appDialog(title:string,message:string,choices:DialogChoice[],cancel='cancel'):Promise<string>{
 if(active)return Promise.resolve(cancel);
 active=new Promise<string>(resolve=>{
  const dialog=document.createElement('dialog');dialog.className='mb-dialog pp-app-dialog';
  const heading=document.createElement('h2');heading.id='pp-app-dialog-title';heading.textContent=title;
  dialog.setAttribute('aria-labelledby',heading.id);
  const description=document.createElement('p');description.id='pp-app-dialog-description';description.textContent=message;
  dialog.setAttribute('aria-describedby',description.id);
  const footer=document.createElement('div');footer.className='mb-dialog-actions';
  const previous=document.activeElement instanceof HTMLElement?document.activeElement:null;
  let settled=false;
  const finish=(value:string)=>{if(settled)return;settled=true;dialog.remove();previous?.isConnected&&previous.focus({preventScroll:true});resolve(value);};
  for(const choice of choices){const button=document.createElement('button');button.type='button';button.textContent=choice.label;button.dataset.choice=choice.value;if(choice.primary)button.className='primary';button.onclick=()=>finish(choice.value);footer.append(button);}
  dialog.append(heading,description,footer);document.body.append(dialog);
  dialog.addEventListener('cancel',e=>{e.preventDefault();finish(cancel);});
  dialog.addEventListener('close',()=>finish(cancel));
  try{dialog.showModal();(footer.querySelector<HTMLElement>('[data-choice="'+cancel+'"]')||footer.querySelector('button'))?.focus();}catch{finish(cancel);}
 }).finally(()=>{active=null;});
 return active;
}
const ru=()=>document.documentElement.lang==='ru';
export async function confirmAction(message:string,title=ru()?'Подтвердите действие':'Confirm action'){
 return await appDialog(title,message,[{value:'cancel',label:ru()?'Отмена':'Cancel'},{value:'ok',label:ru()?'Подтвердить':'Confirm',primary:true}])==='ok';
}
export async function showError(message:string){await appDialog(ru()?'Не удалось выполнить действие':'Something went wrong',message,[{value:'ok',label:'OK',primary:true}],'ok');}
export function askDraftExit(){
 return appDialog(ru()?'Несохранённые изменения':'Unsaved changes',
 ru()?'Сохранить изменения в материале перед выходом? Если выйти без сохранения, изменения после последнего сохранения будут отброшены.':'Save changes to the material before leaving? Leaving without saving discards changes made since the last save.',
 [{value:'cancel',label:ru()?'Продолжить редактирование':'Keep editing'},{value:'discard',label:ru()?'Не сохранять':'Don’t save'},{value:'save',label:ru()?'Сохранить и выйти':'Save & exit',primary:true}]);
}
// Allows the host and the library to request a decision from the mounted Builder.
export type DraftExitDetail={waitUntil:(decision:Promise<boolean>)=>void};
export async function requestDraftExit(){let decision:Promise<boolean>|undefined;window.dispatchEvent(new CustomEvent<DraftExitDetail>('profiprofit:resolve-draft-exit',{detail:{waitUntil:p=>{decision=p;}}}));return decision?await decision:true;}

// Shared implementation for the legacy lesson shell after the Classroom bundle loads.
(window as Window & {ppAppDialog?:typeof appDialog}).ppAppDialog=appDialog;
