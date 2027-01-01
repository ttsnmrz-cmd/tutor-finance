const { createClient } = supabase;

const THEME_STORAGE_KEY='profiprofit-theme';
function applyTheme(theme){
  const dark=theme==='dark';
  document.documentElement.dataset.theme=dark?'dark':'light';
  try{localStorage.setItem(THEME_STORAGE_KEY,dark?'dark':'light')}catch(e){}
  const label=document.getElementById('theme-toggle-label');
  const icon=document.getElementById('theme-toggle-icon');
  const lang=typeof getLanguage==='function'?getLanguage():'ru';
  if(label)label.textContent=dark?(lang==='en'?'Light theme':'Светлая тема'):(lang==='en'?'Dark theme':'Тёмная тема');
  if(icon)icon.innerHTML=dark?'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/>':'<path d="M20.9 13A9 9 0 0 1 11 3.1 9 9 0 1 0 20.9 13Z"/>';
  if(document.getElementById('lp-auth-dialog')?.open)renderTurnstileWidget();
}
function toggleDarkMode(scope){
 const theme=document.documentElement.dataset.theme==='dark'?'light':'dark';
 applyTheme(theme);
 // Only a deliberate teacher-theme switch changes that teacher's wallpaper.
 // Restoring an account, changing language, or toggling the student's theme
 // must not overwrite an explicitly selected teacher background.
 if(scope==='teacher'){
  const wallpaper=ppTeacherWallpaperForTheme(ppTeacherWallpaperChoice(),theme);
  if(ppTeacherAppearance)ppSaveTeacherAppearance({theme,wallpaper});
  else try{localStorage.setItem('pp-teacher-wallpaper',wallpaper);}catch{}
 }
 ppApplyTeacherWallpaper();
 ppApplyStudentBackground();
}
function toggleProfileMenu(){
  const menu=document.getElementById('profile-menu');
  const button=document.getElementById('profile-menu-button');
  if(!menu||!button)return;
  ppInstallTeacherWallpaperMenu(menu);
  const opening=menu.classList.contains('hidden');
  menu.classList.toggle('hidden',!opening);
  button.setAttribute('aria-expanded',String(opening));
}
document.addEventListener('click',event=>{
  const wrap=document.querySelector('.profile-menu-wrap');
  if(wrap&&!wrap.contains(event.target)){
    document.getElementById('profile-menu')?.classList.add('hidden');
    document.getElementById('profile-menu-button')?.setAttribute('aria-expanded','false');
  }
});
document.addEventListener('keydown',event=>{
  if(event.key==='Escape'){
    document.getElementById('profile-menu')?.classList.add('hidden');
    document.getElementById('profile-menu-button')?.setAttribute('aria-expanded','false');
  }
});
document.addEventListener('DOMContentLoaded',()=>{
  initCurrency();
  let theme='light';
  try{theme=localStorage.getItem(THEME_STORAGE_KEY)==='dark'?'dark':'light'}catch(e){}
  applyTheme(theme);
});

const supabaseClient = createClient(
  SUPABASE_URL,
  SUPABASE_KEY
);

supabaseClient.auth.onAuthStateChange((event,session)=>{
  if(event==='SIGNED_OUT'||(window.currentUser&&session?.user?.id!==window.currentUser.id)){
    window.ppOnboarding?.reset();
    window.ppTeacherIntro?.close();
    document.getElementById('tab-settings')?.dispatchEvent(new Event('pp-account-reset'));
  }
  if(event==='SIGNED_OUT'){if(typeof ppAdminReset==='function')ppAdminReset();platformAdmin=false;ppTeacherAppearance=null;window.currentUser=null;window.ppTeacherRules?.reset();resetIntegratedMaterials();showTeacherLanding();}
  if(session?.access_token){
    setRestAuthToken(session).catch(()=>{});
  }
});

// Teacher appearance uses the authenticated account row. The legacy keys are a first-run seed.
let ppTeacherAppearance=null,ppTeacherAppearanceApplying=false;
const ppTeacherAppearanceColumns='theme,wallpaper,language,sidebar_collapsed';
function ppTeacherCacheKey(id){return 'pp-teacher-appearance:'+id;}
function ppReadTeacherCache(id){
 try{return JSON.parse(localStorage.getItem(ppTeacherCacheKey(id))||'null');}catch{return null;}
}
function ppCacheTeacherAppearance(entry){
 try{localStorage.setItem(ppTeacherCacheKey(entry.id),JSON.stringify({value:entry.value,pending:entry.pending}));}catch{}
}
function ppLegacyTeacherAppearance(user){
 let useLegacy=true;
 try{
  const key='pp-teacher-appearance-cache-owner',owner=localStorage.getItem(key);
  useLegacy=!owner||owner===user.id;
  if(!owner)localStorage.setItem(key,user.id);
 }catch{}
 const metadata=user.user_metadata?.interface_language;
 const preferred=useLegacy?window.getLanguage?.():'ru';
 const language=['en','ru','pl'].includes(metadata)?metadata:['en','ru','pl'].includes(preferred)?preferred:'ru';
 try{return {
  theme:useLegacy&&localStorage.getItem(THEME_STORAGE_KEY)==='dark'?'dark':'light',
  wallpaper:useLegacy?ppLegacyTeacherWallpaperChoice():'automatic',
  language,
  sidebar_collapsed:useLegacy&&localStorage.getItem('pp-sidebar-collapsed')==='1',
 };}catch{return {theme:'light',wallpaper:'automatic',language,sidebar_collapsed:false};}
}
function ppApplyTeacherAppearance(entry){
 if(ppTeacherAppearance!==entry)return;
 ppTeacherAppearanceApplying=true;
 try{
  applyTheme(entry.value.theme);
  ppApplyTeacherWallpaper();
  if(window.getLanguage?.()!==entry.value.language)window.setLanguage?.(entry.value.language);
  document.querySelector('#teacher-app .native-layout')?.classList.toggle('sidebar-collapsed',entry.value.sidebar_collapsed);
 }finally{ppTeacherAppearanceApplying=false;}
}
function ppTeacherAppearanceStatus(failed){
 const header=document.getElementById('teacher-header');if(!header)return;
 let notice=header.querySelector('[data-appearance-sync]');
 if(!notice&&failed){notice=document.createElement('small');notice.dataset.appearanceSync='';notice.setAttribute('role','status');header.append(notice);}
 if(notice){notice.hidden=!failed;if(failed)notice.textContent=window.getLanguage?.()==='en'?'Appearance saved on this device. Sync will retry when online.':'Оформление сохранено на этом устройстве. Синхронизация продолжится при подключении.';}
}
async function ppLoadTeacherAppearance(entry){
 if(entry.loading)return entry.loading;
 entry.loading=(async()=>{
  try{
   const read=()=>supabaseClient.from('teacher_appearance').select(ppTeacherAppearanceColumns).eq('teacher_id',entry.id).maybeSingle();
   let {data,error}=await read();if(error)throw error;
   if(!data){
    const {error:insertError}=await supabaseClient.from('teacher_appearance').upsert(
     {teacher_id:entry.id,...entry.value},{onConflict:'teacher_id',ignoreDuplicates:true});
    if(insertError)throw insertError;
    ({data,error}=await read());if(error||!data)throw error||Error('Appearance unavailable');
   }
   if(ppTeacherAppearance!==entry)return;
   entry.value={...data,...entry.pending};entry.ready=true;
   ppCacheTeacherAppearance(entry);ppApplyTeacherAppearance(entry);ppTeacherAppearanceStatus(false);
  }catch{if(ppTeacherAppearance===entry)ppTeacherAppearanceStatus(true);}
 })().finally(()=>{entry.loading=null;});
 return entry.loading;
}
async function ppRestoreTeacherAppearance(user){
 const params=new URLSearchParams(location.search);
 if(!user?.id||params.has('student')||params.has('token'))return;
 const cached=ppReadTeacherCache(user.id);
 const entry={id:user.id,value:cached?.value||ppLegacyTeacherAppearance(user),pending:cached?.pending||{},ready:false,loading:null,saving:false};
 ppTeacherAppearance=entry;
 ppTeacherAppearanceStatus(false);ppApplyTeacherAppearance(entry);
 await ppLoadTeacherAppearance(entry);
 if(entry.ready&&Object.keys(entry.pending).length)void ppFlushTeacherAppearance(entry);
}
async function ppFlushTeacherAppearance(entry){
 if(entry.saving||ppTeacherAppearance!==entry)return;
 entry.saving=true;
 try{
  if(!entry.ready)await ppLoadTeacherAppearance(entry);
  if(!entry.ready)throw Error('Appearance unavailable');
  while(ppTeacherAppearance===entry&&Object.keys(entry.pending).length){
   const changes={...entry.pending};
   const {data,error}=await supabaseClient.from('teacher_appearance').update(changes).eq('teacher_id',entry.id).select('teacher_id').maybeSingle();
   if(error||!data){entry.ready=false;throw error||Error('Appearance row unavailable');}
   for(const key of Object.keys(changes))if(entry.pending[key]===changes[key])delete entry.pending[key];
   ppCacheTeacherAppearance(entry);
  }
  if(ppTeacherAppearance===entry)ppTeacherAppearanceStatus(false);
 }catch{if(ppTeacherAppearance===entry)ppTeacherAppearanceStatus(true);}
 finally{entry.saving=false;}
}
function ppSaveTeacherAppearance(changes){
 const entry=ppTeacherAppearance;
 if(!entry||ppTeacherAppearanceApplying)return;
 Object.assign(entry.value,changes);Object.assign(entry.pending,changes);ppCacheTeacherAppearance(entry);
 void ppFlushTeacherAppearance(entry);
}
window.addEventListener('profiprofit:language',event=>{
 const language=event.detail?.language;
 if(['en','ru','pl'].includes(language))ppSaveTeacherAppearance({language});
});
function ppRefreshTeacherAppearance(){
 const entry=ppTeacherAppearance;if(!entry||entry.saving||entry.loading)return;
 if(Object.keys(entry.pending).length||!entry.ready)void ppFlushTeacherAppearance(entry);
 else void ppLoadTeacherAppearance(entry).then(()=>{if(ppTeacherAppearance===entry&&Object.keys(entry.pending).length)void ppFlushTeacherAppearance(entry);});
}
window.addEventListener('online',ppRefreshTeacherAppearance);
window.addEventListener('focus',ppRefreshTeacherAppearance);


let headers = {
  apikey: SUPABASE_KEY,
  'Content-Type': 'application/json'
};

let students=[],lessons=[],payments=[],groups=[],lessonMembers=[],selectedDate=localISO(new Date()),weekAnchor=new Date();

const statusLabels={
  pending:'Запланировано',
  conducted:'Проведено',
  rescheduled:'Перенесено',
  cancelled_charge:'Отменено — списать',
  cancelled_free:'Отменено — не списывать'
};

const charge=new Set(['conducted','cancelled_charge']);

const statusClass={
  pending:'bg-amber-100 text-amber-800',
  conducted:'bg-emerald-100 text-emerald-800',
  rescheduled:'bg-blue-100 text-blue-800',
  cancelled_charge:'bg-red-100 text-red-800',
  cancelled_free:'bg-slate-100 text-slate-700'
};

const archived=new Set();

function localISO(d){
  return d.getFullYear()+'-'+
    String(d.getMonth()+1).padStart(2,'0')+'-'+
    String(d.getDate()).padStart(2,'0');
}

function datePartsInTimezone(date,timezone){
  const parts=new Intl.DateTimeFormat('en-CA',{
    timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit'
  }).formatToParts(date);
  const result={};
  parts.forEach(p=>{if(p.type!=='literal')result[p.type]=p.value;});
  return {date:result.year+'-'+result.month+'-'+result.day};
}
function dateTimePartsInTimezone(date,timezone){
  const parts=new Intl.DateTimeFormat('en-GB',{
    timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit',
    hour:'2-digit',minute:'2-digit',hourCycle:'h23'
  }).formatToParts(date);
  const result={};
  parts.forEach(p=>{if(p.type!=='literal')result[p.type]=p.value;});
  return {date:result.year+'-'+result.month+'-'+result.day,time:result.hour+':'+result.minute};
}
function zonedDateTimeToTimestamp(date,time,timezone){
  const dm=String(date||'').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const tm=String(time||'').replace('.',':').match(/^(\d{1,2}):(\d{2})/);
  if(!dm||!tm||!isValidTimezone(timezone))return NaN;
  const target=Date.UTC(Number(dm[1]),Number(dm[2])-1,Number(dm[3]),Number(tm[1]),Number(tm[2]));
  let guess=target;
  for(let i=0;i<4;i++){
    const parts=dateTimePartsInTimezone(new Date(guess),timezone);
    const m=parts.date.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const t=parts.time.split(':').map(Number);
    const represented=Date.UTC(Number(m[1]),Number(m[2])-1,Number(m[3]),t[0],t[1]);
    const correction=target-represented;
    guess+=correction;
    if(correction===0)break;
  }
  return guess;
}
function lessonTimestamp(l){
  return zonedDateTimeToTimestamp(l?.date,l?.time,l?.timezone||'Europe/Minsk');
}
function lessonDateTimeInTimezone(l,timezone){
  const ts=lessonTimestamp(l);
  if(!Number.isFinite(ts))return {date:l?.date||'',time:String(l?.time||'11:00').slice(0,5)};
  return dateTimePartsInTimezone(new Date(ts),timezone);
}
function todayISOInTimezone(timezone){
  return datePartsInTimezone(new Date(),timezone).date;
}
function dateAtLocalNoon(date){
  return new Date(String(date||todayISOInTimezone(getTeacherTimezone()))+'T12:00:00');
}

function esc(v){
  return String(v??'').replace(/[&<>'\"]/g,c=>({
    '&':'&amp;',
    '<':'&lt;',
    '>':'&gt;',
    "'":'&#39;',
    '"':'&quot;'
  }[c]));
}

const CURRENCY_STORAGE_KEY='profiprofit-currency';
const CURRENCY_SYMBOLS={EUR:'€',USD:'$',PLN:'zł',BYN:'BYN',RUB:'₽'};
let appCurrency='BYN';
function initCurrency(){
  try{const saved=localStorage.getItem(CURRENCY_STORAGE_KEY);if(isCurrencyCode(saved))appCurrency=saved;}catch(e){}
  const select=document.getElementById('currency-select');
  if(select)select.value=appCurrency;
  updateCurrencyLabel();
}
const TEACHER_TIMEZONE_KEY='profiprofit-teacher-timezone';
let teacherTimezone='Europe/Minsk';
let teacherTimezoneUserId=null;
function isValidTimezone(timezone){
  if(typeof timezone!=='string'||!timezone)return false;
  try{new Intl.DateTimeFormat('en-US',{timeZone:timezone}).format(new Date());return true;}
  catch(e){return false;}
}
function getTeacherTimezone(){
  return isValidTimezone(teacherTimezone)?teacherTimezone:'Europe/Minsk';
}

// Canonical IANA location zones (ICU and tzdb zone.tab) plus fixed UTC
// offsets. This bundled list was compared to both backend pg_timezone_names
// catalogs; it works offline and on browsers without Intl.supportedValuesOf.
// Keep previously stored valid aliases selectable even if not in the list.
const PP_TIME_ZONES=Object.freeze(["Africa/Abidjan","Africa/Accra","Africa/Addis_Ababa","Africa/Algiers","Africa/Asmara","Africa/Asmera","Africa/Bamako","Africa/Bangui","Africa/Banjul","Africa/Bissau","Africa/Blantyre","Africa/Brazzaville","Africa/Bujumbura","Africa/Cairo","Africa/Casablanca","Africa/Ceuta","Africa/Conakry","Africa/Dakar","Africa/Dar_es_Salaam","Africa/Djibouti","Africa/Douala","Africa/El_Aaiun","Africa/Freetown","Africa/Gaborone","Africa/Harare","Africa/Johannesburg","Africa/Juba","Africa/Kampala","Africa/Khartoum","Africa/Kigali","Africa/Kinshasa","Africa/Lagos","Africa/Libreville","Africa/Lome","Africa/Luanda","Africa/Lubumbashi","Africa/Lusaka","Africa/Malabo","Africa/Maputo","Africa/Maseru","Africa/Mbabane","Africa/Mogadishu","Africa/Monrovia","Africa/Nairobi","Africa/Ndjamena","Africa/Niamey","Africa/Nouakchott","Africa/Ouagadougou","Africa/Porto-Novo","Africa/Sao_Tome","Africa/Tripoli","Africa/Tunis","Africa/Windhoek","America/Adak","America/Anchorage","America/Anguilla","America/Antigua","America/Araguaina","America/Argentina/Buenos_Aires","America/Argentina/Catamarca","America/Argentina/Cordoba","America/Argentina/Jujuy","America/Argentina/La_Rioja","America/Argentina/Mendoza","America/Argentina/Rio_Gallegos","America/Argentina/Salta","America/Argentina/San_Juan","America/Argentina/San_Luis","America/Argentina/Tucuman","America/Argentina/Ushuaia","America/Aruba","America/Asuncion","America/Atikokan","America/Bahia","America/Bahia_Banderas","America/Barbados","America/Belem","America/Belize","America/Blanc-Sablon","America/Boa_Vista","America/Bogota","America/Boise","America/Buenos_Aires","America/Cambridge_Bay","America/Campo_Grande","America/Cancun","America/Caracas","America/Catamarca","America/Cayenne","America/Cayman","America/Chicago","America/Chihuahua","America/Ciudad_Juarez","America/Coral_Harbour","America/Cordoba","America/Costa_Rica","America/Coyhaique","America/Creston","America/Cuiaba","America/Curacao","America/Danmarkshavn","America/Dawson","America/Dawson_Creek","America/Denver","America/Detroit","America/Dominica","America/Edmonton","America/Eirunepe","America/El_Salvador","America/Fort_Nelson","America/Fortaleza","America/Glace_Bay","America/Godthab","America/Goose_Bay","America/Grand_Turk","America/Grenada","America/Guadeloupe","America/Guatemala","America/Guayaquil","America/Guyana","America/Halifax","America/Havana","America/Hermosillo","America/Indiana/Indianapolis","America/Indiana/Knox","America/Indiana/Marengo","America/Indiana/Petersburg","America/Indiana/Tell_City","America/Indiana/Vevay","America/Indiana/Vincennes","America/Indiana/Winamac","America/Indianapolis","America/Inuvik","America/Iqaluit","America/Jamaica","America/Jujuy","America/Juneau","America/Kentucky/Louisville","America/Kentucky/Monticello","America/Kralendijk","America/La_Paz","America/Lima","America/Los_Angeles","America/Louisville","America/Lower_Princes","America/Maceio","America/Managua","America/Manaus","America/Marigot","America/Martinique","America/Matamoros","America/Mazatlan","America/Mendoza","America/Menominee","America/Merida","America/Metlakatla","America/Mexico_City","America/Miquelon","America/Moncton","America/Monterrey","America/Montevideo","America/Montserrat","America/Nassau","America/New_York","America/Nome","America/Noronha","America/North_Dakota/Beulah","America/North_Dakota/Center","America/North_Dakota/New_Salem","America/Nuuk","America/Ojinaga","America/Panama","America/Paramaribo","America/Phoenix","America/Port-au-Prince","America/Port_of_Spain","America/Porto_Velho","America/Puerto_Rico","America/Punta_Arenas","America/Rankin_Inlet","America/Recife","America/Regina","America/Resolute","America/Rio_Branco","America/Santarem","America/Santiago","America/Santo_Domingo","America/Sao_Paulo","America/Scoresbysund","America/Sitka","America/St_Barthelemy","America/St_Johns","America/St_Kitts","America/St_Lucia","America/St_Thomas","America/St_Vincent","America/Swift_Current","America/Tegucigalpa","America/Thule","America/Tijuana","America/Toronto","America/Tortola","America/Vancouver","America/Whitehorse","America/Winnipeg","America/Yakutat","Antarctica/Casey","Antarctica/Davis","Antarctica/DumontDUrville","Antarctica/Macquarie","Antarctica/Mawson","Antarctica/McMurdo","Antarctica/Palmer","Antarctica/Rothera","Antarctica/Syowa","Antarctica/Troll","Antarctica/Vostok","Arctic/Longyearbyen","Asia/Aden","Asia/Almaty","Asia/Amman","Asia/Anadyr","Asia/Aqtau","Asia/Aqtobe","Asia/Ashgabat","Asia/Atyrau","Asia/Baghdad","Asia/Bahrain","Asia/Baku","Asia/Bangkok","Asia/Barnaul","Asia/Beirut","Asia/Bishkek","Asia/Brunei","Asia/Calcutta","Asia/Chita","Asia/Colombo","Asia/Damascus","Asia/Dhaka","Asia/Dili","Asia/Dubai","Asia/Dushanbe","Asia/Famagusta","Asia/Gaza","Asia/Hebron","Asia/Ho_Chi_Minh","Asia/Hong_Kong","Asia/Hovd","Asia/Irkutsk","Asia/Jakarta","Asia/Jayapura","Asia/Jerusalem","Asia/Kabul","Asia/Kamchatka","Asia/Karachi","Asia/Kathmandu","Asia/Katmandu","Asia/Khandyga","Asia/Kolkata","Asia/Krasnoyarsk","Asia/Kuala_Lumpur","Asia/Kuching","Asia/Kuwait","Asia/Macau","Asia/Magadan","Asia/Makassar","Asia/Manila","Asia/Muscat","Asia/Nicosia","Asia/Novokuznetsk","Asia/Novosibirsk","Asia/Omsk","Asia/Oral","Asia/Phnom_Penh","Asia/Pontianak","Asia/Pyongyang","Asia/Qatar","Asia/Qostanay","Asia/Qyzylorda","Asia/Rangoon","Asia/Riyadh","Asia/Saigon","Asia/Sakhalin","Asia/Samarkand","Asia/Seoul","Asia/Shanghai","Asia/Singapore","Asia/Srednekolymsk","Asia/Taipei","Asia/Tashkent","Asia/Tbilisi","Asia/Tehran","Asia/Thimphu","Asia/Tokyo","Asia/Tomsk","Asia/Ulaanbaatar","Asia/Urumqi","Asia/Ust-Nera","Asia/Vientiane","Asia/Vladivostok","Asia/Yakutsk","Asia/Yangon","Asia/Yekaterinburg","Asia/Yerevan","Atlantic/Azores","Atlantic/Bermuda","Atlantic/Canary","Atlantic/Cape_Verde","Atlantic/Faeroe","Atlantic/Faroe","Atlantic/Madeira","Atlantic/Reykjavik","Atlantic/South_Georgia","Atlantic/St_Helena","Atlantic/Stanley","Australia/Adelaide","Australia/Brisbane","Australia/Broken_Hill","Australia/Darwin","Australia/Eucla","Australia/Hobart","Australia/Lindeman","Australia/Lord_Howe","Australia/Melbourne","Australia/Perth","Australia/Sydney","Etc/GMT+1","Etc/GMT+10","Etc/GMT+11","Etc/GMT+12","Etc/GMT+2","Etc/GMT+3","Etc/GMT+4","Etc/GMT+5","Etc/GMT+6","Etc/GMT+7","Etc/GMT+8","Etc/GMT+9","Etc/GMT-1","Etc/GMT-10","Etc/GMT-11","Etc/GMT-12","Etc/GMT-13","Etc/GMT-14","Etc/GMT-2","Etc/GMT-3","Etc/GMT-4","Etc/GMT-5","Etc/GMT-6","Etc/GMT-7","Etc/GMT-8","Etc/GMT-9","Europe/Amsterdam","Europe/Andorra","Europe/Astrakhan","Europe/Athens","Europe/Belgrade","Europe/Berlin","Europe/Bratislava","Europe/Brussels","Europe/Bucharest","Europe/Budapest","Europe/Busingen","Europe/Chisinau","Europe/Copenhagen","Europe/Dublin","Europe/Gibraltar","Europe/Guernsey","Europe/Helsinki","Europe/Isle_of_Man","Europe/Istanbul","Europe/Jersey","Europe/Kaliningrad","Europe/Kiev","Europe/Kirov","Europe/Kyiv","Europe/Lisbon","Europe/Ljubljana","Europe/London","Europe/Luxembourg","Europe/Madrid","Europe/Malta","Europe/Mariehamn","Europe/Minsk","Europe/Monaco","Europe/Moscow","Europe/Oslo","Europe/Paris","Europe/Podgorica","Europe/Prague","Europe/Riga","Europe/Rome","Europe/Samara","Europe/San_Marino","Europe/Sarajevo","Europe/Saratov","Europe/Simferopol","Europe/Skopje","Europe/Sofia","Europe/Stockholm","Europe/Tallinn","Europe/Tirane","Europe/Ulyanovsk","Europe/Vaduz","Europe/Vatican","Europe/Vienna","Europe/Vilnius","Europe/Volgograd","Europe/Warsaw","Europe/Zagreb","Europe/Zurich","Indian/Antananarivo","Indian/Chagos","Indian/Christmas","Indian/Cocos","Indian/Comoro","Indian/Kerguelen","Indian/Mahe","Indian/Maldives","Indian/Mauritius","Indian/Mayotte","Indian/Reunion","Pacific/Apia","Pacific/Auckland","Pacific/Bougainville","Pacific/Chatham","Pacific/Chuuk","Pacific/Easter","Pacific/Efate","Pacific/Enderbury","Pacific/Fakaofo","Pacific/Fiji","Pacific/Funafuti","Pacific/Galapagos","Pacific/Gambier","Pacific/Guadalcanal","Pacific/Guam","Pacific/Honolulu","Pacific/Kanton","Pacific/Kiritimati","Pacific/Kosrae","Pacific/Kwajalein","Pacific/Majuro","Pacific/Marquesas","Pacific/Midway","Pacific/Nauru","Pacific/Niue","Pacific/Norfolk","Pacific/Noumea","Pacific/Pago_Pago","Pacific/Palau","Pacific/Pitcairn","Pacific/Pohnpei","Pacific/Ponape","Pacific/Port_Moresby","Pacific/Rarotonga","Pacific/Saipan","Pacific/Tahiti","Pacific/Tarawa","Pacific/Tongatapu","Pacific/Truk","Pacific/Wake","Pacific/Wallis","UTC"]);
const PP_COMMON_ZONES=[
  ['Europe/Warsaw','warsaw','Warsaw'],['Europe/Berlin','berlin','Berlin'],
  ['Europe/London','london','London'],['Europe/Riga','riga','Riga'],['Europe/Vilnius','vilnius','Vilnius'],
  ['Europe/Minsk','minsk','Minsk'],['Europe/Moscow','moscow','Moscow'],
  ['America/New_York','newYork','New York'],['America/Los_Angeles','losAngeles','Los Angeles'],['UTC',null,'UTC']
];
// Use the same instant for both sides of the comparison. The displayed offsets
// are informational; the select still stores only the full IANA zone identifier.
function timeZoneOffsetMinutes(zone,instant){
  const parts=dateTimePartsInTimezone(instant,zone);
  return (Date.parse(parts.date+'T'+parts.time+':00Z')-Math.floor(instant.getTime()/60000)*60000)/60000;
}
function formatTimeZoneOffset(minutes){
  if(minutes===0)return '0';
  const abs=Math.abs(minutes),hours=Math.floor(abs/60),rest=abs%60;
  return (minutes<0?'−':'+')+hours+(rest?':'+String(rest).padStart(2,'0'):'');
}
function timeZoneLabel(zone,instant=new Date(),referenceMinutes=null){
  const minutes=timeZoneOffsetMinutes(zone,instant);
  const utc=minutes===0?'UTC':'UTC'+formatTimeZoneOffset(minutes);
  const common=PP_COMMON_ZONES.find(([value])=>value===zone);
  const city=zone==='UTC'||/^Etc\/GMT[+-]\d+$/.test(zone)?'':common
    ?(common[1]?(window.ppSharedMessage?.('settings.city.'+common[1])??common[2]):common[2])
    :zone.split('/').pop().replaceAll('_',' ');
  const relative=referenceMinutes===null?'':' ('+(window.ppSharedMessage?.('settings.timeZoneRelative')??'{offset}h vs yours').replace('{offset}',formatTimeZoneOffset(minutes-referenceMinutes))+')';
  return (city?city+' · ':'')+utc+relative;
}
const PP_RUSSIAN_EUROPE_ZONES=new Set(['Europe/Astrakhan','Europe/Kaliningrad','Europe/Kirov','Europe/Moscow','Europe/Samara','Europe/Saratov','Europe/Ulyanovsk','Europe/Volgograd']);
let ppSupportedTimeZones=null;
function populateTimezoneSelect(select,current){
  if(!select)return;
  const selected=isValidTimezone(current)?current:'Europe/Minsk';
  ppSupportedTimeZones??=PP_TIME_ZONES.filter(isValidTimezone);
  const available=new Set(ppSupportedTimeZones);
  available.add(selected);
  const fragment=document.createDocumentFragment();
  const instant=new Date();
  const referenceMinutes=['add-student-timezone','student-edit-timezone'].includes(select.id)?timeZoneOffsetMinutes(getTeacherTimezone(),instant):null;
  function appendGroup(label,zones){
    if(!zones.length)return;
    const group=document.createElement('optgroup');group.label=label;
    for(const zone of zones){
      const option=document.createElement('option');option.value=zone;option.textContent=timeZoneLabel(zone,instant,referenceMinutes);option.title=zone;group.append(option);
      available.delete(zone);
    }
    fragment.append(group);
  }
  appendGroup(window.ppSharedMessage?.('settings.timeZonesCommon')??'Common time zones',PP_COMMON_ZONES.map(([zone])=>zone).filter(zone=>available.has(zone)));
  const regions=new Map();
  for(const zone of available){
    const key=zone.startsWith('Etc/')?'Etc':zone.split('/')[0];
    if(!regions.has(key))regions.set(key,[]);
    regions.get(key).push(zone);
  }
  for(const [region,zones] of [...regions].sort(([a],[b])=>a==='Etc'?1:b==='Etc'?-1:a.localeCompare(b))){
    const label=region==='Etc'?(window.ppSharedMessage?.('settings.timeZoneOffsets')??'Fixed UTC offsets'):region;
    appendGroup(label,zones.sort((a,b)=>Number(PP_RUSSIAN_EUROPE_ZONES.has(a))-Number(PP_RUSSIAN_EUROPE_ZONES.has(b))||a.localeCompare(b)));
  }
  select.replaceChildren(fragment);
  select.value=selected;
}
window.addEventListener('profiprofit:language',()=>{
  for(const id of ['teacher-timezone-select','student-edit-timezone','add-student-timezone']){
    const select=document.getElementById(id);
    if(select)populateTimezoneSelect(select,select.value||getTeacherTimezone());
  }
});
function translateHomeworkSettings(){
 document.querySelectorAll('[data-hw-label]').forEach(el=>{
  const key=el.dataset.hwLabel;
  el.textContent=window.ppSharedMessage?.(key==='save'?'settings.save':'homework.telegram.'+key)||el.textContent;
 });
}
window.addEventListener('profiprofit:language',translateHomeworkSettings);
window.addEventListener('DOMContentLoaded',translateHomeworkSettings);

function lessonDurationKey(userId){
  return 'profiprofit:lesson-duration:'+userId;
}
function getTeacherLessonDuration(userId=window.currentUser?.id){
  if(userId)try{
    const minutes=Number(localStorage.getItem(lessonDurationKey(userId)));
    if(Number.isSafeInteger(minutes)&&minutes>0)return Math.min(90,Math.max(15,Math.round(minutes/5)*5));
  }catch{}
  return 60;
}
const lessonDurationInput=document.getElementById('teacher-lesson-duration');
lessonDurationInput?.addEventListener('change',()=>{
  const userId=window.currentUser?.id;
  if(userId&&lessonDurationInput.reportValidity()&&Number.isSafeInteger(lessonDurationInput.valueAsNumber)){
    try{localStorage.setItem(lessonDurationKey(userId),String(lessonDurationInput.valueAsNumber));}catch{}
  }
  lessonDurationInput.value=String(getTeacherLessonDuration());
});

