const result=document.querySelector('#stage-result');
const mode=new URLSearchParams(location.search).get('stage');
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function until(probe,message){for(let i=0;i<140;i++){if(await probe())return;await pause(50);}throw Error(message);}
function check(ok,message){if(!ok)throw Error(message);}
const gallery=()=>document.querySelector('dialog.pp-teacher-wallpaper-dialog');
const image=()=>decodeURIComponent(document.documentElement.style.getPropertyValue('--pp-personal-bg'));
const pending=()=>localStorage.getItem(ppStudentBackgroundKey()+':pending');
let syncFailed=false;
window.alert=()=>{syncFailed=true;};
async function select(label,teacher=false){
 if(teacher)ppOpenTeacherWallpaper();
 else ppOpenStudentBackgrounds();
 const dialog=gallery();
 const button=[...dialog.querySelectorAll('button')].find(node=>node.textContent.startsWith(label));
 check(button,'Wallpaper option missing: '+label);
 button.click();
 await until(()=>!gallery(),'Gallery did not close after selection');
}
async function readAppearance(){
 const id=new URLSearchParams(location.search).get('student');
 const {data,error}=await ppStudentRpc('get_student_appearance',{p_student_id:id});
 if(error)throw Error('Appearance read RPC failed');
 return data;
}
async function serverChoice(key){await until(async()=> (await readAppearance()).wallpaper===key,'RPC did not persist '+key);}
(async()=>{
 await until(()=>ppAppearanceReady,'Cabinet appearance did not load');
 if(mode==='wallpaper-token'){
  await select('Automatic');await serverChoice('automatic');
  if(document.documentElement.dataset.theme==='dark')toggleDarkMode();
  check(image().includes('Soft Lavender Wave Ribbons'),'automatic light');
  toggleDarkMode();
  check(image().includes('Electric Blue Geometric Waves'),'automatic dark');
  await select('Misty Lavender');await serverChoice('wallpaper-misty-lavender');
  toggleDarkMode();
  check(image().includes('Misty Light-2'),'explicit preference changed on theme toggle');
  await until(()=>!pending(),'pending preference was retained after successful save');
  ppOpenStudentBackgrounds();
  check(gallery().querySelector('[aria-pressed=true]').textContent.includes('Misty Lavender'),'selected option lacks indicator');
  gallery().dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:0,clientY:0}));
  await until(()=>!gallery(),'backdrop did not dismiss');
  ppOpenTeacherWallpaper();
  check(gallery().querySelectorAll('button').length>=6,'shared teacher options missing');
  result.textContent='ESCAPE';
  await until(()=>!gallery(),'Escape did not dismiss');
  result.textContent='PASS token RPC, automatic themes, explicit selection, backdrop and Escape';
 }else if(mode==='wallpaper-uuid'){
  check(image().includes('Misty Light-2'),'existing setting missing on UUID link in clean profile');
  await fetch('/__stage/mode?value=offline',{method:'POST'});
  await select('Blue Waves — Light');
  await until(()=>syncFailed,'network failure did not show feedback');
  check(pending()==='wallpaper-blue-light','failed preference was not kept');
  check((await readAppearance()).wallpaper==='wallpaper-misty-lavender','offline write changed server');
  await fetch('/__stage/mode?value=online',{method:'POST'});
  window.dispatchEvent(new Event('online'));
  await serverChoice('wallpaper-blue-light');
  await until(()=>!pending(),'retry left the pending marker');
  result.textContent='PASS old UUID RPC, local fallback and recovery through online event';
 }else{
  check(image().includes('Abstract Blue Wave'),'new token session did not restore the saved preference');
  check(!pending(),'clean browser started with pending state');
  const reloadKey='appearance-fixture-reload';
  if(!sessionStorage.getItem(reloadKey)){sessionStorage.setItem(reloadKey,'1');location.reload();return;}
  check(image().includes('Abstract Blue Wave'),'page reload lost wallpaper');
  result.textContent='PASS clean device and reload restored the same preference';
 }
})().catch(error=>{result.textContent='FAIL '+error.message;});
