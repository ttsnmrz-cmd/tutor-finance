/* Platform Administration: all privileged operations go through server-authorized RPCs.
 * The old monitoring RPC is a read-only compatibility fallback until the migration is deployed.
 */
const ppInviteArrival=typeof location!=='undefined'&&new URLSearchParams(location.search).get('teacher-invite')==='1'?new URLSearchParams(location.hash.slice(1)):null;
const ppInviteSetupKey='profiprofit:invite-password-setup';
let ppCheckedAdminRole=null;
const ppAdminState={data:null,query:'',filter:'all',sort:'registered',request:0,dialog:null,notice:'',owner:null,health:null,directory:null,view:'teachers'};
const ppAdminEn=()=>window.getLanguage?.()==='en';
const ppAdminTr=(en,ru)=>ppAdminEn()?en:ru;
const ppAdminNumber=v=>Number.isFinite(Number(v))&&v!==null&&v!==undefined?Number(v):null;
const ppAdminOverStorage=t=>ppAdminNumber(t.storage_alert_bytes)!==null&&ppAdminNumber(t.storage_bytes)!==null&&Number(t.storage_bytes)>Number(t.storage_alert_bytes);
const ppAdminFmt=v=>ppAdminNumber(v)===null?'—':Number(v).toLocaleString(ppAdminEn()?'en-GB':'ru-RU');
const ppAdminBytes=v=>{const n=ppAdminNumber(v);if(n===null)return '—';const unit=ppAdminEn()?['B','KB','MB','GB','TB']:['Б','КБ','МБ','ГБ','ТБ'];const p=n>0?Math.min(4,Math.max(0,Math.floor(Math.log(n)/Math.log(1024)))):0;return (n/1024**p).toLocaleString(ppAdminEn()?'en-GB':'ru-RU',{maximumFractionDigits:p?1:0})+' '+unit[p];};
const ppAdminDate=v=>{if(!v)return '—';const d=new Date(v);return Number.isNaN(d.getTime())?'—':d.toLocaleString(ppAdminEn()?'en-GB':'ru-RU',{dateStyle:'short',timeStyle:'short'});};
const ppAdminMissing=e=>e?.code==='PGRST202'||e?.code==='42883';
function ppAdminStatus(t){if(t.access_status==='paused'||t.access_status==='blocked')return t.access_status;return !t.last_seen_at&&!Number(t.students_count)&&!Number(t.materials_count)?'new':'active';}
function ppAdminStatusLabel(s){return {active:ppAdminTr('Active','Активен'),new:ppAdminTr('New','Новый'),paused:ppAdminTr('Paused','На паузе'),blocked:ppAdminTr('Blocked','Заблокирован')}[s]||'—';}
function ppAdminRows(rows,query,filter,sort){const q=query.trim().toLocaleLowerCase();return rows.filter(t=>(filter==='all'||ppAdminStatus(t)===filter)&&[t.name,t.email,t.id].some(v=>String(v||'').toLocaleLowerCase().includes(q))).sort((a,b)=>{if(sort==='storage')return (ppAdminNumber(b.storage_bytes)??-1)-(ppAdminNumber(a.storage_bytes)??-1);if(sort==='materials')return (ppAdminNumber(b.materials_count)??-1)-(ppAdminNumber(a.materials_count)??-1);if(sort==='students')return Number(b.students_count||0)-Number(a.students_count||0);if(sort==='activity')return String(b.last_seen_at||'').localeCompare(String(a.last_seen_at||''));if(sort==='name')return String(a.name||a.email||'').localeCompare(String(b.name||b.email||''));return String(b.registered_at||'').localeCompare(String(a.registered_at||''));});}
function ppAdminCsvCell(v){let s=String(v??'');if(/^[\s\uFEFF]*[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';}
function ppAdminEl(tag,cls,text){const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined&&text!==null)el.textContent=String(text);return el;}
function ppAdminButton(label,action,cls=''){const b=ppAdminEl('button','pp-admin-button'+(cls?' '+cls:''),label);b.type='button';b.addEventListener('click',action);return b;}
function ppAdminSelect(options,value,onChange){const el=ppAdminEl('select');for(const [v,label] of options){const o=ppAdminEl('option','',label);o.value=v;el.append(o);}el.value=value;if(onChange)el.addEventListener('change',()=>onChange(el.value));return el;}
function ppAdminField(form,label,input){const wrap=ppAdminEl('label');wrap.append(ppAdminEl('span','',label),input);form.append(wrap);return input;}
function ppAdminAuthorized(){return typeof platformAdmin!=='undefined'&&platformAdmin&&!!window.currentUser?.id;}
function ppAdminReset(){if(typeof ppHealthSidebarReset==='function')ppHealthSidebarReset();ppAdminState.request++;ppAdminState.data=null;ppAdminState.owner=null;ppAdminState.health=null;ppAdminState.directory=null;ppAdminState.view='teachers';ppAdminState.query='';ppAdminState.filter='all';ppAdminState.notice='';ppAdminState.dialog?.remove();ppAdminState.dialog=null;const panel=document.getElementById('platform-admin-content');if(panel)panel.replaceChildren();const side=document.querySelector('[data-platform-admin-sidebar]');if(side)side.hidden=true;const healthSide=document.querySelector('[data-platform-health-sidebar]');if(healthSide)healthSide.hidden=true;document.getElementById('platform-system-health-content')?.replaceChildren();const nav=document.getElementById('nav-admin');nav?.classList.add('hidden');const menu=document.querySelector('[data-platform-admin-entry]');if(menu){menu.hidden=true;menu.style.display='none';}document.getElementById('pp-teacher-access-notice')?.remove();}
// A server-side restriction is the authority. This check provides a readable
// message on login and on return to the tab, instead of an empty workspace.
async function ppCheckTeacherAccess(user){
 const {data,error}=await supabaseClient.rpc('get_platform_access_state');
 if(ppAdminMissing(error)){ppCheckedAdminRole=null;return true;}if(error)throw error;
 const {data:sessionData}=await supabaseClient.auth.getSession();if(sessionData?.session?.user?.id!==user?.id)return false;
 if(data?.plan_state)window.ppApplyTeacherPlan?.(user.id,data.plan_state);
 ppCheckedAdminRole=typeof data?.is_admin==='boolean'?{owner:user.id,value:data.is_admin}:null;
 if(data?.is_admin===false&&typeof platformAdmin!=='undefined'&&platformAdmin){platformAdmin=false;ppAdminReset();if(['tab-admin','tab-system-health'].some(id=>{const el=document.getElementById(id);return el&&!el.classList.contains('hidden');}))switchTab('dashboard',{replace:true});}
 if(data?.access_status==='blocked'){await supabaseClient.auth.signOut({scope:'local'});const text=ppAdminTr('Your teacher account is blocked. Contact the platform administrator.','Аккаунт преподавателя заблокирован. Обратитесь к администратору платформы.');if(typeof ppNotify==='function')void ppNotify(text);return false;}
 if(data?.access_status==='paused'){let note=document.getElementById('pp-teacher-access-notice');if(!note){note=ppAdminEl('p');note.id='pp-teacher-access-notice';note.setAttribute('role','status');document.getElementById('teacher-main')?.prepend(note);}note.textContent=ppAdminTr('Your account is paused. Editing and uploads are unavailable.','Ваш аккаунт на паузе. Редактирование и загрузка файлов недоступны.');}else document.getElementById('pp-teacher-access-notice')?.remove();return true;
}
let ppAccessRefresh=false;
window.addEventListener('focus',()=>{if(ppAccessRefresh||!window.currentUser?.id||new URLSearchParams(location.search).has('student')||new URLSearchParams(location.search).has('token'))return;ppAccessRefresh=true;void ppCheckTeacherAccess(window.currentUser).then(ok=>{if(ok&&ppAdminAuthorized())void ppRefreshPlatformHealthAlerts();}).catch(()=>{}).finally(()=>{ppAccessRefresh=false;});});
window.addEventListener('profiprofit:language',()=>{if(ppAdminState.data&&ppAdminAuthorized()&&!ppAdminState.dialog&&typeof ppAdminRender==='function')ppAdminRender();if(typeof ppHealthRenderPage==='function')ppHealthRenderPage();});
// Only administrators load the small alert reader. No full health fetch on ordinary screens.
async function ppRefreshPlatformHealthAlerts(){const owner=window.currentUser?.id;if(!ppAdminAuthorized())return;try{if(typeof ppHealthSidebarRefresh!=='function')await ppLoadPlatformScript('health');if(ppAdminAuthorized()&&window.currentUser?.id===owner)await ppHealthSidebarRefresh();}catch{}}

// Load each administrative screen once on demand. A failed request can be retried.
const ppPlatformScriptPromises=new Map();
function ppLoadPlatformScript(name){
 const files={admin:'/legacy/js/platform-admin.js?v=20261205-content-skeleton',health:'/legacy/js/system-health.js?v=20261222-visible-freshness'};
 if(!Object.hasOwn(files,name))return Promise.reject(Error('Unknown platform screen'));
 if(ppPlatformScriptPromises.has(name))return ppPlatformScriptPromises.get(name);
 const script=document.createElement('script');script.src=files[name];script.async=true;
 const promise=new Promise((resolve,reject)=>{
  script.onload=()=>resolve();
  script.onerror=()=>{script.remove();reject(Error('Unable to load platform screen'));};
 });
 ppPlatformScriptPromises.set(name,promise);
 promise.catch(()=>{if(ppPlatformScriptPromises.get(name)===promise)ppPlatformScriptPromises.delete(name);});
 document.head.append(script);
 return promise;
}
function ppAdminRoleFromAccess(owner){return ppCheckedAdminRole?.owner===owner?ppCheckedAdminRole.value:null;}
async function ppTeacherInviteSetup(session){
 if(new URLSearchParams(location.search).get('teacher-invite')!=='1')return false;
 try{
  if(typeof ppTeacherInviteSetupLoaded!=='function')await ppLoadPlatformScript('admin');
  return await ppTeacherInviteSetupLoaded(session);
 }catch(e){showTeacherLanding();void ppNotify(ppAdminTr('Unable to open the invitation. Please reload and try again.','Не удалось открыть приглашение. Обновите страницу и попробуйте снова.'));return true;}
}