async function loadTeacherTimezone(userId){
  if(lessonDurationInput)lessonDurationInput.value=String(getTeacherLessonDuration(userId));
  teacherTimezoneUserId=userId||null;
  let timezone='Europe/Minsk';
  const notice=document.getElementById('homework-tg');
  if(notice)notice.value='auto';
  if(userId){
    const rows=await db('/profiles?id=eq.'+encodeURIComponent(userId)+'&select=id,name,timezone,homework_telegram,telegram_username,telegram_chat_id,telegram_link_token,telegram_connected_at');
    if(Array.isArray(rows)&&rows[0]){
      if(isValidTimezone(rows[0].timezone))timezone=rows[0].timezone;
      window.teacherProfile=rows[0];
      if(notice)notice.value=rows[0].homework_telegram==='off'?'off':'auto';
      window.currentTeacherName=String(rows[0].name||'').trim();
      const nameInput=document.getElementById('teacher-display-name');
      if(nameInput)nameInput.value=window.currentTeacherName;
      const telegramInput=document.getElementById('teacher-telegram-username');
      if(telegramInput)telegramInput.value=rows[0].telegram_username||'';
      renderTeacherTelegramStatus(rows[0]);
    }
  }
  teacherTimezone=timezone;
  try{localStorage.setItem(TEACHER_TIMEZONE_KEY,timezone);}catch(e){}
  selectedDate=todayISOInTimezone(timezone);
  weekAnchor=dateAtLocalNoon(selectedDate);
  const select=document.getElementById('teacher-timezone-select');
  populateTimezoneSelect(select,timezone);
}

function renderTeacherTelegramStatus(profile={}){
  const status=document.getElementById('teacher-telegram-status');
  const linkBox=document.getElementById('teacher-telegram-link');
  const connectButton=document.getElementById('teacher-telegram-connect');
  if(!status)return;
  const connected=!!profile.telegram_chat_id;
  status.textContent=connected?'Подключён ✓':'Не подключён';
  status.className='text-sm font-semibold '+(connected?'text-emerald-600':'text-amber-600');
  if(linkBox){
    linkBox.value=profile.telegram_link_token?'https://t.me/ProfiProfitMonitorBot?start=teacher_'+profile.telegram_link_token:'';
    linkBox.classList.toggle('hidden',!profile.telegram_link_token||connected);
  }
  if(connectButton)connectButton.textContent=profile.telegram_link_token&&!connected?'Обновить ссылку подключения':'Создать ссылку подключения';
}
async function createTeacherTelegramLink(){
  try{
    const {data:{user},error}=await supabaseClient.auth.getUser();
    if(error)throw error;
    if(!user?.id)throw new Error('Войдите в аккаунт.');
    const token=crypto.randomUUID();
    await db('/profiles?on_conflict=id',{
      method:'POST',headers:{...headers,Prefer:'resolution=merge-duplicates,return=minimal'},
      body:JSON.stringify({id:user.id,telegram_link_token:token,telegram_chat_id:null,telegram_connected_at:null})
    });
    renderTeacherTelegramStatus({telegram_link_token:token});
    const link=document.getElementById('teacher-telegram-link');
    if(link){link.classList.remove('hidden');link.select();}
  }catch(e){showError(e);}
}
async function copyTeacherTelegramLink(){
  const link=document.getElementById('teacher-telegram-link')?.value;
  if(!link)return;
  try{await navigator.clipboard.writeText(link);ppNotify('Ссылка скопирована. Открой её в Telegram и нажми Start.');}
  catch(e){const input=document.getElementById('teacher-telegram-link');input?.select();ppNotify('Ссылка выделена — скопируй её вручную.');}
}

async function saveTeacherDisplayName(){
  try{
    const input=document.getElementById('teacher-display-name');
    const name=String(input?.value||'').trim();
    if(name.length>80)throw new Error('Имя должно быть не длиннее 80 символов.');
    const {data:{user},error}=await supabaseClient.auth.getUser();
    if(error)throw error;
    if(!user?.id)throw new Error('Войдите в аккаунт, чтобы сохранить имя.');
    await db('/profiles?on_conflict=id',{
      method:'POST',
      headers:{...headers,Prefer:'resolution=merge-duplicates,return=minimal'},
      body:JSON.stringify({id:user.id,name:name||null})
    });
    window.currentTeacherName=name;
    window.teacherProfile={...(window.teacherProfile||{}),name};
    if(typeof renderDashboard==='function')renderDashboard();
    ppNotify('Имя сохранено.');
  }catch(e){showError(e);}
}

async function saveTeacherTelegramUsername(noticesOnly=false){
  try{
    const input=document.getElementById('teacher-telegram-username');
    const username=String(input?.value||'').trim().replace(/^@/,'');
    if(!noticesOnly&&username&&!/^[A-Za-z0-9_]{5,32}$/.test(username)){
      throw new Error('Укажи Telegram username: от 5 до 32 символов, латинские буквы, цифры и _.');
    }
    const {data:{user},error}=await supabaseClient.auth.getUser();
    if(error)throw error;
    if(!user?.id)throw new Error('Войдите в аккаунт, чтобы сохранить Telegram.');
    const preference=document.getElementById('homework-tg')?.value;
    if(noticesOnly&&!preference)return;
    const changes=noticesOnly?{homework_telegram:preference}:{telegram_username:username||null};
    await db('/profiles?on_conflict=id',{
      method:'POST',
      headers:{...headers,Prefer:'resolution=merge-duplicates,return=minimal'},
      body:JSON.stringify({id:user.id,...changes})
    });
    if(!noticesOnly&&input)input.value=username?'@'+username:'';
    ppNotify(window.ppSharedMessage('homework.telegram.saved'));
  }catch(e){showError(e);}
}
async function setTeacherTimezone(timezone){
  try{
    if(!isValidTimezone(timezone))throw new Error('Некорректный часовой пояс');
    const {data:{user},error}=await supabaseClient.auth.getUser();
    if(error)throw error;
    if(!user?.id)throw new Error('Войдите в аккаунт, чтобы сохранить часовой пояс.');
    const response=await db('/profiles?on_conflict=id',{
      method:'POST',
      headers:{...headers,Prefer:'resolution=merge-duplicates,return=minimal'},
      body:JSON.stringify({id:user.id,timezone})
    });
    teacherTimezone=timezone;
    teacherTimezoneUserId=user.id;
    try{localStorage.setItem(TEACHER_TIMEZONE_KEY,timezone);}catch(e){}
    selectedDate=todayISOInTimezone(timezone);
    weekAnchor=dateAtLocalNoon(selectedDate);
    const select=document.getElementById('teacher-timezone-select');
    if(select)select.value=timezone;
    if(typeof renderWeek==='function')renderWeek();
    if(typeof renderDay==='function')renderDay();
    ppNotify('Часовой пояс сохранён в профиле. Календарь обновлён.');
  }catch(e){
    showError(e);
    const select=document.getElementById('teacher-timezone-select');
    if(select)select.value=getTeacherTimezone();
  }
}
document.addEventListener('DOMContentLoaded',()=>{
  const select=document.getElementById('teacher-timezone-select');
  populateTimezoneSelect(select,getTeacherTimezone());
});
function setCurrency(currency){
  if(!isCurrencyCode(currency))return;
  appCurrency=currency;
  try{localStorage.setItem(CURRENCY_STORAGE_KEY,currency)}catch(e){}
  const select=document.getElementById('currency-select');
  if(select)select.value=currency;
  updateCurrencyLabel();
  if(typeof renderStudents==='function')renderStudents();
  if(typeof renderDashboard==='function')renderDashboard();
  if(typeof renderWeek==='function')renderWeek();
  if(typeof renderDay==='function')renderDay();
}
function updateCurrencyLabel(){
  const label=document.getElementById('currency-label');
  if(label)label.textContent=window.ppSharedMessage?.('settings.currency')??(typeof getLanguage==='function'&&getLanguage()==='en'?'Legacy currency':'Валюта старых записей');
}
function updateLegacyCurrencyVisibility(){
  const old=students.some(s=>!isCurrencyCode(s.currency))||
    payments.some(p=>!isCurrencyCode(p.currency)&&!isCurrencyCode(studentById(p.student_id)?.currency))||
    lessons.some(l=>!l.group_id&&!isCurrencyCode(l.currency)&&!isCurrencyCode(studentById(l.student_id)?.currency))||
    lessonMembers.some(m=>!isCurrencyCode(m.currency)&&!isCurrencyCode(studentById(m.student_id)?.currency));
  document.getElementById('legacy-currency-setting')?.classList.toggle('hidden',!old);
}
// A currency belongs to the student and to new monetary snapshots. NULL is
// the historical browser-selected denomination; do not relabel old records.
function isCurrencyCode(value){return typeof value==='string'&&Object.hasOwn(CURRENCY_SYMBOLS,value);}
function currencyCode(value){return isCurrencyCode(value)?value:appCurrency;}
function studentById(id){return students.find(s=>id!=null&&String(s.id)===String(id));}
function money(n,currency){
  const language=typeof getLanguage==='function'?getLanguage():'ru';
  return Number(n||0).toLocaleString(language==='en'?'en-US':language==='pl'?'pl-PL':'ru-RU',{
    maximumFractionDigits:2
  })+' '+CURRENCY_SYMBOLS[currencyCode(currency)];
}
function moneyTotals(parts){
  const totals=new Map();
  for(const part of parts){
    const currency=currencyCode(part.currency);
    totals.set(currency,(totals.get(currency)||0)+Number(part.amount||0));
  }
  if(!totals.size)return money(0);
  const order=Object.keys(CURRENCY_SYMBOLS);
  return [...totals].sort(([a],[b])=>order.indexOf(a)-order.indexOf(b))
    .map(([currency,amount])=>money(amount,currency)).join(' · ');
}
function lessonCurrencyParts(l,free=false){
  if(!l.group_id)return [{amount:free?0:Number(l.price||0),currency:l.currency??studentById(l.student_id)?.currency}];
  const members=lessonMembersFor(l);
  if(members.length)return members.map(m=>({amount:free||m.charged===false?0:Number(m.price??studentById(m.student_id)?.price??0),currency:m.currency??studentById(m.student_id)?.currency,name:studentById(m.student_id)?.name}));
  return students.filter(s=>!s.archived&&String(s.group_id)===String(l.group_id))
    .map(s=>({amount:free?0:Number(s.price??0),currency:s.currency,name:s.name}));
}
function lessonMoney(l){return moneyTotals(lessonCurrencyParts(l,['cancelled_free','rescheduled'].includes(l.status)));}
// A scalar group price is retained only for old, single-denomination consumers.
function groupLegacyPrice(parts){
  const currencies=new Set(parts.map(p=>p.currency??null));
  return currencies.size<=1?parts.reduce((sum,p)=>sum+Number(p.amount||0),0):0;
}
function paymentCurrency(p){return p.currency??studentById(p.student_id)?.currency;}
function updatePaymentCurrency(kind,studentId){
  const input=document.getElementById(kind+'-payment-amount');
  const label=document.getElementById(kind+'-payment-currency');
  const currency=studentId?currencyCode(studentById(studentId)?.currency):'';
  if(label)label.textContent=currency?' ('+currency+')':'';
  if(input){if(input.dataset.currency&&input.dataset.currency!==currency)input.value='';input.dataset.currency=currency;input.placeholder=currency||'';}
}

function togglePasswordVisibility(inputId,button){
  const input=document.getElementById(inputId);
  if(!input||!button)return;
  const show=input.type==='password';
  input.type=show?'text':'password';
  button.setAttribute('aria-label',show?'Скрыть пароль':'Показать пароль');
  button.title=show?'Скрыть пароль':'Показать пароль';
  button.innerHTML=show
    ?'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8"/><path d="M9.9 5.2A10.8 10.8 0 0 1 12 5c6.5 0 10 7 10 7a15 15 0 0 1-3.1 3.9M6.2 6.2C3.5 8 2 12 2 12s3.5 7 10 7c1.2 0 2.3-.2 3.3-.6"/></svg>'
    :'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>';
}
function showError(e){
  console.error(e);
  const b=document.getElementById('error-box');
  b.textContent='Ошибка: '+(e.message||e);
  b.classList.remove('hidden');
  setTimeout(()=>b.classList.add('hidden'),5000);
}

async function setRestAuthToken(session){
  if(!session?.access_token)return false;
  headers={
    ...headers,
    Authorization:'Bearer '+session.access_token
  };
  return true;
}

async function refreshRestAuthSession(){
  const {data,error}=await supabaseClient.auth.refreshSession();
  if(error)throw error;
  await setRestAuthToken(data?.session);
  return data?.session||null;
}

async function db(path,opt={},retryAuth=true){
  // Keep REST requests aligned with the current Supabase Auth session.
  try{
    const {data:{session}}=await supabaseClient.auth.getSession();
    await setRestAuthToken(session);
  }catch(e){
    console.warn('Could not read Supabase auth session:',e);
  }

  const r=await fetch(API+path,{
    ...opt,
    headers:{
      ...headers,
      ...(opt.headers||{})
    }
  });

  const t=await r.text();

  // A restored browser session can occasionally contain a JWT whose iat
  // is rejected by PostgREST as being in the future. Refresh the Auth
  // session once and retry the same request with the new access token.
  if(!r.ok && retryAuth && /PGRST303|JWT issued at future/i.test(t)){
    await refreshRestAuthSession();
    return db(path,opt,false);
  }

  if(!r.ok)throw new Error(t||r.statusText);

  return t.trim()?JSON.parse(t):null;
}
function lessonMembersFor(l){
  return lessonMembers.filter(
    m=>String(m.lesson_id)===String(l.id)
  );
}

function studentsForLesson(l){
  return lessonMembersFor(l)
    .map(m=>students.find(
      s=>String(s.id)===String(m.student_id)
    ))
    .filter(Boolean);
}

function lessonTitle(l){
  if(l.group_id){
    const g=groups.find(
      x=>String(x.id)===String(l.group_id)
    );

    const names=studentsForLesson(l)
      .map(s=>s.name);

    return g
      ?g.name+(names.length?' ('+names.join(', ')+')':'')
      :names.join(', ');
  }

  return l.student;
}

function lessonPriceTotal(l){
  if(l.group_id){
    const members=lessonMembersFor(l);

    if(members.length){
      return members.reduce(
        (a,m)=>
          a+
          Number(
            m.price??
            students.find(
              s=>String(s.id)===String(m.student_id)
            )?.price??
            0
          ),
        0
      );
    }

    return students
      .filter(
        s=>
          !s.archived&&
          String(s.group_id)===String(l.group_id)
      )
      .reduce(
        (a,s)=>a+Number(s.price??0),
        0
      );
  }

  return Number(l.price||0);
}
async function loadData(){
  [students,lessons,payments,groups,lessonMembers]=await Promise.all([
    db('/students?select=id,name,price,currency,group_id,archived,email,telegram,telegram_chat_id,telegram_link_token,telegram_connected_at,telegram_notify_1h,telegram_notify_10m,telegram_notify_changes,telegram_notify_payments,telegram_notify_homework,telegram_notify_balance,google_meet_url,timezone,notification_language,native_language,learning_language,english_variant'),
    db('/lessons?select=id,student,student_id,series_id,date,time,timezone,price,currency,status,duration,group_id,comment'),
    db('/payments?select=id,student,student_id,amount,currency,date'),
    db('/groups?select=id,name'),
    db('/lesson_members?select=id,lesson_id,student_id,price,currency,charged,attendance_status')
  ]);

  students=students||[];
  lessons=lessons||[];
  payments=payments||[];
  groups=groups||[];
  lessonMembers=lessonMembers||[];
  updateLegacyCurrencyVisibility();

  archived.clear();

  students
    .filter(s=>s.archived)
    .forEach(s=>archived.add(String(s.id)));


}

function lessonEndTimestamp(l){
  if(!l?.date)return null;

  const rawTime=String(l.time||'23:59').replace('.',':');
  const [hRaw,mRaw]=rawTime.split(':');
  const h=Number(hRaw);
  const m=Number(mRaw);

  if(!Number.isFinite(h)||!Number.isFinite(m))return null;

  const duration=Math.max(
    1,
    Number(l.duration)||60
  );

  const start=lessonTimestamp(l);
  if(!Number.isFinite(start))return null;
  return start+duration*60000;
}

const TAB_PATHS={dashboard:'/dashboard',calendar:'/calendar',students:'/students',materials:'/materials',admin:'/admin','system-health':'/system-health',settings:'/settings'};
function getTabFromPath(){
  const path=location.pathname.replace(/\/+$/,'')||'/';
  const entry=Object.entries(TAB_PATHS).find(([,route])=>route===path);
  return entry?.[0]==='calendar'?'dashboard':entry?.[0]||'dashboard';
}
// A shared app-styled dialog is available after Classroom initialization; the
// small fallback also covers legacy pages before the deferred bundle loads.
function ppAskDialog(title,message,choices,cancel='cancel'){
 if(window.ppAppDialog)return window.ppAppDialog(title,message,choices,cancel);
 if(document.querySelector('dialog.pp-app-dialog[open]'))return Promise.resolve(cancel);
 return new Promise(resolve=>{
  const d=document.createElement('dialog');d.className='pp-app-dialog mb-dialog';
  const h=document.createElement('h2');h.textContent=title;d.setAttribute('aria-label',title);
  const p=document.createElement('p');p.textContent=message;
  const actions=document.createElement('div');actions.className='mb-dialog-actions';
  const done=value=>{d.remove();resolve(value);};
  for(const choice of choices){const b=document.createElement('button');b.type='button';b.textContent=choice.label;b.dataset.choice=choice.value;if(choice.primary)b.className='primary';b.onclick=()=>done(choice.value);actions.append(b);}
  d.append(h,p,actions);document.body.append(d);
  d.addEventListener('cancel',e=>{e.preventDefault();done(cancel);});
  d.addEventListener('close',()=>done(cancel),{once:true});
  try{d.showModal();actions.querySelector('[data-choice="'+cancel+'"]')?.focus();}catch{done(cancel);}
 });
}
async function ppConfirmAction(message){return await ppAskDialog(homeworkText('Confirm action','Подтвердите действие'),String(message),[{value:'cancel',label:homeworkText('Cancel','Отмена')},{value:'ok',label:homeworkText('Confirm','Подтвердить'),primary:true}])==='ok';}
function ppNotify(message){return ppAskDialog(homeworkText('Message','Сообщение'),String(message),[{value:'ok',label:'OK',primary:true}],'ok');}
function setupTeacherSettings(){
  const root=document.getElementById('tab-settings');
  const list=root?.querySelector('.pp-settings-tabs');
  if(!list)return;
  const tabs=Array.from(list.querySelectorAll('[role="tab"]'));
  const panels=tabs.map(tab=>document.getElementById(tab.getAttribute('aria-controls')));
  window.ppSetupMaterialTips?.(root,supabaseClient.auth);
  const usage=root.querySelector('#settings-storage-used');
  const bar=root.querySelector('#settings-plan progress');
  const warning=root.querySelector('#settings-storage-warning');
  const trial=root.querySelector('#settings-trial');
  const targets='#pp-mobile-menu,#profile-menu-button,.pp-mobile-profile-entry,#profile-settings-entry,#settings-tab-plan';
  const label=key=>window.ppSharedMessage('teacherIntro.'+key);
  const offer=root.querySelector('#plan-offer');
  const view=root.querySelector('#plan-view');
  const comparison=root.querySelector('#plan-comparison');
  function expandPlans(open){
    comparison.hidden=!open;
    view.setAttribute('aria-expanded',String(open));
  }
  view.addEventListener('click',()=>expandPlans(comparison.hidden));
  let accountPlan;
  let owner,bytes,threshold,deadline,storageLevel=0,request=0,failed=false,freshUntil=0;
  function reset(){
    request++;
    accountPlan=owner=bytes=threshold=deadline=undefined;
    expandPlans(false);
    freshUntil=0;
    storageLevel=0;
    failed=false;
    renderUsage();
  }
  root.addEventListener('pp-account-reset',reset);
  function renderUsage(){
    const lang=window.getLanguage();
    const state=['','warning','critical'];
    const date=deadline&&new Date(deadline+'T00:00:00Z');
    const now=new Date();
    const today=Date.UTC(now.getFullYear(),now.getMonth(),now.getDate());
    const days=date?(date.getTime()-today)/86400000:Infinity;
    const trialLevel=days<=2?2:days<=7?1:0;
    const level=Math.max(storageLevel,trialLevel);
    document.querySelectorAll(targets).forEach(el=>{
      if(level){
        el.dataset.planAttention=state[level];
        el.setAttribute('aria-description',label(level===2?'attentionCritical':'attentionWarning'));
      }else{
        delete el.dataset.planAttention;
        el.removeAttribute('aria-description');
      }
    });
    const paid=accountPlan==='paid';
    const renew=!!date&&days<=7;
    offer.hidden=!paid&&!date&&accountPlan!=='demo';
    const badge=root.querySelector('#plan-badge');
    badge.textContent=label(paid?'paidActive':days<0?'trialOver':'trialActive');
    badge.dataset.planLevel=state[trialLevel];
    root.querySelector('#plan-headline').textContent=label(renew?'continueTitle':'activeTitle');
    const mail=key=>'mailto:profiprofit.com@gmail.com?subject='+encodeURIComponent(label(key));
    root.querySelector('#plan-question').href=mail('questionSubject');
    root.querySelector('#plan-renew').href=mail('renewSubject');
    const action=root.querySelector('#plan-action');
    action.textContent=label(paid?'manage':'extend');
    action.href=mail(paid?'manageSubject':'renewSubject');
    view.hidden=paid||renew;
    action.hidden=!view.hidden;
    if(view.hidden||offer.hidden)expandPlans(false);
    trial.hidden=!date;
    trial.textContent=date?label(days<0?'trialEnded':'trialUntil')+' '+date.toLocaleDateString(lang,{dateStyle:'long',timeZone:'UTC'}):'';
    const known=Number.isSafeInteger(bytes)&&bytes>=0&&!failed;
    const format=value=>{
      const units=['byte','kilobyte','megabyte','gigabyte','terabyte'];
      let i=0;
      while(i<units.length-1&&value>=1024**(i+1))i++;
      return new Intl.NumberFormat(lang,{style:'unit',unit:units[i],unitDisplay:i?'short':'long',maximumFractionDigits:1}).format(value/1024**i);
    };
    usage.textContent=known?format(bytes)+(threshold?' · '+label('storageAllocated')+' '+format(threshold):''):label(bytes===undefined&&!failed?'storageLoading':'storageUnknown');
    if(known&&bytes>=1024&&!threshold)usage.textContent+=' ('+new Intl.NumberFormat(lang,{style:'unit',unit:'byte',unitDisplay:'long'}).format(bytes)+')';
    root.querySelector('#plan-reminder').hidden=!threshold;
    bar.hidden=!known||!threshold;
    bar.dataset.planLevel=state[storageLevel];
    if(!bar.hidden){
      bar.max=threshold;
      bar.value=Math.min(bytes,threshold);
      const percent=new Intl.NumberFormat(lang,{style:'percent',maximumFractionDigits:1});
      const ratio=bytes/threshold;
      const displayed=ratio>0&&ratio<0.001?'< '+percent.format(0.001):
        ratio>1&&ratio<1.001?'> '+percent.format(1):percent.format(ratio);
      usage.textContent+=' · '+displayed;
      bar.setAttribute('aria-valuetext',usage.textContent);
    }
    const notice=root.querySelector('#settings-storage-notice');
    notice.hidden=bar.hidden||!storageLevel;
    if(!notice.hidden){
      warning.dataset.planLevel=state[storageLevel];
      const message=bytes>threshold?'storageExceeded':bytes===threshold?'storageReached':
        storageLevel===2?'storageCritical':'storageWarning';
      warning.textContent=label(message);
      const upgrade=!paid&&(accountPlan==='demo'||!!date);
      const requestSpace=root.querySelector('#settings-storage-action');
      requestSpace.textContent=label(upgrade?'upgradePlan':'requestSpace');
      requestSpace.href=mail(upgrade?'upgradeSubject':'spaceSubject');
    }
  }
  function applyPlan(user,plan){
    if(!user||!plan)return;
    if(owner&&owner!==user)reset();
    owner=user;
    const limit=plan.storage_alert_bytes;
    threshold=Number.isSafeInteger(limit)&&limit>0?limit:null;
    accountPlan=plan.plan;
    const end=accountPlan==='paid'?null:plan.trial_ends_on;
    deadline=/^\d{4}-\d{2}-\d{2}$/.test(end)&&Number.isFinite(Date.parse(end))?end:null;
    if(!threshold)storageLevel=0;
    if(threshold||Number.isSafeInteger(plan.storage_bytes)){
      bytes=plan.storage_bytes;
      failed=false;
      if(threshold&&Number.isSafeInteger(bytes)&&bytes>=0){
        storageLevel=bytes>=threshold*.95?2:bytes>=threshold*.80?1:0;
      }
    }
    renderUsage();
  }
  // Existing access check runs at login and on return to the window.
  window.ppApplyTeacherPlan=(user,plan)=>{
    applyPlan(user,plan);
    freshUntil=threshold&&Number.isSafeInteger(bytes)&&bytes>=0?Date.now()+30000:0;
  };
  async function loadUsage(){
    const user=window.currentUser?.id;
    if(!user)return;
    if(Date.now()<freshUntil&&owner===user){
      freshUntil=0;
      renderUsage();
      return;
    }
    const token=++request;
    try{
      const {data,error}=await supabaseClient.rpc('get_my_plan_state');
      if(token!==request||user!==window.currentUser?.id)return;
      if(!error&&data){
        bytes=data.storage_bytes;
        failed=false;
        applyPlan(user,data);
        return;
      }
    }catch{ /* Keep the last confirmed attention level. */ }
    if(token!==request||user!==window.currentUser?.id)return;
    failed=true;
    renderUsage();
  }
  function translate(){
    renderUsage();
    root.querySelectorAll('[data-settings-label]').forEach(node=>{
      node.textContent=window.ppSharedMessage('teacherIntro.'+node.dataset.settingsLabel);
    });
  }
  function revealSelectedTab(){
    const tab=list.querySelector('[aria-selected=true]');
    if(!tab||!list.clientWidth)return;
    const edge=list.getBoundingClientRect(), selected=tab.getBoundingClientRect();
    if(selected.right>edge.right)list.scrollLeft+=selected.right-edge.right;
    else if(selected.left<edge.left)list.scrollLeft+=selected.left-edge.left;
  }
  window.addEventListener('profiprofit:language',()=>{translate();revealSelectedTab();});
  if(typeof ResizeObserver==='function')new ResizeObserver(revealSelectedTab).observe(list);
  let rulesOpened=false;
  function select(index,focus=false){
    tabs.forEach((tab,i)=>{
      tab.classList.toggle('is-active',index===i);
      tab.setAttribute('aria-selected',String(index===i));
      tab.tabIndex=index===i?0:-1;
      panels[i].hidden=index!==i;
    });
    if(focus)tabs[index].focus();
    revealSelectedTab();
    if(panels[index].id==='settings-plan')void loadUsage();
    if(panels[index].id==='settings-profile')openTeacherIntroSettings(panels[index]);
    if(index===0&&!rulesOpened){
      rulesOpened=true;
      void window.ppTeacherRules?.open(window.currentUser?.id);
    }
  }
  function navigate(index,focus=false){
    select(index,focus);
    if(typeof history==='undefined')return;
    const url=new URL(location.href);
    const anchor=document.getElementById(url.hash.slice(1));
    if(!url.hash||panels.some(panel=>panel.contains(anchor))||tabs.includes(anchor)){
      url.hash=panels[index].id;
      history.replaceState(history.state,'',url);
    }
  }
  tabs.forEach((tab,index)=>{
    tab.addEventListener('click',()=>navigate(index));
    tab.addEventListener('keydown',event=>{
      const next={Home:0,End:tabs.length-1,ArrowLeft:(index+tabs.length-1)%tabs.length,ArrowRight:(index+1)%tabs.length}[event.key];
      if(!Number.isInteger(next))return;
      event.preventDefault();
      navigate(next,true);
    });
  });
  return panelId=>{
    translate();
    rulesOpened=false;
    const target=document.getElementById(panelId||location.hash.slice(1));
    const index=panels.findIndex((panel,i)=>panel.contains(target)||target===tabs[i]);
    if(panelId)navigate(Math.max(0,index));
    else select(Math.max(0,index));
    if(index>=0&&!panelId&&target!==panels[index]){
      const details=target.closest?.('details');
      if(details)details.open=true;
      target.scrollIntoView({block:'nearest'});
    }
  };
}
const openTeacherSettings=setupTeacherSettings();
function switchTab(t,options={}){
  if(t!=='materials')window.ppOnboarding?.cancelNavigation();
  if(t==='materials' && options.history!==false && !document.getElementById('tab-materials')?.classList.contains('hidden')){
    if(!window.dispatchEvent(new Event('profiprofit:return-material-library',{cancelable:true})))return;
  }
  if(t!=='materials' && !options.materialExitApproved && !document.getElementById('tab-materials')?.classList.contains('hidden')){
    if(!window.dispatchEvent(new CustomEvent('profiprofit:leave-materials',{cancelable:true,detail:{resume:()=>switchTab(t,{...options,materialExitApproved:true})}})))return;
  }
  const allowed=['dashboard','calendar','students','materials','admin','system-health','settings'];
  if(!allowed.includes(t))t='dashboard';
  if(t==='calendar')t='dashboard';
  if((t==='admin'||t==='system-health')&&!platformAdmin)t='dashboard';
  ['dashboard','calendar','students','materials','admin','system-health','settings'].forEach(name=>{
    document.getElementById('tab-'+name)?.classList.toggle('hidden',t!==name);
    const side=document.querySelector('.native-sidebar [data-native-tab="'+name+'"]');
    if(side){side.classList.toggle('is-active',t===name);side.setAttribute('aria-current',t===name?'page':'false');}
    const nav=document.getElementById('nav-'+name);
    if(nav){
      nav.className='px-4 py-2 rounded-xl font-semibold '+(t===name?'bg-indigo-600 text-white':'bg-slate-100');
      if(name==='admin'&&!platformAdmin)nav.classList.add('hidden');
    }
  });
  const nextPath=TAB_PATHS[t];
  if(options.history!==false&&location.pathname!==nextPath){
    const method=options.replace?'replaceState':'pushState';
    const params=new URLSearchParams(location.search);
    for(const key of ['lesson','exercise','preview'])params.delete(key);
    const query=params.toString();
    history[method]({tab:t},'',nextPath+(query?'?'+query:'')+location.hash);
  }
  if(t==='admin')return loadPlatformAdminDashboard();
  if(t==='system-health')return loadPlatformSystemHealth();
  if(t==='materials')loadIntegratedMaterials();
  if(t==='students'){if(typeof queueNativeStudentsWorkspaceSize==='function')queueNativeStudentsWorkspaceSize();if(typeof loadVisibleNativeStudentHomework==='function')loadVisibleNativeStudentHomework();}
  if(t==='settings')openTeacherSettings?.(options.settingsPanel);
}
window.addEventListener('popstate',()=>{
  if(!document.getElementById('teacher-app')?.classList.contains('hidden')){
    switchTab(getTabFromPath(),{history:false});
  }
});

function dashboardLessonCharge(l){
  if(!charge.has(l.status))return 0;
  if(!l.group_id)return Number(l.price||0);
  const members=lessonMembersFor(l);
  if(members.length)return members.reduce((sum,m)=>{if(m.charged===false)return sum;const s=students.find(x=>String(x.id)===String(m.student_id));return sum+Number(m.price??s?.price??0);},0);
  return lessonPriceTotal(l);
}

function dashboardStudentStats(student){
  const groupLessonIds=new Set(
    lessonMembersForStudent(student.id).map(m=>String(m.lesson_id))
  );
  const studentLessons=lessons.filter(l=>
    (!l.group_id&&String(l.student_id||'')===String(student.id))||groupLessonIds.has(String(l.id))
  );
  const income=payments.filter(p=>String(p.student_id||'')===String(student.id))
    .reduce((sum,p)=>sum+Number(p.amount||0),0);
  const expenses=studentLessons.filter(l=>charge.has(l.status))
    .reduce((sum,l)=>{
      if(!l.group_id)return sum+Number(l.price||0);
      const member=lessonMembersFor(l).find(m=>String(m.student_id)===String(student.id));
      return sum+(member&&member.charged!==false?Number(member.price??student.price??0):0);
    },0);
  return {ls:studentLessons,income,expenses,bal:income-expenses};
}

function lessonMembersForStudent(studentId){
  return lessonMembers.filter(m=>String(m.student_id)===String(studentId));
}

function renderTeacherHeaderGreeting(){
 const actions=document.querySelector('#teacher-header .teacher-header-actions');if(!actions)return;
 let el=actions.querySelector('.pp-teacher-greeting');if(!el){el=document.createElement('span');el.className='pp-teacher-greeting app-header-greeting';actions.prepend(el);}
 const name=String(window.currentTeacherName||window.teacherProfile?.name||window.currentUser?.user_metadata?.full_name||window.currentUser?.user_metadata?.name||'').trim();
 el.textContent=(window.ppSharedMessage?.('dashboard.hello')??(window.getLanguage?.()==='en'?'Hello':'Привет'))+(name?', '+name:'')+'!';
}
function renderDashboard(){
 renderTeacherHeaderGreeting();
  const now=new Date(), today=localISO(now), month=today.slice(0,7);
  const active=students.filter(s=>!s.archived);
  const monthLessons=lessons.filter(l=>String(l.date||'').startsWith(month));
  const earnedMonth=moneyTotals(monthLessons.filter(l=>charge.has(l.status)).flatMap(l=>lessonCurrencyParts(l)));
  const earnedAll=moneyTotals(lessons.filter(l=>charge.has(l.status)).flatMap(l=>lessonCurrencyParts(l)));
  const receivedMonth=moneyTotals(payments.filter(p=>String(p.date||'').startsWith(month)).map(p=>({amount:p.amount,currency:paymentCurrency(p)})));
  const todayCount=lessons.filter(l=>l.date===today).length;
  const low=active.map(student=>{const stats=dashboardStudentStats(student);const price=Number(student.price||0);const remaining=price>0?Math.floor((stats.bal+1e-9)/price):Infinity;return {student,stats,price,remaining,status:stats.bal<0?'debt':remaining<=1?'topup':remaining===2?'low':'ok'};}).filter(x=>x.status!=='ok').sort((a,b)=>currencyCode(a.student.currency)===currencyCode(b.student.currency)?a.stats.bal-b.stats.bal:a.remaining-b.remaining||String(a.student.name).localeCompare(String(b.student.name)));
  const en=typeof getLanguage==='function'&&getLanguage()==='en';
  let userName=String(
    window.currentTeacherName ||
    window.teacherProfile?.name ||
    window.currentUser?.user_metadata?.full_name ||
    window.currentUser?.user_metadata?.name ||
    window.currentUser?.email?.split('@')[0] ||
    ''
  ).trim();
  const duplicateName=userName.match(/^(.+?)\\s*\\(\\s*([^)]+)\\s*\\)$/);
  if(duplicateName&&duplicateName[1].trim().toLocaleLowerCase()===duplicateName[2].trim().toLocaleLowerCase()){
    userName=duplicateName[1].trim();
  }
  const greetingHour=Number(new Intl.DateTimeFormat('en-GB',{
    timeZone:getTeacherTimezone(),hour:'2-digit',hourCycle:'h23'
  }).format(now));
  const greeting=(window.ppSharedMessage?.(greetingHour<12?'dashboard.goodMorning':greetingHour<18?'dashboard.goodAfternoon':'dashboard.goodEvening'))??(en
    ?(greetingHour<12?'Good morning':greetingHour<18?'Good afternoon':'Good evening')
    :(greetingHour<12?'Доброе утро':greetingHour<18?'Добрый день':'Добрый вечер'));
  const greetingTitle=document.getElementById('dashboard-greeting-title');
  const greetingKicker=document.getElementById('dashboard-greeting-kicker');
  if(greetingTitle)greetingTitle.textContent=greeting+(userName?', '+userName:'')+'!';
  if(greetingKicker)greetingKicker.textContent=(window.ppSharedMessage?.('dashboard.welcome')??(en?'Welcome to ProfiProfit':'Рады видеть тебя в ProfiProfit'));
  const dashboardDate=document.getElementById('dashboard-date');if(dashboardDate)dashboardDate.textContent=now.toLocaleDateString(en?'en-US':'ru-RU',{month:'long',year:'numeric'});
  const cards=[
    {label:(window.ppSharedMessage?.('dashboard.activeStudents')??(en?'Active students':'Активные ученики')),value:active.length,icon:'♙',action:"switchTab('students')"},
    {label:(window.ppSharedMessage?.('dashboard.accruedMonth')??(en?'Accrued this month':'Начислено за месяц')),value:earnedMonth,icon:'₿'},
    {label:(window.ppSharedMessage?.('dashboard.earnedAll')??(en?'Earned all time':'Заработано за всё время')),value:earnedAll,icon:'↗'},
    {label:(window.ppSharedMessage?.('dashboard.lessonsToday')??(en?'Lessons today':'Занятий сегодня')),value:todayCount,icon:'▦',action:'openTodayCalendar()'},
    {label:(window.ppSharedMessage?.('dashboard.paymentsMonth')??(en?'Payments received this month':'Получено платежей за месяц')),value:receivedMonth,icon:'＋',action:"switchTab('students')"},
    {label:(window.ppSharedMessage?.('dashboard.lowBalances')??(en?'Low student balances':'Низкие балансы')),value:low.length,icon:'!',action:"switchTab('students')"}
  ];
  document.getElementById('dashboard-cards').innerHTML=cards.map(c=>'<button '+(c.action?'onclick="'+c.action+'"':'')+' class="app-card rounded-2xl p-4 md:p-5 text-left border min-w-0"><div class="flex items-center justify-between gap-2 mb-3"><span class="text-xs md:text-sm text-slate-500">'+c.label+'</span><span class="text-xl">'+c.icon+'</span></div><div class="text-xl md:text-2xl font-bold break-words">'+c.value+'</div></button>').join('');
  document.getElementById('dashboard-summary') && (document.getElementById('dashboard-summary').innerHTML='<div class="flex justify-between gap-3"><span class="text-sm text-slate-500">'+((window.ppSharedMessage?.('dashboard.lessonsMonth')??(en?'Lessons this month':'Занятий в этом месяце')))+'</span><strong>'+monthLessons.length+'</strong></div><div class="flex justify-between gap-3"><span class="text-sm text-slate-500">'+((window.ppSharedMessage?.('dashboard.lessonsToday')??(en?'Lessons today':'Занятий сегодня')))+'</span><strong>'+todayCount+'</strong></div><div class="flex justify-between gap-3"><span class="text-sm text-slate-500">'+((window.ppSharedMessage?.('dashboard.activeStudentsCount')??(en?'Active students':'Активных учеников')))+'</span><strong>'+active.length+'</strong></div>');
  const lowContainer=document.getElementById('dashboard-low-balances');
  if(lowContainer)lowContainer.innerHTML=low.length?low.slice(0,5).map(x=>{const label=x.status==='debt'?((window.ppSharedMessage?.('dashboard.debt')??(en?'Debt':'Задолженность'))):x.status==='topup'?((window.ppSharedMessage?.('dashboard.topup')??(en?'Top up needed':'Нужно пополнить'))):((window.ppSharedMessage?.('dashboard.lowBalance')??(en?'Low balance':'Низкий баланс')));const color=x.status==='debt'?'text-red-700':x.status==='topup'?'text-orange-600':'text-amber-600';const count=x.status==='debt'?'':(en?' · '+x.remaining+' lessons left':' · осталось занятий: '+x.remaining);return '<button onclick="switchTab(\'students\')" class="w-full flex flex-col gap-1 text-left border-b last:border-0 py-2"><span class="flex justify-between gap-3"><span class="font-medium">'+esc(x.student.name)+'</span><span class="text-sm '+color+'">'+label+'</span></span><span class="flex justify-between gap-3 text-xs text-slate-500"><span>'+money(x.stats.bal,x.student.currency)+count+'</span></span></button>';}).join(''):'<p class="text-sm text-slate-500">'+((window.ppSharedMessage?.('dashboard.noLowBalances')??(en?'No low balances':'Нет учеников с низким балансом')))+'</p>';
}

function openTodayCalendar(){selectedDate=todayISOInTimezone(getTeacherTimezone());weekAnchor=dateAtLocalNoon(selectedDate);switchTab('dashboard');renderWeek();document.getElementById('dashboard-calendar')?.scrollIntoView({block:'start',behavior:'smooth'});}
function fillStudentSelects(){
  const active=sortedActiveStudents();

  const studentOptions=active
    .map(s=>
      `<option value="student:${esc(s.id)}">${esc(s.name)}</option>`
    )
    .join('');

  const groupOptions=groups
    .map(g=>
      `<option value="group:${esc(g.id)}">${esc(g.name)}</option>`
    )
    .join('');

  const e=document.getElementById('edit-student');

  if(e){
    e.innerHTML=
      (
        groups.length
          ?groupOptions+'<option disabled>----</option>'
          :''
      )+
      studentOptions;
  }

  const p=document.getElementById('add-payment-student');

  if(p){const previous=p.value;p.innerHTML='<option value="" disabled selected>Выберите ученика</option>'+studentOptions;if(previous&&Array.from(p.options).some(o=>o.value===previous))p.value=previous;const button=document.getElementById('add-payment-submit');if(button)button.disabled=!p.value||paymentSubmissions.add.busy||paymentSubmissions.add.committed;updatePaymentCurrency('add',p.value.replace(/^student:/,''));}
}

function updateLessonGroupButton(){
  const e=document.getElementById(
    'lesson-add-to-group-btn'
  );

  const sel=document.getElementById('edit-student');

  if(!e||!sel)return;

  const selectedId=sel.value.startsWith('student:')?sel.value.slice(8):'';
  const s=students.find(x=>String(x.id)===String(selectedId));

  const g=studentGroup(s?.id);

  e.classList.toggle('hidden',!g);
}

function addStudentToCurrentLessonGroup(){
  const ctx=lessonGroupContext();

  if(!ctx)return;

  const attachedIds=new Set(
    ctx.attached.map(
      m=>String(m.student_id)
    )
  );

  const available=students
    .filter(
      s=>
        !s.archived&&
        !attachedIds.has(String(s.id))
    )
    .sort(
      (a,b)=>
        String(a.name||'').localeCompare(
          String(b.name||''),
          'ru',
          {sensitivity:'base'}
        )
    );

  const f=document.getElementById(
    'group-choice-form'
  );

  if(!f)return;

  document.querySelector(
    '#group-choice-modal h2'
  ).textContent='Добавить ученика в занятие';

  f.innerHTML=
    available.length
      ?'<div class="text-sm text-slate-500 mb-2">'+
        esc(ctx.group.name)+
        '</div>'+
        '<div class="max-h-80 overflow-y-auto space-y-1">'+
        available.map(
          s=>
            '<button type="button" data-student-id="'+
            esc(s.id)+
            '" class="lesson-add-student-option w-full text-left px-3 py-3 rounded-xl hover:bg-purple-50 flex justify-between items-center">'+
            '<span>'+esc(s.name)+'</span>'+
            '<span class="text-xs text-slate-400">Добавить</span>'+
            '</button>'
        ).join('')+
        '</div>'
      :'<div class="text-sm text-slate-400 py-4 text-center">Все ученики группы уже добавлены</div>';

  f.querySelectorAll(
    '.lesson-add-student-option'
  ).forEach(btn=>
    btn.addEventListener(
      'click',
      async()=>{
        await addStudentToLesson(
          btn.dataset.studentId
        );

        closeModal('group-choice-modal');
      }
    )
  );

 showModal('group-choice-modal');
}

async function createOneGroupLesson(
  groupId,
  date,
  time,
  duration,
  status,
  targets,
  comment=null
){
  const group=groups.find(
    g=>String(g.id)===String(groupId)
  );

  const total=targets.reduce(
    (a,s)=>a+Number(s.price??0),
    0
  );

  const data=await db(
    '/lessons',
    {
      method:'POST',
      headers:{
        ...headers,
        Prefer:'return=representation'
      },
      body:JSON.stringify({
        student:group?.name||'',
        group_id:groupId,
        date,
        time,
        timezone:getTeacherTimezone(),
        price:total,
        status,
        duration,
        comment
      })
    }
  );

  const lesson=data?.[0];

  if(!lesson){
    throw new Error(
      'Не удалось создать групповое занятие'
    );
  }

  for(const st of targets){
    await db(
      '/lesson_members',
      {
        method:'POST',
        headers:{
          ...headers,
          Prefer:'return=minimal'
        },
        body:JSON.stringify({
          lesson_id:lesson.id,
          student_id:st.id,
          price:Number(st.price??0),
          charged:true
        })
      }
    );
  }

  return lesson;
}
async function renderGroupChargeExceptions(l){
  const box=document.getElementById(
    'group-charge-exceptions'
  );

  const list=document.getElementById(
    'group-charge-exceptions-list'
  );

  if(!box||!list)return;

  if(!l||!l.group_id){
    box.classList.add('hidden');
    list.innerHTML='';
    return;
  }

  const members=lessonMembersFor(l);

  if(!members.length){
    box.classList.add('hidden');
    list.innerHTML='';
    return;
  }

  box.classList.remove('hidden');

  list.innerHTML=members.map(m=>{
    const s=students.find(
      x=>String(x.id)===String(m.student_id)
    );

    if(!s)return '';

    const checked=m.charged!==false;

    return '<label class="flex items-center justify-between gap-3 py-2 cursor-pointer">'+
      '<span>'+
      esc(s.name)+
      ' <span class="text-xs text-slate-500">'+
      money(m.price??s.price??0,m.currency??s.currency)+
      '</span></span>'+
      '<input type="checkbox" class="group-charge-checkbox w-4 h-4" data-member-id="'+
      esc(m.id)+
      '" '+
      (checked?'checked':'')+
      '>'+
      '</label>';
  }).join('');
}

async function saveGroupChargeExceptions(l){
  if(!l?.group_id)return;

  const boxes=[
    ...document.querySelectorAll(
      '.group-charge-checkbox'
    )
  ];

  for(const box of boxes){
    await db(
      '/lesson_members?id=eq.'+
      encodeURIComponent(
        box.dataset.memberId
      ),
      {
        method:'PATCH',
        headers:{
          ...headers,
          Prefer:'return=minimal'
        },
        body:JSON.stringify({
          charged:box.checked
        })
      }
    );
  }
}

async function saveLesson(){
  try{
    const id=document.getElementById(
      'edit-id'
    ).value;

    const studentValue=document.getElementById(
      'edit-student'
    ).value;

    const date=document.getElementById(
      'edit-date'
    ).value;

    const time=getTime();

    const duration=Number(
      document.getElementById(
        'edit-duration'
      ).value
    );

    const price=lessonPriceForSave();

    const status=document.getElementById(
      'edit-status'
    ).value;

    const comment=
      document.getElementById(
        'edit-comment'
      ).value.trim()||null;

    if(
      !studentValue||
      !date||
      !Number.isFinite(duration)||
      duration<=0
    ){
      return showError(
        new Error(
          'Заполните ученика, дату и длительность'
        )
      );
    }

    if(id){
      const l=lessons.find(
        x=>String(x.id)===String(id)
      );

      const previousStatus=l?.status;
      const statusChanged=!!l&&previousStatus!==status;
      const shouldOfferChangeNotice=statusChanged&&["rescheduled","cancelled_charge","cancelled_free"].includes(status);
      const groupId=l?.group_id||null;

      if(groupId){
        const targets=studentsForLesson(l);

        await db(
          '/lessons?id=eq.'+
          encodeURIComponent(id),
          {
            method:'PATCH',
            headers:{
              ...headers,
              Prefer:'return=minimal'
            },
            body:JSON.stringify({
              student:
                groups.find(
                  g=>String(g.id)===String(groupId)
                )?.name||l.student,
              date,
              time,
              timezone:getTeacherTimezone(),
              price:l.price,
              status,
              duration,
              comment
            })
          }
        );

        await saveGroupChargeExceptions(l);
      }else{
        await db(
          '/lessons?id=eq.'+
          encodeURIComponent(id),
          {
            method:'PATCH',
            headers:{
              ...headers,
              Prefer:'return=minimal'
            },
            body:JSON.stringify({
              student:students.find(s=>String(s.id)===String(studentValue.replace(/^student:/,'')))?.name||l.student,
              student_id:students.find(s=>String(s.id)===String(studentValue.replace(/^student:/,'')))?.id||l.student_id||null,
              date,
              time,
              timezone:getTeacherTimezone(),
              price,
              status,
              duration,
              comment
            })
          }
        );
      }

      if(shouldOfferChangeNotice){
        await loadData();
        await notifyEligibleLessonChanges([String(id)],status==="rescheduled"?"rescheduled":"cancelled");
      }
    }else{
      const groupId=
        studentValue.startsWith('group:')
          ?studentValue.slice(6)
          :null;
      const individualStudentId=studentValue.startsWith('student:')?studentValue.slice(8):null;
      const individualStudent=students.find(s=>String(s.id)===String(individualStudentId));
      if(!groupId&&!individualStudent)throw new Error('Не удалось определить ученика по ID. Обновите страницу и попробуйте снова.');

      const group=groupId
        ?groups.find(
          g=>String(g.id)===String(groupId)
        )
        :null;

      const targets=group
        ?students.filter(
          s=>
            !s.archived&&
            String(s.group_id)===String(groupId)
        )
        :[];

      if(group&&!targets.length){
        pendingEmptyGroupLesson={
          groupId,
          date,
          time,
          duration,
          status,
          comment,
          recurring:
            document.getElementById(
              'edit-recurring'
            ).checked,
          days:[
            ...document.querySelectorAll(
              '.rec-day:checked'
            )
          ].map(x=>Number(x.value))
        };

        closeLessonModal();
        openEmptyGroupMembersPicker(groupId);
        return;
      }

      if(group){
        if(
          document.getElementById(
            'edit-recurring'
          ).checked
        ){
          let days=[
            ...document.querySelectorAll(
              '.rec-day:checked'
            )
          ].map(x=>Number(x.value));

          if(!days.length){
            days=[
              new Date(
                date+'T00:00:00'
              ).getDay()
            ];
          }

          let cur=new Date(
            date+'T00:00:00'
          );

          for(let i=0;i<90;i++){
            if(days.includes(cur.getDay())){
              await createOneGroupLesson(
                groupId,
                localISO(cur),
                time,
                duration,
                'pending',
                targets,
                comment
              );
            }

            cur.setDate(
              cur.getDate()+1
            );
          }
        }else{
          await createOneGroupLesson(
            groupId,
            date,
            time,
            duration,
            status,
            targets,
            comment
          );
        }
      }else{
        await db(
          '/lessons',
          {
            method:'POST',
            headers:{
              ...headers,
              Prefer:'return=minimal'
            },
            body:JSON.stringify({
              student:individualStudent.name,
              student_id:individualStudent.id,
              date,
              time,
              timezone:getTeacherTimezone(),
              price,
              status,
              duration,
              comment
            })
          }
        );
      }
    }

    closeLessonModal();

    await loadData();

    renderWeek();
    renderDay();
    renderStudents();
    switchTab('dashboard');

  }catch(e){
    showError(e);
  }
}

function openEmptyGroupMembersPicker(groupId){
  const group=groups.find(
    g=>String(g.id)===String(groupId)
  );

  if(!group)return;

  const available=students
    .filter(
      s=>
        !s.archived&&
        String(s.group_id)!==String(groupId)
    )
    .sort(
      (a,b)=>
        String(a.name||'').localeCompare(
          String(b.name||''),
          'ru',
          {sensitivity:'base'}
        )
    );

  const f=document.getElementById(
    'group-choice-form'
  );

  document.querySelector(
    '#group-choice-modal h2'
  ).textContent='В группе пока нет учеников';

  f.innerHTML=
    available.length
      ?'<p class="text-sm text-slate-500 mb-3">Добавить учеников в группу «'+
        esc(group.name)+
        '»</p>'+
        '<div class="max-h-80 overflow-y-auto space-y-1">'+
        available.map(
          st=>
            '<label class="w-full flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-purple-50 cursor-pointer">'+
            '<input type="checkbox" value="'+
            esc(st.id)+
            '" class="empty-group-member w-4 h-4">'+
            '<span>'+esc(st.name)+'</span>'+
            '</label>'
        ).join('')+
        '</div>'+
        '<button onclick="confirmEmptyGroupMembers()" class="primary-btn w-full rounded-xl py-2 mt-3 font-semibold">Добавить учеников</button>'
      :'<div class="text-sm text-slate-400 py-4 text-center">Нет доступных учеников</div>';

  document.getElementById(
    'group-choice-modal'
  ).dataset.emptyGroupId=groupId;

  showModal('group-choice-modal');
}

async function confirmEmptyGroupMembers(){
  const modal=document.getElementById(
    'group-choice-modal'
  );

  const groupId=modal.dataset.emptyGroupId;

  const ids=[
    ...document.querySelectorAll(
      '.empty-group-member:checked'
    )
  ].map(x=>x.value);

  if(!ids.length){
    return showError(
      new Error(
        'Выберите хотя бы одного ученика'
      )
    );
  }

  try{
    for(const id of ids){
      await db(
        '/students?id=eq.'+
        encodeURIComponent(id),
        {
          method:'PATCH',
          headers:{
            ...headers,
            Prefer:'return=minimal'
          },
          body:JSON.stringify({
            group_id:groupId
          })
        }
      );
    }

    closeModal('group-choice-modal');

    await loadData();

    const p=pendingEmptyGroupLesson;
    pendingEmptyGroupLesson=null;

    if(!p)return;

    const targets=students.filter(
      st=>
        !st.archived&&
        String(st.group_id)===String(groupId)
    );

    let firstCreatedId=null;
    if(p.recurring){
      let days=p.days;

      if(!days.length){
        days=[
          new Date(
            p.date+'T00:00:00'
          ).getDay()
        ];
      }

      let cur=new Date(
        p.date+'T00:00:00'
      );

      for(let i=0;i<90;i++){
        if(days.includes(cur.getDay())){
          const created=await createOneGroupLesson(
            groupId,
            localISO(cur),
            p.time,
            p.duration,
            'pending',
            targets,
            p.comment,
            null,
            p.seriesId
          );
          if(!firstCreatedId&&created?.id)firstCreatedId=String(created.id);
        }

        cur.setDate(
          cur.getDate()+1
        );
      }
    }else{
      const created=await createOneGroupLesson(
        groupId,
        p.date,
        p.time,
        p.duration,
        p.status,
        targets,
        p.comment,
        null,
        null
      );
      if(created?.id)firstCreatedId=String(created.id);
    }

    await loadData();
    if(firstCreatedId)await notifyEligibleLessonChanges([firstCreatedId],'created');

    renderWeek();
    renderDay();

  }catch(e){
    showError(e);
  }
}

let lessonDeleteInProgress=false;

function showBlockingLoader(message='Удаляем занятие…'){
  let overlay=document.getElementById('blocking-operation-overlay');
  if(!overlay){
    overlay=document.createElement('div');
    overlay.id='blocking-operation-overlay';
    overlay.setAttribute('role','status');
    overlay.setAttribute('aria-live','polite');
    overlay.style.cssText='position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;background:rgba(15,23,42,.38);backdrop-filter:blur(2px);padding:20px;';
    overlay.innerHTML='<div style="display:flex;flex-direction:column;align-items:center;gap:14px;min-width:190px;padding:24px 28px;border-radius:20px;background:white;box-shadow:0 20px 60px rgba(0,0,0,.2);color:#334155;font:600 14px system-ui,sans-serif;"><div style="width:36px;height:36px;border:4px solid #e0e7ff;border-top-color:#4f46e5;border-radius:50%;animation:profi-spin .8s linear infinite;"></div><span id="blocking-operation-message"></span><span style="font-size:12px;font-weight:400;color:#64748b;">Пожалуйста, подождите</span></div>';
    const style=document.createElement('style');
    style.id='blocking-operation-spinner-style';
    style.textContent='@keyframes profi-spin{to{transform:rotate(360deg)}}';
    document.head.appendChild(style);
    document.body.appendChild(overlay);
  }
  const label=document.getElementById('blocking-operation-message');
  if(label)label.textContent=message;
  overlay.style.display='flex';
  document.querySelectorAll('#delete-one-btn,#delete-follow-btn').forEach(button=>{
    button.disabled=true;
    button.style.opacity='.5';
  });
}

function hideBlockingLoader(){
  const overlay=document.getElementById('blocking-operation-overlay');
  if(overlay)overlay.style.display='none';
  document.querySelectorAll('#delete-one-btn,#delete-follow-btn').forEach(button=>{
    button.disabled=false;
    button.style.opacity='';
  });
}

async function deleteLessonFromModal(){
  if(lessonDeleteInProgress)return;
  const id=document.getElementById('edit-id').value;
  if(!id)return;
  const deleted=await deleteLesson(id);
  if(deleted)closeLessonModal();
}

function calendarText(key,values={}){
  return window.ppSharedMessage('calendar.'+key).replace(/\{(\w+)\}/g,(_,name)=>values[name]);
}
async function calendarConfirm(message){
  return await ppAskDialog(calendarText('confirmTitle'),message,[
    {value:'cancel',label:window.ppSharedMessage('common.cancel')},
    {value:'ok',label:calendarText('confirm'),primary:true}
  ])==='ok';
}
function calendarError(key){
  return ppAskDialog(calendarText('error'),calendarText(key),[{value:'ok',label:'OK'}],'ok');
}
function showNotificationResult(data){
  const results=Array.isArray(data?.results)?data.results:[];
  const sum=key=>results.reduce((n,r)=>n+Number(r[key]||0),0);
  if(!results.length||results.some(r=>r.error))return calendarError('notifyError');
  return ppAskDialog(calendarText('telegram'),calendarText('notifyResult',{
    sent:sum('sent'),failed:sum('failed'),skipped:sum('skipped_count')
  }),[{value:'ok',label:'OK'}],'ok');
}
async function deleteLesson(id){
  if(lessonDeleteInProgress)return false;
  if(!await calendarConfirm(calendarText('deleteOne')))return false;
  const lesson=lessons.find(x=>String(x.id)===String(id));
  const snapshot=lesson?telegramDeletionSnapshot(lesson):null;
  const notify=!!snapshot?.student_ids.length&&await askTelegramChangeNotification('deleted',[lesson]);
  lessonDeleteInProgress=true;
  showBlockingLoader(calendarText('deleting'));
  try{
    await db(
      '/lessons?id=eq.'+encodeURIComponent(id),
      {method:'DELETE',headers}
    );
    if(notify){
      const {data,error}=await supabaseClient.functions.invoke('notify-lesson-change',{
        body:{event:'deleted',deleted_lessons:[snapshot]}
      });
      if(error)calendarError('notifyError');
      else showNotificationResult(data);
    }
    await loadData();
    renderWeek();
    renderDay();
    return true;
  }catch(e){
    calendarError('deleteError');
    return false;
  }finally{
    lessonDeleteInProgress=false;
    hideBlockingLoader();
  }
}

async function deleteThisAndFollowingFromModal(){
  if(lessonDeleteInProgress)return;
  const id=document.getElementById('edit-id').value;
  const lesson=lessons.find(x=>String(x.id)===id);
  const selected=document.getElementById('edit-student').value;
  if(!lesson||lesson.group_id||!selected.startsWith('student:'))return calendarError('unavailable');
  const args={p_lesson_id:id,p_student_id:selected.slice(8)};
  lessonDeleteInProgress=true;
  try{
    const preview=await supabaseClient.rpc('calendar_student_following',args);
    if(preview.error)throw preview.error;
    const {name,rows}=preview.data;
    const anchor=rows.find(row=>row.id===id);
    if(!anchor||anchor.date!==lesson.date||anchor.time!==lesson.time||anchor.timezone!==lesson.timezone){
      return calendarError('changed');
    }
    if(!await calendarConfirm(calendarText('deleteMany',{name,count:rows.length})))return;
    const snapshots=rows.map(telegramDeletionSnapshot).filter(x=>x.student_ids.length);
    const notify=snapshots.length>0&&await askTelegramChangeNotification('deleted',rows);
    if(document.getElementById('edit-id').value!==id||document.getElementById('edit-student').value!==selected){
      return calendarError('changed');
    }
    showBlockingLoader(calendarText('deleting'));
    const result=await supabaseClient.rpc('calendar_student_following',{...args,p_expected:preview.data});
    if(result.error)throw result.error;
    closeLessonModal();
    if(notify){
      try{
        const {data,error}=await supabaseClient.functions.invoke('notify-lesson-change',{
          body:{event:'deleted',deleted_lessons:snapshots}
        });
        if(error)throw error;
        showNotificationResult(data);
      }catch{calendarError('notifyError');}
    }
    await loadData();
    renderWeek();
    renderDay();
  }catch(e){
    const reason=e?.message;
    calendarError(reason==='calendar_schedule_changed'?'changed':
      ['calendar_student_missing','calendar_anchor_unavailable'].includes(reason)?'unavailable':'deleteError');
  }finally{
    lessonDeleteInProgress=false;
    hideBlockingLoader();
  }
}

// The checkbox and the bot connection are both required, exactly as in student settings.
function telegramScheduleRecipients(lesson){
 if(!lesson)return [];
 const ids=lesson.group_id?lessonMembersFor(lesson).map(m=>String(m.student_id)):(lesson.student_id?[String(lesson.student_id)]:[]);
 const selected=new Set(ids);
 return students.filter(s=>selected.has(String(s.id))&&!!s.telegram_chat_id&&s.telegram_notify_changes===true);
}
function telegramEligibleLessons(rows){
 return rows.filter(lesson=>telegramScheduleRecipients(lesson).length>0);
}
function telegramDeletionSnapshot(lesson){
 return {lesson_id:String(lesson.id),date:lesson.date,time:lesson.time,student_ids:telegramScheduleRecipients(lesson).map(s=>String(s.id))};
}
async function askTelegramChangeNotification(event,rows){
 const recipients=new Set(telegramEligibleLessons(rows).flatMap(lesson=>telegramScheduleRecipients(lesson).map(s=>String(s.id))));
 if(!recipients.size)return false;
 const message=calendarText(event==='deleted'?'askDelete':'askChange',{count:recipients.size});
 return await ppAskDialog(calendarText('telegram'),message,[
  {value:'skip',label:calendarText('skip')},
  {value:'send',label:calendarText('send'),primary:true}
 ],'skip')==='send';
}
async function notifyEligibleLessonChanges(ids,event){
 const wanted=new Set(ids.map(String));
 const rows=telegramEligibleLessons(lessons.filter(lesson=>wanted.has(String(lesson.id))));
 if(!rows.length||!await askTelegramChangeNotification(event,rows))return;
 const {data,error}=await supabaseClient.functions.invoke('notify-lesson-change',{
  body:{lesson_ids:rows.map(lesson=>String(lesson.id)),event}
 });
 if(error)calendarError('notifyError');
 else showNotificationResult(data);
}

function closeLessonModal(){
  closeModal('lesson-modal');
}

function showModal(id){
  const e=document.getElementById(id);

  e.classList.remove('hidden');
  e.classList.add('flex');
}

function closeModal(id){
  const e=document.getElementById(id);

  e.classList.add('hidden');
  e.classList.remove('flex');
}

const TURNSTILE_SITE_KEY='0x4AAAAAAFWyPC9oBP3FKPXq';
let turnstileWidgetId=null;
let turnstileWidgetContainerId='',turnstileWidgetAppearance='',turnstileGeneration=0;
let turnstileRegisterToken='';
function onTurnstileLoad(){
  renderTurnstileWidget();
}
function renderTurnstileWidget(){
  if(!window.turnstile)return;
  const dialog=document.getElementById('lp-auth-dialog');
  if(dialog&&!dialog.open)return;
  const loginForm=document.getElementById('auth-login-form');
  const registerForm=document.getElementById('auth-register-form');
  const isRegister=registerForm&&!registerForm.classList.contains('hidden');
  const containerId=isRegister?'turnstile-register-container':'turnstile-login-container';
  const container=document.getElementById(containerId);
  if(!container||(!isRegister&&(!loginForm||loginForm.classList.contains('hidden'))))return;
  const theme=document.documentElement.dataset.theme==='dark'?'dark':'light';
  const language=window.getLanguage?.()==='en'?'en':'ru';
  const size=container.clientWidth<300?'compact':'normal';
  const appearance=[theme,language,size].join(':');
  if(turnstileWidgetId!==null&&turnstileWidgetContainerId===containerId&&turnstileWidgetAppearance===appearance)return;
  const generation=++turnstileGeneration;
  if(turnstileWidgetId!==null){
    try{window.turnstile.remove(turnstileWidgetId)}catch(e){}
    turnstileWidgetId=null;
    turnstileRegisterToken='';
  }
  turnstileWidgetContainerId=containerId;
  turnstileWidgetAppearance=appearance;
  turnstileWidgetId=window.turnstile.render(container,{
    sitekey:TURNSTILE_SITE_KEY,theme,language,size,
    callback:token=>{if(generation===turnstileGeneration)turnstileRegisterToken=token;},
    'expired-callback':()=>{if(generation===turnstileGeneration)turnstileRegisterToken='';},
    'error-callback':()=>{if(generation===turnstileGeneration)turnstileRegisterToken='';}
  });
}
window.addEventListener('resize',()=>{if(document.getElementById('lp-auth-dialog')?.open)renderTurnstileWidget();});
function resetTurnstileWidget(){
  turnstileRegisterToken='';
  if(window.turnstile&&turnstileWidgetId!==null){
    try{window.turnstile.reset(turnstileWidgetId)}catch(e){}
  }
}
function showAuthMode(mode){
  const login=document.getElementById('auth-login-form');
  const register=document.getElementById('auth-register-form');
  const loginTab=document.getElementById('auth-tab-login');
  const registerTab=document.getElementById('auth-tab-register');
  if(!login||!register)return;

  const isLogin=mode==='login';
  login.classList.toggle('hidden',!isLogin);
  register.classList.toggle('hidden',isLogin);

  loginTab.classList.toggle('bg-white',isLogin);
  loginTab.classList.toggle('shadow-sm',isLogin);
  loginTab.classList.toggle('text-slate-500',!isLogin);

  registerTab.classList.toggle('bg-white',!isLogin);
  registerTab.classList.toggle('shadow-sm',!isLogin);
  registerTab.classList.toggle('text-slate-500',isLogin);
  renderTurnstileWidget();
}

async function registerTeacher(){
  const email=document.getElementById('teacher-register-email').value.trim();
  const password=document.getElementById('teacher-register-password').value;
  const password2=document.getElementById('teacher-register-password2').value;
  const errorEl=document.getElementById('teacher-register-error');

  errorEl.textContent='';

  if(!email||!password||!password2){
    errorEl.textContent='Заполните все поля';
    return;
  }

  if(password!==password2){
    errorEl.textContent='Пароли не совпадают';
    return;
  }

  if(password.length<6){
    errorEl.textContent='Пароль должен содержать минимум 6 символов';
    return;
  }

  if(!turnstileRegisterToken){
    renderTurnstileWidget();
    errorEl.textContent='Подтвердите проверку Cloudflare и дождитесь её завершения.';
    return;
  }

  try{
    const {data,error}=await supabaseClient.auth.signUp({
      email,
      password,
      options:{
        emailRedirectTo:'https://ttsnmrz-cmd.github.io/tutor-finance/',
        captchaToken:turnstileRegisterToken
      }
    });

    if(error)throw error;

    resetTurnstileWidget();

    // Supabase may return a successful-looking response for an existing
    // confirmed email to avoid exposing account existence through an error.
    if(data.user && Array.isArray(data.user.identities) && data.user.identities.length===0){
      errorEl.className='text-sm text-red-600';
      errorEl.textContent='Аккаунт с такой почтой уже зарегистрирован. Войдите или восстановите пароль.';
      return;
    }

    if(data.session){
      location.reload();
      return;
    }

    errorEl.className='text-sm text-emerald-600';
    errorEl.textContent='Аккаунт создан. Проверьте email для подтверждения.';
  }catch(e){
    console.error(e);
    resetTurnstileWidget();
    errorEl.className='text-sm text-red-600';
    errorEl.textContent=e.message||'Не удалось зарегистрироваться';
  }
}

let platformAdmin=false;
function formatPlatformDate(value){
  if(!value)return '—';
  const date=new Date(value);
  return Number.isNaN(date.getTime())?'—':date.toLocaleString('ru-RU');
}
async function initializePlatformMonitoring(){
  const owner=window.currentUser?.id;if(!owner)return;
  // Activity recording is not needed to render the dashboard. Keep it independent of the access check.
  void Promise.resolve().then(()=>{if(window.currentUser?.id===owner)return supabaseClient.rpc('record_teacher_activity');}).catch(e=>console.warn('Could not record teacher activity:',e));
  try{
    const checked=typeof ppAdminRoleFromAccess==='function'?ppAdminRoleFromAccess(owner):null;
    let result=checked===null?await supabaseClient.rpc('platform_admin_is_admin'):{data:checked,error:null};
    if(result.error?.code==='PGRST202'||result.error?.code==='42883')result=await supabaseClient.rpc('get_platform_admin_dashboard');
    if(window.currentUser?.id!==owner)return;
    platformAdmin=!result.error&&!!result.data;
  }catch(e){if(window.currentUser?.id!==owner)return;platformAdmin=false;}
  const nav=document.getElementById('nav-admin');
  if(nav)nav.classList.toggle('hidden',!platformAdmin);
  const side=document.querySelector('[data-platform-admin-sidebar]');if(side)side.hidden=!platformAdmin;
  const healthSide=document.querySelector('[data-platform-health-sidebar]');if(healthSide)healthSide.hidden=!platformAdmin;
  if(!platformAdmin&&typeof ppAdminReset==='function')ppAdminReset();
  else if(platformAdmin&&typeof ppRefreshPlatformHealthAlerts==='function')void ppRefreshPlatformHealthAlerts();
  const menu=document.getElementById('profile-menu');
  if(menu){
    let entry=menu.querySelector('[data-platform-admin-entry]');
    if(!entry){entry=document.createElement('button');entry.type='button';entry.className='profile-menu-item';entry.dataset.platformAdminEntry='1';entry.onclick=()=>{if(!platformAdmin)return;menu.classList.add('hidden');document.getElementById('teacher-header')?.classList.remove('pp-mobile-profile');document.getElementById('profile-menu-button')?.setAttribute('aria-expanded','false');switchTab('admin');};menu.insertBefore(entry,menu.querySelector('.profile-menu-divider'));}
    entry.hidden=!platformAdmin;entry.style.display=platformAdmin?'':'none';entry.textContent=window.getLanguage?.()==='en'?'Admin':'Админ';
  }
  renderTeacherHeaderGreeting();
}
async function ppOpenPlatformScreen(name,tab,panelId,ready,load){
  const owner=window.currentUser?.id;
  const panel=document.getElementById(panelId);
  const allowed=()=>!!owner&&window.currentUser?.id===owner&&platformAdmin&&!document.getElementById('tab-'+tab)?.classList.contains('hidden');
  if(!panel||!allowed())return;
  try{
    if(!ready()){
      if(typeof ppShowContentSkeleton==='function')ppShowContentSkeleton(panel,name==='health'?'health':'admin');else panel.textContent=homeworkText('Loading…','Загрузка…');
      await ppLoadPlatformScript(name);
    }
    if(!allowed())return;
    if(!ready())throw Error('Platform screen unavailable');
    await load();
  }catch(e){
    if(!allowed())return;
    const message=document.createElement('p');message.textContent=homeworkText('Unable to load this page.','Не удалось загрузить страницу.');
    const retry=document.createElement('button');retry.type='button';retry.className='pp-admin-button';retry.textContent=homeworkText('Retry','Повторить');
    retry.onclick=()=>void ppOpenPlatformScreen(name,tab,panelId,ready,load);
    panel.replaceChildren(message,retry);
    console.warn('Platform screen load failed',e);
  }
}
function loadPlatformAdminDashboard(){
  return ppOpenPlatformScreen('admin','admin','platform-admin-content',()=>typeof ppAdminLoad==='function',()=>ppAdminLoad());
}
function loadPlatformSystemHealth(){
  return ppOpenPlatformScreen('health','system-health','platform-system-health-content',()=>typeof ppAdminLoadHealth==='function',()=>ppAdminLoadHealth());
}
document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState==='visible'){
    supabaseClient.auth.getSession().then(({data})=>{
      if(data?.session)supabaseClient.rpc('record_teacher_activity').then(()=>{}).catch(()=>{});
    }).catch(()=>{});
  }
});

async function loginTeacher(){

  const email =
    document.getElementById(
      'teacher-email-input'
    ).value.trim();

  const password =
    document.getElementById(
      'teacher-password-input'
    ).value;

  const errorEl =
    document.getElementById(
      'teacher-login-error'
    );

  errorEl.textContent = '';

  if(!email || !password){
    errorEl.textContent =
      'Введите email и пароль';

    return;
  }

  if(!turnstileRegisterToken){
    renderTurnstileWidget();
    errorEl.textContent='Подтвердите проверку Cloudflare и дождитесь её завершения.';
    return;
  }

  const loginLoader=typeof showAppLoadingOverlay==='function'?showAppLoadingOverlay('coins'):null;
  try{

    const {
      data,
      error
    } = await supabaseClient.auth.signInWithPassword({
      email,
      password,
      options:{captchaToken:turnstileRegisterToken}
    });

    resetTurnstileWidget();

    if(error){
      throw error;
    }

    headers = {
      apikey: SUPABASE_KEY,
      Authorization:
        'Bearer '+data.session.access_token,
      'Content-Type':
        'application/json'
    };
    if(typeof ppCheckTeacherAccess==='function'&&!await ppCheckTeacherAccess(data.session.user))return;
    window.currentUser=data.session.user;
    window.ppRequestClassroom?.();
    await ppRestoreTeacherAppearance(data.session.user);
    if(window.currentUser?.id!==data.session.user.id)return;
    const loginTab=resetTeacherLoginRoute(data.session.user.id);
    await loadTeacherTimezone(data.session.user.id);
    if(window.currentUser?.id!==data.session.user.id)return;
    document.getElementById('landing-page')?.classList.add('hidden');
    document.getElementById('teacher-app')?.classList.remove('hidden');
    document.getElementById('teacher-header')?.classList.remove('hidden');
    document.getElementById('teacher-main')?.classList.remove('hidden');

    switchTab(loginTab,{history:false});
    const release=!loginLoader&&typeof ppBeginContentLoading==='function'?ppBeginContentLoading(document.getElementById('teacher-main'),loginTab):()=>{};
    try{await loadData();
    if(window.currentUser?.id!==data.session.user.id)return;
    await initializePlatformMonitoring();
    if(window.currentUser?.id!==data.session.user.id)return;

    // Populate the dashboard immediately after login instead of leaving
    // its empty placeholders visible until the user changes tabs.
    renderDashboard();
    renderWeek();
    renderDay();
    renderStudents();
    openHomeworkLink();
    window.ppOnboarding?.firstVisit(!students.length && !lessons.length && !groups.length && !payments.length);
    }finally{release();}

  }catch(e){

    console.error(e);

    errorEl.textContent =
      e.message ||
      'Не удалось войти';
  }finally{loginLoader?.remove();}
}
async function loginWithGoogle(){

  const review = homeworkReviewIds(new URL(location.href));
  const redirect = new URL(location.pathname, location.origin);
  const paymentLink = isPaymentStudentsLink(new URL(location.href));
  if(paymentLink)redirect.searchParams.set('from','payment');
  if(review)redirect.searchParams.set('hwReview',review.join('.'));
  const { error } =
    await supabaseClient.auth.signInWithOAuth({
      provider: 'google',
      options: {
        queryParams: { prompt: 'select_account' },
        redirectTo: review || paymentLink ? redirect.href : 'https://ttsnmrz-cmd.github.io/tutor-finance/'
      }
    });

  if(error){
    console.error(error);

    document.getElementById(
      'teacher-login-error'
    ).textContent =
      error.message;
  }
}
async function teacherLogout(){

  await supabaseClient.auth.signOut();

  location.reload();
}

let publicStudent=null;
let publicStudentLessons=[];
let publicStudentPayments=[];
let publicStudentWeekAnchor=null;
let publicStudentCalendarLessons=[];
let publicStudentLiveStatuses=new Map();

function switchPublicStudentTab(tab){
 ensureStudentPortalLayout();
 if(!['dashboard','lessons','finances'].includes(tab))return;
 document.querySelectorAll('[data-student-tab]').forEach(b=>b.classList.toggle('is-active',b.dataset.studentTab===tab));
 ['dashboard','lessons','finances'].forEach(t=>document.getElementById('student-portal-'+t)?.classList.toggle('hidden',t!==tab));
}
function ppStudentVideoOptions(lessonId,active,studentId){
 const accessToken=new URLSearchParams(location.search).get('token');
 const lesson=publicStudentLessons.find(row=>String(row.id)===String(lessonId));
 if(typeof window.mountProfiProfitStudentVideo!=='function'||!accessToken||!lesson||lesson.group_id)return null;
 const startsAt=lessonTimestamp(lesson);
 return Number.isFinite(startsAt)?{lessonId:Number(lessonId),studentId:studentId?String(studentId):undefined,accessToken,startsAt,active}:null;
}
// The cabinet already refreshes live statuses. A change invalidates this view;
// neither a clock nor an unverified event can grant access to the lesson.
function ppWaitForLesson(studentId,lessonId){
 const accessToken=new URLSearchParams(location.search).get('token');
 if(!accessToken||!Number.isSafeInteger(lessonId))return;
 ppWaitingLesson?.close();
 const dialog=document.createElement('dialog'),bar=document.createElement('div'),heading=document.createElement('strong');
 const host=document.createElement('div'),exit=document.createElement('button');
 dialog.className='app-card local-materials-preview pp-cover-wait';
 heading.textContent=window.ppSharedMessage('cover.waiting');
 dialog.setAttribute('aria-label',heading.textContent);
 exit.type='button';exit.textContent=window.ppSharedMessage('cover.close');
 bar.append(heading);
 if(ppCanOpenNotebook())bar.append(ppVocabularyButton(),ppNotebookButton());
 const video=ppStudentVideoOptions(lessonId,false,studentId);
 const videoHost=document.createElement('div'),contents=document.createElement('div');
 if(video){
  const rail=document.createElement('aside'),notes=document.createElement('div');
  rail.className='pp149-student-rail';
  notes.className='pp149-wait-notes';
  notes.textContent=window.ppSharedMessage('video.emptyNotes');
  notes.setAttribute('aria-label',window.ppSharedMessage('live.sharedNotes'));
  contents.className='pp149-wait-content';
  videoHost.className='pp149-student-call';
  videoHost.hidden=true;
  rail.append(videoHost,notes);contents.append(host,rail);
 }
 bar.append(exit);dialog.append(bar,video?contents:host);document.body.append(dialog);
 let cleanup,revision=0,last;
 let cleanupVideo;
 const key=String(lessonId);
 function close(){
  if(ppWaitingLesson?.close!==close)return;
  ppWaitingLesson=null;revision++;cleanup?.();cleanupVideo?.();dialog.close();dialog.remove();
  sessionStorage.removeItem('pp-student-live-lesson');
 }
 async function refresh(force=false){
  const row=publicStudentLiveStatuses.get(key);
  const state=JSON.stringify([row?.status,row?.has_material,row?.cover_version,row?.started_at,ppIsCurrentActiveLesson(lessonId)]);
  if(!force&&state===last)return;
  last=state;
  const current=++revision;
  cleanup?.();cleanup=null;host.replaceChildren();
  if(['completed','cancelled','finished'].includes(row?.status)){close();return;}
  try{
   const {data,error}=await supabaseClient.rpc('get_secure_student_lesson_cover',{p_access_token:accessToken,p_calendar_lesson_id:lessonId});
   if(current!==revision)return;
   if(error)throw error;
   if(!data||data.status==='closed'){close();return;}
   if(video&&!cleanupVideo)cleanupVideo=window.mountProfiProfitStudentVideo(videoHost,supabaseClient,video);
   if(data.status==='active'&&ppIsCurrentActiveLesson(lessonId)){
    const full=await ppLoadStudentLiveMaterial({p_student_id:studentId,p_calendar_lesson_id:lessonId});
    if(current!==revision)return;
    if(full.error)throw full.error;
    if(full.data?.status!=='active'||!full.data.plan||!ppIsCurrentActiveLesson(lessonId))return;
    close();
    sessionStorage.setItem('pp-student-live-lesson',JSON.stringify({studentId,lessonId}));
    showPublicLessonMaterial(full.data,studentId,lessonId);
    return;
   }
   if(!data.cover)return;
   cleanup=window.mountProfiProfitCover(host,data.cover);
   if(data.cover.lessonCover?.image){
    const file=await supabaseClient.functions.invoke('student-material-image',{body:{accessToken,lessonId,cover:true}});
    if(current===revision&&file.data?.signedUrl){
     cleanup();cleanup=window.mountProfiProfitCover(host,data.cover,file.data.signedUrl);
    }
   }
  }catch{
   if(current!==revision)return;
   const retry=document.createElement('button');
   retry.textContent=window.ppSharedMessage('cover.failed');retry.onclick=()=>refresh(true);host.append(retry);
  }
 }
 ppWaitingLesson={refresh,close};
 exit.onclick=close;
 dialog.oncancel=e=>{e.preventDefault();close();};
 dialog.showModal();
 sessionStorage.setItem('pp-student-live-lesson',JSON.stringify({studentId,lessonId,waiting:true}));
 void refresh();
}
async function openPublicCalendarLesson(index,joinOnly=false){
 const l=publicStudentCalendarLessons[index];
 if(!l||['cancelled_free','cancelled_charge','rescheduled'].includes(l.status))return;
 const live=publicStudentLiveStatuses.get(String(l.id));
 if(!joinOnly&&(!live||live.status==='ready')&&new URLSearchParams(location.search).get('token')){
  ppWaitForLesson(publicStudent.id,Number(l.id));return;
 }
 if(!live?.has_material||!['active','completed'].includes(live.status)){ppNotify('Please wait until your teacher opens this lesson.');return;}
 if(joinOnly&&!ppIsCurrentActiveLesson(l.id))return;
 if(live.status==='active'&&(!ppIsCurrentActiveLesson(l.id)||!ppCanJoinProtectedLesson()))return;

 const studentId=new URLSearchParams(location.search).get('student');
 try{
  const {data,error}=await ppLoadStudentLiveMaterial({p_student_id:studentId,p_calendar_lesson_id:Number(l.id)});
  if(error)throw error;
  if(!data?.plan)throw Error('Lesson material is not available.');
  if(data.status==='active'&&ppIsCurrentActiveLesson(l.id)){
   sessionStorage.setItem('pp-student-live-lesson',JSON.stringify({studentId,lessonId:Number(l.id)}));
  }else{
   if(joinOnly||data.status!=='completed'||!data.snapshot_id)return;
   sessionStorage.removeItem('pp-student-live-lesson');
  }
  showPublicLessonMaterial(data,studentId,Number(l.id));
 }catch(e){ppNotify('Unable to open lesson: '+(e.message||e));}
}
function ppCanJoinProtectedLesson(){
 if(new URLSearchParams(location.search).get('token'))return true;
 void ppNotify(window.getLanguage?.()==='en'
  ?'Ask your teacher for a personal student link to join this live lesson.'
  :'Чтобы подключиться к уроку, попросите преподавателя прислать вашу личную ссылку ученика.');
 return false;
}
let publicQuickActionsLoading=false;
let publicLiveStatusReady=false;
function setPublicQuickActionsLoading(loading){
 publicQuickActionsLoading=loading;
 const bar=document.querySelector('#student-public-view .pp-student-quick-actions');
 if(!bar)return;
 bar.setAttribute('aria-busy',String(loading));
 let indicator=bar.querySelector('[data-quick-loading]');
 if(loading&&!indicator){
  indicator=document.createElement('span');indicator.dataset.quickLoading='1';indicator.setAttribute('role','status');
  indicator.style.cssText='display:flex;align-items:center;justify-content:center;gap:8px;min-height:48px;width:100%;color:inherit';
  const spinner=document.createElement('span');spinner.style.cssText='width:20px;height:20px;border:2px solid currentColor;border-right-color:transparent;border-radius:50%';
  if(!matchMedia('(prefers-reduced-motion: reduce)').matches)spinner.animate([{transform:'rotate(0deg)'},{transform:'rotate(360deg)'}],{duration:800,iterations:Infinity});
  if(typeof ppMakeContentSkeleton==='function'){spinner.getAnimations?.().forEach(a=>a.cancel());indicator.style.cssText='display:flex;align-items:center;min-height:44px;width:100%';indicator.append(ppMakeContentSkeleton('actions'));}else indicator.append(spinner,document.createTextNode(window.getLanguage?.()==='en'?'Loading…':'Загрузка…'));bar.append(indicator);
 }
 if(!loading)indicator?.remove();
 for(const child of bar.querySelectorAll('.pp-student-join')){if(loading)child.style.setProperty('display','none','important');else child.style.removeProperty('display');}
}
const publicStudentNotebookEnabled=true;
function ppCanOpenNotebook(){return publicStudentNotebookEnabled&&new URLSearchParams(location.search).has('token');}
function ppNotebookButtonLabel(button){
 const label=(window.ppSharedMessage?.('portal.notebook')??homeworkText('My Notebook','Мой блокнот'));
 button.innerHTML='<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="3" width="15" height="18" rx="2"/><path d="M9 3v18M3 7h4M3 12h4M3 17h4M12 8h5M12 12h5M12 16h3"/></svg>';
 button.append(document.createTextNode(label));
}
function ppNotebookButton(){
 const button=document.createElement('button');button.type='button';button.className='pp-student-join pp-notebook-button';ppNotebookButtonLabel(button);button.onclick=ppOpenNotebook;return button;
}
function ppOpenNotebook(initialText){
 const token=new URLSearchParams(location.search).get('token');
 if(!ppCanOpenNotebook()||!token||document.getElementById('pp-notebook-dialog'))return false;
 if(typeof window.mountProfiProfitNotebook!=='function'){ppNotify((window.ppSharedMessage?.('portal.notebookUnavailable')??homeworkText('Notebook unavailable. Refresh the page.','Блокнот недоступен. Обновите страницу.')));return false;}
 const dialog=document.createElement('dialog');dialog.id='pp-notebook-dialog';dialog.className='app-card';dialog.style.cssText='width:min(760px,94vw);max-height:88dvh;overflow:auto;box-sizing:border-box;margin:auto;padding:20px;background:var(--card-bg);color:var(--text-color)';
 const host=document.createElement('div');dialog.append(host);document.body.append(dialog);
 dialog.addEventListener('cancel',e=>{e.preventDefault();host.querySelector('[data-notebook-close]')?.click();});
 const cleanup=window.mountProfiProfitNotebook(host,token,supabaseClient,()=>dialog.close(),typeof initialText==='string'?initialText.trim().slice(0,300):undefined);
 dialog.addEventListener('close',()=>{cleanup();dialog.remove();},{once:true});dialog.showModal();return true;
}
window.ppOpenStudentNotebook=ppOpenNotebook;
function ppVocabularyLabel(b){b.title=(window.ppSharedMessage?.('portal.vocabulary')??homeworkText('My Vocabulary','Мой словарь'));b.setAttribute('aria-label',b.title);}
function ppVocabularyButton(){
 const b=document.createElement('button');b.type='button';b.className='pp-student-join pp-vocabulary-button';b.innerHTML='<svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3 9 5-9 5-9-5 9-5ZM3 12l9 5 9-5M3 16l9 5 9-5"/></svg>';b.onclick=ppOpenVocabulary;ppVocabularyLabel(b);return b;
}
let ppVocabularySaving=0,ppVocabularyPulseTimer,ppVocabularyQueue=Promise.resolve();
async function ppAddVocabulary(word,source){
 const token=new URLSearchParams(location.search).get('token');
 if(!token||document.getElementById('pp-vocabulary-dialog'))return false;
 ppVocabularySaving++;clearTimeout(ppVocabularyPulseTimer);
 const previous=ppVocabularyQueue;let release;
 ppVocabularyQueue=new Promise(resolve=>{release=resolve;});
 const buttons=()=>document.querySelectorAll('.pp-vocabulary-button,.mb-preview-vocabulary-button');
 const warn=e=>{e.preventDefault();e.returnValue='';};
 window.addEventListener('beforeunload',warn);
 try{
  await previous;
  if(new URLSearchParams(location.search).get('token')!==token)return false;
  if(typeof window.ppCaptureVocabularyWord==='function')await window.ppCaptureVocabularyWord(supabaseClient,token,word,undefined,source);
  else{const {error}=await supabaseClient.rpc('add_secure_student_vocabulary_word',{p_access_token:token,p_word:word});if(error)throw error;}
  if(new URLSearchParams(location.search).get('token')!==token)return false;
  clearTimeout(ppVocabularyPulseTimer);buttons().forEach(b=>{delete b.dataset.vocabularySaved;void b.offsetWidth;b.dataset.vocabularySaved='true';});
  ppVocabularyPulseTimer=setTimeout(()=>buttons().forEach(b=>delete b.dataset.vocabularySaved),2000);
  return true;
 }catch{ppNotify(homeworkText('Could not confirm saving. Open My Vocabulary to check and add the word if needed.','Не удалось подтвердить сохранение. Проверьте словарь и при необходимости добавьте слово.')+'\n'+word);return false;}
 finally{ppVocabularySaving--;release();window.removeEventListener('beforeunload',warn);}
}
window.ppAddStudentVocabulary=ppAddVocabulary;
function ppOpenVocabulary(initialWord,source){
 const token=new URLSearchParams(location.search).get('token');
 if(!token||ppVocabularySaving||document.getElementById('pp-vocabulary-dialog'))return false;
 if(typeof window.mountProfiProfitVocabulary!=='function'){ppNotify((window.ppSharedMessage?.('portal.vocabularyUnavailable')??homeworkText('Vocabulary unavailable. Refresh the page.','Словарь недоступен. Обновите страницу.')));return false;}
 const dialog=document.createElement('dialog');dialog.id='pp-vocabulary-dialog';dialog.className='app-card';const selected=typeof initialWord==='string'?initialWord.trim().replace(/\s+/g,' '):'';if(selected.length>300)return false;dialog.setAttribute('aria-label',window.ppSharedMessage?.('portal.vocabulary')??homeworkText('My Vocabulary','Мой словарь'));if(document.getElementById('student-live-material'))dialog.dataset.vocabularyWorkspace='true';if(selected)dialog.dataset.vocabularyQuick='true';const host=document.createElement('div');dialog.append(host);document.body.append(dialog);
 let cleanup;dialog.addEventListener('cancel',e=>{e.preventDefault();host.querySelector('[data-vocabulary-close]')?.click();});
 if(dialog.dataset.vocabularyWorkspace==='true'&&!selected){
  // Native modal backdrop events target the dialog. Ignore clicks inside the
  // panel and gestures that began inside it; use the existing dirty/busy guard.
  const outside=e=>{const r=dialog.getBoundingClientRect();return e.target===dialog&&(e.clientX<r.left||e.clientX>=r.right||e.clientY<r.top||e.clientY>=r.bottom);};
  let backdropDown=false;
  dialog.addEventListener('pointerdown',e=>{backdropDown=e.button===0&&outside(e);});
  dialog.addEventListener('pointercancel',()=>{backdropDown=false;});
  dialog.addEventListener('click',e=>{const dismiss=backdropDown&&outside(e);backdropDown=false;if(dismiss)host.querySelector('[data-vocabulary-close]')?.click();});
 }
 dialog.addEventListener('close',()=>{cleanup?.();dialog.remove();},{once:true});
 cleanup=window.mountProfiProfitVocabulary(host,token,supabaseClient,()=>dialog.close(),selected||undefined,selected?source:undefined);dialog.showModal();return true;
}
window.ppOpenStudentVocabulary=ppOpenVocabulary;
let ppAssignedTestsToken=null,ppTestsLookupToken=null;
async function ppRefreshStudentTests(){
 const token=new URLSearchParams(location.search).get('token');
 if(!publicStudent||!token||token===ppAssignedTestsToken||token===ppTestsLookupToken)return;
 ppTestsLookupToken=token;
 try{
  const {data,error}=await supabaseClient.rpc('diagnostic_student',{p_action:'has_assignments',p_access_token:token});
  if(!error&&data===true&&new URLSearchParams(location.search).get('token')===token){
   ppAssignedTestsToken=token;
   ensureStudentQuickActions();
  }
 }catch(error){console.warn('Student test availability unavailable:',error?.message);}
 finally{if(ppTestsLookupToken===token)ppTestsLookupToken=null;}
}
document.addEventListener('visibilitychange',()=>{
 if(document.visibilityState==='visible'&&!publicQuickActionsLoading)void ppRefreshStudentTests();
});
async function ppOpenStudentTests(restore=false){
 const token=new URLSearchParams(location.search).get('token');
 if(!token||!publicStudent||document.getElementById('pp-student-tests-dialog'))return;
 let storageKey='',resumeId;
 try{
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token));
  storageKey='pp-diagnostic:'+Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,'0')).join('');
  if(restore)resumeId=sessionStorage.getItem(storageKey+':open');
 }catch{}
 if(new URLSearchParams(location.search).get('token')!==token||
    document.getElementById('pp-student-tests-dialog')||
    (restore&&(!resumeId||document.getElementById('student-live-material'))))return;
 if(typeof window.mountProfiProfitStudentTests!=='function'){
  if(!restore)void ppNotify(window.ppSharedMessage?.('diagnostic.studentFailed')??homeworkText('Tests are unavailable.','Тесты недоступны.'));
  return;
 }
 const dialog=document.createElement('dialog');
 dialog.id='pp-student-tests-dialog';
 dialog.className='app-card';
 dialog.setAttribute('aria-labelledby','pp-student-tests-title');
 const host=document.createElement('div');
 dialog.append(host);
 document.body.append(dialog);
 const cleanup=window.mountProfiProfitStudentTests(host,supabaseClient,token,storageKey,resumeId,()=>dialog.close());
 const checkAccount=()=>{if(new URLSearchParams(location.search).get('token')!==token)dialog.close();};
 window.addEventListener('popstate',checkAccount);
 dialog.addEventListener('cancel',event=>{
  event.preventDefault();
  (host.querySelector('[data-tests-cancel-confirm]')||host.querySelector('[data-tests-close]'))?.click();
 });
 dialog.addEventListener('close',()=>{window.removeEventListener('popstate',checkAccount);cleanup();dialog.remove();},{once:true});
 dialog.showModal();
}
function ensureStudentQuickActions(){
 const header=document.querySelector('#student-public-view .student-brand-header[data-shared-header="1"]');
 if(!header)return null;
 let bar=document.querySelector('#student-public-view .pp-student-quick-actions');
 if(!bar){bar=document.createElement('div');bar.className='pp-student-quick-actions';header.after(bar);}
 let meet=bar.querySelector('.pp-student-meet');
 if(!meet){meet=document.createElement('a');meet.className='pp-student-join pp-student-meet';meet.target='_blank';meet.rel='noopener noreferrer';meet.textContent='Google Meet ↗';bar.append(meet);}
 let url;try{url=new URL(publicStudent?.google_meet_url||'');}catch{}
 meet.hidden=!(url?.protocol==='https:'&&url.hostname==='meet.google.com');
 if(!meet.hidden)meet.href=url.href;else meet.removeAttribute('href');
 if(ppCanOpenNotebook()){let notebook=bar.querySelector('.pp-notebook-button');if(!notebook){notebook=ppNotebookButton();notebook.style.marginInlineStart='auto';bar.append(notebook);}ppNotebookButtonLabel(notebook);let vocabulary=bar.querySelector('.pp-vocabulary-button');if(!vocabulary){vocabulary=ppVocabularyButton();bar.insertBefore(vocabulary,notebook);notebook.style.marginInlineStart='0';vocabulary.style.marginInlineStart='auto';}ppVocabularyLabel(vocabulary);}
 let tests=bar.querySelector('.pp-student-tests-action');
 if(ppAssignedTestsToken&&new URLSearchParams(location.search).get('token')===ppAssignedTestsToken){
  if(!tests){
   tests=document.createElement('button');
   tests.type='button';
   tests.className='pp-student-join pp-student-tests-action';
   tests.onclick=()=>void ppOpenStudentTests();
   bar.insertBefore(tests,bar.querySelector('.pp-vocabulary-button'));
  }
  tests.textContent=window.ppSharedMessage?.('diagnostic.studentTests')??homeworkText('Tests','Тесты');
 }else tests?.remove();
 if(publicQuickActionsLoading)setPublicQuickActionsLoading(true);
 return bar;
}
function updatePublicJoinButton(){
 const header=ensureStudentQuickActions();
 if(!header)return;
 let button=header.querySelector('.pp-student-enter-lesson');
 if(!button){button=document.createElement('button');button.type='button';button.className='pp-student-join pp-student-enter-lesson';header.prepend(button);}
 const lesson=ppCurrentJoinLesson();
 button.hidden=!publicLiveStatusReady&&!lesson;
 button.disabled=!lesson||!!button._ppJoining;
 const noActive=publicLiveStatusReady&&!lesson;
 const hint=noActive?(window.ppSharedMessage?.('portal.noActiveLesson')??({ru:'Сейчас занятие не идёт. Чтобы посмотреть прошедшее занятие, выберите его в календаре.',en:'No lesson is in progress. To view a past lesson, select it in the calendar.',pl:'Obecnie nie trwają żadne zajęcia. Aby zobaczyć wcześniejsze zajęcia, wybierz je w kalendarzu.'}[window.getLanguage?.()]||'No lesson is in progress. To view a past lesson, select it in the calendar.')):'';
 button.title=hint;
 if(noActive){button.setAttribute('aria-description',hint);button.style.setProperty('pointer-events','auto','important');button.style.setProperty('cursor','not-allowed','important');}
 else{button.removeAttribute('aria-description');button.style.removeProperty('pointer-events');button.style.removeProperty('cursor');}

 let placeholder=header.querySelector('.pp-student-join-skeleton');
 if(!publicLiveStatusReady&&!lesson){
  if(!placeholder){placeholder=document.createElement('span');placeholder.className='pp-student-join-skeleton';placeholder.setAttribute('role','status');header.prepend(placeholder);}
  placeholder.setAttribute('aria-label',(window.ppSharedMessage?.('portal.checkingAvailability')??homeworkText('Checking lesson availability','Проверяем доступность занятия')));
  placeholder.title=(window.ppSharedMessage?.('portal.checkingAvailability')??homeworkText('Checking lesson availability','Проверяем доступность занятия'));
 }else placeholder?.remove();
 if(publicQuickActionsLoading)setPublicQuickActionsLoading(true);
 button.textContent=(window.ppSharedMessage?.('portal.joinLesson')??(window.getLanguage?.()==='en'?'Join lesson →':'Перейти на занятие →'));
 button.onclick=async()=>{const current=ppCurrentJoinLesson();if(!current||button.disabled)return;button._ppJoining=true;button.disabled=true;try{await openPublicCalendarLesson(publicStudentCalendarLessons.findIndex(l=>String(l.id)===String(current.id)),true);}finally{button._ppJoining=false;updatePublicJoinButton();}};
}
// Keep the existing 15-minute server completion grace period. An obsolete
// active row must not displace today's lesson. Use original timezone rows.
function ppIsCurrentActiveLesson(id,now=Date.now()){
 const row=publicStudentLessons.find(l=>String(l.id)===String(id));
 const live=publicStudentLiveStatuses.get(String(id));
 if(!row||!live?.has_material||live.status!=='active'||['cancelled_free','cancelled_charge','rescheduled'].includes(row.status))return false;
 const start=lessonTimestamp(row),duration=Number(row.duration)||60;
 // Snapshot lifecycle is authoritative even when the calendar job has already run.
 // Older servers and sessions without a snapshot retain the stale-session cutoff.
 if(live.active_snapshot===true)return true;
 const confirmed=Date.parse(live.started_at);
 return Number.isFinite(start)&&(now>=start-15*60000||Number.isFinite(confirmed)&&confirmed<=now)&&now<start+(Math.max(1,duration)+15)*60000;
}
function ppCurrentJoinLesson(now=Date.now()){
 const active=publicStudentLessons.filter(l=>ppIsCurrentActiveLesson(l.id,now));
 return active.sort((a,b)=>{
  const x=lessonTimestamp(a),y=lessonTimestamp(b);
  return Number(y<=now)-Number(x<=now)||(x<=now?y-x:x-y);
 })[0]||null;
}
// Polling cadence only: the server and updatePublicJoinButton still decide access.
function publicJoinPollingDelay(now=Date.now()){
 const fast=3000,idle=30000,lead=15*60000;
 let delay=idle;
 for(const l of publicStudentLessons){
  if(['cancelled_free','cancelled_charge','rescheduled'].includes(l.status))continue;
  const live=publicStudentLiveStatuses.get(String(l.id));
  if(live?.status==='active')return fast;
  if(!['pending','scheduled'].includes(l.status)||live?.status==='completed')continue;
  // Use the original calendar row, not its student-timezone display copy.
  const start=lessonTimestamp(l);
  if(!Number.isFinite(start))continue;
  const end=start+Math.max(1,Number(l.duration)||60)*60000;
  const untilWindow=start-lead-now;
  if(untilWindow<=0&&now<end)return fast;
  if(untilWindow>0)delay=Math.min(delay,untilWindow);
 }
 return delay;
}
let ppWaitingLesson=null;
let publicJoinPolling=false;
function startPublicJoinPolling(studentId){
 if(publicJoinPolling)return;publicJoinPolling=true;
 let timer=null,running=false,refreshPending=false,recheckCover=false;
 const canPoll=()=>!document.hidden&&navigator.onLine!==false;
 function pause(){
  clearTimeout(timer);timer=null;refreshPending=false;
 }
 function schedule(){
  clearTimeout(timer);timer=null;
  if(canPoll())timer=setTimeout(refresh,publicJoinPollingDelay());
 }
 function wake(){
  pause();
  if(!canPoll())return;
  recheckCover=true;
  if(running){refreshPending=true;return;}
  void refresh();
 }
 async function refresh(){
  timer=null;
  if(!canPoll()||running)return;
  running=true;
  try{const {data,error}=await ppStudentRpc('get_public_student_live_status',{p_student_id:studentId});
   if(!error&&Array.isArray(data)){const next=new Map(data.map(x=>[String(x.calendar_lesson_id),x]));for(const [calendarLessonId,row] of next){if(row.status!==publicStudentLiveStatuses.get(calendarLessonId)?.status&&['completed','cancelled','finished'].includes(row.status))window.dispatchEvent?.(new CustomEvent('classroom:lesson-timer-status',{detail:{calendarLessonId,status:row.status}}));}publicLiveStatusReady=true;publicStudentLiveStatuses=next;ppWaitingLesson?.refresh(recheckCover);recheckCover=false;renderPublicStudentCalendar();updatePublicJoinButton();}
  }catch(e){console.warn('Live lesson status refresh failed',e);}
  finally{
   running=false;
   if(refreshPending&&canPoll()){refreshPending=false;void refresh();}
   else{refreshPending=false;schedule();}
  }
 }
 document.addEventListener('visibilitychange',wake);
 window.addEventListener('online',wake);
 window.addEventListener('offline',pause);
 // initPublicStudent already requests the initial status before starting this poll.
 schedule();
}
function studentPortalSidebar(onNavigate){
 // Clone the actual teacher workspace navigation, rather than recreating it.
 const original=document.querySelector('#teacher-app .native-sidebar');
 if(!original)throw new Error('Teacher sidebar component is unavailable');
 const nav=original.cloneNode(true);
 nav.className='native-sidebar pp-student-native-sidebar';
 // Same toggle icon and visual states as the teacher sidebar; only navigation targets differ.
 const teacherToggle=original.querySelector('.native-sidebar-toggle');
 const studentToggle=nav.querySelector('.native-sidebar-toggle');
 if(teacherToggle&&studentToggle)studentToggle.innerHTML=teacherToggle.innerHTML;
 nav.setAttribute('aria-label','Student navigation');
 nav.querySelectorAll('[onclick]').forEach(el=>el.removeAttribute('onclick'));
 const label=nav.querySelector('.native-sidebar-label');if(label)label.textContent='STUDENT WORKSPACE';
 const footer=nav.querySelector('.native-sidebar-footer');if(footer)footer.textContent='ProfiProfit · Student workspace';
 const buttons=[...nav.querySelectorAll('[data-native-tab]')];
 const items=[['dashboard','Dashboard'],['lessons','Lessons'],['finances','Payments']];
 buttons.forEach((button,i)=>{
  if(!items[i]){button.remove();return;}
  const [tab,title]=items[i];button.dataset.studentTab=tab;button.removeAttribute('data-native-tab');
  button.classList.toggle('is-active',tab==='dashboard');
  const caption=button.querySelector('.native-nav-text');if(caption)caption.textContent=title;
  button.title=title;button.onclick=()=>onNavigate(tab);
 });
 const toggle=nav.querySelector('.native-sidebar-toggle');
 if(toggle){toggle.onclick=()=>{const layout=nav.closest('.native-layout');if(!layout)return;layout.classList.toggle('sidebar-collapsed');localStorage.setItem('pp-student-sidebar-collapsed',layout.classList.contains('sidebar-collapsed')?'1':'0');};}
 return nav;
}
function restoreStudentSidebar(layout){
 if(localStorage.getItem('pp-student-sidebar-collapsed')==='1')layout.classList.add('sidebar-collapsed');
}

/* One shared AppHeader DOM contract for teacher, student dashboard and live lesson.
   Role-specific actions live inside .app-header-actions; geometry is CSS-only. */
function prepareAppHeader(header,role){
 if(!header)return null;
 header.classList.add('app-header');
 header.dataset.appHeaderRole=role;
 const brand=header.querySelector(':scope > .app-header-brand, :scope > button:not(#pp-mobile-menu):not([data-mobile-menu])');
 if(brand)brand.classList.add('app-header-brand');
 const actions=header.querySelector(':scope > .teacher-header-actions, :scope > .pp-student-header-actions');
 if(actions)actions.classList.add('app-header-actions');
 header.querySelectorAll('.pp-teacher-greeting, .pp-student-header-greeting > h2').forEach(el=>el.classList.add('app-header-greeting'));
 return header;
}
/* Initialize the teacher's shared header even when no student portal is opened. */
document.addEventListener('DOMContentLoaded',()=>prepareAppHeader(document.getElementById('teacher-header'),'teacher'));
function ppBindStudentDashboardLogo(header,goBack){
 const brand=header?.querySelector(':scope > .app-header-brand, :scope > button:not(#pp-mobile-menu):not([data-mobile-menu])');
 if(!brand)return;
 const label=homeworkText('Back to dashboard','В кабинет');
 brand.title=label;brand.setAttribute('aria-label',label);brand.style.cursor='pointer';
 brand.onclick=goBack;
}
function createAppHeader(role){
 const teacher=document.getElementById('teacher-header');
 if(!teacher)return null;
 prepareAppHeader(teacher,'teacher');
 if(role==='teacher')return teacher;
 const header=teacher.cloneNode(true);
 header.querySelector('#pp-mobile-menu')?.remove();
 header.removeAttribute('id');
 header.querySelectorAll('[id]').forEach(el=>el.removeAttribute('id'));
 header.querySelectorAll('[onclick]').forEach(el=>el.removeAttribute('onclick'));
 header.querySelector('.teacher-header-actions')?.remove();
 const brand=header.querySelector(':scope > button:not(#pp-mobile-menu):not([data-mobile-menu])');
 if(brand){ppBindStudentDashboardLogo(header,()=>{switchPublicStudentTab('dashboard');window.scrollTo({top:0,behavior:'auto'});});}
 const subtitle=brand?.querySelector('.text-slate-500');
 if(subtitle){subtitle.removeAttribute('data-i18n');subtitle.textContent=homeworkText('Your space to learn','Твоё пространство для учёбы');}
 return prepareAppHeader(header,role);
}
const ppStudentBackgrounds={
 cars:{en:'Racing cars',ru:'Машинки',color:'#182b45',art:'<path d="M0 180L320 20M0 230L320 70" stroke="#71839a" stroke-width="38"/><path d="M0 205L320 45" stroke="#f4d36c" stroke-width="3" stroke-dasharray="16 14"/><g transform="translate(85 72) rotate(-25 65 35)"><rect x="0" y="12" width="130" height="48" rx="18" fill="#e34b43"/><rect x="36" y="16" width="55" height="40" rx="10" fill="#17283c"/><path d="M8 20h15M8 52h15M108 20h14M108 52h14" stroke="#f8e9ae" stroke-width="6"/><path d="M28 12v48M98 12v48" stroke="#f7f7f7" stroke-width="4"/></g>'},
 space:{en:'Space',ru:'Космос',color:'#191d45',art:'<g fill="#e6e9ff"><circle cx="20" cy="30" r="2"/><circle cx="170" cy="35" r="3"/><circle cx="290" cy="90" r="2"/><circle cx="65" cy="180" r="3"/><circle cx="240" cy="210" r="2"/></g><circle cx="95" cy="85" r="38" fill="#9b78d5"/><ellipse cx="95" cy="85" rx="65" ry="12" fill="none" stroke="#e4bd8c" stroke-width="8" transform="rotate(-25 95 85)"/><circle cx="245" cy="155" r="29" fill="#5a9cce"/><path d="M220 145q25 25 50 0" fill="none" stroke="#91d3c5" stroke-width="9"/>'},
 animals:{en:'Animals',ru:'Животные',color:'#426b59',art:'<g fill="#91b894"><path d="M0 220L60 65l60 155M210 220l55-160 55 160"/><circle cx="25" cy="35" r="18"/><circle cx="290" cy="30" r="20"/></g><g transform="translate(110 65)"><path d="M0 0L45 22 90 0 83 65 45 100 7 65Z" fill="#dc8a47"/><path d="M7 48L45 100 83 48 45 65Z" fill="#fff0d6"/><circle cx="26" cy="43" r="5" fill="#28312d"/><circle cx="64" cy="43" r="5" fill="#28312d"/><circle cx="45" cy="72" r="6" fill="#28312d"/></g>'},
 gaming:{en:'Gaming',ru:'Игровой мир',color:'#77a9c6',art:'<g shape-rendering="crispEdges"><path d="M0 170h40v-35h40v-35h40v35h40v35h40v-65h40v-35h40v35h40v135H0Z" fill="#437b65"/><path d="M0 190h320v50H0Z" fill="#806047"/><path d="M0 180h320v20H0Z" fill="#83b94e"/><path d="M35 30h60v15h20v15H20V45h15ZM210 20h60v15h20v15h-95V35h15Z" fill="#e7f2ef"/><path d="M145 145h30v30h-30Z" fill="#eac15e"/><path d="M150 150h20v5h-20Z" fill="#fff2b0"/></g>'}
};
const ppWallpaperKeys=['cars','space','animals','gaming'];
const ppWallpaperFiles={cars:'Neon Rainy Night Sports Cars-1.png',space:'Cinematic Multiplanet Nebula Panorama-2.png',animals:'Majestic Wildlife at Sunset-3.png',gaming:'Neon Sci-Fi Gaming Battlestation-4.png'};
for(const key of ppWallpaperKeys){ppStudentBackgrounds['wallpaper-'+key]={...ppStudentBackgrounds[key],wallpaper:ppWallpaperFiles[key]};}
const ppSharedWallpaperKeys=['wallpaper-lavender-ribbons','wallpaper-misty-lavender','wallpaper-blue-light','wallpaper-blue-dark'];
const ppExtraWallpaperKeys=['wallpaper-city-light','wallpaper-luxury-light','wallpaper-gaming-light'];
Object.assign(ppStudentBackgrounds,{
 'wallpaper-lavender-ribbons':{ru:'Лавандовые ленты',en:'Lavender Ribbons',wallpaper:'Soft Lavender Wave Ribbons.png'},
 'wallpaper-misty-lavender':{ru:'Лавандовый туман',en:'Misty Lavender',wallpaper:'Soft Lavender Waves in Misty Light-2.png'},
 'wallpaper-blue-dark':{ru:'Синие волны — тёмные',en:'Blue Waves — Dark',wallpaper:'Electric Blue Geometric Waves-2.png'},
 'wallpaper-blue-light':{ru:'Синие волны — светлые',en:'Blue Waves — Light',wallpaper:'Abstract Blue Wave Gradient Wallpaper-1.png'},
 'wallpaper-city-light':{ru:'Город будущего',en:'Futuristic City',wallpaper:'Futuristic City Workspace and Sports Car-2.png'},
 'wallpaper-luxury-light':{ru:'Студия мечты',en:'Luxury Tech Studio',wallpaper:'Luxury Tech Studio with Supercar.png'},
 'wallpaper-gaming-light':{ru:'Комната мечты айтишника',en:'Dream Gaming Room',wallpaper:'Modern Gaming Workspace with Sunset Views-1.png'}
});
let ppAppearanceReady=false,ppAppearanceQueue=Promise.resolve(),ppWallpaperChange=0;
function ppAppearanceSnapshot(){const lang=window.getLanguage?.();return {theme:document.documentElement.dataset.theme==='dark'?'dark':'light',wallpaper:ppStudentBackgroundChoice(),language:['en','ru','pl'].includes(lang)?lang:'ru'};}
function ppPendingWallpaper(key){
 try{return localStorage.getItem(key+':pending');}catch{return null;}
}
function ppClearPendingWallpaper(key,wallpaper,revision){
 try{if(ppWallpaperChange===revision&&ppPendingWallpaper(key)===wallpaper)localStorage.removeItem(key+':pending');}catch{}
}
function ppSaveAppearance(initialize=false){
 const id=new URLSearchParams(location.search).get('student');if(!id)return Promise.resolve();
 const p=ppAppearanceSnapshot(),key=ppStudentBackgroundKey(),revision=ppWallpaperChange;
 ppAppearanceQueue=ppAppearanceQueue.catch(()=>{}).then(async()=>{
  const {error}=await ppStudentRpc('save_student_appearance',{p_student_id:id,p_theme:p.theme,p_wallpaper:p.wallpaper,p_language:p.language,p_initialize:initialize});
  if(error)throw error;
  if(!initialize)ppClearPendingWallpaper(key,p.wallpaper,revision);
 });
 return ppAppearanceQueue.catch(e=>{console.warn('Appearance sync unavailable',e);if(!initialize)ppNotify(p.language==='en'?'Settings saved on this device only. Sync failed.':'Настройки сохранены только на этом устройстве. Синхронизация не удалась.');});
}
async function ppLoadAppearance(id){
 try{
  let {data,error}=await ppStudentRpc('get_student_appearance',{p_student_id:id});if(error)throw error;
  if(!data){
   await ppSaveAppearance(true);
   const result=await ppStudentRpc('get_student_appearance',{p_student_id:id});if(result.error)throw result.error;data=result.data;
  }
  if(!data)return;
  const key=ppStudentBackgroundKey(),pending=ppPendingWallpaper(key);
  applyTheme(data.theme);ppApplyTeacherWallpaper();
  try{localStorage.setItem(key,pending||data.wallpaper);}catch{}
  window.setLanguage?.(data.language);ppApplyStudentBackground();ppAppearanceReady=true;
  if(pending===data.wallpaper)ppClearPendingWallpaper(key,pending,ppWallpaperChange);
  else if(pending)void ppSaveAppearance();
 }catch(e){console.warn('Appearance load unavailable',e);}
}
window.addEventListener('online',()=>{
 if(ppAppearanceReady&&ppPendingWallpaper(ppStudentBackgroundKey()))void ppSaveAppearance();
});
function ppStudentBackgroundKey(){return 'pp-student-background:'+new URLSearchParams(location.search).get('student');}
function ppStudentBackgroundChoice(){try{return localStorage.getItem(ppStudentBackgroundKey())||'automatic';}catch{return 'automatic';}}
function ppResolveWallpaper(key){return key==='automatic'?(document.documentElement.dataset.theme==='dark'?'wallpaper-blue-dark':'wallpaper-lavender-ribbons'):key;}
function ppWallpaperUrl(file){
 // An isolated site can ship the public gallery alongside its own assets.
 const path=document.querySelector('meta[name="pp-wallpaper-path"]')?.content;
 if(path&&/^\/(?:[A-Za-z0-9_-]+\/)+$/.test(path))return path+encodeURIComponent(file);
 return supabaseClient.storage.from('classroom-backgrounds').getPublicUrl(file).data.publicUrl;
}
function ppStudentBackgroundImage(key){
 const item=ppStudentBackgrounds[ppResolveWallpaper(key)];
 if(item?.wallpaper)return 'url("'+ppWallpaperUrl(item.wallpaper)+'?v=20261126-3")';
 return item?'url("data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240" viewBox="0 0 320 240"><rect width="320" height="240" fill="'+item.color+'"/>'+item.art+'</svg>')+'")':'none';
}
function ppApplyStudentBackground(){
 if(!new URLSearchParams(location.search).get('student'))return;
 const key=ppStudentBackgroundChoice(),item=ppStudentBackgrounds[ppResolveWallpaper(key)];
 document.documentElement.style.setProperty('--pp-personal-bg',ppStudentBackgroundImage(key));
 document.documentElement.toggleAttribute('data-pp-student-background',!!item);
 document.documentElement.toggleAttribute('data-pp-wallpaper',!!item?.wallpaper);
 const header=document.querySelector('#student-public-view .student-brand-header');
 if(header){if(item){header.style.setProperty('background','color-mix(in srgb, var(--card-bg, #fff) 65%, transparent)','important');header.style.setProperty('backdrop-filter','blur(8px)','important');}else{header.style.removeProperty('background');header.style.removeProperty('backdrop-filter');}}

 for(const id of ['student-public-view','student-live-material']){const el=document.getElementById(id);if(!el)continue;const props={'background-size':'cover,cover','background-repeat':'no-repeat,no-repeat','background-position':'center,center','background-attachment':'fixed,fixed'};for(const [prop,value] of Object.entries(props)){if(item?.wallpaper)el.style.setProperty(prop,value,'important');else el.style.removeProperty(prop);}}
 if(!document.getElementById('pp-personal-background-css')){const style=document.createElement('style');style.id='pp-personal-background-css';style.textContent='html[data-pp-student-background] #student-public-view,html[data-pp-student-background] #student-live-material{background-image:linear-gradient(#ffffff55,#ffffff55),var(--pp-personal-bg)!important;background-size:auto,320px 240px!important;background-repeat:repeat!important}html[data-theme="dark"][data-pp-student-background] #student-public-view,html[data-theme="dark"][data-pp-student-background] #student-live-material{background-image:linear-gradient(#16132088,#16132088),var(--pp-personal-bg)!important}html[data-pp-student-background] #student-live-material .pp-student-live-main{background:transparent!important}html[data-pp-wallpaper] #student-public-view,html[data-pp-wallpaper] #student-live-material{background-size:cover,cover!important;background-position:center,center!important;background-repeat:no-repeat,no-repeat!important;background-attachment:fixed,fixed!important}html[data-pp-student-background] #student-public-view :is(.app-card,section,div):has(> #public-week-calendar),html[data-pp-student-background] #student-public-view :is(.app-card,section,div):has(> #public-lessons-history){background:color-mix(in srgb,var(--card-bg,#fff) 20%,transparent)!important;backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px)}html[data-pp-student-background] #student-public-view #public-week-calendar{background:transparent!important;border-radius:inherit}html[data-pp-student-background] #student-public-view :is(div,section):has(> #public-week-calendar){background:transparent!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important;border-radius:inherit!important}html[data-pp-student-background] #student-public-view .student-portal-panel:has(#public-week-calendar){background:color-mix(in srgb,var(--card-bg,#fff) 20%,transparent)!important;backdrop-filter:blur(8px)!important;border-radius:24px!important;overflow:hidden}html:not([data-theme="dark"])[data-pp-student-background] #student-public-view .student-portal-panel:has(:is(#public-week-calendar,#public-lessons-history)){background:rgba(255,255,255,.2)!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important}';document.head.append(style);}
}
function ppOpenWallpaperGallery({title,keys,selected,image,apply}){
 const en=window.getLanguage?.()==='en',d=document.createElement('dialog');
 d.className='pp-teacher-wallpaper-dialog';
 d.setAttribute('aria-label',title);
 const h=document.createElement('h2');h.textContent=title;
 const grid=document.createElement('div');grid.className='pp-teacher-wallpaper-grid';
 for(const key of keys){
  if(key.endsWith('-heading')){
   const heading=document.createElement('h3');
   heading.textContent=key==='wallpapers-heading'?(en?'Wallpapers':'Обои'):(en?'Illustrations':'Иллюстрации');
   grid.append(heading);continue;
  }
  const item=ppStudentBackgrounds[key],button=document.createElement('button');button.type='button';
  const label=key==='dark'?(en?'Indigo waves':'Волны индиго'):key==='automatic'?(en?'Automatic':'Автоматически'):key==='default'?(en?'No wallpaper':'Без обоев'):en?item.en:item.ru;
  button.setAttribute('aria-pressed',String(key===selected));
  const preview=document.createElement('span');preview.className='pp-teacher-wallpaper-preview';preview.style.backgroundImage=image(key);
  const caption=document.createElement('span');caption.textContent=label;
  if(key===selected){const check=document.createElement('span');check.textContent=' ✓';check.setAttribute('aria-hidden','true');caption.append(check);}
  button.append(preview,caption);
  button.onclick=()=>{if(apply(key))d.close();};
  grid.append(button);
 }
 d.addEventListener('click',e=>{
  if(e.target!==d)return;
  const rect=d.getBoundingClientRect();
  if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)d.close();
 });
 d.addEventListener('close',()=>d.remove(),{once:true});
 d.append(h,grid);document.body.append(d);d.showModal();
}
function ppOpenStudentBackgrounds(){
 const en=window.getLanguage?.()==='en';
 ppOpenWallpaperGallery({
  title:en?'Personalize your classroom':'Оформление кабинета',
  keys:['automatic','default','wallpapers-heading',...ppSharedWallpaperKeys,...ppWallpaperKeys.map(key=>'wallpaper-'+key),...ppExtraWallpaperKeys,'illustrations-heading',...ppWallpaperKeys],
  selected:ppStudentBackgroundChoice(),image:ppStudentBackgroundImage,
  apply(key){
   try{const storageKey=ppStudentBackgroundKey();localStorage.setItem(storageKey,key);localStorage.setItem(storageKey+':pending',key);ppWallpaperChange++;}
   catch{ppNotify(en?'Unable to save background':'Не удалось сохранить фон');return false;}
   ppApplyStudentBackground();void ppSaveAppearance();return true;
  }
 });
}
// Profile for students. The server derives ownership from
// the authenticated session or the student's existing cabinet token.
async function ppIntroRpc(method,args){
 const {data,error}=await supabaseClient.rpc(method,args);
 if(error)throw error;
 return data;
}
function openTeacherIntroSettings(host){
 const id=window.currentUser?.id;
 if(!id||!window.ppTeacherIntro||new URLSearchParams(location.search).has('token'))return;
 const request=(action,profile=null)=>{
  if(window.currentUser?.id!==id)throw new Error('Session changed');
  if(action==='load')return ppIntroRpc('manage_teacher_intro',{p_action:action});
  return window.ppSaveIntro(action,profile,id);
 };
 window.ppTeacherIntro.edit({
  host,name:window.teacherProfile?.id===id?window.teacherProfile.name||'':'',
  load:()=>request('load'),save:request
 });
}
function installStudentProfileMenu(actions){
 ppApplyStudentBackground();
 actions.querySelectorAll('.pp-student-settings,.pp-student-theme-toggle').forEach(n=>n.remove());
 const wrap=document.createElement('div');wrap.className='pp-student-settings';
 const trigger=document.createElement('button');trigger.type='button';trigger.className='pp-student-settings-trigger';trigger.setAttribute('aria-label','Profile settings');trigger.setAttribute('aria-expanded','false');
 trigger.innerHTML='<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/></svg>';
 const menu=document.createElement('div');menu.className='pp-student-settings-menu';menu.hidden=true;
 const close=()=>{menu.hidden=true;trigger.setAttribute('aria-expanded','false');};
 function refresh(){const en=window.getLanguage?.()==='en',dark=document.documentElement.dataset.theme==='dark';menu.replaceChildren();
 const item=(label,icon,action)=>{const b=document.createElement('button');b.type='button';b.className='pp-student-settings-item';const symbol=document.createElement('span');symbol.className='pp-student-settings-icon';symbol.setAttribute('aria-hidden','true');symbol.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+icon+'</svg>';const text=document.createElement('span');text.textContent=label;b.append(symbol,text);b.onclick=action;menu.append(b);return b;};
 const token=new URLSearchParams(location.search).get('token');
 if(token&&window.ppTeacherIntro){
  item(window.ppSharedMessage('teacherIntro.title'),'<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',()=>{
   close();trigger.focus();
   window.ppTeacherIntro.view({load:()=>ppIntroRpc('get_secure_teacher_intro',{p_access_token:token})});
  });
 }
 const languageRow=document.createElement('label');languageRow.className='pp-student-language-row';
 const languageLabel=document.createElement('span');languageLabel.textContent=window.ppSharedMessage?.('profile.language')||(en?'Language':'Язык');
 const language=document.createElement('select');language.className='pp-language-select';language.dataset.languageSelect='';
 language.setAttribute('aria-label',languageLabel.textContent);
 for(const [value,name] of [['en','English'],['pl','Polski'],['ru','Русский']]){const option=document.createElement('option');option.value=value;option.textContent=name;language.append(option);}
 language.value=window.getLanguage?.()||'ru';
 language.addEventListener('change',async event=>{event.stopPropagation();const next=language.value;if(next===window.getLanguage?.())return;window.setLanguage?.(next);close();await ppSaveAppearance();location.reload();});
 languageRow.append(languageLabel,language);menu.append(languageRow);
 item(dark?(en?'Light theme':'Светлая тема'):(en?'Dark theme':'Тёмная тема'),dark?'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>':'<path d="M20.9 13A9 9 0 0 1 11 3.1 9 9 0 1 0 20.9 13Z"/>',()=>{if(typeof toggleDarkMode==='function')toggleDarkMode();void ppSaveAppearance();refresh();close();});
 item(en?'Background':'Фон кабинета','<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8" cy="8" r="1.5"/><path d="m3 17 6-6 4 4 3-3 5 5"/>',()=>{close();ppOpenStudentBackgrounds();});}

 trigger.onclick=()=>{if(!menu.hidden){close();return;}refresh();menu.hidden=false;trigger.setAttribute('aria-expanded','true');};
 wrap.addEventListener('focusout',e=>{if(!wrap.contains(e.relatedTarget))close();});wrap.addEventListener('keydown',e=>{if(e.key==='Escape'){close();trigger.focus();}});
 wrap.append(trigger,menu);actions.append(wrap);
}
function syncStudentPortalHeader(){
 // The student portal uses the actual teacher header DOM, not a second brand implementation.
 const portal=document.getElementById('student-public-view');
 const old=portal?.querySelector('.student-brand-header');
 if(!portal||!old||old.dataset.sharedHeader==='1')return;
 const header=createAppHeader('student');
 if(!header)return;
 header.classList.add('student-brand-header');
 header.dataset.sharedHeader='1';
 old.replaceWith(header);
 ppApplyStudentBackground();
 // Keep the balance in the shared header; the existing balance renderer updates
 // the same #public-dashboard-balance node after it has been moved.
 const dashboardBalance=document.getElementById('public-dashboard-balance');
 const balanceCard=dashboardBalance?.closest('.student-theme-panel');
 if(balanceCard){
   balanceCard.classList.add('pp-student-header-balance');
   const actions=document.createElement('div');
   actions.className='pp-student-header-actions app-header-actions';
   actions.append(balanceCard);
   // Move the existing student name node (not a duplicate) to the far right.
   // The dashboard renderer can continue updating #public-student-title.
   const studentTitle=document.getElementById('public-student-title');
   studentTitle?.classList.add('app-header-greeting');
   const greeting=studentTitle?.parentElement;
   if(greeting){
     greeting.classList.add('pp-student-header-greeting');
     const tagline=greeting.querySelector('p');
     if(tagline)tagline.remove();
     actions.append(greeting);
   }
   header.append(actions);
   installStudentProfileMenu(actions);
 }
}
function ensureStudentPortalLayout(){
 const portal=document.getElementById('student-public-view');
 if(!portal)return;
 syncStudentPortalHeader();
 if(portal.classList.contains('pp-student-one-page'))return;
 const content=portal.querySelector('#student-public-content');
 if(!content)return;
 // One-page student dashboard: no sidebar, tabs or cloned navigation.
 const oldTabs=content.querySelector('.student-portal-tabs');
 if(oldTabs)oldTabs.remove();
 ['dashboard','lessons','finances'].forEach(tab=>document.getElementById('student-portal-'+tab)?.classList.remove('hidden'));
 portal.classList.add('pp-student-one-page');
 if(document.getElementById('pp-student-shell-styles'))return;
 const style=document.createElement('style');style.id='pp-student-shell-styles';style.textContent=`
 #student-public-view{max-width:none!important}
 #student-public-view>.app-card{max-width:none!important}
 .pp-student-layout{align-items:start}
 .pp-student-layout>#student-public-content{flex:1;min-width:0}
 /* Teacher and student use the same cloned .native-sidebar component and
    the same static stylesheet. No student-only sidebar geometry or colors. */
 .pp-student-native-sidebar.native-sidebar{min-width:0;align-self:start}
 .pp-student-native-sidebar [data-student-tab]{display:flex;align-items:center}
 .pp-student-native-sidebar [data-student-tab].is-active{background:#EAE5F2;color:#4E2A84}
 .pp-student-live-main{width:100%}
 #student-live-material .pp-student-live-notes{min-height:0}
 #student-live-material .pp-student-live-content{align-items:stretch}

 #student-live-material .pp-student-live-layout{min-height:calc(100vh - 90px)}
 #student-live-material .pp-student-live-main{display:flex;flex-direction:column;min-height:calc(100vh - 120px)}
 #student-live-material .pp-student-live-content{flex:1;min-height:calc(100vh - 155px)}
 #student-live-material .pp-student-pointer{min-width:0;display:flex;flex-direction:column}
 #student-live-material .pp-student-pointer>div{flex:1;min-height:0}
 #student-live-material .pp-student-live-notes{display:flex;flex-direction:column}
 #student-live-material .pp-student-live-notes textarea{flex:1;min-height:0;resize:none;border:0;outline:0;box-shadow:none;cursor:default}
 #student-live-material .pp-student-profile-wrap{position:relative}
 #student-live-material .pp-student-profile-button{width:44px;height:44px;border-radius:12px;background:#eee8f7;color:#4b287e;font-size:26px}
 #student-live-material .pp-student-profile-menu{position:absolute;right:0;top:52px;z-index:100;background:var(--card-bg);color:var(--text-color);border:1px solid #e4dcef;box-shadow:0 12px 30px #24143225;border-radius:12px;padding:14px;min-width:190px}
 #student-live-material .pp-student-profile-menu[hidden]{display:none}
 #student-live-material .pp-student-profile-menu label,#student-live-material .pp-student-profile-menu button{display:block;margin-top:14px}
 #student-live-material .pp-student-profile-menu select{padding:5px}
 #student-live-material .pp-student-live-main{background:var(--card-bg);border-radius:var(--pp-classroom-radius,16px);padding:18px}
 #student-live-material .pp-student-pointer{background:transparent;border-radius:var(--pp-classroom-radius,16px);overflow:hidden}
 #student-live-material .pp-student-profile-menu{min-width:240px;padding:18px;border-radius:18px;font-size:15px}
 #student-live-material .pp-student-menu-title{display:block;color:#746e84;font-size:14px;font-weight:600;margin-bottom:18px}
 #student-live-material .pp-student-profile-menu label{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:0;padding:12px 0}
 #student-live-material .pp-student-profile-menu select{border:0;background:#f2f0f5;border-radius:9px;padding:9px;color:#4b287e}
 #student-live-material .pp-student-profile-menu button{width:100%;text-align:left;margin:0;padding:13px 0;color:inherit;background:transparent;border:0}
 #student-live-material .pp-student-profile-button{display:grid;place-items:center}
 /* Keep the student lesson aligned with the teacher's compact classroom layout. */

 
 #student-live-material .pp-student-live-layout{padding:10px;gap:10px}
 #student-live-material .pp-student-live-main{padding:12px 16px}
 #student-live-material .pp-student-live-content{gap:12px}
 
 #student-live-material .pp-student-live-header{display:flex;align-items:center;justify-content:space-between}
 #student-live-material .pp-student-live-layout{padding:14px}
 

 #student-live-material .mb-builder.mb-student-preview .mb-student-card{border-color:var(--border-color)!important}
 #student-live-material .mb-builder.mb-student-preview .mb-preview-notes{border-color:var(--border-color)!important}
 #student-live-material .pp-student-live-main{min-width:0;flex:1}
 #student-live-material .pp-student-live-content{display:grid;grid-template-columns:minmax(0,1fr) minmax(220px,27%);gap:14px}
 #student-live-material .pp-student-live-notes{background:var(--card-bg);border:1px solid var(--border-color);border-radius:var(--pp-classroom-radius,16px);padding:14px}
 #student-live-material .pp-student-live-notes textarea{width:100%;min-height:340px;background:var(--accent-soft);border-radius:10px;padding:12px;resize:vertical}
 #student-live-material .pp-student-live-tools{display:flex;gap:10px;align-items:center;margin-bottom:12px}
 #student-live-material .pp-student-pointer{position:relative}
 #student-live-material .pp-student-pointer canvas{position:absolute;inset:0;width:100%;height:100%;touch-action:none;z-index:2;pointer-events:none}
 #student-live-material .pp-student-pointer.drawing canvas{pointer-events:auto;cursor:crosshair}
 @media(max-width:780px){#student-live-material .pp-student-live-content{grid-template-columns:1fr}.pp-student-sidebar{width:58px}.pp-student-sidebar-label{display:none}}
 
 #student-live-material .pp-student-live-notes{background:var(--card-bg)!important;color:var(--text-color)!important;border-radius:var(--pp-classroom-radius,16px)!important;overflow:hidden}
 #student-live-material .pp-student-pointer,#student-live-material .pp-student-pointer>div,#student-live-material .pp-student-pointer .mb-builder{background:transparent!important;box-shadow:none!important}
 #student-live-material .pp-student-notes-content{background:var(--accent-soft)!important;color:var(--text-color)!important}
 #student-live-material .pp-student-live-main{color:var(--text-color)}

`;document.head.append(style);
}
// The public student dashboard is rendered before its first tab click.
// Initialize the shared teacher-style shell as soon as the portal becomes visible.
function initializePublicStudentShell(){
 const portal=document.getElementById('student-public-view');
 const content=document.getElementById('student-public-content');
 if(!portal||!content||portal.classList.contains('hidden')||content.classList.contains('hidden'))return false;
 ensureStudentPortalLayout();
 return portal.classList.contains('pp-student-one-page');
}
function watchPublicStudentShell(){
 const portal=document.getElementById('student-public-view');
 if(!portal)return;
 if(initializePublicStudentShell())return;
 const observer=new MutationObserver(()=>{
  if(initializePublicStudentShell())observer.disconnect();
 });
 observer.observe(portal,{attributes:true,attributeFilter:['class'],subtree:true});
}
if(document.readyState==='loading'){
 document.addEventListener('DOMContentLoaded',watchPublicStudentShell,{once:true});
}else{
 watchPublicStudentShell();
}

// Match the teacher's sticky notes height using the actual visible student viewport.
function bindStudentLiveNotesViewport(overlay,columns){
 let frame=0,stopped=false;
 const update=()=>{
  if(stopped||!overlay.isConnected)return;
  const box=overlay.getBoundingClientRect(),top=Math.max(box.top+12,columns.getBoundingClientRect().top);
  const height=Math.max(0,Math.floor(Math.min(box.bottom,innerHeight)-top-12));
  overlay.style.setProperty('--pp-live-notes-height',height+'px');
  const header=overlay.querySelector('.pp-student-live-header');
  const main=columns.querySelector('.pp-student-pointer');
  const rail=columns.querySelector('.pp149-student-rail');
  if(header&&main&&rail){
   overlay.style.setProperty('--pp-live-main-width',main.getBoundingClientRect().width+'px');
   overlay.style.setProperty('--pp-live-header-offset',Math.max(0,columns.getBoundingClientRect().top-header.getBoundingClientRect().top)+'px');
  }

 };
 const schedule=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(update);};
 const observer=new ResizeObserver(schedule);
 observer.observe(overlay);
 const header=overlay.querySelector('.pp-student-live-header');if(header)observer.observe(header);
 const liveMain=columns.querySelector('.pp-student-pointer');if(liveMain)observer.observe(liveMain);
 overlay.addEventListener('scroll',schedule,{passive:true});
 window.addEventListener('resize',schedule,{passive:true});
 update();schedule();
 return ()=>{stopped=true;cancelAnimationFrame(frame);observer.disconnect();overlay.removeEventListener('scroll',schedule);window.removeEventListener('resize',schedule);overlay.style.removeProperty('--pp-live-notes-height');overlay.style.removeProperty('--pp-live-main-width');overlay.style.removeProperty('--pp-live-header-offset');};
}
function createStudentLessonHeader(title,onBack){
 const header=document.createElement('header');
 header.className='pp-student-live-header pp-lesson-heading';
 header.innerHTML=`
   <button type="button" class="pp-student-return"><svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12H4m7-7-7 7 7 7"/></svg></button>
   <button type="button" class="pp-lesson-logo"><img src="/legacy/ProfoProfit_logo%20svg.svg" alt="ProfiProfit" width="36" height="36"></button>
   <div class="pp-lesson-topic">
     <h1></h1>
     <div class="pp-lesson-meta"><div data-pp-live-timer></div><div data-pp-live-status></div></div>
   </div>
   <div data-pp-live-pointer></div>
   <div data-pp-live-actions></div>`;
 header.querySelector('h1').textContent=title;
 header.querySelector('h1').title=title;
 for(const button of header.querySelectorAll('button')){
   button.title=window.ppSharedMessage?.('portal.back')??homeworkText('Back to dashboard','В кабинет');
   button.setAttribute('aria-label',button.title);
   button.addEventListener('click',onBack);
 }
 return header;
}
function showPublicLessonMaterial(data,studentId,lessonId){
 if(data.status==='active'&&(!ppIsCurrentActiveLesson(lessonId)||!ppCanJoinProtectedLesson()))return;
 if(data.status!=='active')sessionStorage.removeItem('pp-student-live-lesson');
 ensureStudentPortalLayout();
 let overlay=document.getElementById('student-live-material');
 if(!overlay){overlay=document.createElement('div');overlay.id='student-live-material';overlay.style.cssText='position:fixed;inset:0;z-index:99999;background:#f4f5f7;overflow:auto';document.body.append(overlay);}
 overlay._liveReadCleanup?.();
 overlay._classroomCleanup?.();
 overlay._classroomCleanup=null;
 overlay._notesViewportCleanup?.();overlay._notesViewportCleanup=null;
 overlay.replaceChildren();
 overlay.dataset.compactStudentLive='true';
 delete overlay.dataset.mode;
 const header=createStudentLessonHeader(data.plan.title,async()=>{if(overlay.querySelector('[data-snapshot-unsaved]')&&!await ppConfirmAction(homeworkText('Progress has not been saved. Leave and discard unsaved changes?','Прогресс ещё не сохранён. Выйти и потерять несохранённые изменения?')))return;sessionStorage.removeItem('pp-student-live-lesson');overlay._liveReadCleanup?.();overlay._classroomCleanup?.();overlay._notesViewportCleanup?.();overlay.remove();switchPublicStudentTab('dashboard');});
 overlay.append(header);
 const layout=document.createElement('div');layout.className='pp-student-live-layout pp-student-live-one-page';
 const main=document.createElement('main');main.className='pp-student-live-main';
 const columns=document.createElement('div');columns.className='pp-student-live-content';
 const drawWrap=document.createElement('div');drawWrap.className='pp-student-pointer';
 const host=document.createElement('div');drawWrap.append(host);
 const notes=document.createElement('aside');notes.className='pp-student-live-notes';const notesTitle=document.createElement('h3');notesTitle.append(ppLessonNotesIcon(),document.createTextNode(' '+homeworkText('Notes','Заметки')));notesTitle.style.cssText='font-weight:700;margin-bottom:12px';
 const noteArea=document.createElement('textarea');noteArea.placeholder='Teacher notes will appear here when live sharing is enabled.';noteArea.readOnly=true;notes.append(notesTitle,noteArea);
 const video=data.status==='active'&&data.session_id&&data.snapshot_id?ppStudentVideoOptions(lessonId,true,studentId):null;
 let videoCleanup;
 if(video){
   const rail=document.createElement('div'),videoHost=document.createElement('div');
   rail.className='pp149-student-rail';videoHost.className='pp149-student-call';
   rail.append(videoHost,notes);notesTitle.remove();
   columns.append(drawWrap,rail);
   videoCleanup=window.mountProfiProfitStudentVideo(videoHost,supabaseClient,video);
 }else columns.append(drawWrap,notes);
 const closeVideo=()=>{videoCleanup?.();videoCleanup=null;};
 main.append(columns);layout.append(main);overlay.append(layout);
 overlay._notesViewportCleanup=bindStudentLiveNotesViewport(overlay,columns);
 const richNotes=document.createElement('div');
 richNotes.className='pp-student-notes-content';
 richNotes.style.cssText='background:var(--accent-soft);color:var(--text-color);border-radius:10px;padding:12px';
 richNotes.tabIndex=0;richNotes.setAttribute('role','region');richNotes.setAttribute('aria-label',homeworkText('Live Notes content','Содержание заметок урока'));
 const notesHint=video?window.ppSharedMessage('video.emptyNotes'):noteArea.placeholder;
 richNotes.textContent=notesHint;
 noteArea.replaceWith(richNotes);
 notesTitle.style.cssText+=';display:flex;align-items:center;justify-content:space-between';notesTitle.append(ppNotesCopyButton(richNotes));
 let previousNotes=null,notesPulseTimer;
 let stopResources=()=>{},readsStopped=false;
 const terminalStatus=status=>['completed','cancelled','finished'].includes(status);
 const stopLiveReads=()=>{readsStopped=true;stopResources();};
 let reportedTerminalStatus;
 function reportTerminalStatus(sessionId,status){
   closeVideo();
   const key=JSON.stringify([sessionId,status]);
   if(reportedTerminalStatus===key)return;
   reportedTerminalStatus=key;
   if(status==='completed'){
     const id=String(lessonId),previous=publicStudentLiveStatuses.get(id);
     publicStudentLiveStatuses.set(id,{...previous,calendar_lesson_id:lessonId,status:'completed',has_material:true});
     renderPublicStudentCalendar();updatePublicJoinButton();
   }
   sessionStorage.removeItem('pp-student-live-lesson');
   window.dispatchEvent(new CustomEvent('classroom:lesson-timer-status',{detail:{sessionId,status}}));
 }
 const readNotes=ppConditionalStudentReader('get_public_calendar_notes',studentId,lessonId);
 const initiallyFinished=terminalStatus(data.status);
 const acceptNotes=value=>{
   if((readsStopped&&!initiallyFinished)||!richNotes.isConnected)return false;
   const next=JSON.stringify([String(value?.html||''),String(value?.plain||'')]);
   if(next===previousNotes)return;
   const changed=previousNotes!==null;
   previousNotes=next;
   const scroll=richNotes.scrollTop;
   if(video&&!String(value?.html||value?.plain||'').trim())richNotes.textContent=notesHint;
   else renderSharedLessonNotes(richNotes,value);
   richNotes.scrollTop=scroll;
   if(changed){
     clearTimeout(notesPulseTimer);delete notes.dataset.notesUpdated;void notes.offsetWidth;notes.dataset.notesUpdated='true';
     notesPulseTimer=setTimeout(()=>delete notes.dataset.notesUpdated,2000);
   }
 };
 if(initiallyFinished)void readNotes.refresh(acceptNotes).catch(()=>{});

 let materialSignature=JSON.stringify([data.session_id,data.snapshot_id,data.snapshot_id?data.status:null,data.plan]);
 let materialContent=JSON.stringify([data.session_id,data.snapshot_id,data.plan]);
 let mountedSnapshot=data.snapshot_id,mountedSession=data.session_id;
 function mountMaterial(next){
   header.querySelector('h1').textContent=next.plan.title;
   overlay._classroomCleanup?.();
   mountedSnapshot=next.snapshot_id;mountedSession=next.session_id;
   if(terminalStatus(next.status))stopLiveReads();
   const calendarLesson=publicStudentLessons.find(row=>String(row.id)===String(lessonId));
   overlay._classroomCleanup=window.mountProfiProfitStudentLesson(host,next.plan,supabaseClient,next.session_id,Number(lessonId),next.snapshot_id,studentId,!!next.snapshot_id&&next.status!=='active',{date:calendarLesson?.date,time:calendarLesson?.time,timezone:calendarLesson?.timezone,duration:calendarLesson?.duration,calendarLessonId:lessonId,sessionStatus:next.status??publicStudentLiveStatuses.get(String(lessonId))?.status},()=>{
     if(!host.isConnected)return;
     reportTerminalStatus(next.session_id,'completed');
     stopLiveReads();
   });
 }
 if(typeof window.mountProfiProfitStudentLesson==='function')mountMaterial(data);
 else{if(typeof ppShowContentSkeleton==='function')ppShowContentSkeleton(host,'lesson');else host.textContent='Loading Classroom…';let count=0;const wait=setInterval(()=>{if(!host.isConnected){clearInterval(wait);return;}if(typeof window.mountProfiProfitStudentLesson==='function'){clearInterval(wait);mountMaterial(data);}else if(++count>30){clearInterval(wait);host.textContent='Classroom is unavailable. Please refresh the page.';}},300);}
 const readMaterial=ppConditionalStudentReader('get_public_student_lesson_material',studentId,lessonId,ppLiveMaterialVersions.get(data));
 const acceptMaterial=next=>{
   if(readsStopped||!host.isConnected||typeof window.mountProfiProfitStudentLesson!=='function')return false;
   if(terminalStatus(next?.status))reportTerminalStatus(next.session_id,next.status);
   if(!next?.plan){if(terminalStatus(next?.status))stopLiveReads();return;}
   const signature=JSON.stringify([next.session_id,next.snapshot_id,next.snapshot_id?next.status:null,next.plan]);
   if(signature===materialSignature)return;
   const content=JSON.stringify([next.session_id,next.snapshot_id,next.plan]);
   // The mounted snapshot keeps its draft and handles completion itself.
   if(next.status==='completed'&&materialContent===content&&host.querySelector('[data-snapshot-readonly]')){
     materialSignature=signature;stopLiveReads();return;
   }
   // Reserve-only insertion is safe even with pending answers: keep the mounted transport.
   if(next.status==='active'&&next.snapshot_id&&next.snapshot_id===mountedSnapshot&&next.session_id===mountedSession&&overlay._classroomCleanup?.updateReservePlan?.(next.plan)){
     header.querySelector('h1').textContent=next.plan.title;
     materialSignature=signature;materialContent=content;return;
   }
   // Do not acknowledge an ordinary revision until pending answers can be retained.
   if(host.querySelector('[data-snapshot-unsaved]'))return false;
   sessionStorage.removeItem('student:'+next.session_id+':exercise');
   mountMaterial(next);
   materialSignature=signature;materialContent=content;
 };
 if(!initiallyFinished&&!readsStopped){
   const refresh=ppStudentLiveResourcesReader(studentId,lessonId,readMaterial,acceptMaterial,readNotes,acceptNotes);
   stopResources=ppPollConnected(host,refresh,0);
 }
 const closeOnTerminal=event=>{
   const status=event.detail;
   if(terminalStatus(status?.status)&&(String(status?.calendarLessonId)===String(lessonId)||status?.sessionId===data.session_id))closeVideo();
 };
 if(video)window.addEventListener('classroom:lesson-timer-status',closeOnTerminal);
 overlay._liveReadCleanup=()=>{
   if(video)window.removeEventListener('classroom:lesson-timer-status',closeOnTerminal);
   closeVideo();
   stopLiveReads();
 };
}

const ppLiveMaterialVersions=new WeakMap();
function ppMissingConditionalRpc(error){
 return error?.code==='PGRST202'||error?.code==='42883';
}
async function ppLoadStudentLiveMaterial(args){
 const name='get_public_student_lesson_material';
 const {data,error}=await ppStudentRpc(name,{...args,p_if_version:null});
 if(ppMissingConditionalRpc(error))return ppStudentRpc(name,args);
 if(error)return {data:null,error};
 if(data.data)ppLiveMaterialVersions.set(data.data,data.version);
 return {data:data.data,error:null};
}
function ppConditionalStudentReader(name,studentId,lessonId,initialVersion=null){
 const args={p_student_id:studentId,p_calendar_lesson_id:lessonId};
 let version=initialVersion, conditional=true;
 function accept(result,render){
   if(result.changed&&render(result.data)!==false)version=result.version;
 }
 async function refresh(render){
   if(conditional){
     const result=await ppStudentRpc(name,{...args,p_if_version:version});
     if(ppMissingConditionalRpc(result.error))conditional=false;
     else{
       if(result.error)throw result.error;
       accept(result.data,render);
       return;
     }
   }
   const result=await ppStudentRpc(name,args);
   if(result.error)throw result.error;
   render(result.data);
 }
 return {get version(){return version;},accept,refresh};
}

function ppStudentLiveResourcesReader(studentId,lessonId,material,renderMaterial,notes,renderNotes){
 const args={p_student_id:studentId,p_calendar_lesson_id:lessonId};
 let combined=true;
 return async function refresh(){
   if(combined){
     // An RPC removed during rollback falls back for the life of this overlay.
     const {data,error}=await ppStudentRpc('get_public_student_live_resources',{
       ...args,p_material_version:material.version,p_notes_version:notes.version
     });
     if(ppMissingConditionalRpc(error))combined=false;
     else if(!error){
       // Render the last notes before applying a terminal material response.
       try{notes.accept(data.notes,renderNotes);}
       finally{material.accept(data.material,renderMaterial);}
       return;
     }else if(!error.code||error.code==='42501'||error.code.startsWith('PGRST')){
       throw error;
     }
     // On a resource-specific SQL error the other resource can still advance.
   }
   const results=await Promise.allSettled([notes.refresh(renderNotes),material.refresh(renderMaterial)]);
   if(results.every(result=>result.status==='rejected'))throw results[0].reason;
 };
}

function ppPollConnected(element,refresh,initialDelay=1500){
 let timer,running=false,failures=0,disposed=false;
 function schedule(delay){
   clearTimeout(timer);
   if(disposed)return;
   if(element.isConnected)timer=setTimeout(tick,delay);
   else dispose();
 }
 function dispose(){
   disposed=true;
   clearTimeout(timer);
   window.removeEventListener('online',wake);
   document.removeEventListener('visibilitychange',wake);
 }
 function wake(){
   if(disposed)return;
   if(!element.isConnected){dispose();return;}
   if(!document.hidden&&!running)schedule(0);
 }
 async function tick(){
   if(disposed)return;
   if(!element.isConnected){dispose();return;}
   if(document.hidden||navigator.onLine===false){schedule(1500);return;}
   running=true;
   try{await refresh();failures=0;}
   catch{failures=Math.min(5,failures+1);}
   finally{running=false;schedule(Math.min(30000,1500*2**failures));}
 }
 window.addEventListener('online',wake);
 document.addEventListener('visibilitychange',wake);
 schedule(initialDelay);
 return dispose;
}

function ppNotesCopyButton(body){
 const button=document.createElement('button');button.type='button';
 const label=()=>window.getLanguage?.()==='en'?'Copy notes':'Копировать заметки';
 button.title=label();button.setAttribute('aria-label',label());
 button.style.cssText='display:inline-flex;align-items:center;justify-content:center;min-width:32px;height:32px;color:inherit;border:1px solid var(--border-color);border-radius:8px;background:transparent';
 const icon='<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg>';
 button.innerHTML=icon;
 button.onclick=async()=>{const plain=body.innerText||body.textContent||'';if(!plain.trim())return;try{
  if(navigator.clipboard?.write&&typeof ClipboardItem!=='undefined'){try{await navigator.clipboard.write([new ClipboardItem({'text/plain':new Blob([plain],{type:'text/plain'}),'text/html':new Blob([body.innerHTML],{type:'text/html'})})]);}catch{await navigator.clipboard.writeText(plain);}}
  else await navigator.clipboard.writeText(plain);
  button.textContent='✓';button.title=window.getLanguage?.()==='en'?'Copied!':'Скопировано!';setTimeout(()=>{button.innerHTML=icon;button.title=label();},1200);
 }catch{const d=document.createElement('dialog');d.className='pp-app-dialog mb-dialog';d.setAttribute('aria-label',label());const t=document.createElement('textarea');t.value=plain;t.readOnly=true;t.rows=8;t.style.width='100%';const b=document.createElement('button');b.type='button';b.textContent=homeworkText('Close','Закрыть');b.onclick=()=>d.close();d.addEventListener('close',()=>d.remove(),{once:true});d.append(t,b);document.body.append(d);d.showModal();t.select();}};
 return button;
}
function renderSharedLessonNotes(richNotes,value){
   richNotes.classList.add('pp-shared-notes');
   const html=String(value?.html||'');
   if(!html){richNotes.textContent=value?.plain||homeworkText('No teacher notes yet.','Заметок преподавателя пока нет.');return;}
   // Parse in an inert template; recreate only the same safe text-formatting
   // subset used by the classroom. Never attach stored nodes or arbitrary attributes.
   const template=document.createElement('template');template.innerHTML=html;
   const allowed=new Set(['B','STRONG','U','I','EM','UL','OL','LI','P','DIV','BR','SPAN','S','STRIKE','H1','H2','H3','TABLE','THEAD','TBODY','TR','TH','TD','BLOCKQUOTE','CODE','PRE','SUP','SUB','HR','A','FONT']);
   const blocked=new Set(['SCRIPT','STYLE','IFRAME','OBJECT','EMBED','SVG','MATH','IMG','VIDEO','AUDIO','FORM','INPUT','BUTTON','TEXTAREA','SELECT','LINK','META','TEMPLATE']);
   const color=/^(#[0-9a-f]{3,8}|rgba?\([\d.,%\s]+\))$/i;
   function copy(node,parent,insideSpoiler=false){
     if(node.nodeType===3){parent.append(document.createTextNode(node.textContent));return;}
     if(node.nodeType!==1||blocked.has(node.tagName)||!(node instanceof HTMLElement))return;
     if(node.dataset.mecImage){parent.append(document.createTextNode(node.dataset.alt||''));return;}
     if(node.dataset.answerField){parent.append(document.createTextNode('□'));return;}
     const target=allowed.has(node.tagName)?document.createElement(node.tagName==='FONT'?'span':node.tagName.toLowerCase()):parent;
     const spoiler=node.tagName==='SPAN'&&node.dataset.spoiler==='true'&&!insideSpoiler;
     if(target!==parent){
       if(node.tagName==='UL'||node.tagName==='OL'){
         target.style.setProperty('list-style-type',node.tagName==='UL'?'disc':'decimal','important');
         target.style.setProperty('padding-inline-start','1.5em','important');
       }
       if(node.tagName==='LI'){
         target.style.setProperty('display','list-item','important');
         target.style.setProperty('list-style-type','inherit','important');
       }
       for(const property of ['color','background-color','text-align']){
         const val=property==='color'&&node.tagName==='FONT'?node.getAttribute('color')||'':node.style.getPropertyValue(property);
         if(property==='text-align'?/^(left|center|right|justify)$/.test(val):color.test(val))target.style.setProperty(property,val);
       }
       if(node.tagName==='TABLE'){
         target.dataset.tableBorders=node.dataset.tableBorders==='hidden'?'hidden':'visible';
         const width=Number(node.dataset.tableWidth);
         const outer=Number(node.dataset.tableOuterWidth);
         target.style.width=(Number.isFinite(outer)&&outer>=15&&outer<=100?Math.round(outer):Number.isFinite(width)&&width>=15&&width<=85?Math.round(width):50)+'%';
         const widths=(node.dataset.columnWidths||'').split(',').map(Number),cols=node.rows?.[0]?.cells.length||0;
         if(cols>1&&widths.length===cols&&widths.every(v=>Number.isFinite(v)&&v>0)&&Math.abs(widths.reduce((x,y)=>x+y,0)-100)<0.2)target.dataset.columnWidths=widths.join(',');
       }
       if(['TD','TH'].includes(node.tagName)){
         const widths=(parent.closest?.('table')?.dataset.columnWidths||'').split(',').map(Number);
         const width=widths[node.cellIndex];if(Number.isFinite(width)&&width>0&&width<=100)target.style.width=width+'%';
       }
       if(node.tagName==='DIV'&&['information','attention','tip','remember','mistake','example'].includes(node.dataset.callout))target.dataset.callout=node.dataset.callout;
       if(node.tagName==='A'&&!insideSpoiler){
         const href=node.getAttribute('href')||'';
         if(/^(https?:\/\/|mailto:)/i.test(href)){target.setAttribute('href',href);target.setAttribute('rel','noopener noreferrer');target.setAttribute('target','_blank');}
       }
       if(spoiler){
         target.className='pp-notes-spoiler';target.dataset.spoiler='true';
         target.setAttribute('role','button');target.tabIndex=0;
         const update=open=>{target.setAttribute('aria-pressed',String(open));target.setAttribute('aria-label',homeworkText(open?'Hide spoiler':'Reveal spoiler',open?'Скрыть спойлер':'Показать спойлер'));};
         const toggle=()=>update(target.getAttribute('aria-pressed')!=='true');
         update(false);target.addEventListener('click',toggle);
         target.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();toggle();}});
       }
       parent.append(target);
     }
     for(const child of node.childNodes)copy(child,target,insideSpoiler||spoiler);
   }
   const fragment=document.createDocumentFragment();
   for(const child of template.content.childNodes)copy(child,fragment);
   richNotes.replaceChildren(fragment);
 }

function historyDateLabel(date){
 const d=new Date(String(date).slice(0,10)+'T12:00:00');
 if(!Number.isFinite(d.getTime()))return String(date||'');
 return d.toLocaleDateString(window.getLanguage?.()==='en'?'en-GB':'ru-RU',{day:'numeric',month:'long',year:'numeric'}).replace(/ г\.$/,' года');
}
function historyMaterialTitle(title){const t=String(title||'').trim();return t==='Live Notes'||/\d{4}-\d{2}-\d{2}$/.test(t)?'':t;}
function ppLessonNotesIcon(){
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
 for(const [key,value] of Object.entries({width:'18',height:'18',viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'1.7','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(key,value);
 svg.classList.add('pp-lesson-notes-icon');
 const rect=document.createElementNS(ns,'rect');for(const [key,value] of Object.entries({x:'5',y:'3',width:'15',height:'18',rx:'2'}))rect.setAttribute(key,value);
 const path=document.createElementNS(ns,'path');path.setAttribute('d','M9 3v18M3 7h4M3 12h4M3 17h4M12 8h5M12 12h5M12 16h3');svg.append(rect,path);return svg;
}
async function* ppHistoryPages(past,studentId,layout){
 let legacy=false;
 for(let i=0;i<past.length&&layout.isConnected;){
  if(!legacy){
   const page=past.slice(i,i+50);
   let result;
   try{
    result=await ppStudentRpc('get_public_calendar_note_summaries',{
     p_student_id:studentId,p_lesson_ids:page.map(l=>Number(l.id))
    });
   }catch(error){result={error};}
   if(['PGRST202','42883'].includes(result.error?.code)){legacy=true;continue;}
   const ok=!result.error&&result.data&&typeof result.data==='object'&&!Array.isArray(result.data);
   yield page.map(l=>({l,data:ok?result.data[l.id]:null,error:!ok}));
   i+=page.length;
  }else{
   const page=past.slice(i,i+8);
   yield await Promise.all(page.map(async l=>{
    try{return {l,...await ppStudentRpc('get_public_calendar_notes',{p_student_id:studentId,p_calendar_lesson_id:Number(l.id)})};}
    catch(error){return {l,error};}
   }));
   i+=page.length;
  }
 }
}
async function renderPublicLessonsHistory(rows){
 const el=document.getElementById('public-lessons-history');if(!el)return;
 const past=Array.from(new Map(rows.filter(l=>['conducted','completed'].includes(l.status)).map(l=>[String(l.id),l])).values()).sort((a,b)=>(b.date+' '+b.time).localeCompare(a.date+' '+a.time));
 const studentId=new URLSearchParams(location.search).get('student');
 const tr=(en,ru)=>window.getLanguage?.()==='en'?en:ru;
 const title=document.querySelector('#student-portal-lessons > h2');
 if(title)title.hidden=true;
 const layout=document.createElement('div');layout.className='pp-history-split';
 const makeColumn=(title,kind)=>{
  const section=document.createElement('section'),header=document.createElement('header'),heading=document.createElement('h3'),list=document.createElement('div');
  section.dataset.historyColumn=kind;header.className='pp-history-column-heading';heading.className='text-xl font-bold';if(kind==='notes')heading.append(ppLessonNotesIcon());heading.append(document.createTextNode(title));header.append(heading);
  list.className='pp-history-list';section.append(header,list);layout.append(section);
  return {header,list};
 };
 const lessonColumn=makeColumn(tr('Lessons','Занятия'),'lessons'),lessons=lessonColumn.list;
 const notes=makeColumn(tr('Teacher Notes','Заметки преподавателя'),'notes').list;el.replaceChildren(layout);
 const cards=new Map(),withNotes=new Set();
 const filterLabel=document.createElement('label');
 const filter=document.createElement('input');filter.type='checkbox';filter.disabled=true;
 const filterKey='pp:student:only-notes:'+studentId;
 try{filter.checked=localStorage.getItem(filterKey)==='true';}catch{}
 filterLabel.append(filter,document.createTextNode(tr('Only with notes','Только с заметками')));lessonColumn.header.append(filterLabel);
 const empty=document.createElement('p');empty.textContent=tr('No lessons with notes','Нет занятий с заметками');empty.style.display='none';lessons.append(empty);
 function applyNotesFilter(){for(const [id,button] of cards)button.style.display=filter.checked&&!withNotes.has(String(id))?'none':'';empty.style.display=filter.checked&&!withNotes.size?'':'none';}
 filter.onchange=()=>{try{localStorage.setItem(filterKey,String(filter.checked));}catch{}applyNotesFilter();};
 function label(l){return historyDateLabel(l.date);}
 function open(l,value){const dialog=document.getElementById('pp-student-lesson-dialog');if(!dialog)return;const heading=dialog.querySelector('[data-lesson-heading]');heading.textContent=historyMaterialTitle(value?.title)|| (window.getLanguage?.()==='en'?'Lesson notes':'Заметки урока');const date=document.createElement('span');date.className='pp-lesson-note-date';date.textContent=label(l);heading.append(date);const body=dialog.querySelector('[data-lesson-notes]');renderSharedLessonNotes(body,value);dialog.querySelector('[data-pp-notes-copy]')?.remove();const copy=ppNotesCopyButton(body);copy.dataset.ppNotesCopy='1';copy.style.cssText+=';position:absolute;top:24px;right:72px;gap:7px;padding:0 12px;width:auto';const copyLabel=document.createElement('span');copyLabel.textContent=window.getLanguage?.()==='en'?'Copy':'Копировать';copy.append(copyLabel);heading.style.paddingInlineEnd='155px';dialog.append(copy);if(!dialog.open)dialog.showModal();}
 function card(l){const button=document.createElement('button');button.type='button';button.className='pp-student-lesson-row';const text=document.createElement('strong');text.className='pp-note-title';text.textContent=tr('Lesson','Занятие');const date=document.createElement('small');date.className='pp-history-date';date.textContent=label(l);button.append(text,date);return button;}
 for(const l of past){const button=card(l);cards.set(l.id,button);lessons.append(button);button.onclick=async()=>{const {data,error}=await ppStudentRpc('get_public_calendar_notes',{p_student_id:studentId,p_calendar_lesson_id:Number(l.id)});if(!error)open(l,data);};}
 if(!past.length){lessons.textContent=tr('No completed lessons yet.','Завершённых занятий пока нет.');notes.textContent=tr('No notes yet.','Пока нет заметок.');return;}
 notes.textContent=tr('Loading notes…','Загрузка заметок…');let found=0,failed=false;
 for await(const batch of ppHistoryPages(past,studentId,layout)){if(!layout.isConnected)return;
 for(const {l,data,error} of batch){if(error){failed=true;continue;}const plain=String(data?.plain||'').trim();if(!plain)continue;withNotes.add(String(l.id));if(!found++)notes.replaceChildren();const lesson=cards.get(l.id),button=card(l),title=historyMaterialTitle(data?.title);
 const lessonTitle=lesson?.querySelector('.pp-note-title');if(title&&lessonTitle)lessonTitle.textContent=title;
 if(lessonTitle){const mark=ppLessonNotesIcon();mark.setAttribute('aria-label',tr('Has notes','Есть заметки'));mark.setAttribute('aria-hidden','false');mark.setAttribute('role','img');lessonTitle.append(mark);}
 const heading=button.querySelector('.pp-note-title');heading.textContent=title||tr('Lesson notes','Заметки урока');button.querySelector('.pp-history-date')?.remove();
 const excerpt=document.createElement('small');excerpt.className='pp-history-excerpt';excerpt.textContent=plain.replace(/\s+/g,' ').slice(0,140)+(plain.length>140?'…':'');button.append(excerpt);button.onclick=lesson.onclick;notes.append(button);}
 }
 filter.disabled=failed;applyNotesFilter();
 if(!found)notes.textContent=failed?tr('Could not load all notes.','Не удалось загрузить все заметки.'):tr('No notes yet.','Пока нет заметок.');
}
function changePublicStudentWeek(offset){
  if(!publicStudentWeekAnchor)return;
  publicStudentWeekAnchor.setDate(publicStudentWeekAnchor.getDate()+offset*7);
  renderPublicStudentCalendar();
}

function publicCalendarTimeStatus(l){
 // Persisted terminal calendar status takes precedence over the planned time.
 if(['conducted','completed'].includes(l.status))return 'conducted';
 if(!['pending','scheduled'].includes(l.status))return l.status;
 // A confirmed live completion may arrive before the cached calendar row refreshes.
 if(publicStudentLiveStatuses.get(String(l.id))?.status==='completed')return 'conducted';
 const now=dateTimePartsInTimezone(new Date(),isValidTimezone(publicStudent?.timezone)?publicStudent.timezone:'Europe/Minsk');
 const stamp=(date,time)=>Date.parse(date+'T'+String(time||'00:00').slice(0,5)+':00Z');
 const start=stamp(l.date,l.time),current=stamp(now.date,now.time);
 if(!Number.isFinite(start)||!Number.isFinite(current))return l.status;
 if(current>=start+Number(l.duration||60)*60000)return 'conducted';
 if(current>=start)return 'in_progress';
 return 'scheduled';
}
function renderPublicStudentCalendar(lessonRows){
  if(Array.isArray(lessonRows))publicStudentCalendarLessons=lessonRows;
  const calendarLessons=publicStudentCalendarLessons;
  const grid=document.getElementById('public-week-calendar');
  const range=document.getElementById('public-week-range');
  if(!grid||!range){console.warn('Student calendar elements are missing from the page.');return;}
  // The calendar's immediate wrapper includes both the heading and grid.
  // Keep the glass surface on the outer portal panel, not this inner wrapper.
  for(const el of [grid,grid.parentElement,range.parentElement?.parentElement]){
    if(!el||el.classList.contains('student-portal-panel'))continue;
    el.style.setProperty('background','transparent','important');
    el.style.setProperty('backdrop-filter','none','important');
    el.style.setProperty('-webkit-backdrop-filter','none','important');
  }
  if(!publicStudentWeekAnchor){
    const tz=isValidTimezone(publicStudent?.timezone)?publicStudent.timezone:'Europe/Minsk';
    const today=todayISOInTimezone(tz);
    publicStudentWeekAnchor=dateAtLocalNoon(today);
  }
  const start=new Date(publicStudentWeekAnchor);
  const day=start.getDay();
  start.setDate(start.getDate()+(day===0?-6:1-day));
  const lang=window.getLanguage?.()==='en'?'en-US':'ru-RU';
  const days=Array.from({length:7},(_,i)=>{const d=new Date(start);d.setDate(d.getDate()+i);return d;});
  range.textContent=days[0].toLocaleDateString(lang,{day:'2-digit',month:'short'})+' — '+days[6].toLocaleDateString(lang,{day:'2-digit',month:'short',year:'numeric'});
  const today=todayISOInTimezone(isValidTimezone(publicStudent?.timezone)?publicStudent.timezone:'Europe/Minsk');
  grid.innerHTML=days.map(d=>{
    const key=localISO(d);
    const dayLessons=calendarLessons.filter(l=>l.date===key).sort((a,b)=>String(a.time||'').localeCompare(String(b.time||'')));
    return `<section class="calendar-day-column ${key===today?'is-today':''}">
      <div class="calendar-day-heading"><span class="calendar-weekday">${d.toLocaleDateString(lang,{weekday:'short'}).replace('.','')}</span><span class="calendar-day-number">${d.getDate()}</span></div>
      <div class="calendar-day-events">${dayLessons.length?dayLessons.map(l=>{
        const live=publicStudentLiveStatuses.get(String(l.id));
        const canWait=(!live||live.status==='ready')&&['pending','scheduled'].includes(l.status)&&!!new URLSearchParams(location.search).get('token');
        const canOpen=(canWait||live?.has_material&&(live.status==='completed'||ppIsCurrentActiveLesson(l.id)))&&!['cancelled_free','cancelled_charge','rescheduled'].includes(l.status);
        const tag=canOpen?'button':'div';
        const action=canOpen?' type="button" data-open-public-lesson="'+calendarLessons.indexOf(l)+'"':'';
        return `<${tag} class="calendar-event-card"${action}>
        <span class="calendar-event-time">${esc(displayTime(l.time))}</span>
        <span class="calendar-event-title ${['rescheduled','cancelled_charge','cancelled_free'].includes(l.status)?'is-cancelled':''}">${esc(l.student||'Занятие')}</span>
        <span class="calendar-event-meta">${l.duration||60} мин</span>
        <span class="calendar-event-meta">${esc(money(['cancelled_free','rescheduled'].includes(l.status)?0:l.price??publicStudent?.price??0,l.currency??publicStudent?.currency))}</span>
        <span class="status ${publicCalendarTimeStatus(l)==='in_progress'?'bg-green-100 text-green-800':statusClass[publicCalendarTimeStatus(l)]||'bg-slate-100 text-slate-700'}">${publicCalendarTimeStatus(l)==='in_progress'?'● In progress':statusLabels[publicCalendarTimeStatus(l)]||publicCalendarTimeStatus(l)}</span>
      </${tag}>`;}).join(''):'<p class="calendar-empty-day">Нет занятий</p>'}</div>
    </section>`;
  }).join('');
  for(const card of grid.querySelectorAll('[data-open-public-lesson]')){
    card.onclick=async()=>{
      if(card.disabled)return;
      card.disabled=true;
      try{await openPublicCalendarLesson(Number(card.dataset.openPublicLesson));}
      finally{card.disabled=false;}
    };
  }
}


function showAppLoadingOverlay(mode='coins',kind='dashboard'){
  // Restore routes using a neutral shell, never authenticated content.
  if(mode==='skeleton'&&typeof ppMakeStartupSkeleton==='function'){
    const shell=ppMakeStartupSkeleton(kind);
    document.body.append(shell);
    // Keep this exact shell until the route is ready. Do not mount a second loader.
    return {remove(){shell.remove();}};
  }
  const loader=document.createElement('div');
  loader.setAttribute('role','status');
  loader.setAttribute('data-pp-app-loader','');
  loader.style.cssText='position:fixed;inset:0;z-index:2147483647;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;background:var(--card-bg,#f4f5f7);color:var(--text-color,#292d36)';
  const logo=document.createElement('img');
  logo.src='/legacy/ProfoProfit_logo%20svg.svg';logo.alt='ProfiProfit';
  logo.style.cssText='width:88px;height:88px;border-radius:22px';
  const label=document.createElement('span');label.textContent=homeworkText('Loading…','Загрузка…');
  loader.append(logo,label);document.body.append(loader);
  if(!window.matchMedia('(prefers-reduced-motion: reduce)').matches)logo.animate([{transform:'rotate(0deg)'},{transform:'rotate(360deg)'}],{duration:1800,iterations:Infinity,easing:'linear'});
  let releaseContent=null;
  return {attach(host,kind){if(!host||typeof ppBeginContentLoading!=='function')return;releaseContent?.();releaseContent=ppBeginContentLoading(host,kind);loader.remove();},remove(){loader.remove();releaseContent?.();releaseContent=null;}};
}

const ppSecureStudentRpcNames={"get_public_student_cabinet":"get_secure_student_cabinet","get_public_calendar_notes":"get_secure_calendar_notes","get_public_student_homework":"get_secure_student_homework","get_public_student_homework_material":"get_secure_student_homework_material","get_public_student_lesson_material":"get_secure_student_lesson_material","get_public_student_live_resources":"get_secure_student_live_resources","get_public_student_live_status":"get_secure_student_live_status","get_student_appearance":"get_secure_student_appearance","save_public_student_homework":"save_secure_student_homework","save_student_appearance":"save_secure_student_appearance"};
ppSecureStudentRpcNames.get_public_calendar_note_summaries='get_secure_calendar_note_summaries';
ppSecureStudentRpcNames.get_public_student_finances='get_secure_student_finances';
function ppStudentRpc(name,args){
 const params=new URLSearchParams(location.search);
 if(!params.has('token'))return supabaseClient.rpc(name,args);
 const secureName=ppSecureStudentRpcNames[name];
 if(!secureName)throw new Error('Unsupported student operation');
 const {p_student_id,...rest}=args;
 const secureArgs={...rest,p_access_token:params.get('token')};
 if(name==='get_public_student_homework_material')return (async()=>{const result=await supabaseClient.rpc('get_secure_student_homework_practice_material',secureArgs);if(result.error?.code==='PGRST202'||result.error?.code==='42883')return supabaseClient.rpc(secureName,secureArgs);return result;})();
 return supabaseClient.rpc(secureName,secureArgs);
}
async function initPublicStudent(){
  const params=new URLSearchParams(location.search);
  let id=params.get('student');
  const secure=params.has('token');
  if(!id&&!secure)return false;

  const view=document.getElementById('student-public-view');
  const login=document.getElementById('student-public-login');
  const content=document.getElementById('student-public-content');
  const nameEl=document.getElementById('student-public-name');
  const errorEl=document.getElementById('student-public-error');

  const loader=showAppLoadingOverlay('skeleton','student');
  publicQuickActionsLoading=true;
  publicLiveStatusReady=false;
  view.classList.remove('hidden');
  nameEl.textContent='Загрузка...';
  errorEl.textContent='';

  try{
    // Use the Supabase client directly. This avoids relying on the mutable
    // REST headers used by the teacher session.
    const {data,error}=await ppStudentRpc('get_public_student_cabinet',
      {p_student_id:id}
    );

    if(error)throw error;

    const raw=data;
    const result=Array.isArray(raw)?(raw[0]||null):raw;

    publicStudent=result?.student||null;
    publicStudentLessons=Array.isArray(result?.lessons)
      ?result.lessons
      :[];
    publicStudentPayments=Array.isArray(result?.payments)
      ?result.payments
      :[];

    if(!publicStudent){
      nameEl.textContent='Ученик не найден';
      errorEl.textContent='Проверьте ссылку ученика.';
      return true;
    }

    if(secure){
      id=publicStudent.id;
      const url=new URL(location.href);
      url.searchParams.set('student',id);
      history.replaceState(history.state,'',url);
    }
    await ppLoadAppearance(id);
    nameEl.textContent='Ученик: '+publicStudent.name;
    try{
      const live=await ppStudentRpc('get_public_student_live_status',{p_student_id:id});
      if(!live.error&&Array.isArray(live.data)){publicStudentLiveStatuses=new Map(live.data.map(x=>[String(x.calendar_lesson_id),x]));publicLiveStatusReady=true;}
      else console.warn('Live status unavailable:',live.error?.message);
    }catch(e){console.warn('Live status unavailable:',e);}
    ensureStudentPortalLayout();
    await openStudentCabinet();
    await refreshPublicHomework(id);
    updatePublicJoinButton();
    setPublicQuickActionsLoading(false);
    loader.remove();
    await restorePublicHomework(id);
    // Restore an active lesson after a refresh, without requiring the student
    // to return to the dashboard or confirm joining again.
    try{
      const saved=JSON.parse(sessionStorage.getItem('pp-student-live-lesson')||'null');
      if(saved?.studentId===id&&Number.isSafeInteger(saved.lessonId)){
        const liveRow=publicStudentLiveStatuses.get(String(saved.lessonId));
        if(saved.waiting&&secure&&(!liveRow||liveRow.status==='ready'||liveRow.status==='active')){
          ppWaitForLesson(id,saved.lessonId);
        }else if(liveRow?.status==='active'&&ppIsCurrentActiveLesson(saved.lessonId)&&ppCanJoinProtectedLesson()){
          const resumed=await ppLoadStudentLiveMaterial({p_student_id:id,p_calendar_lesson_id:saved.lessonId});
          if(!resumed.error&&resumed.data?.plan&&resumed.data.status==='active'&&ppIsCurrentActiveLesson(saved.lessonId))showPublicLessonMaterial(resumed.data,id,saved.lessonId);
          else sessionStorage.removeItem('pp-student-live-lesson');
        }else sessionStorage.removeItem('pp-student-live-lesson');
      }
    }catch(e){console.warn('Could not restore student lesson:',e);}
    if(secure){
      void ppRefreshStudentTests();
      void ppOpenStudentTests(true);
    }
    // UUID-only links retain their existing limited access. Never exchange a
    // public student ID for a private token or interrupt restored homework.
    if(!secure)void ppAskDialog(
      homeworkText('Outdated student link','Устаревшая ссылка'),
      homeworkText(
        'This link is outdated. Some features, including My Vocabulary and My Notebook, are unavailable. Please ask your teacher for an up-to-date personal link.',
        'Эта ссылка устарела. Некоторые функции, включая словарь и тетрадь, недоступны. Попросите преподавателя прислать актуальную персональную ссылку.'
      ),
      [{value:'ok',label:'OK',primary:true}],'ok'
    );


  }catch(e){
    console.error('Public cabinet error:',e);
    nameEl.textContent='Личный кабинет';
    errorEl.textContent=
      e?.message||'Не удалось загрузить данные ученика.';
  }finally{
    setPublicQuickActionsLoading(false);
    loader.remove();
  }

  return true;
}

// Finance values and payment history always come from the same cabinet snapshot.
function renderPublicStudentFinances(ls,ps){
  const paid=ps.reduce(
    (sum,p)=>sum+Number(p.amount||0),
    0
  );

  const spent=ls
    .filter(l=>charge.has(l.status))
    .reduce(
      (sum,l)=>sum+Number(l.price||0),
      0
    );

  document.getElementById('public-paid').textContent=money(paid,publicStudent?.currency);
  document.getElementById('public-spent').textContent=money(spent,publicStudent?.currency);
  document.getElementById('public-balance').textContent=
    money(paid-spent,publicStudent?.currency);
  const conductedEl=document.getElementById('public-conducted');
  if(conductedEl){
    conductedEl.textContent=ls.filter(l=>l.status==='conducted').length;
  }

  const paymentsEl=document.getElementById('public-payments');
  if(paymentsEl)paymentsEl.innerHTML=
    ps
      .slice()
      .sort(
        (a,b)=>
          String(b.date).localeCompare(String(a.date))
      )
      .map(
        p=>
          '<div class="flex justify-between border-b border-slate-200 py-1">'+
            '<span>'+esc(p.date)+'</span>'+
            '<b class="text-emerald-600">+'+
              money(p.amount,p.currency??publicStudent?.currency)+
            '</b>'+
          '</div>'
      )
      .join('')||
    '<span class="text-slate-400">Пополнений нет</span>';

  const dashboardBalance=document.getElementById('public-dashboard-balance');if(dashboardBalance)dashboardBalance.textContent=money(paid-spent,publicStudent?.currency);
}
let publicFinanceRefreshStarted=false,publicFinanceRefreshBusy=false;
let publicFinanceLastRefresh=0;
let publicFinanceVersion=null,publicFinanceLegacy=false;
async function refreshPublicStudentFinances(){
 if(publicFinanceRefreshBusy||document.hidden||navigator.onLine===false||!publicStudent?.id)return;
 if(Date.now()-publicFinanceLastRefresh<1000)return;
 const studentId=String(publicStudent.id);
 publicFinanceRefreshBusy=true;
 try{
  let result;
  if(!publicFinanceLegacy){
   result=await ppStudentRpc('get_public_student_finances',{p_student_id:studentId,
    p_if_version:publicFinanceVersion?.student===publicStudent?publicFinanceVersion.version:null});
   if(['PGRST202','42883'].includes(result.error?.code))publicFinanceLegacy=true;
  }
  if(publicFinanceLegacy)result=await ppStudentRpc('get_public_student_cabinet',{p_student_id:studentId});
  const {data,error}=result;
  if(error)throw error;
  const snapshot=Array.isArray(data)?data[0]:data;
  if(String(publicStudent?.id)!==studentId||String(snapshot?.student?.id)!==studentId)return;
  if(snapshot.unchanged===true||!Array.isArray(snapshot.lessons)||!Array.isArray(snapshot.payments))return;
  if(Object.hasOwn(snapshot.student,'currency'))publicStudent.currency=snapshot.student.currency;
  renderPublicStudentFinances(snapshot.lessons,snapshot.payments);
  publicStudentPayments=snapshot.payments;
  publicFinanceVersion=typeof snapshot.version==='string'?{student:publicStudent,version:snapshot.version}:null;
 }catch(error){console.warn('Student finance refresh failed:',error?.message||error);}
 finally{publicFinanceLastRefresh=Date.now();publicFinanceRefreshBusy=false;}
}
function startPublicFinanceRefresh(){
 if(publicFinanceRefreshStarted)return;
 publicFinanceRefreshStarted=true;
 // Do not reload the cabinet or interrupt a live lesson, homework or notes.
 window.addEventListener('online',()=>void refreshPublicStudentFinances());
 window.addEventListener('focus',()=>void refreshPublicStudentFinances());
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refreshPublicStudentFinances();});
 setInterval(()=>void refreshPublicStudentFinances(),30000);
}

async function openStudentCabinet(){
  if(!publicStudent)return;

  const studentTimezone=isValidTimezone(publicStudent.timezone)?publicStudent.timezone:'Europe/Minsk';
  const ls=(publicStudentLessons||[]).map(l=>({
    ...l,
    ...lessonDateTimeInTimezone(l,studentTimezone)
  }));
  const ps=publicStudentPayments||[];

  const nowParts=dateTimePartsInTimezone(new Date(),studentTimezone);
  const today=nowParts.date;
  const nowTime=nowParts.time;

  const future=ls
    .filter(
      l=>['pending','scheduled'].includes(l.status)&&(
        l.date>today||
        (
          l.date===today&&
          String(l.time||'23:59').slice(0,5)>=nowTime
        )
      )
    )
    .sort(
      (a,b)=>
        (String(a.date)+String(a.time))
          .localeCompare(String(b.date)+String(b.time))
    );

  const upcoming=future.slice(0,5);
  const cutoff=upcoming.length
    ?upcoming[upcoming.length-1].date
    :null;

  const visible=ls
    .filter(l=>!cutoff||l.date<=cutoff)
    .sort(
      (a,b)=>
        (String(a.date)+String(a.time))
          .localeCompare(String(b.date)+String(b.time))
    );

  document.getElementById('public-student-title').textContent=
    homeworkText('Hello, ','Привет, ')+publicStudent.name+'!';
  document.getElementById('public-student-meta').textContent=
    money(publicStudent.price||0,publicStudent.currency);
  renderPublicStudentFinances(ls,ps);
  const nextLesson=document.getElementById('public-next-lesson');if(nextLesson){const active=ls.find(l=>publicCalendarTimeStatus(l)==='in_progress');const next=active||future[0];nextLesson.textContent=next?(active?'🟢 Lesson in progress: ':'Next lesson: ')+next.date+' · '+displayTime(next.time):'No upcoming lessons scheduled.';}
  renderPublicLessonsHistory(ls);
  renderPublicStudentCalendar(ls);
  updatePublicJoinButton();
  startPublicJoinPolling(new URLSearchParams(location.search).get('student'));
  startPublicFinanceRefresh();



  document.getElementById('student-public-login')
    .classList.add('hidden');
  document.getElementById('student-public-content')
    .classList.remove('hidden');


}

function isPaymentStudentsLink(url){
 return url.pathname.replace(/\/+$/,'')===TAB_PATHS.students && url.searchParams.get('from')==='payment' &&
   !['token','student','hwReview'].some(key=>url.searchParams.has(key));
}
function homeworkReviewIds(url){
 const parts=url.searchParams.get('hwReview')?.split('.');
 return parts?.length===2&&parts.every(id=>/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id))?parts:null;
}

function openHomeworkLink(){
 const url=new URL(location.href);
 const parts=homeworkReviewIds(url);
 if(!parts)return;
 url.searchParams.delete('hwReview');
 history.replaceState(history.state,'',url);
 if(students.some(s=>s.id===parts[0]))void openNativeHomeworkReview(...parts);
 else ppNotify(window.ppSharedMessage('homework.unavailable'));
}

function resetTeacherLoginRoute(userId){
 try{
  sessionStorage.removeItem('profiprofit:classroom:location:'+userId);
  sessionStorage.removeItem('profiprofit:pending-live-material');
 }catch{}
 resetIntegratedMaterials();
 const params=new URLSearchParams(location.search);
 if(location.pathname.replace(/\/+$/,'')===TAB_PATHS.materials&&params.get('lesson')?.trim()&&!params.has('student')&&!params.has('token')){
  history.replaceState({tab:'materials'},'',location.href);return 'materials';
 }
 if(isPaymentStudentsLink(new URL(location.href))){
  history.replaceState({tab:'students'},'',TAB_PATHS.students);return 'students';
 }
 if(params.has('hwReview'))return 'dashboard';
 history.replaceState({tab:'dashboard'},'',TAB_PATHS.dashboard);return 'dashboard';
}
function showTeacherLanding(){
 const params=new URLSearchParams(location.search);
 if(params.has('student')||params.has('token'))return;
 document.getElementById('teacher-app')?.classList.remove('hidden');
 document.getElementById('landing-page')?.classList.remove('hidden');
 document.getElementById('teacher-header')?.classList.add('hidden');
 document.getElementById('teacher-main')?.classList.add('hidden');
}

// Keep the original application loader visible until the restored Classroom view
// has committed. The library must not become visible between these two phases.
function waitForInitialMaterialRestore(userId){
 if(location.pathname.replace(/\/+$/,'')!=='/materials')return null;
 const params=new URLSearchParams(location.search);
 if(params.has('student')||params.has('token'))return null;
 let saved=null,entry=null;
 try{saved=JSON.parse(sessionStorage.getItem('profiprofit:classroom:location:'+userId)||'null');entry=history.state?.ppMaterials;}catch{}
 if(!params.get('lesson')?.trim()&&!saved?.id&&!(entry?.user===userId&&entry.location?.material))return null;
 const host=document.getElementById('classroom-materials-root'),fallback=document.getElementById('native-materials-fallback'),tab=document.getElementById('tab-materials'),main=document.getElementById('teacher-main');
 if(!host)return null;
 return new Promise(resolve=>{
  let timer,finished=false;
  const observer=new MutationObserver(check);
  function finish(){if(finished)return;finished=true;observer.disconnect();clearTimeout(timer);resolve();}
  function check(){
   if(window.currentUser?.id!==userId||tab?.classList.contains('hidden')||main?.classList.contains('hidden')||fallback?.classList.contains('hidden')===false||host.querySelector('.ml-preview:not([aria-busy="true"])'))finish();
  }
  observer.observe(host,{childList:true,subtree:true,attributes:true,attributeFilter:['aria-busy']});
  for(const node of [fallback,tab,main])if(node)observer.observe(node,{attributes:true,attributeFilter:['class']});
  // Safety bound for a stalled network/bundle; React retains the same branded
  // loader, never the material hierarchy, while its initial restore is pending.
  timer=setTimeout(finish,30000);
  check();
 });
}

async function initApp(){

  const entryParams=new URLSearchParams(location.search);
  if(entryParams.has('student')||entryParams.has('token'))window.ppRequestClassroom?.();
  if(await initPublicStudent())return;
  const route=getTabFromPath();
  const startupKind=route==='system-health'?'health':route==='calendar'?'dashboard':route;
  const loader=showAppLoadingOverlay('skeleton',startupKind);
  let materialRestore=null;

  try{

    const yearEl=document.getElementById('current-year');
    if(yearEl)yearEl.textContent=String(new Date().getFullYear());

    // getSession restores the persisted session and refreshes it when necessary.
    // Do not rotate a valid refresh token on every reload. REST requests retain
    // their targeted retry for PGRST303 / JWT issued at future.
    const {data:{session},error}=await supabaseClient.auth.getSession();

    if(error){
      throw error;
    }

    if(typeof ppTeacherInviteSetup==='function'&&await ppTeacherInviteSetup(session))return;
    if(!session){
      window.ppOnboarding?.reset();window.currentUser=null;window.ppTeacherRules?.reset();
      resetIntegratedMaterials();
      showTeacherLanding();
      return;
    }
    if(typeof ppCheckTeacherAccess==='function'&&!await ppCheckTeacherAccess(session.user))return;
    window.currentUser=session.user;
    window.ppRequestClassroom?.();
    await ppRestoreTeacherAppearance(session.user);
    if(window.currentUser?.id!==session.user.id)return;

    document.getElementById('landing-page')?.classList.add('hidden');
    document.getElementById('teacher-app')?.classList.remove('hidden');
    document.getElementById('teacher-header')?.classList.remove('hidden');
    document.getElementById('teacher-main')?.classList.remove('hidden');

    headers = {
      apikey: SUPABASE_KEY,
      Authorization:
        'Bearer '+session.access_token,
      'Content-Type':
        'application/json'
    };

    // Materials has its own authenticated repository. Restore this route even
    // when an unrelated dashboard request fails, without dispatching a
    // "return to library" action that would close the restored editor.
    const initialTab=getTabFromPath();
    if(initialTab==='materials'){switchTab('materials',{history:false});materialRestore=waitForInitialMaterialRestore(session.user.id);}
    await loadTeacherTimezone(session.user?.id);

    // Supabase may still be finishing session restoration immediately
    // after a browser refresh. Give it one short retry instead of leaving
    // the dashboard empty if the first REST request races that process.
    let loaded=false;
    let lastError=null;
    for(let attempt=0;attempt<2&&!loaded;attempt++){
      try{
        await loadData();
        loaded=true;
      }catch(e){
        lastError=e;
        if(attempt===0){
          await new Promise(resolve=>setTimeout(resolve,500));
        }
      }
    }

    if(!loaded)throw lastError;
    if(window.currentUser?.id!==session.user.id)return;
    await initializePlatformMonitoring();
    if(window.currentUser?.id!==session.user.id)return;

    // A page refresh with an existing session goes through initApp(),
    // not loginTeacher(). Render the dashboard on this path too.
    renderDashboard();
    renderWeek();
    renderDay();
    renderStudents();
    if(initialTab!=='materials')await switchTab(getTabFromPath(),{replace:true});
    openHomeworkLink();
    window.ppOnboarding?.firstVisit(!students.length && !lessons.length && !groups.length && !payments.length);

  }catch(e){

    console.error(
      'initApp error:',
      e
    );

    showError(e);
  }finally{
    if(materialRestore)await materialRestore;
    loader.remove();
  }
}

function lessonGroupContext(){
  const id=document.getElementById(
    'edit-id'
  ).value;

  const anchor=lessons.find(
    x=>String(x.id)===String(id)
  );

  if(!anchor?.group_id)return null;

  const group=groups.find(
    g=>String(g.id)===String(anchor.group_id)
  );

  if(!group)return null;

  const members=students.filter(
    x=>
      !x.archived&&
      String(x.group_id)===String(group.id)
  );

  const attached=lessonMembersFor(anchor);

  return{
    group,
    members,
    attached,
    anchor
  };
}

function renderLessonGroupMembers(){
  document
    .getElementById(
      'lesson-group-members'
    )
    ?.classList.add('hidden');

  const list=document.getElementById(
    'lesson-group-members-list'
  );

  if(list)list.innerHTML='';
}

async function askGroupChangeScope(action,name){
  const answer=await ppAskDialog(action+' '+name+'?','Выберите, какие занятия изменить.',[{value:'cancel',label:'Отмена'},{value:'one',label:'Только это занятие',primary:true},{value:'following',label:'Это и все последующие'}]);
  return answer==='cancel'?null:answer;
}

async function updateGroupLessonPrice(lessonId){
  const members=await db(
    '/lesson_members?lesson_id=eq.'+
    encodeURIComponent(lessonId)+
    '&select=student_id,price,currency'
  );

  // Single currency: retain the sum of member snapshots. Mixed currency: 0 is
  // a compatibility placeholder; presentation and charging use member rows.
  const total=groupLegacyPrice((members||[]).map(m=>({amount:m.price,currency:m.currency})));

  await db(
    '/lessons?id=eq.'+
    encodeURIComponent(lessonId),
    {
      method:'PATCH',
      headers:{
        ...headers,
        Prefer:'return=minimal'
      },
      body:JSON.stringify({
        price:total
      })
    }
  );
}

async function removeStudentFromLesson(memberId){
  const ctx=lessonGroupContext();

  if(!ctx)return;

  const m=ctx.attached.find(
    x=>String(x.id)===String(memberId)
  );

  const st=m&&students.find(
    x=>String(x.id)===String(m.student_id)
  );

  if(!m||!st)return;

  const scope=await askGroupChangeScope(
    'Удалить '+st.name+' из группы',
    st.name
  );

  if(!scope)return;
  if(scope==='following'&&!ctx.anchor.series_id){
    showError(new Error('Это старое групповое занятие не имеет идентификатора серии. Массовое изменение участников недоступно.'));
    return;
  }

  try{
    const targets=
      scope==='one'
        ?[ctx.anchor]
        :lessons.filter(
          x=>String(x.series_id)===String(ctx.anchor.series_id)&&x.date>=ctx.anchor.date
        );

    for(const lesson of targets){
      const ms=lessonMembersFor(
        lesson
      ).filter(
        x=>String(x.student_id)===String(st.id)
      );

      for(const lm of ms){
        await db(
          '/lesson_members?id=eq.'+
          encodeURIComponent(lm.id),
          {
            method:'DELETE',
            headers
          }
        );
      }

      if(
        lessonMembersFor(lesson).length<=ms.length
      ){
        await db(
          '/lessons?id=eq.'+
          encodeURIComponent(lesson.id),
          {
            method:'DELETE',
            headers
          }
        );
      }else{
        await updateGroupLessonPrice(
          lesson.id
        );
      }
    }

    await loadData();

    renderWeek();
    renderDay();

    if(
      lessons.some(
        x=>String(x.id)===String(ctx.anchor.id)
      )
    ){
      openEditLesson(ctx.anchor.id);
    }else{
      closeLessonModal();
    }

  }catch(e){
    showError(e);
  }
}

async function addStudentToLesson(studentId){
  const ctx=lessonGroupContext();

  if(!ctx)return;

  const st=students.find(
    x=>String(x.id)===String(studentId)
  );

  if(
    !st||
    ctx.attached.some(
      m=>String(m.student_id)===String(st.id)
    )
  )return;

  const scope=await askGroupChangeScope(
    'Добавить '+st.name+' в группу',
    st.name
  );

  if(!scope)return;
  if(scope==='following'&&!ctx.anchor.series_id){
    showError(new Error('Это старое групповое занятие не имеет идентификатора серии. Массовое изменение участников недоступно.'));
    return;
  }

  try{
    const targets=
      scope==='one'
        ?[ctx.anchor]
        :lessons.filter(
          x=>String(x.series_id)===String(ctx.anchor.series_id)&&x.date>=ctx.anchor.date
        );

    for(const lesson of targets){
      if(
        lessonMembersFor(lesson).some(
          m=>String(m.student_id)===String(st.id)
        )
      )continue;

      await db(
        '/lesson_members',
        {
          method:'POST',
          headers:{
            ...headers,
            Prefer:'return=minimal'
          },
          body:JSON.stringify({
            lesson_id:lesson.id,
            student_id:st.id,
            price:Number(st.price??0),
            teacher_id:(await supabaseClient.auth.getUser()).data.user?.id
          })
        }
      );

      await updateGroupLessonPrice(
        lesson.id
      );
    }

    await loadData();

    renderWeek();
    renderDay();

    openEditLesson(
      ctx.anchor.id
    );

  }catch(e){
    showError(e);
  }
}

function toggleLessonDeleteMenu(){
  document
    .getElementById(
      'lesson-delete-dropdown'
    )
    ?.classList.toggle('hidden');
}

function closeLessonDeleteMenu(){
  document
    .getElementById(
      'lesson-delete-dropdown'
    )
    ?.classList.add('hidden');
}
document.addEventListener('click',event=>{
  if(!event.target.closest('#lesson-delete-menu'))closeLessonDeleteMenu();
  if(!event.target.closest('#lesson-save-menu'))closeLessonSaveMenu();
});

if(document.readyState === 'loading'){
  document.addEventListener(
    'DOMContentLoaded',
    initApp
  );
}else{
  initApp();
}


function openHelp(){
  window.ppOnboarding?.help();
  document.getElementById('profile-menu')?.classList.add('hidden');
  document.getElementById('profile-menu-button')?.setAttribute('aria-expanded','false');
  const modal=document.getElementById('help-modal');
  if(modal){modal.classList.remove('hidden');modal.classList.add('flex');}
}
function closeHelp(){
  const modal=document.getElementById('help-modal');
  if(modal){modal.classList.add('hidden');modal.classList.remove('flex');}
}
document.addEventListener('keydown',event=>{if(event.key==='Escape')closeHelp()});

async function loadNativeMaterials(){
 const status=document.getElementById('materials-status'),host=document.getElementById('materials-library');
 if(!status||!host)return;
 status.textContent='Загружаем материалы…';host.replaceChildren();
 try{
  const auth=await supabaseClient.auth.getUser();
  if(auth.error||!auth.data.user)throw Error('Войдите в ProfiProfit.');
  const teacher=auth.data.user.id;
  const [folders,materials]=await Promise.all([
   supabaseClient.from('learning_folders').select('id,title,parent_id,position').eq('teacher_id',teacher).order('position'),
   supabaseClient.from('learning_materials').select('id,title,folder_id,updated_at').eq('teacher_id',teacher).order('updated_at',{ascending:false})
  ]);
  if(folders.error||materials.error)throw Error('Библиотека ещё не подключена к основной базе ProfiProfit.');
  const fs=folders.data||[],ms=materials.data||[];
  const render=(parent,depth)=>{
   if(depth>30)return;
   fs.filter(f=>f.parent_id===parent).forEach(f=>{const row=document.createElement('div');row.className='rounded-xl bg-slate-50 px-3 py-2 font-semibold';row.style.marginLeft=(depth*16)+'px';row.textContent='📁 '+f.title;host.append(row);render(f.id,depth+1);});
   ms.filter(x=>x.folder_id===parent).forEach(x=>{const row=document.createElement('div');row.className='rounded-xl border border-slate-100 px-3 py-2';row.style.marginLeft=(depth*16)+'px';row.textContent='📄 '+x.title;host.append(row);});
  };
  render(null,0);status.textContent=fs.length+' папок · '+ms.length+' материалов';
  if(!fs.length&&!ms.length)status.textContent+=' — библиотека пока пустая.';
 }catch(error){status.textContent=error?.message||'Не удалось загрузить библиотеку.';}
}

// Mount Classroom only after teacher authorization and only in the Materials tab.
// Keep the signed-out landing page free of the editor and exercise runtime.
// The template retains the release manifest's versioned script URL.
function ppRequestClassroom(){
 const template=document.getElementById('pp-classroom-script');
 const source=template?.content?.querySelector('script[src]');
 if(!source||template.dataset.requested)return;
 template.dataset.requested='1';
 const script=document.createElement('script');
 script.src=source.src;
 script.onload=()=>{classroomAssetFailed=false;void loadIntegratedMaterials();};
 script.onerror=()=>{delete template.dataset.requested;classroomAssetsFailed();};
 document.head.append(script);
}
let classroomMountCleanup=null,classroomMountedUser=null,classroomFallbackRequest=null,classroomAssetFailed=false;
function resetIntegratedMaterials(){
 const cleanup=classroomMountCleanup;classroomMountCleanup=null;classroomMountedUser=null;classroomFallbackRequest=null;
 try{cleanup?.();}catch(e){console.warn('Classroom cleanup failed',e);}
 document.getElementById('classroom-materials-root')?.replaceChildren();
 document.getElementById('native-materials-fallback')?.classList.add('hidden');
}
function classroomMaterialsActive(){
 const params=new URLSearchParams(location.search);
 return !params.has('student')&&!params.has('token')&&!!window.currentUser?.id&&
  document.getElementById('teacher-main')?.classList.contains('hidden')===false&&
  document.getElementById('tab-materials')?.classList.contains('hidden')===false;
}
function classroomAssetsFailed(){classroomAssetFailed=true;void loadIntegratedMaterials();}
async function loadIntegratedMaterials(){
 if(!classroomMaterialsActive())return;
 const host=document.getElementById('classroom-materials-root'),fallback=document.getElementById('native-materials-fallback');
 const userId=window.currentUser.id;
 if(classroomMountCleanup&&classroomMountedUser===userId){fallback?.classList.add('hidden');return;}
 if(classroomMountCleanup)resetIntegratedMaterials();
 if(host&&typeof window.mountProfiProfitMaterials==='function'){
  fallback?.classList.add('hidden');host.replaceChildren();
  try{
   classroomMountCleanup=window.mountProfiProfitMaterials(host,userId,supabaseClient);classroomMountedUser=userId;
   return;
  }catch(error){
   console.error('Classroom mount failed',error);resetIntegratedMaterials();classroomAssetFailed=true;
  }
 }
 if(host&&!classroomAssetFailed){if(typeof ppShowContentSkeleton==='function')ppShowContentSkeleton(host,'materials');else host.textContent=homeworkText('Loading materials…','Загружаем материалы…');return;}
 if(classroomFallbackRequest)return classroomFallbackRequest;
 if(!fallback)return;
 if(host)host.textContent=homeworkText('Classroom unavailable. Showing the reserve library.','Classroom недоступен. Открыта резервная библиотека.');
 fallback.classList.remove('hidden');
 classroomFallbackRequest=Promise.resolve().then(()=>loadNativeMaterials()).finally(()=>{
  classroomFallbackRequest=null;
  if(classroomMountCleanup||!classroomMaterialsActive())fallback.classList.add('hidden');
 });
 return classroomFallbackRequest;
}

// Homework uses the existing public cabinet credential and shared exercise renderer.
let publicHomeworkRows=[];
function homeworkText(en,ru){return window.getLanguage?.()==='en'?en:ru;}
async function refreshPublicHomework(studentId){
 ensureStudentPortalLayout();
 const actions=ensureStudentQuickActions();
 if(!actions)return;
 let button=actions.querySelector('.pp-student-homework');
 if(!button){button=document.createElement('button');button.type='button';button.className='pp-student-join pp-student-homework';actions.append(button);}
 button.hidden=false;
 if(publicQuickActionsLoading)setPublicQuickActionsLoading(true);
 button.textContent=(window.ppSharedMessage?.('students.homework')??homeworkText('Homework','Домашняя работа'));
 button.onclick=()=>openPublicHomeworkList(studentId);
 try{
  const {data,error}=await ppStudentRpc('get_public_student_homework',{p_student_id:studentId});
  if(error)throw error;
  publicHomeworkRows=Array.isArray(data)?data:[];
  const count=publicHomeworkRows.filter(r=>['assigned','in_progress','returned'].includes(r.status)).length;
  button.textContent=(window.ppSharedMessage?.('students.homework')??homeworkText('Homework','Домашняя работа'))+(count?' ('+count+')':'');
 }catch(e){console.warn('Homework list unavailable',e);}
}
function ppFilterHomeworkRows(rows,showCompleted=false){return rows.filter(r=>showCompleted||r.status!=='reviewed');}
async function openPublicHomeworkList(studentId){
 const dialog=document.createElement('dialog');dialog.className='app-card';dialog.style.cssText='width:min(640px,94vw);max-height:85vh;overflow:auto;background:var(--card-bg);color:var(--text-color)';
 const title=document.createElement('h2');title.textContent=(window.ppSharedMessage?.('students.homework')??homeworkText('Homework','Домашняя работа'));
 const close=document.createElement('button');close.type='button';close.className='pp-student-return';close.textContent=(window.ppSharedMessage?.('guide.closeLabel')??homeworkText('Close','Закрыть'));close.onclick=()=>dialog.close();
 const list=document.createElement('div');if(typeof ppShowContentSkeleton==='function')ppShowContentSkeleton(list,'list');else list.textContent=(window.ppSharedMessage?.('common.loading')??homeworkText('Loading…','Загрузка…'));
 const headingRow=document.createElement('div');headingRow.className='pp-student-dialog-heading';headingRow.style.cssText='display:flex;align-items:center;justify-content:space-between;gap:8px 12px;flex-wrap:wrap;margin-bottom:12px';title.style.margin='0';close.style.fontSize='14px';
 const filterLabel=document.createElement('label');filterLabel.className='pp-homework-completed-filter';const filter=document.createElement('input');filter.type='checkbox';filter.disabled=true;const filterText=document.createElement('span');filterText.textContent=window.ppSharedMessage?.('homework.showCompleted')??homeworkText('Show completed','Показать выполненные');filterLabel.append(filter,filterText);headingRow.append(title,filterLabel,close);dialog.append(headingRow,list);document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();
 try{
  const {data,error}=await ppStudentRpc('get_public_student_homework',{p_student_id:studentId});if(error)throw error;
  if(!dialog.isConnected)return;
  list.replaceChildren();
  const labels={assigned:(window.ppSharedMessage?.('homework.assigned')??homeworkText('Assigned','Назначено')),in_progress:(window.ppSharedMessage?.('homework.inProgress')??homeworkText('In progress','В процессе')),submitted:(window.ppSharedMessage?.('homework.submitted')??homeworkText('Submitted','Сдано')),reviewed:(window.ppSharedMessage?.('homework.reviewed')??homeworkText('Reviewed','Проверено')),returned:(window.ppSharedMessage?.('homework.returned')??homeworkText('Returned','На исправлении'))};
  const rows=Array.isArray(data)?data:[];
  function renderHomeworkRows(){list.replaceChildren();
  for(const row of ppFilterHomeworkRows(rows,filter.checked)){
   const card=document.createElement('div');card.className='student-theme-panel';card.style.cssText='padding:12px;margin:10px 0';
   const heading=document.createElement('h3');heading.textContent=row.title;
   const meta=document.createElement('p');meta.textContent=(labels[row.status]||row.status)+(row.due_date?' · '+(window.ppSharedMessage?.('homework.due')??homeworkText('Due: ','До: '))+row.due_date:'');
   const note=document.createElement('p');note.textContent=row.instructions||'';
   const open=document.createElement('button');open.type='button';open.className='pp-student-join';open.textContent=(window.ppSharedMessage?.('homework.open')??homeworkText('Open homework','Открыть задание'));
   open.onclick=async()=>{open.disabled=true;try{const {data:assignment,error}=await ppStudentRpc('get_public_student_homework_material',{p_student_id:studentId,p_assignment_id:row.id});if(error)throw error;if(!assignment?.plan)throw Error((window.ppSharedMessage?.('homework.unavailable')??homeworkText('Homework unavailable','Задание недоступно')));if(!dialog.isConnected)return;dialog.close();await showPublicHomeworkMaterial(assignment,studentId);}catch(e){ppNotify(e.message||e);}finally{open.disabled=false;}};
   card.append(heading);if(row.status!=='assigned')card.append(meta);if(row.instructions)card.append(note);card.append(open);list.append(card);
  }
  if(!list.children.length){
   if(rows.length&&rows.every(row=>row.status==='reviewed')){
    const celebration=document.createElement('div');celebration.className='pp-homework-celebration';celebration.setAttribute('role','status');
    celebration.innerHTML='<svg viewBox="0 0 160 110" aria-hidden="true" focusable="false"><circle cx="80" cy="55" r="36" fill="#7953A6" opacity=".12"/><circle cx="80" cy="55" r="29" fill="#299764" opacity=".15"/><circle cx="80" cy="55" r="23" fill="#299764"/><path d="M68 55 L77 64 L93 46" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><g fill="#D99B26"><rect x="29" y="32" width="5" height="10" rx="2" transform="rotate(-30 29 32)"/><rect x="118" y="22" width="5" height="10" rx="2" transform="rotate(32 118 22)"/><rect x="107" y="94" width="5" height="10" rx="2" transform="rotate(-35 107 94)"/></g><g fill="#9674CA"><rect x="130" y="68" width="5" height="10" rx="2" transform="rotate(35 130 68)"/><rect x="41" y="84" width="5" height="10" rx="2" transform="rotate(20 41 84)"/><rect x="65" y="11" width="5" height="10" rx="2" transform="rotate(-20 65 11)"/></g><path d="M25 57h10 M30 52v10 M120 43h10 M125 38v10" stroke="#D99B26" stroke-width="2.5" stroke-linecap="round"/><circle cx="48" cy="20" r="3" fill="#299764"/><circle cx="113" cy="82" r="3" fill="#299764"/></svg>';
    const message=document.createElement('strong');message.textContent=window.ppSharedMessage?.('homework.noActive')??homeworkText('All homework completed!','Все задания выполнены!');celebration.append(message);list.append(celebration);
   }else list.textContent=window.ppSharedMessage?.('homework.empty')??homeworkText('No homework assigned','Нет домашних заданий');
  }
  }
  filter.disabled=false;filter.onchange=renderHomeworkRows;renderHomeworkRows();
  void refreshPublicHomework(studentId);
 }catch(e){list.textContent=(window.ppSharedMessage?.('homework.loadFailed')??homeworkText('Unable to load homework: ','Не удалось загрузить задания: '))+(e.message||e);}
}
async function restorePublicHomework(studentId){
 if(document.getElementById('student-live-material'))return;
 let id;try{id=sessionStorage.getItem('pp-open-homework:'+studentId);}catch{return;}
 if(!id)return;
 try{const {data,error}=await ppStudentRpc('get_public_student_homework_material',{p_student_id:studentId,p_assignment_id:id});if(error)throw error;if(data?.plan&&!document.getElementById('student-live-material'))await showPublicHomeworkMaterial(data,studentId);else if(!data?.plan)sessionStorage.removeItem('pp-open-homework:'+studentId);}catch(e){console.warn('Homework restore failed',e);}
}
// Homework autosave: one latest document, one in-flight write, tab-scoped recovery.
const ppHomeworkSaveDelay=5000;
function ppHomeworkEqual(a,b){
 const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
 return JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
}
function ppHomeworkDraft(storage,key){
 const valid=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
 return {
  read(){try{const d=JSON.parse(storage.getItem(key)||'null');return valid(d?.base)&&valid(d?.answers)?d:null;}catch{return null;}},
  write(base,answers,force=false){try{if(!force&&ppHomeworkEqual(base,answers))storage.removeItem(key);else storage.setItem(key,JSON.stringify({base,answers}));return true;}catch{return false;}}
 };
}
function ppCreateHomeworkSaver({base,initial=base,write,checkpoint,report,delay=ppHomeworkSaveDelay}){
 let confirmed=structuredClone(base),latest=structuredClone(initial),flight=null,timer=null,closed=false,uncertain=false;
 const dirty=()=>!!flight||uncertain||!ppHomeworkEqual(confirmed,latest);
 function store(){checkpoint(confirmed,latest,!!flight||uncertain);}
 function cancel(){clearTimeout(timer);timer=null;}
 function schedule(){cancel();if(!closed&&dirty())timer=setTimeout(()=>{timer=null;void flush().catch(()=>{});},delay);}
 function update(next,immediate=false){
  if(closed)return;
  if(!ppHomeworkEqual(latest,next)){
   latest=structuredClone(next);store();report('pending');if(!immediate)schedule();
  }
  // Check also retries an unchanged answer document after a failed save.
  if(immediate)return flush();
 }
 async function flush(final=false){
  cancel();
  // Wait for the current write instead of enqueuing stale snapshots.
  while(flight)await flight;
  if(closed)return;
  if(!final&&!uncertain&&ppHomeworkEqual(confirmed,latest)){store();report('saved');return;}
  const snapshot=structuredClone(latest);
  const task=Promise.resolve().then(()=>write(snapshot,final)).then(()=>{confirmed=snapshot;uncertain=false;});
  flight=task;store();report('saving');
  try{await task;}catch(e){uncertain=true;cancel();report('error',e);throw e;}
  finally{if(flight===task)flight=null;store();}
  if(final){closed=true;cancel();report('submitted');return;}
  report(dirty()?'pending':'saved');
  if(dirty()&&!timer)schedule();
 }
 function close(){closed=true;cancel();}
 store();if(dirty()){report('pending');schedule();}
 return {update,flush,dirty,close};
}
async function showPublicHomeworkMaterial(assignment,studentId){
 if(document.getElementById('student-live-material'))return;
 const serverAnswers=assignment.answers||{},readOnlyAssignment=['submitted','reviewed'].includes(assignment.status);
 const draftKey='pp-homework-draft:'+studentId+':'+assignment.id;
 // Use sessionStorage, not shared localStorage: another open tab must not replay
 // this editor's unconfirmed full-answer snapshot.
 let draft;try{draft=ppHomeworkDraft(sessionStorage,draftKey);}catch{draft=ppHomeworkDraft(null,draftKey);}
 let recovered=serverAnswers;
 const pending=draft.read();
 if(pending&&!ppHomeworkEqual(pending.answers,serverAnswers)){
  if(readOnlyAssignment){await ppNotify(homeworkText('A local homework draft differs from the submitted work. It is retained in this tab, but the submitted work cannot be edited.','Локальный черновик отличается от сданной работы. Он сохранён в этой вкладке, но сданную работу изменить нельзя.'));}
  else if(ppHomeworkEqual(pending.base,serverAnswers))recovered=pending.answers;
  else{
   const choice=await ppAskDialog(homeworkText('Unsaved homework draft','Несохранённый черновик'),homeworkText('The saved homework has changed. Which version should you use?','Сохранённая работа изменилась. Какую версию использовать?'),[
    {value:'cancel',label:homeworkText('Cancel','Отмена')},
    {value:'server',label:homeworkText('Use saved answers','Открыть сохранённые ответы')},
    {value:'draft',label:homeworkText('Use my draft','Использовать мой черновик'),primary:true}
   ]);
   if(choice!=='server'&&choice!=='draft')return;
   if(choice==='draft')recovered=pending.answers;else draft.write(serverAnswers,serverAnswers);
  }
 }else if(pending)draft.write(serverAnswers,serverAnswers);
 if(document.getElementById('student-live-material'))return;
 const resumeKey='pp-open-homework:'+studentId;
 try{sessionStorage.setItem(resumeKey,assignment.id);}catch{}
 const clearResume=()=>{try{sessionStorage.removeItem(resumeKey);}catch{}};
 const overlay=document.createElement('div');overlay.id='student-live-material';overlay.dataset.compactStudentLive='true';overlay.dataset.mode='homework';overlay.style.cssText='position:fixed;inset:0;z-index:99999;background:var(--card-bg);overflow:auto';
 const source=document.querySelector('#student-public-view .app-header[data-shared-header="1"]');
 const header=source?source.cloneNode(true):createAppHeader('student');
 const back=document.createElement('button');back.type='button';back.className='pp-student-return';back.textContent=(window.ppSharedMessage?.('portal.back')??homeworkText('Back to dashboard','В кабинет'));back.classList.add('pp-homework-close');back.setAttribute('aria-label',(window.ppSharedMessage?.('portal.back')??homeworkText('Back to dashboard','В кабинет')));back.title=back.getAttribute('aria-label');
 let cleanup,busy=false;
 let answers=recovered,readOnly=readOnlyAssignment;
 const status=document.createElement('span');
 const submit=document.createElement('button');submit.type='button';submit.className='pp-student-join';submit.textContent=(window.ppSharedMessage?.('homework.submit')??homeworkText('Submit homework','Сдать домашнюю работу'));submit.hidden=readOnly;
 const saver=readOnly?null:ppCreateHomeworkSaver({base:serverAnswers,initial:answers,
  checkpoint:(base,next,inFlight)=>draft.write(base,next,inFlight),
  write:async(snapshot,final)=>{const {error}=await ppStudentRpc('save_public_student_homework',{p_student_id:studentId,p_assignment_id:assignment.id,p_answers:snapshot,p_submit:final});if(error)throw error;},
  report:(state,error)=>{
   status.textContent=state==='error'?(window.ppSharedMessage?.('homework.notSaved')??homeworkText('Not saved: ','Не сохранено: '))+(error.message||error):
    state==='pending'?(window.ppSharedMessage?.('common.unsavedChanges')??homeworkText('Unsaved changes','Несохранённые изменения')):
    state==='saving'?(window.ppSharedMessage?.('payments.saving')??homeworkText('Saving…','Сохранение…')):
    state==='submitted'?(window.ppSharedMessage?.('homework.submitted')??homeworkText('Submitted','Сдано')):(window.ppSharedMessage?.('common.saved')??homeworkText('Saved','Сохранено'));
  }
 });
 const warn=event=>{if(saver?.dirty()){event.preventDefault();event.returnValue='';}};
 if(saver)window.addEventListener('beforeunload',warn);
 function disposeSaver(){saver?.close();window.removeEventListener('beforeunload',warn);}
 function onChange(next,immediate=false){if(readOnly||busy)return;answers=next;const saving=saver?.update(next,immediate);if(saving)void saving.catch(()=>{});}
 back.onclick=async()=>{if(busy)return;busy=true;host.inert=true;try{await saver?.flush();disposeSaver();clearResume();cleanup?.();overlay.remove();switchPublicStudentTab('dashboard');void refreshPublicHomework(studentId);}catch(e){ppNotify(e.message||e);}finally{busy=false;host.inert=readOnly;}};
 submit.onclick=async()=>{if(busy||readOnly||!await ppConfirmAction((window.ppSharedMessage?.('homework.submitConfirm')??homeworkText('Submit this homework? You cannot edit it after submission.','Сдать работу? После сдачи редактирование будет недоступно.'))))return;if(busy||readOnly)return;busy=true;host.inert=true;submit.disabled=true;try{await saver.flush(true);clearResume();readOnly=true;disposeSaver();void refreshPublicHomework(studentId);const done=document.createElement('dialog');done.className='app-card';done.style.width='min(420px,92vw)';const heading=document.createElement('h2');heading.textContent=(window.ppSharedMessage?.('homework.submittedCheck')??homeworkText('✓ Homework submitted','✓ Домашняя работа сдана'));const message=document.createElement('p');message.textContent=(window.ppSharedMessage?.('homework.submitSuccess')??homeworkText('Your homework has been submitted successfully.','Домашняя работа успешно отправлена преподавателю.'));const finish=document.createElement('button');finish.type='button';finish.className='pp-student-join';finish.style.cssText='display:block;width:100%;margin-top:20px';finish.textContent=(window.ppSharedMessage?.('guide.closeLabel')??homeworkText('Close','Закрыть'));finish.onclick=()=>done.close();done.append(heading,message,finish);document.body.append(done);done.addEventListener('close',()=>{done.remove();cleanup?.();overlay.remove();},{once:true});submit.hidden=true;done.showModal();}catch(e){ppNotify(e.message||e);}finally{busy=false;host.inert=readOnly;submit.disabled=false;}};
 if(header){prepareAppHeader(header,'student');header.removeAttribute('id');header.classList.add('pp-student-live-header','student-brand-header');header.dataset.sharedHeader='1';header.querySelectorAll(':scope > button:not(.app-header-brand)').forEach(n=>n.remove());header.querySelectorAll('[id]').forEach(n=>n.removeAttribute('id'));header.querySelectorAll('[onclick]').forEach(n=>n.removeAttribute('onclick'));ppBindStudentDashboardLogo(header,()=>back.click());overlay.append(header);}
 const main=document.createElement('main');main.className='pp-student-live-main';
 const host=document.createElement('div');host.className='pp-homework-content';const headingText=document.createElement('strong');headingText.textContent=(window.ppSharedMessage?.('students.homework')??homeworkText('Homework','Домашняя работа'));const headingGroup=document.createElement('div');headingGroup.className='pp-homework-heading-group';headingGroup.append(headingText);if(readOnly){const badge=document.createElement('span');badge.className='pp-homework-state';badge.textContent=assignment.status==='reviewed'?(window.ppSharedMessage?.('homework.reviewed')??homeworkText('Reviewed','Проверено')):(window.ppSharedMessage?.('homework.submitted')??homeworkText('Submitted','Сдано'));const eye=document.createElement('span');eye.className='pp-homework-view-icon';eye.title=(window.ppSharedMessage?.('homework.readOnly')??homeworkText('Read only','Только просмотр'));eye.setAttribute('role','img');eye.setAttribute('aria-label',eye.title);eye.tabIndex=0;eye.innerHTML='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>';headingGroup.append(badge,eye);}const notebookActions=header?.querySelector('.pp-student-header-actions')||document.createElement('div');notebookActions.classList.add('app-header-actions','pp-student-header-actions','pp-homework-heading-actions');notebookActions.replaceChildren();status.className='pp-homework-save-status';status.setAttribute('role','status');submit.classList.add('pp-homework-submit');if(!readOnly)headingGroup.append(status);notebookActions.append(back);if(ppCanOpenNotebook()){const vocabulary=ppVocabularyButton();vocabulary.classList.add('mb-preview-vocabulary-button');notebookActions.append(vocabulary);const notebook=ppNotebookButton();notebook.classList.add('mb-preview-notebook-button');notebookActions.append(notebook);}if(!readOnly)notebookActions.append(submit);if(header){header.append(headingGroup,notebookActions);}else{main.append(headingGroup,notebookActions);}if(String(assignment.teacher_feedback||'').trim()){const feedback=document.createElement('aside');feedback.className='pp-homework-feedback';const label=document.createElement('strong');label.textContent=(window.ppSharedMessage?.('homework.feedback')??homeworkText('Teacher feedback','Комментарий преподавателя'));const message=document.createElement('div');message.textContent=assignment.teacher_feedback;const toggle=document.createElement('button');toggle.type='button';toggle.className='pp-homework-feedback-toggle';toggle.setAttribute('aria-expanded','true');const updateToggle=()=>{toggle.textContent=message.hidden?'＋':'×';toggle.setAttribute('aria-expanded',String(!message.hidden));toggle.setAttribute('aria-label',message.hidden?(window.ppSharedMessage?.('homework.expandFeedback')??homeworkText('Expand feedback','Развернуть комментарий')):(window.ppSharedMessage?.('homework.collapseFeedback')??homeworkText('Collapse feedback','Свернуть комментарий')));toggle.title=toggle.getAttribute('aria-label');};toggle.onclick=()=>{message.hidden=!message.hidden;updateToggle();};updateToggle();feedback.append(label,toggle,message);main.append(feedback);}main.append(host);overlay.append(main);document.body.append(overlay);
 // The snapshot contains only the assigned section. Normalize its stage flag
 // for the existing student renderer, which excludes homework during live lessons.
 const plan={...assignment.plan,stages:assignment.plan.stages.map(s=>({...s,homework:false}))};
 let attempts=0;
 function mount(){if(!host.isConnected)return;if(typeof window.mountProfiProfitHomework==='function'){cleanup=window.mountProfiProfitHomework(host,plan,supabaseClient,{id:assignment.id,answers,readOnly,onChange});const syncTitle=()=>{const preview=host.querySelector('.mb-student-preview');if(preview?.style.getPropertyValue('min-height')!=='0px')preview?.style.setProperty('min-height','0px','important');};const titleObserver=new MutationObserver(syncTitle);titleObserver.observe(host,{childList:true,subtree:true,attributes:true,attributeFilter:['style']});syncTitle();const originalCleanup=cleanup;cleanup=()=>{titleObserver.disconnect();originalCleanup?.();};return;}if(++attempts<30){if(typeof ppShowContentSkeleton==='function')ppShowContentSkeleton(host,'lesson');else host.textContent=(window.ppSharedMessage?.('common.loading')??homeworkText('Loading…','Загрузка…'));setTimeout(mount,300);}else host.textContent=(window.ppSharedMessage?.('homework.classroomUnavailable')??homeworkText('Classroom unavailable. Refresh the page.','Редактор недоступен. Обновите страницу.'));}
 mount();
}

/* Teacher wallpaper picker. */
function ppValidTeacherWallpaper(key){return ['default','automatic','lavender','dark',...ppSharedWallpaperKeys].includes(key)?key:'automatic';}
function ppLegacyTeacherWallpaperChoice(){try{return ppValidTeacherWallpaper(localStorage.getItem('pp-teacher-wallpaper'));}catch{return 'automatic';}}
function ppTeacherWallpaperChoice(){return ppTeacherAppearance?ppValidTeacherWallpaper(ppTeacherAppearance.value.wallpaper):ppLegacyTeacherWallpaperChoice();}
function ppTeacherWallpaperForTheme(key,theme){
 return key==='default'||key==='automatic'?key:theme==='dark'?'dark':'wallpaper-misty-lavender';
}
function ppResolveTeacherWallpaper(key,theme=document.documentElement.dataset.theme){
 return key==='automatic'?(theme==='dark'?'dark':'wallpaper-misty-lavender'):key;
}
function ppTeacherWallpaperImage(key){
 key=ppResolveTeacherWallpaper(key);
 if(key==='lavender')return ppStudentBackgroundImage('wallpaper-lavender-ribbons');
 if(key==='dark')return 'url("'+ppWallpaperUrl('Luminous Indigo Wave Ribbons.png')+'")';
 return ppStudentBackgroundImage(key);
}
function ppApplyTeacherWallpaper(){
 const key=ppTeacherWallpaperChoice(),root=document.documentElement;
 root.toggleAttribute('data-pp-teacher-wallpaper',key!=='default');
 const resolved=ppResolveTeacherWallpaper(key);
 root.dataset.ppTeacherWallpaperStyle=resolved==='wallpaper-blue-dark'?'dark':resolved;
 root.style.setProperty('--pp-teacher-wallpaper',ppTeacherWallpaperImage(key));
}
function ppOpenTeacherWallpaper(){
 const en=window.getLanguage?.()==='en';
 const selected=ppTeacherWallpaperChoice();
 ppOpenWallpaperGallery({
  title:en?'Personalize your workspace':'Оформление рабочего пространства',
  keys:['automatic','default',...ppSharedWallpaperKeys,'dark'],
  selected:selected==='lavender'?'wallpaper-lavender-ribbons':selected,image:ppTeacherWallpaperImage,
  apply(key){
   if(ppTeacherAppearance){ppSaveTeacherAppearance({wallpaper:key});ppApplyTeacherWallpaper();return true;}
   try{localStorage.setItem('pp-teacher-wallpaper',key);}
   catch{ppNotify(en?'Unable to save background':'Не удалось сохранить фон');return false;}
   ppApplyTeacherWallpaper();return true;
  }
 });
}
function ppInstallTeacherWallpaperMenu(menu){
 let entry=menu.querySelector('[data-teacher-wallpaper]');
 if(!entry){entry=document.createElement('button');entry.type='button';entry.className='profile-menu-item';entry.dataset.teacherWallpaper='1';entry.onclick=()=>{menu.classList.add('hidden');document.getElementById('profile-menu-button')?.setAttribute('aria-expanded','false');ppOpenTeacherWallpaper();};menu.insertBefore(entry,menu.querySelector('.profile-menu-divider'));}
 entry.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8" cy="8" r="1.5"/><path d="m3 17 6-6 4 4 3-3 5 5"/></svg><span>'+(window.getLanguage?.()==='en'?'Wallpaper':'Обои')+'</span>';
}
document.addEventListener('DOMContentLoaded',ppApplyTeacherWallpaper);
