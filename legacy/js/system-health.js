/* Render only the aggregate response from the existing admin boundary. */
const ppHealthDay = 86400000;
const ppHealthCacheMs = 60000;
const ppHealthGroups = [
  [['Resources','Ресурсы'], [
    ['database_bytes','Database size','Размер БД','bytes','postgres'],
    ['storage_bytes','Storage size','Размер Storage','bytes','storage'],
  ]],
  [['Usage & Quotas','Использование и квоты'], [
    ['database_billing','Database quota','Квота базы данных','bytes','usage'],
    ['storage_billing','Storage quota','Квота Storage','bytes','usage'],
    ['egress_uncached','Uncached egress','Некэшированный трафик','bytes','usage'],
    ['egress_cached','Cached egress','Кэшированный трафик','bytes','usage'],
    ['logs_ingest','Log ingestion','Объём журналов','bytes','usage'],
    ['edge_invocations','Edge invocations','Вызовы Edge Functions','count','usage'],
    ['realtime_messages','Realtime messages','Сообщения Realtime','count','usage'],
    ['log_query','Log query','Чтение журналов','bytes','usage'],
    ['realtime_peak_connections','Realtime peak connections','Пиковые подключения Realtime','count','usage'],
    ['monthly_active_users','Monthly active users','Активные пользователи за месяц','count','usage'],
  ]],
  [['Requests & Errors','Запросы и ошибки'], [
    ['rest_requests','REST requests','Запросы REST','count','analytics'],
    ['realtime_requests','Realtime requests','Запросы Realtime','count','analytics'],
    ['errors_5xx','Server errors (5xx)','Серверные ошибки (5xx)','count','logs'],
  ]],
  [['Backups','Резервные копии'], [
    ['backup_database','Last verified database backup','Последняя проверенная копия БД','date','monitor'],
    ['backup_weekly','Last verified full backup','Последняя проверенная полная копия','date','monitor'],
    ['backup_restore','Last verified restore','Последнее проверенное восстановление','date','recovery'],
  ]],
];

const ppHealthFair = ['fair_use','Fair Use deadline','Срок Fair Use','date','notice'];

function ppHealthNumber(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

function ppHealthQuota(value, limit) {
  const measured = ppHealthNumber(value);
  const quota = ppHealthNumber(limit);
  if (measured === null || !quota) return null;
  const percent = measured / quota * 100;
  return {percent, status: percent >= 100 ? 'exceeded' : percent >= 80 ? 'critical' : percent >= 60 ? 'warning' : 'normal'};
}

function ppHealthPercent(percent) {
  if(percent>0&&percent<0.1)return ppAdminTr('<0.1%','<0,1%');
  return ppAdminFmt(Math.round(percent*10)/10)+'%';
}

function ppHealthStatus(row, kind, now) {
  const sample = Date.parse(row?.measured_at);
  const event = Date.parse(row?.event_at);
  const hasValue = kind === 'date' ? Number.isFinite(event) : ppHealthNumber(row?.value) !== null;
  if (!hasValue || !Number.isFinite(sample)) return 'unavailable';
  return now - sample > 2 * ppHealthDay || Date.parse(row?.reset_at) <= now ? 'stale' : 'current';
}

const ppHealthLabels = {
  unavailable: ['Unavailable','Нет данных'], stale: ['Stale','Устарело'], normal: ['Within quota','В пределах лимита'],
  warning: ['Warning','Внимание'], critical: ['Critical','Критично'], exceeded: ['Exceeded','Лимит превышен'], overdue: ['Overdue','Просрочено'],
};
const ppHealthSources = {
  postgres:['PostgreSQL · project','PostgreSQL · проект'], storage:['Storage metadata · project','Метаданные Storage · проект'],
  usage:['Supabase Usage · organization','Supabase Usage · организация'], notice:['Supabase notice','Уведомление Supabase'],
  analytics:['Management API · project','Management API · проект'], logs:['Supabase Logs · project','Supabase Logs · проект'],
  monitor:['Hetzner verified receipts','Проверенные квитанции Hetzner'], recovery:['Recovery report','Отчёт о восстановлении'],
};

function ppHealthModel(data, [id,en,ru,kind,source], now = Date.now()) {
  const live = source === 'postgres' || source === 'storage';
  const row = live ? {value:data?.[id], measured_at:data?.measured_at} : data?.observations?.[id];
  const state = ppHealthStatus(row,kind,now);
  const quota = source === 'usage' ? ppHealthQuota(row?.value,row?.quota) : null;
  const freshnessLimit = {backup_database:30 * 3600000, backup_weekly:8 * ppHealthDay}[id];
  const overdue = freshnessLimit && now - Date.parse(row?.event_at) > freshnessLimit;
  const knownStatus = overdue ? 'overdue' : quota?.status;
  const previousPeriod = source==='usage' && Date.parse(row?.reset_at)<=now;
  const knownProblem = state!=='unavailable' && ['warning','critical','exceeded','overdue'].includes(knownStatus);
  const badgeStatus = state==='current' ? knownStatus : state==='stale'&&knownProblem ? knownStatus : state;
  return {id,label:ppAdminTr(en,ru),kind,source,row,state,quota,badgeStatus,previousPeriod};
}

function ppHealthBytes(value,source) {
  if (ppHealthNumber(value) === null) return '—';
  if (source === 'usage') return ppAdminFmt(value / 1e9) + ' GB';
  const p = value > 0 ? Math.min(4,Math.max(0,Math.floor(Math.log(value)/Math.log(1024)))) : 0;
  return (value / 1024**p).toLocaleString(ppAdminEn()?'en-GB':'ru-RU',{maximumFractionDigits:p?1:0}) + ' ' + ['B','KiB','MiB','GiB','TiB'][p];
}

function ppHealthDateShort(value) {
  return new Date(value).toLocaleDateString(ppAdminEn()?'en-GB':'ru-RU',{day:'numeric',month:'short',year:'numeric'});
}

function ppHealthAlertText(m) {
  const label=ppAdminTr(...ppHealthLabels[m.badgeStatus]);
  if(m.state!=='stale'||m.badgeStatus==='stale')return label;
  return label+' · '+(m.previousPeriod?ppAdminTr('previous period','прошлый период'):ppAdminTr('last known','по последнему замеру'));
}

function ppHealthBadge(status,label=ppAdminTr(...ppHealthLabels[status])) {
  const badge = ppAdminEl('span','pp-health-status',label);
  badge.dataset.status = status;
  return badge;
}


/* Bounded server history; manual archive fallback for pre-migration deployments. */
const ppHealthHistoryIds = ['database_bytes','storage_bytes','database_billing','storage_billing','egress_uncached','egress_cached','logs_ingest','edge_invocations','realtime_messages','log_query','realtime_peak_connections','monthly_active_users'];
const ppHealthCounters = new Set(['egress_uncached','egress_cached','logs_ingest','edge_invocations','realtime_messages','log_query']);
// Period maxima and unique users are not additive consumption. Do not forecast them.
const ppHealthPeriodMetrics = new Set([...ppHealthCounters,'realtime_peak_connections','monthly_active_users']);
const ppHealthHistoryLimit = 512 * 1024;
function ppHealthProject() {
  try { return new URL(typeof SUPABASE_URL !== 'undefined' ? SUPABASE_URL : supabaseClient.supabaseUrl).origin; }
  catch { return null; }
}
function ppHealthTimestamp(v) {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/.test(v) && Number.isFinite(Date.parse(v)) ? new Date(v).toISOString() : null;
}
function ppHealthPoint(id,row,now=Date.now()) {
  const measured_at=ppHealthTimestamp(row?.measured_at), value=ppHealthNumber(row?.value);
  if (!measured_at || value===null || Date.parse(measured_at)>now || Date.parse(measured_at)<now-90*ppHealthDay) return null;
  const quota=ppHealthNumber(row.quota)>0 ? row.quota : null;
  const reset_at=ppHealthTimestamp(row.reset_at);
  // A verified reset timestamp is the billing-period identifier; never guess one.
  return {measured_at,value,quota,reset_at};
}
function ppHealthHistoryNormalize(raw,project,now=Date.now()) {
  if (!project || raw?.version!==1 || raw.project!==project || !raw.series || Array.isArray(raw.series) || typeof raw.series!=='object') throw Error('Invalid history scope');
  const series={};
  for (const [id,rows] of Object.entries(raw.series)) {
    if (!ppHealthHistoryIds.includes(id) || !Array.isArray(rows) || rows.length>90) throw Error('Invalid history series');
    const days=new Map();
    for (const r of rows) {
      // Expired valid samples may be discarded, not mistaken for invalid input.
      const stamp=ppHealthTimestamp(r?.measured_at);
      if (!stamp || ppHealthNumber(r?.value)===null || Date.parse(stamp)>now ||
        (r.quota!=null && !(ppHealthNumber(r.quota)>0)) || (r.reset_at!=null && !ppHealthTimestamp(r.reset_at))) throw Error('Invalid history sample');
      const p=ppHealthPoint(id,r,now);
      if (!p) continue;
      const day=p.measured_at.slice(0,10), old=days.get(day);
      if (!old || old.measured_at<p.measured_at) days.set(day,p);
    }
    series[id]=[...days.values()].sort((a,b)=>a.measured_at.localeCompare(b.measured_at)).slice(-90);
  }
  return {version:1,project,series};
}
function ppHealthHistorySave(data,history,project,now=Date.now()) {
  const series={};
  for (const id of ppHealthHistoryIds) {
    const source=ppHealthGroups.flatMap(g=>g[1]).find(m=>m[0]===id);
    const m=ppHealthModel(data,source,now);
    const rows=[...(history?.series?.[id]||[])];
    const point=m.state==='current' ? ppHealthPoint(id,m.row,now) : null;
    if (point) {
      const day=point.measured_at.slice(0,10), index=rows.findIndex(x=>x.measured_at.slice(0,10)===day);
      if (index<0) rows.push(point);
      else if (rows[index].measured_at<=point.measured_at) rows[index]=point;
    }
    series[id]=rows.sort((a,b)=>a.measured_at.localeCompare(b.measured_at)).slice(-90);
  }
  return ppHealthHistoryNormalize({version:1,project,series},project,now);
}
function ppHealthSamePeriod(a,b) {
  return !!a.reset_at && a.reset_at===b.reset_at &&
    Date.parse(a.measured_at)<Date.parse(a.reset_at) && Date.parse(b.measured_at)<Date.parse(b.reset_at);
}
function ppHealthTrend(m,history,now=Date.now(),days=1) {
  days=[1,7,30].includes(days)?days:1;
  const current=m.state==='current' ? ppHealthPoint(m.id,m.row,now) : null;
  if (!current) return {status:'unavailable',points:(history?.series?.[m.id]||[]).filter(p=>Date.parse(p.measured_at)>=now-30*ppHealthDay && Date.parse(p.measured_at)<=now)};
  const t=Date.parse(current.measured_at);
  const old=(history?.series?.[m.id]||[]).filter(p=>Date.parse(p.measured_at)<t && (!history?.server || p.measured_at.slice(0,10)!==current.measured_at.slice(0,10)));
  const points=[...old.filter(p=>Date.parse(p.measured_at)>=t-30*ppHealthDay),current];
  // Prefer a near-daily baseline. If a day was missed, use the nearest
  // earlier real sample within 30 days and always show the actual interval.
  // Weekly/monthly selections retain their own comparison windows.
  const [min,max]=days===1?[6*3600000,48*3600000]:days===7?[6*ppHealthDay,8*ppHealthDay]:[27*ppHealthDay,33*ppHealthDay];
  const candidates=old.filter(p=>t-Date.parse(p.measured_at)>=min && t-Date.parse(p.measured_at)<=max);
  const base=candidates.sort((a,b)=>Math.abs(t-Date.parse(a.measured_at)-days*ppHealthDay)-Math.abs(t-Date.parse(b.measured_at)-days*ppHealthDay))[0]
    || (days===1?points.slice(0,-1).reverse().find(p=>t-Date.parse(p.measured_at)>48*3600000):null);
  const counter=ppHealthPeriodMetrics.has(m.id);
  if (!base) return {status:'unavailable',points};
  if (counter && !ppHealthSamePeriod(current,base)) return {status:current.reset_at && base.reset_at && current.reset_at!==base.reset_at?'reset':'unavailable',points};
  const delta=current.value-base.value,hours=(t-Date.parse(base.measured_at))/3600000;
  const interval=old.filter(p=>Date.parse(p.measured_at)>=Date.parse(base.measured_at)).sort((a,b)=>a.measured_at.localeCompare(b.measured_at)).concat(current);
  if (counter && (delta<0||interval.some((p,i)=>i>0&&(!ppHealthSamePeriod(p,base)||p.value<interval[i-1].value)))) return {status:'unavailable',points};
  const result={status:'current',points,delta,hours,percent:!counter&&base.value>0?delta/base.value*100:null,base,current};
  // Conservative estimates: >=3 samples spanning >=48h, same period and quota,
  // no counter decrease, only project exhaustion before known reset.
  if (ppHealthCounters.has(m.id) && current.quota && current.value<current.quota && current.reset_at) {
    const recent=points.filter(p=>t-Date.parse(p.measured_at)<=7*ppHealthDay && ppHealthSamePeriod(p,current));
    const first=recent[0], span=t-Date.parse(first?.measured_at);
    if (recent.length>=3 && span>=2*ppHealthDay && recent.every((p,i)=>p.quota===current.quota && (!i||p.value>=recent[i-1].value))) {
      const rate=(current.value-first.value)/span;
      const forecast=t+(current.quota-current.value)/rate;
      if(rate>0 && forecast>now && forecast<Date.parse(current.reset_at)) result.forecast=new Date(forecast).toISOString();
    }
  }
  // Anomaly is a separate, explicitly heuristic warning, not a red quota status.
  if (delta>0 && hours>=18 && hours<=30 && (!counter || ppHealthCounters.has(m.id))) {
    const prior=old.filter(p=>Date.parse(p.measured_at)<=Date.parse(base.measured_at) && t-Date.parse(p.measured_at)<=14*ppHealthDay);
    const rates=[];
    for(let i=1;i<prior.length;i++){
      const a=prior[i-1],b=prior[i],h=(Date.parse(b.measured_at)-Date.parse(a.measured_at))/3600000;
      if(h>=18&&h<=30&&b.value>=a.value&&(!counter||(ppHealthSamePeriod(a,b)&&ppHealthSamePeriod(b,current)))) rates.push((b.value-a.value)/h);
    }
    rates.sort((a,b)=>a-b);
    const median=rates[Math.floor(rates.length/2)];
    result.anomaly=rates.length>=3&&median>0&&delta/hours>=3*median;
  }
  return result;
}
function ppHealthSigned(value,format) {
  return (value>0?'+':value<0?'−':'')+format(Math.abs(value));
}
function ppHealthDeltaFormat(m,value,format) {
  if(m.kind==='bytes'&&m.source==='usage'){
    const unit=value>=1e9?[1e9,'GB']:value>=1e6?[1e6,'MB']:value>=1e3?[1e3,'kB']:[1,'B'];
    return ppAdminFmt(value/unit[0])+' '+unit[1];
  }
  return format(value);
}
// Plot only real measured values. Never join separate billing periods or
// bridge a decreasing cumulative counter; the numeric history remains available.
function ppHealthHistoryChart(m,points,format){
 const rows=points.filter(p=>Number.isFinite(Date.parse(p.measured_at))&&Number.isFinite(p.value)).slice().sort((a,b)=>Date.parse(a.measured_at)-Date.parse(b.measured_at));
 if(rows.length<2)return null;
 const segments=[];
 for(const point of rows){
  const segment=segments.at(-1),prev=segment?.at(-1);
  if(!prev||(ppHealthPeriodMetrics.has(m.id)&&(!ppHealthSamePeriod(prev,point)||point.value<prev.value)))segments.push([point]);else segment.push(point);
 }
 if(!segments.some(s=>s.length>=2))return null;
 const minTime=Date.parse(rows[0].measured_at),maxTime=Date.parse(rows.at(-1).measured_at);
 if(maxTime<=minTime)return null;
 const high=Math.max(1,...rows.map(p=>p.value));
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
 const el=(tag,attrs)=>{const n=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));return n;};
 svg.setAttribute('viewBox','0 0 280 92');svg.setAttribute('role','img');
 svg.setAttribute('aria-label',m.label+' · '+ppAdminTr('Recorded usage history','История фактических замеров')+' · '+rows.map(p=>ppAdminDate(p.measured_at)+': '+format(p.value)).join('; '));
 const x=p=>5+270*(Date.parse(p.measured_at)-minTime)/(maxTime-minTime),y=p=>86-80*p.value/high;
 for(const v of [6,46,86])svg.append(el('line',{x1:5,x2:275,y1:v,y2:v,stroke:'var(--health-border)','stroke-width':1}));
 for(const segment of segments){
  if(segment.length>=2)svg.append(el('polyline',{points:segment.map(p=>x(p)+','+y(p)).join(' '),fill:'none',stroke:'var(--health-accent)','stroke-width':2,'stroke-linecap':'round','stroke-linejoin':'round','data-history-series':'true'}));
  for(const p of segment){const dot=el('circle',{cx:x(p),cy:y(p),r:2.6,fill:'var(--health-accent)'});const title=el('title',{});title.textContent=ppAdminDate(p.measured_at)+' · '+format(p.value);dot.append(title);svg.append(dot);}
 }
 const wrap=ppAdminEl('div','pp-health-history-chart');
 const caption=ppAdminEl('div','pp-health-chart-caption');
 caption.append(ppAdminEl('span','',ppAdminTr('Recorded usage','Фактические замеры')),ppAdminEl('strong','',format(high)));
 const dates=ppAdminEl('div','pp-health-chart-caption');dates.append(ppAdminEl('span','',ppHealthDateShort(rows[0].measured_at)),ppAdminEl('span','',ppHealthDateShort(rows.at(-1).measured_at)));
 wrap.append(caption,svg,dates);return wrap;
}
function ppHealthTrendDetails(m,format,history,days=1) {
  const now=Date.now(),trend=ppHealthTrend(m,history,now,days);
  const daily=days===1?trend:ppHealthTrend(m,history,now,1);
  const detail=ppAdminEl('details','pp-health-trend');
  const summary=ppAdminEl('summary','pp-health-delta');
  summary.dataset.trend=trend.status;
  const duration=trend.status==='current'?(days===1?ppAdminFmt(Math.round(trend.hours*10)/10)+' '+ppAdminTr('h','ч'):ppAdminFmt(Math.round(trend.hours/24*10)/10)+' '+ppAdminTr('d','д')):days===1?'24 '+ppAdminTr('h','ч'):days+' '+ppAdminTr('d','д');
  summary.textContent=trend.status==='current'?ppHealthSigned(trend.delta,v=>ppHealthDeltaFormat(m,v,format))+' · '+duration:trend.status==='reset'?ppAdminTr('New billing period','Новый расчётный период'):'— · '+duration;
  summary.setAttribute('aria-label',m.label+' · '+ppAdminTr('Growth and history','Прирост и история')+' · '+summary.textContent);
  detail.append(summary);
  const body=ppAdminEl('div','pp-health-history-body');
  body.append(ppAdminEl('p','pp-admin-muted',history?.server?ppAdminTr('Daily history · automatically stored','История · сохраняется автоматически'):ppAdminTr('Operator-imported history · current value from System Health','Импортированная история · текущее значение System Health')));
  if(trend.status==='current'){
    body.append(ppAdminEl('p','',ppAdminTr('Comparison','Сравнение')+': '+ppAdminDate(trend.base.measured_at)+' → '+ppAdminDate(trend.current.measured_at)));
    if(trend.percent!==null&&Number.isFinite(trend.percent))body.append(ppAdminEl('p','',ppHealthSigned(trend.percent,v=>ppAdminFmt(Math.round(v*10)/10)+'%')));
  }
  if(daily.forecast)body.append(ppAdminEl('p','',ppAdminTr('Estimated limit date (recorded quota)','Прогноз достижения лимита (квота по снимку)')+': '+ppAdminDate(daily.forecast)));
  if(daily.anomaly)body.append(ppAdminEl('p','pp-health-growth-warning',ppAdminTr('Unusual growth: ≥3× recent median rate','Необычный рост: ≥3× медианной скорости')));
  const list=ppAdminEl('div','pp-health-history-list');
  const show=days=>{
    list.replaceChildren();
    const latest=m.state!=='current'?Date.now():Date.parse(trend.points.at(-1)?.measured_at);
    const points=trend.points.filter(p=>latest-Date.parse(p.measured_at)<=days*ppHealthDay);
    if(trend.base&&!points.some(p=>p.measured_at===trend.base.measured_at))points.unshift(trend.base);
    if(!points.length){list.append(ppAdminEl('p','pp-admin-muted',ppAdminTr('No comparable samples yet','Пока нет сопоставимых снимков')));return;}
    const chart=ppHealthHistoryChart(m,points,format);if(chart)list.append(chart);
    // Compare adjacent verified observations, label their actual elapsed time.
    // Never compare across billing resets or decreasing period counters.
    const all=trend.points;
    const entries=points.map(p=>{
      const i=all.findIndex(q=>q.measured_at===p.measured_at),previous=all[i-1];
      const hours=previous?(Date.parse(p.measured_at)-Date.parse(previous.measured_at))/3600000:0;
      const delta=previous&&hours>=6&&(!ppHealthPeriodMetrics.has(m.id)||(ppHealthSamePeriod(p,previous)&&p.value>=previous.value))?p.value-previous.value:null;
      return {p,delta,hours};
    });
    const max=Math.max(1,...entries.map(x=>Math.abs(x.delta??0)));
    for(const {p,delta,hours} of [...entries].reverse()){
      const line=ppAdminEl('div','pp-health-history-point'), labels=ppAdminEl('div','pp-health-line');
      labels.append(ppAdminEl('span','',ppAdminDate(p.measured_at)),ppAdminEl('strong','',format(p.value)));
      const bar=ppAdminEl('div','pp-health-progress'),fill=ppAdminEl('i');
      bar.setAttribute('aria-hidden','true');fill.style.width=(Math.abs(delta??0)/max*100)+'%';bar.append(fill);
      const change=ppAdminEl('div','pp-health-line pp-admin-muted');
      change.append(ppAdminEl('span','',ppAdminTr('Change','Прирост')),ppAdminEl('strong','',delta===null?'—':ppHealthSigned(delta,v=>ppHealthDeltaFormat(m,v,format))+' · '+ppAdminFmt(Math.round(hours*10)/10)+' '+ppAdminTr('h','ч')));
      line.append(labels,change);
      if(delta!==null)line.append(bar);
      if(ppHealthPeriodMetrics.has(m.id))line.append(ppAdminEl('small','pp-admin-muted',ppAdminTr('Period reset','Сброс периода')+': '+ppAdminDate(p.reset_at)));
      list.append(line);
    }
  };
  show(days);body.append(list);detail.append(body);
  return detail;
}
function ppHealthHistoryActions(snapshot) {
  const wrap=ppAdminEl('section','pp-health-history-actions'), project=ppHealthProject();
  const status=ppAdminEl('div','pp-health-history-status');
  status.setAttribute('role','status');
  const automatic=snapshot?.history?.server===true;
  const lastExport=snapshot?.historyExport;
  const exportedCurrent=lastExport && lastExport.measuredAt===snapshot?.data?.measured_at;
  status.dataset.historyState=exportedCurrent?'exported':automatic?'automatic':snapshot?.history?'loaded':'empty';
  if(exportedCurrent){
    status.textContent=ppAdminTr('Download requested · ','Скачивание запущено · ')+ppAdminDate(lastExport.at);
  }else if(automatic){
    status.textContent=ppAdminTr('History stored automatically','История сохраняется автоматически');
  }else if(snapshot?.history){
    status.textContent=ppAdminTr('History loaded. Save the updated snapshot.','История загружена. Сохраните обновлённый снимок.');
  }else{
    status.textContent=ppAdminTr('Save your first snapshot','Сохраните первый снимок');
  }
  const hint=automatic?ppAdminTr('Export a copy if needed. Quota history is saved when new observations arrive.','Экспорт при необходимости. История квот сохраняется при поступлении новых замеров.'):exportedCurrent
    ?ppAdminTr('Keep the JSON file. Next time, load it before saving again.','Сохраните файл JSON. В следующий раз загрузите его перед новым сохранением.')
    :ppAdminTr('Load your previous JSON (if any), refresh the metrics, then save.','Загрузите предыдущий JSON (если есть), обновите метрики и сохраните снимок.');
  const controls=ppAdminEl('div','pp-health-history-buttons');
  const input=ppAdminEl('input');input.type='file';input.accept='.json,application/json';input.hidden=true;
  const allowed=()=>ppAdminAuthorized()&&!document.getElementById('tab-system-health')?.classList.contains('hidden')&&ppAdminState.health===snapshot&&window.currentUser.id===snapshot?.owner&&!snapshot.loading&&!snapshot.error&&!!snapshot.data&&!!project;
  const load=ppAdminButton(ppAdminTr('Load history','Загрузить историю'),()=>{if(allowed())input.click();});
  const save=ppAdminButton(automatic?ppAdminTr('Export history','Экспорт истории'):exportedCurrent?ppAdminTr('Save again','Сохранить снова'):ppAdminTr("Save today's snapshot",'Сохранить снимок'),()=>{
    if(!allowed())return;
    try{
      const history=ppHealthHistorySave(snapshot.data,snapshot.history,project);
      const url=URL.createObjectURL(new Blob([JSON.stringify(history,null,2)],{type:'application/json'}));
      const a=ppAdminEl('a');a.href=url;a.download='profiprofit-health-history.json';document.body.append(a);
      try{a.click();}finally{a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
      if(!automatic)snapshot.history=history;snapshot.historyExport={at:new Date().toISOString(),measuredAt:snapshot.data.measured_at};ppHealthRenderPage();
      document.querySelector('.pp-health-history-save')?.focus();
    }catch{status.textContent=ppAdminTr('History could not be saved','Не удалось сохранить историю');status.dataset.historyState='error';}
  },'pp-health-history-save');
  const more=ppAdminEl('details','pp-health-history-more');
  const menu=ppAdminEl('summary','','⋯');
  menu.setAttribute('aria-label',ppAdminTr('More history actions','Дополнительные действия с историей'));
  const clear=ppAdminButton(ppAdminTr('Clear loaded history','Убрать историю'),()=>{
    if(allowed()){snapshot.history=null;snapshot.historyExport=null;ppHealthRenderPage();document.querySelector('.pp-health-history-save')?.focus();}
  });
  save.title=status.textContent+' — '+hint;
  load.title=ppAdminTr('Load your previous JSON before saving an updated snapshot.','Загрузите предыдущий JSON перед сохранением обновлённого снимка.');
  status.id='pp-health-history-status';
  save.setAttribute('aria-describedby',status.id);
  more.addEventListener('focusout',event=>{if(event.relatedTarget&&!more.contains(event.relatedTarget))more.open=false;});
  more.append(menu,clear);more.hidden=automatic||!allowed()||!snapshot?.history;
  load.hidden=automatic;
  load.disabled=save.disabled=!allowed();
  input.onchange=async()=>{
    const file=input.files[0];if(!file||!allowed())return;
    try{
      if(file.size>ppHealthHistoryLimit)throw Error();
      const history=ppHealthHistoryNormalize(JSON.parse(await file.text()),project);
      if(!allowed())return;
      snapshot.history=history;snapshot.historyExport=null;ppHealthRenderPage();
      document.querySelector('.pp-health-history-save')?.focus();
    }catch{if(allowed()){status.textContent=ppAdminTr('Invalid history. Previous data kept.','Некорректная история. Прежние данные сохранены.');status.dataset.historyState='error';}}
    finally{input.value='';}
  };
  controls.append(save,load,more,input);wrap.append(controls,status);
  return wrap;
}

// Reference quotas, not a billing API or a replacement for recorded usage.
 // Verified against https://supabase.com/pricing and manage-your-usage docs, 2026-12-08.
const ppHealthPlanLimits={
  Free:{database_billing:500e6,storage_billing:1e9,egress_uncached:5e9,egress_cached:5e9,logs_ingest:1e9,edge_invocations:500000,realtime_messages:2000000,log_query:100e9,realtime_peak_connections:200,monthly_active_users:50000},
  Pro:{storage_billing:100e9,egress_uncached:250e9,egress_cached:250e9,logs_ingest:20e9,edge_invocations:2000000,realtime_messages:5000000,log_query:2000e9,realtime_peak_connections:500,monthly_active_users:100000}
};
function ppHealthBillingKey(){
 const project=ppHealthProject(),owner=window.currentUser?.id;
 return project&&owner?'pp:health:billing:v1:'+encodeURIComponent(project)+':'+encodeURIComponent(owner):null;
}
function ppHealthBillingNormalize(raw){
 const plan=['Free','Pro'].includes(raw?.plan)?raw.plan:'unknown';
 const compare=plan!=='unknown'&&['Free','Pro',true].includes(raw?.compare)?(plan==='Pro'?'Free':'Pro'):'none';
 const cost=typeof raw?.cost==='number'&&Number.isFinite(raw.cost)&&raw.cost>=0&&raw.cost<=100000?raw.cost:null;
 const date=typeof raw?.renewal==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(raw.renewal)&&Number.isFinite(Date.parse(raw.renewal+'T00:00:00Z'))&&new Date(raw.renewal+'T00:00:00Z').toISOString().slice(0,10)===raw.renewal?raw.renewal:'';
 const spend=['on','off'].includes(raw?.spend)?raw.spend:'unknown';
 const fairCleared=typeof raw?.fairCleared==='string'&&/^\d{1,15}:\d{1,15}$/.test(raw.fairCleared)?raw.fairCleared:'';
 return {plan,compare,cost,renewal:date,spend,fairCleared};
}
// A manual acknowledgement applies only to the exact recorded provider notice.
function ppHealthFairKey(data){
 const row=data?.observations?.fair_use;
 const event=Date.parse(row?.event_at),sample=Date.parse(row?.measured_at);
 return Number.isFinite(event)&&Number.isFinite(sample)?event+':'+sample:'';
}
function ppHealthFairVisible(data,cleared=''){
 const key=ppHealthFairKey(data);
 return !!key&&key!==cleared;
}
// Operator-confirmed starting preferences, not a billing API or subscription change.
function ppHealthBillingDefaults(project=ppHealthProject(),host=location.hostname){
 return project==='https://dmasuczggcxzrxasgoov.supabase.co'&&['profiprofit.com','www.profiprofit.com'].includes(host)?{plan:'Pro',spend:'on',compare:true}:null;
}
function ppHealthBillingRead(){
 try{
  const key=ppHealthBillingKey(),raw=key?JSON.parse(localStorage.getItem(key)||'null'):null;
  const defaults=key?ppHealthBillingDefaults():null;
  if(defaults&&(!raw||!['Free','Pro'].includes(raw.plan)))return ppHealthBillingNormalize({...raw,...defaults});
  return ppHealthBillingNormalize(raw);
 }catch{return ppHealthBillingNormalize(null);}
}
function ppHealthBillingWrite(raw){
 if(!ppAdminAuthorized())return false;
 try{const key=ppHealthBillingKey();if(!key)return false;localStorage.setItem(key,JSON.stringify(ppHealthBillingNormalize(raw)));return true;}catch{return false;}
}
function ppHealthRenewalDays(date,now=new Date()){
 if(!date)return null;
 // Date-only billing reminder: compare local calendar dates, avoiding DST shifts.
 const today=Date.UTC(now.getFullYear(),now.getMonth(),now.getDate());
 return Math.round((Date.parse(date+'T00:00:00Z')-today)/ppHealthDay);
}
function ppHealthPlanComparison(data,m,plan){
 if(!ppHealthPlanLimits[plan]||m.source!=='usage')return null;
 if(m.id==='database_billing'){
  if(plan==='Pro')return {note:ppAdminTr('8 GB provisioned disk / project; not database size','8 GB выделенного диска / проект; не размер БД')};
  // Free size is a per-project database size quota. Use live project bytes,
  // not a paid-plan disk-size or organization billing counter.
  const value=ppHealthNumber(data?.database_bytes),limit=500e6;
  const state=ppHealthStatus({value,measured_at:data?.measured_at},'bytes',Date.now());
  return {value,limit,state,quota:ppHealthQuota(value,limit),note:ppAdminTr('Current project database size','Размер БД текущего проекта')};
 }
 const limit=ppHealthPlanLimits[plan][m.id];
 if(!limit)return null;
 const value=ppHealthNumber(m.row?.value);
 return {value,limit,state:m.state,quota:ppHealthQuota(value,limit),
  note:m.id==='log_query'&&plan==='Pro'?ppAdminTr('Base allowance; scales with log ingest','Базовая квота; растёт с объёмом журналов'):m.previousPeriod?ppAdminTr('Previous period','Прошлый период'):''};
}
// The snapshot does not contain a plan ID. Matching a fresh fixed allowance
// supports the displayed quota, not independent confirmation of the subscription.
function ppHealthCurrentPlan(data,m,plan){
 const comparison=ppHealthPlanComparison(data,m,plan);
 if(!comparison)return null;
 const matches=!!comparison.limit&&m.state==='current'&&comparison.state==='current'&&m.row?.quota===comparison.limit&&m.row?.value===comparison.value&&!(plan==='Pro'&&m.id==='log_query');
 return {...comparison,plan,matches};
}
function ppHealthSnapshotLabel(m){
 const pct=m.quota?ppHealthPercent(m.quota.percent)+' · ':'';
 return ppAdminTr('Recorded snapshot','По снимку')+' '+ppAdminDate(m.row?.measured_at)+' · '+pct+(m.badgeStatus?ppHealthAlertText(m):ppAdminTr('Unavailable','Нет данных'));
}
function ppHealthComparisonLine(data,m,plan,format){
 const comparison=ppHealthPlanComparison(data,m,plan);
 if(!comparison)return null;
 const line=ppAdminEl('div','pp-health-reference');
 line.dataset.plan=plan;
 if(!comparison.limit){line.append(ppAdminEl('div','pp-health-reference-title',plan+' · — / 8 GB'),ppAdminEl('div','pp-health-reference-note',comparison.note));return line;}
 const valid=comparison.state!=='unavailable'&&comparison.quota;
 const pct=valid?ppHealthPercent(comparison.quota.percent):'—';
 line.dataset.referenceStatus=valid?comparison.quota.status:'unavailable';
 const label=plan+' · '+(valid?format(comparison.value):'—')+' / '+format(comparison.limit);
 const head=ppAdminEl('div','pp-health-reference-head');
 head.append(ppAdminEl('span','pp-health-reference-title',label),ppAdminEl('strong','',pct));
 const bar=ppAdminEl('div','pp-health-reference-progress');
 bar.setAttribute('aria-hidden','true');
 const fill=ppAdminEl('i');
 fill.style.width=(valid?Math.min(100,comparison.quota.percent):0)+'%';
 bar.append(fill);line.append(head,bar);
 const notes=[comparison.note,comparison.state==='stale'?ppAdminTr('Stale','Устарело'):comparison.state==='unavailable'?ppAdminTr('Unavailable','Нет данных'):''].filter(Boolean);
 if(notes.length){line.title=notes.join(' · ');line.append(ppAdminEl('div','pp-health-reference-note',notes.join(' · ')));}
 line.setAttribute('aria-label',ppAdminTr('Reference only','Справочно')+' · '+label+' · '+pct+(notes.length?' · '+notes.join(' · '):''));
 return line;
}
function ppHealthBillingBar(data,prefs){
 const wrap=ppAdminEl('section','pp-health-billing');
 const summary=ppAdminEl('div','pp-health-billing-summary');
 const selected=prefs.plan==='unknown'?ppAdminTr('Plan not set','Тариф не указан'):prefs.plan;
 const planBadge=ppAdminEl('strong','pp-health-plan-badge',selected);planBadge.dataset.plan=prefs.plan;
 planBadge.title=ppAdminTr('Current plan (manual)','Текущий тариф (вручную)')+(prefs.cost!==null?' · ~
 if(prefs.plan==='Pro'){
  const days=ppHealthRenewalDays(prefs.renewal);
  const reminder=days===null?ppAdminTr('Set next invoice date','Укажи дату следующего счёта'):days<0?ppAdminTr('Verify next invoice date','Уточни дату следующего счёта'):days===0?ppAdminTr('Invoice today','Счёт сегодня'):ppAdminTr('Next invoice in ','До счёта ')+days+' '+ppAdminTr('d','дн.');
  const msg=ppAdminEl('span','pp-health-billing-reminder');
  if(days!==null&&days>0)msg.append(ppAdminEl('strong','pp-health-invoice-count',ppAdminFmt(days)),ppAdminEl('span','pp-health-invoice-label',ppAdminTr('d until next invoice','дн. до следующего счёта')));
  else msg.textContent=reminder;
  if(days!==null&&days<=3)msg.dataset.due='true';
  if(prefs.renewal)msg.title=prefs.renewal;
  summary.append(msg);
 }
 const compare=ppAdminEl('label','pp-health-billing-field pp-health-toggle-field');
 const ref=ppAdminEl('input','pp-health-toggle');ref.type='checkbox';ref.setAttribute('role','switch');ref.checked=prefs.compare!=='none';ref.disabled=prefs.plan==='unknown';ref.dataset.healthCompare='true';
 compare.append(ppAdminEl('span','',ppAdminTr('Compare plans','Сравнить тарифы')),ref);
 const help=ppAdminEl('details','pp-health-billing-help');
 const helpIcon=ppAdminEl('summary','','ⓘ');
 helpIcon.setAttribute('aria-label',ppAdminTr('How billing comparison works','Как работает сравнение тарифов'));
 const note=ppAdminEl('div','pp-health-billing-note',prefs.plan==='unknown'?ppAdminTr('Set the current plan in Billing settings to compare. Recorded snapshot shown.','Укажи текущий тариф в настройках для сравнения. Сейчас показан снимок.'):ppAdminTr('Top: current plan; estimated if not verified by matching fresh quota. Bottom: alternative plan. Snapshot warnings and forecasts use recorded quota.','Сверху — текущий тариф; расчёт, если свежая квота не совпадает. Снизу — другой тариф. Предупреждения по снимку и прогнозы используют записанную квоту.'));
 helpIcon.title=note.textContent;
 const explanation=ppAdminEl('p','pp-admin-muted',ppAdminTr('Saved in this browser only. Enter the estimate and date shown in Supabase Billing. No subscription changes or payment access.','Настройки сохраняются только в этом браузере. Введи оценку и дату из Supabase Billing. Подписку и оплату не меняем.'));
 note.append(explanation);help.append(helpIcon,note);
 help.addEventListener('pointerenter',event=>{if(event.pointerType==='mouse')help.open=true;});
 help.addEventListener('pointerleave',event=>{if(event.pointerType==='mouse')help.open=false;});
 helpIcon.addEventListener('click',event=>{if(event.detail>0&&help.matches(':hover')&&matchMedia('(hover:hover)').matches){event.preventDefault();help.open=true;}});
 help.addEventListener('keydown',event=>{if(event.key==='Escape'){helpIcon.focus();help.open=false;}});
 const settings=ppAdminEl('details','pp-health-billing-settings');
 const caption=ppAdminEl('summary','pp-health-settings-icon','⚙');caption.title=ppAdminTr('Billing settings','Настройки тарифа');caption.setAttribute('aria-label',caption.title);
 const form=ppAdminEl('form','pp-health-billing-form');
 const field=(title,input)=>{const label=ppAdminEl('label','pp-health-billing-field');label.append(ppAdminEl('span','',title),input);return label;};
 const plan=ppAdminEl('input');plan.type='hidden';plan.name='plan';plan.value=prefs.plan;
 const planToggle=ppAdminEl('input','pp-health-toggle pp-health-plan-toggle');planToggle.type='checkbox';planToggle.dataset.healthPlan='true';
 planToggle.setAttribute('aria-label',ppAdminTr('Current plan: Free or Pro (manual)','Текущий тариф: Free или Pro (вручную)'));
 const planSwitch=ppAdminEl('label','pp-health-toggle-field pp-health-plan-switch');
 const freeLabel=ppAdminEl('span','','Free'),proLabel=ppAdminEl('span','','Pro');
 const planStatus=ppAdminEl('span','pp-admin-muted pp-health-plan-status');planStatus.setAttribute('aria-live','polite');
 const planGroup=ppAdminEl('div','pp-health-plan-field');
 function renderPlan(){
  const unknown=plan.value==='unknown';
  planToggle.checked=plan.value==='Pro';planToggle.indeterminate=unknown;
  if(unknown)planToggle.removeAttribute('role');else planToggle.setAttribute('role','switch');
  freeLabel.dataset.selected=String(plan.value==='Free');proLabel.dataset.selected=String(plan.value==='Pro');
  planStatus.textContent=unknown?ppAdminTr('Not set','Не указан'):'';
  planStatus.hidden=!unknown;
 }
 planToggle.addEventListener('change',()=>{plan.value=planToggle.checked?'Pro':'Free';renderPlan();});
 planSwitch.append(freeLabel,planToggle,proLabel);
 planGroup.append(ppAdminEl('span','',ppAdminTr('Current plan (manual)','Текущий тариф (вручную)')),planSwitch,planStatus,plan);
 renderPlan();
 const spend=ppAdminEl('input');spend.type='hidden';spend.name='spend';spend.value=prefs.spend;
 const spendToggle=ppAdminEl('input','pp-health-toggle');spendToggle.type='checkbox';spendToggle.dataset.healthSpend='true';
 const spendField=field('Spend Cap',spendToggle);spendField.classList.add('pp-health-toggle-field');
 const spendGroup=ppAdminEl('div','pp-health-spend-field');
 const spendStatus=ppAdminEl('span','pp-admin-muted pp-health-spend-status');spendStatus.setAttribute('aria-live','polite');
 const spendReset=ppAdminEl('button','pp-health-spend-reset',ppAdminTr('Reset','Сбросить'));spendReset.type='button';spendReset.title=ppAdminTr('Mark Spend Cap as not checked','Отметить Spend Cap как непроверенный');spendReset.setAttribute('aria-label',spendReset.title);
 function renderSpend(){
  const unknown=spend.value==='unknown';
  spendToggle.checked=spend.value==='on';spendToggle.indeterminate=unknown;
  if(unknown)spendToggle.removeAttribute('role');else spendToggle.setAttribute('role','switch');
  spendStatus.textContent=unknown?ppAdminTr('Not checked','Не проверен'):spend.value==='on'?'ON':'OFF';
  spendReset.hidden=unknown;
 }
 spendToggle.addEventListener('change',()=>{spend.value=spendToggle.checked?'on':'off';renderSpend();});
 spendReset.addEventListener('click',()=>{spend.value='unknown';renderSpend();spendToggle.focus();});
 spendGroup.append(spendField,spendStatus,spendReset,spend);renderSpend();
 const cost=document.createElement('input');cost.type='number';cost.name='cost';cost.min='0';cost.max='100000';cost.step='0.01';cost.placeholder='35';cost.value=prefs.cost===null?'':String(prefs.cost);
 const renewal=document.createElement('input');renewal.type='date';renewal.name='renewal';renewal.value=prefs.renewal;
 form.append(planGroup,spendGroup,field(ppAdminTr('Estimated USD / month','Оценка USD / мес.'),cost),field(ppAdminTr('Next invoice date (Billing)','Дата следующего счёта (Billing)'),renewal));
 const fairKey=ppHealthFairKey(data);
 const fairAck=ppAdminEl('input');fairAck.type='checkbox';fairAck.dataset.healthFairAck='true';fairAck.checked=!!fairKey&&prefs.fairCleared===fairKey;
 if(fairKey){
  const fairField=ppAdminEl('label','pp-health-fair-confirm');
  fairField.append(fairAck,ppAdminEl('span','',ppAdminTr('Supabase has confirmed closure of the recorded Fair Use notice','Supabase подтвердил закрытие уведомления Fair Use')+' · '+ppHealthDateShort(data.observations.fair_use.event_at)));
  fairField.title=ppAdminTr('Only check after verifying in Supabase. Uncheck to show the recorded notice again. A new snapshot is not hidden.','Отмечай только после проверки в Supabase. Сними отметку, чтобы снова показать уведомление. Новый снимок не скрывается.');
  form.append(fairField);
 }
 const link=ppAdminEl('a','pp-health-billing-link',ppAdminTr('Supabase billing ↗','Тариф и оплата Supabase ↗'));link.href='https://supabase.com/dashboard/organizations';link.target='_blank';link.rel='noopener noreferrer';link.title=ppAdminTr('Open Supabase dashboard, choose your organization and Billing','Открыть Supabase, выбрать организацию и Billing');
 const save=ppAdminEl('button','pp-admin-button primary',ppAdminTr('Save','Сохранить'));save.type='submit';
 const err=ppAdminEl('span','pp-admin-muted');err.setAttribute('role','status');
 const actions=ppAdminEl('div','pp-health-billing-actions');actions.append(link,err,save);form.append(actions);
 function commit(next){
  if(!ppHealthBillingWrite(next)){err.textContent=ppAdminTr('Could not save browser settings','Не удалось сохранить настройки браузера');settings.open=true;return;}
  ppHealthRenderPage();
 }
 ref.addEventListener('change',()=>commit({...prefs,compare:ref.checked?(prefs.plan==='Pro'?'Free':'Pro'):'none'}));
 form.addEventListener('submit',event=>{event.preventDefault();if(!form.reportValidity())return;commit({...prefs,plan:plan.value,compare:plan.value!=='unknown'&&prefs.plan==='unknown'?true:prefs.compare,cost:cost.value===''?null:Number(cost.value),renewal:renewal.value,spend:spend.value,fairCleared:fairKey?(fairAck.checked?fairKey:''):prefs.fairCleared});});
 settings.append(caption,form);wrap.append(summary,compare,help,settings);
 return wrap;
}


/* Admin-only sidebar status. Small stored-observation read, no full resource scan. */
let ppHealthSidebarSnapshot=null,ppHealthSidebarRequest=null,ppHealthSidebarTimer=null;
const ppHealthSidebarRefreshMs=15*60*1000;
function ppHealthSidebarReset(){
 ppHealthSidebarSnapshot=null;ppHealthSidebarRequest=null;
 if(ppHealthSidebarTimer!==null){clearTimeout(ppHealthSidebarTimer);ppHealthSidebarTimer=null;}
 document.querySelector('[data-health-sidebar-alerts]')?.remove();
}
function ppHealthSidebarProblems(data,history,now=Date.now(),plan='unknown',fairCleared=''){
 const problems=[];
 for(const metric of ppHealthGroups.flatMap(group=>group[1])){
  let m=ppHealthModel(data,metric,now);
  // Daily stored resources retain their own real sample time.
  if(m.source==='postgres'||m.source==='storage'){
   const point=history?.series?.[m.id]?.at(-1);
   if(point&&ppHealthNumber(data?.[m.id])===null)m={...m,row:point,state:ppHealthStatus(point,m.kind,now)};
  }
  if(['warning','critical','exceeded','overdue'].includes(m.badgeStatus)){
   const current=ppHealthCurrentPlan(data,m,plan),snapshotOnly=!!current&&!current.matches;
   problems.push({level:snapshotOnly||m.badgeStatus==='warning'?'warning':'critical',label:m.label+' · '+(snapshotOnly?ppHealthSnapshotLabel(m)+' · '+ppAdminTr('Verify current quota','Уточни текущую квоту'):ppHealthAlertText(m))});
  }
  const estimate=ppHealthCurrentPlan(data,m,plan);
  if(estimate&&!estimate.matches&&estimate.state==='current'&&['warning','critical','exceeded'].includes(estimate.quota?.status))problems.push({level:'warning',label:m.label+' · '+plan+' · '+ppAdminTr('Estimate','Расчёт')+' '+ppHealthPercent(estimate.quota.percent)+' · '+ppAdminTr('Verify current quota','Уточни текущую квоту')});
  if(ppHealthHistoryIds.includes(m.id)&&ppHealthTrend(m,history,now,1).anomaly)problems.push({level:'warning',label:m.label+' · '+ppAdminTr('Unusual growth','Необычный рост')});
 }
 const fair=data?.observations?.fair_use;
 if(ppHealthFairVisible(data,fairCleared)){
  const left=Date.parse(fair.event_at)-now;
  if(left<=3*ppHealthDay)problems.push({level:left<=0?'critical':'warning',label:ppAdminTr('Fair Use deadline','Срок Fair Use')+' · '+ppHealthDateShort(fair.event_at)+(ppHealthStatus(fair,'date',now)==='stale'?' · '+ppAdminTr('last known','по последнему замеру'):'')});
 }
 return problems;
}
function ppHealthSidebarRender(now=new Date()){
 const old=document.querySelector('[data-health-sidebar-alerts]');
 if(!ppAdminAuthorized()){old?.remove();return;}
 const anchor=document.querySelector('[data-platform-admin-sidebar]');
 if(!anchor||anchor.hidden){old?.remove();return;}
 const owner=window.currentUser.id,s=ppHealthSidebarSnapshot?.owner===owner?ppHealthSidebarSnapshot:null;
 const billing=ppHealthBillingRead();
 const problems=s?.data?ppHealthSidebarProblems(s.data,s.history,now.getTime(),billing.plan,billing.fairCleared):[];
 const days=billing.plan==='Pro'?ppHealthRenewalDays(billing.renewal,now):null;
 const items=[];
 if(problems.length)items.push({type:'health',level:problems.some(p=>p.level==='critical')?'critical':'warning',label:problems.map(p=>p.label).join('\n')+(s?.error?'\n'+ppAdminTr('Latest check failed','Последняя проверка не удалась'):'')});
 else if(s?.error)items.push({type:'health',level:'unknown',label:ppAdminTr('Monitoring status unavailable','Статус мониторинга недоступен')});
 if(days!==null&&days<=3)items.push({type:'billing',level:'warning',label:days<0?ppAdminTr('Verify next invoice date','Уточни дату следующего счёта'):days===0?ppAdminTr('Supabase invoice today','Счёт Supabase сегодня'):ppAdminTr('Supabase invoice in ','Счёт Supabase через ')+days+' '+ppAdminTr('d','дн.')});
 if(!items.length){old?.remove();return;}
 const wrap=old||ppAdminEl('div','pp-health-sidebar-alerts');
 wrap.dataset.healthSidebarAlerts='true';
 wrap.setAttribute('aria-label',ppAdminTr('System alerts','Системные предупреждения'));
 const signature=JSON.stringify(items);
 if(wrap.dataset.signature===signature)return;
 wrap.dataset.signature=signature;wrap.replaceChildren();
 for(const item of items){
  const button=ppAdminEl('button','pp-health-sidebar-alert');
  button.type='button';button.dataset.alertType=item.type;button.dataset.severity=item.level;
  button.title=item.label;button.setAttribute('aria-label',item.label);
  const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');
  icon.setAttribute('viewBox','0 0 24 24');icon.setAttribute('fill','none');icon.setAttribute('stroke','currentColor');icon.setAttribute('stroke-width','1.8');icon.setAttribute('stroke-linecap','round');icon.setAttribute('stroke-linejoin','round');icon.setAttribute('aria-hidden','true');
  for(const d of item.type==='health'?['M10.3 3.9 2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z','M12 9v4','M12 17h.01']:['M3 5h18v14H3z','M3 9h18','M7 15h3']){
   const path=document.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d',d);icon.append(path);
  }
  button.append(icon);
  button.addEventListener('click',()=>{if(!ppAdminAuthorized())return;const side=document.querySelector('[data-platform-health-sidebar]');if(side&&!side.hidden)side.click();});
  wrap.append(button);
 }
 if(!old)anchor.before(wrap);
}
function ppHealthSidebarSchedule(){
 if(ppHealthSidebarTimer!==null)clearTimeout(ppHealthSidebarTimer);
 if(!ppAdminAuthorized()){ppHealthSidebarTimer=null;return;}
 // Local-only calendar/backup age refresh at most once per minute; never calls RPC.
 ppHealthSidebarTimer=setTimeout(()=>{ppHealthSidebarTimer=null;ppHealthSidebarRender();ppHealthSidebarSchedule();},60000);
}
function ppHealthSidebarAccept(data,history,owner){
 if(!ppAdminAuthorized()||window.currentUser.id!==owner)return;
 ppHealthSidebarSnapshot={owner,data,history,checkedAt:Date.now(),error:false};
 ppHealthSidebarRender();ppHealthSidebarSchedule();
}
async function ppHealthSidebarRefresh(){
 if(!ppAdminAuthorized())return;
 const owner=window.currentUser.id;
 ppHealthSidebarRender();ppHealthSidebarSchedule();
 if(ppHealthSidebarRequest?.owner===owner||ppHealthSidebarSnapshot?.owner===owner&&Date.now()-ppHealthSidebarSnapshot.checkedAt<ppHealthSidebarRefreshMs)return;
 const token={owner,startedAt:Date.now()};ppHealthSidebarRequest=token;
 try{
  const {data,error}=await supabaseClient.rpc('get_platform_health_sidebar');
  if(error||!data?.observations)throw error||Error('Invalid alert snapshot');
  if(ppHealthSidebarRequest!==token||!ppAdminAuthorized()||window.currentUser.id!==owner)return;
  const history=data.daily_history?{...ppHealthHistoryNormalize({version:1,project:ppHealthProject(),series:data.daily_history},ppHealthProject()),server:true}:null;
  // Do not replace a newer full snapshot received while this request was running.
  if(ppHealthSidebarSnapshot?.checkedAt>token.startedAt)return;
  ppHealthSidebarAccept(data,history,owner);
 }catch(e){
  if(ppHealthSidebarRequest!==token||!ppAdminAuthorized()||window.currentUser.id!==owner)return;
  if(e?.code==='42501'||Number(e?.status)===401||Number(e?.status)===403){ppHealthSidebarReset();return;}
  const previous=ppHealthSidebarSnapshot?.owner===owner?ppHealthSidebarSnapshot:null;
  ppHealthSidebarSnapshot={...previous,owner,checkedAt:Date.now(),error:true};
  ppHealthSidebarRender();
 }finally{if(ppHealthSidebarRequest===token)ppHealthSidebarRequest=null;}
}

function ppHealthRow(data,metric,history,days=1,compare='none',plan='unknown') {
  const m = ppHealthModel(data,metric);
  const {id,kind,source,row,state,quota,badgeStatus} = m;
  const format = kind === 'bytes' ? value=>ppHealthBytes(value,source) : ppAdminFmt;
  const observed = state === 'unavailable' ? '—' : kind === 'date' ? ppHealthDateShort(row.event_at) : format(row.value);
  const item = ppAdminEl('div','pp-health-row');
  item.dataset.metric = id;
  const dd = ppAdminEl('dd','pp-health-value');
  const current=ppHealthCurrentPlan(data,m,plan);
  const primaryValue=current?(!current.limit||current.state==='unavailable'?'—':format(current.value)):observed;
  dd.append(ppAdminEl('strong','pp-health-number',primaryValue));
  if(current&&!current.matches){
    const line=ppAdminEl('div','pp-health-line');
    const valid=!!current.quota&&current.state!=='unavailable';
    if(!current.limit){
      line.append(ppAdminEl('span','pp-health-limit',plan+' · '+ppAdminTr('of','из')+' 8 GB'));
      dd.append(line,ppAdminEl('div','pp-health-reference-note',current.note));
    }else{
      line.append(ppAdminEl('span','pp-health-limit',plan+' · '+ppAdminTr('of','из')+' '+format(current.limit)),ppAdminEl('span','pp-health-percent',valid?ppHealthPercent(current.quota.percent):'—'));
      const bar=ppAdminEl('div','pp-health-progress'+(!valid?' pp-health-empty-progress':''));
      bar.dataset.status=valid?current.quota.status:'unavailable';bar.setAttribute('aria-hidden','true');
      const fill=ppAdminEl('i');fill.style.width=(valid?Math.min(100,current.quota.percent):0)+'%';bar.append(fill);
      dd.append(line,bar);
      const note=[ppAdminTr('Estimate','Расчёт'),current.note,current.state==='stale'?ppAdminTr('Stale sample','Устаревший замер'):current.state==='unavailable'?ppAdminTr('Unavailable','Нет данных'):''].filter(Boolean).join(' · ');
      dd.append(ppAdminEl('div','pp-health-reference-note',note));
      if(valid)dd.append(ppHealthBadge(current.quota.status,ppAdminTr('Estimate: ','Расчёт: ')+ppAdminTr(...ppHealthLabels[current.quota.status])));
    }
    const snapshot=ppAdminEl('div','pp-health-recorded-note',ppHealthSnapshotLabel(m)+(state!=='unavailable'?' · '+observed:'')+(ppHealthNumber(row?.quota)>0?' '+ppAdminTr('of','из')+' '+format(row.quota):''));
    snapshot.dataset.snapshotStatus=m.badgeStatus||'unavailable';dd.append(snapshot);
  }else if (source === 'usage') {
    const line = ppAdminEl('div','pp-health-line');
    const percent = quota && state !== 'unavailable' ? ppHealthPercent(quota.percent) : '—';
    line.append(ppAdminEl('span','pp-health-limit',(current?plan+' · ':ppAdminTr('Snapshot · ','Снимок · '))+ppAdminTr('of','из')+' '+(ppHealthNumber(row?.quota)>0?format(row.quota):'—')),
      ppAdminEl('span','pp-health-percent',percent));
    dd.append(line);
    const bar = ppAdminEl('div','pp-health-progress'+(!quota||state==='unavailable'?' pp-health-empty-progress':''));
    bar.setAttribute('aria-hidden','true');
    bar.dataset.status = state==='unavailable'?'unavailable':state==='stale'&&badgeStatus==='stale'?'stale':quota?.status||state;
    const fill = ppAdminEl('i');
    fill.style.width = (quota && state !== 'unavailable' ? Math.min(100,quota.percent) : 0)+'%';
    bar.append(fill);
    dd.append(bar);
  }
  if (badgeStatus&&(!current||current.matches)) dd.append(ppHealthBadge(badgeStatus,ppHealthAlertText(m)));
  const reference=compare!==plan?ppHealthComparisonLine(data,m,compare,format):null;
  if(state==='stale'&&badgeStatus!=='stale'&&(!current||current.matches)){
    dd.append(ppAdminEl('div','pp-admin-muted',ppAdminTr('Stale','Устарело')+' · '+ppAdminDate(row?.measured_at)));
  }
  const info = ppAdminEl('details','pp-health-info');
  const summary = ppAdminEl('summary','','ⓘ');
  summary.setAttribute('aria-label',ppAdminTr('Details: ','Подробнее: ')+m.label);
  const tooltip = ppAdminEl('div','pp-health-tooltip');
  const facts = [ppAdminTr(...ppHealthSources[source]),ppAdminTr('Updated','Обновлено')+': '+ppAdminDate(row?.measured_at)];
  if (source === 'usage') facts.push(ppAdminTr('Resets','Сброс')+': '+ppAdminDate(row?.reset_at),ppAdminTr('Recorded quota','Квота по снимку')+': '+(ppHealthNumber(row?.quota)>0?format(row.quota):'—'));
  if (kind === 'date') facts.push(ppAdminTr('Event','Дата события')+': '+ppAdminDate(row?.event_at));
  if (kind === 'bytes' && state !== 'unavailable' && ppHealthNumber(row?.value)!==null) facts.push(ppAdminFmt(row.value)+' B');
  for (const fact of facts) tooltip.append(ppAdminEl('div','',fact));
  info.append(summary,tooltip);
  // Informational disclosure: hover/focus to read, native activation for touch.
  let hover=false, pointerFocus=false;
  info.addEventListener('pointerenter',event=>{
    if(event.pointerType==='mouse'){hover=true;info.open=true;}
  });
  info.addEventListener('pointerleave',event=>{
    if(event.pointerType==='mouse'){hover=false;info.open=false;}
  });
  summary.addEventListener('pointerdown',()=>{pointerFocus=true;});
  summary.addEventListener('focus',()=>{
    if(!pointerFocus)info.open=true;
    pointerFocus=false;
  });
  summary.addEventListener('blur',()=>{pointerFocus=false;if(!hover)info.open=false;});
  summary.addEventListener('click',event=>{
    if(hover && event.detail>0){event.preventDefault();info.open=true;}
  });
  info.addEventListener('focusout',event=>{
    if(!info.contains(event.relatedTarget)){if(!hover)info.open=false;}
  });
  info.addEventListener('toggle',()=>{
    if(info.open) for(const other of item.closest('.pp-health-dashboard')?.querySelectorAll('.pp-health-info[open]') || []) if(other!==info) other.open=false;
  });
  // Details must be inside the description for valid dl markup.
  dd.append(info);
  const trend=ppHealthHistoryIds.includes(id)?ppHealthTrendDetails(m,format,history,days):null;
  if(source==='usage'){
    item.classList.add('pp-health-quick');
    const detail=ppAdminEl('details','pp-health-card-details');
    const trigger=ppAdminEl('summary','pp-health-card-trigger','⌄');
    trigger.setAttribute('aria-label',ppAdminTr('Details: ','Подробнее: ')+m.label);
    trigger.title=trigger.getAttribute('aria-label');
    const body=ppAdminEl('div','pp-health-card-detail-body');
    const group=(en,ru)=>{const section=ppAdminEl('section','pp-health-detail-group');section.append(ppAdminEl('h4','',ppAdminTr(en,ru)));body.append(section);return section;};
    const measurement=group('Measurement & quota','Замер и квота');
    while(tooltip.firstChild)measurement.append(tooltip.firstChild);
    info.remove();
    const statuses=group('Status & warnings','Состояние и предупреждения');
    for(const n of [...dd.children])if(n.matches('.pp-health-reference-note,.pp-health-recorded-note,.pp-health-status,.pp-admin-muted'))statuses.append(n);
    if(reference){
      const alternate=ppHealthPlanComparison(data,m,compare);
      const note=reference.querySelector('.pp-health-reference-note');
      if(note){note.prepend(document.createTextNode(compare+' · '));measurement.append(note);}
      if(alternate?.quota&&alternate.state!=='unavailable')statuses.append(ppAdminEl('div','',compare+' · '+ppHealthPercent(alternate.quota.percent)+' · '+ppAdminTr(...ppHealthLabels[alternate.quota.status])));
      item.classList.add('pp-health-split');
      const lower=ppAdminEl('div','pp-health-comparison-section');lower.append(reference);dd.append(lower);
    }
    const primary=current?.limit?current.quota:current?null:quota;
    const primaryState=current?.state||state;
    const isProblem=['warning','critical','exceeded'].includes(primary?.status);
    const quickStatus=primaryState==='unavailable'||(current&&!current.limit)?'unavailable':isProblem?primary.status:primaryState==='stale'?'stale':primary?.status||badgeStatus||'normal';
    item.dataset.quickStatus=quickStatus;
    const flag=ppAdminEl('span','pp-health-quick-flag');flag.dataset.status=quickStatus;
    if(primaryState==='stale')item.dataset.quickStale='true';
    const label=quickStatus==='unavailable'?ppAdminTr('No data','Нет данных'):isProblem?ppAdminTr(...ppHealthLabels[quickStatus])+(primaryState==='stale'?' · '+ppAdminTr('Stale','Устарело'):current&&!current.matches?' · '+ppAdminTr('Estimate','Расчёт'):''):quickStatus==='stale'?ppAdminTr('Stale','Устарело'):current&&!current.matches?ppAdminTr('Estimate','Расчёт'):'';
    flag.textContent=label;
    if(label)dd.insertBefore(flag,dd.querySelector('.pp-health-comparison-section'));
    if(trend){const hist=group('History','История');trend.open=true;hist.append(trend);}
    detail.append(trigger,body);dd.append(detail);
    item.addEventListener('click',event=>{
      if(event.target.closest('button,a,input,select,summary,details')||window.getSelection()?.toString())return;
      detail.open=!detail.open;
    });
    detail.addEventListener('toggle',()=>{item.classList.toggle('pp-health-expanded',detail.open);});
  }else if(trend)dd.append(trend);
  item.append(ppAdminEl('dt','',m.label),dd);
  return item;
}

function ppHealthOverview(data,plan='unknown',fairCleared='') {
  const top = ppAdminEl('div','pp-health-top');
  const alerts = ppAdminEl('section','pp-health-alerts');
  const fair = ppAdminEl('section','pp-health-fair');
  const showFair=ppHealthFairVisible(data,fairCleared);
  const metrics = ppHealthGroups.flatMap(g=>g[1]).concat(showFair?[ppHealthFair]:[]).map(m=>ppHealthModel(data,m));
  const problems = metrics.filter(m=>['critical','exceeded','overdue','warning'].includes(m.badgeStatus));
  const snapshotOnly=m=>{const current=ppHealthCurrentPlan(data,m,plan);return !!current&&!current.matches;};
  const critical = problems.filter(m=>m.badgeStatus!=='warning'&&!snapshotOnly(m));
  const estimates=metrics.flatMap(m=>{const c=ppHealthCurrentPlan(data,m,plan);return c&&!c.matches&&c.state==='current'&&['warning','critical','exceeded'].includes(c.quota?.status)?[{m,c}]:[];});
  const unknown = metrics.filter(m=>m.state==='stale'||m.state==='unavailable').length;
  const hasWarnings=problems.length||estimates.length;
  alerts.dataset.severity = critical.length?'critical':hasWarnings?'warning':'normal';
  const label=critical.length?ppAdminTr('Requires attention','Требует внимания'):hasWarnings?ppAdminTr('Warnings','Предупреждения'):unknown?ppAdminTr('Incomplete monitoring data','Неполные данные мониторинга'):ppAdminTr('No current quota or backup alerts','Нет актуальных предупреждений о квотах и копиях');
  alerts.setAttribute('aria-label',label);
  const icon=ppAdminEl('span','pp-health-alert-icon',hasWarnings?'!':'i');
  icon.setAttribute('aria-hidden','true');icon.title=label;
  const list = ppAdminEl('div','pp-health-alert-list');
  if(!hasWarnings)list.append(ppAdminEl('span','pp-health-alert-normal',label));
  alerts.append(icon);
  for (const m of [...critical,...problems.filter(m=>!critical.includes(m))]) {
    const value = m.quota?' · '+ppHealthPercent(m.quota.percent):'';
    list.append(ppAdminEl('span','',m.label+(snapshotOnly(m)?' · '+ppHealthSnapshotLabel(m)+' · '+ppAdminTr('Verify current quota','Уточни текущую квоту'):value+' · '+ppHealthAlertText(m))));
  }
  for(const {m,c} of estimates)list.append(ppAdminEl('span','',m.label+' · '+c.plan+' · '+ppAdminTr('Estimate','Расчёт')+' '+ppHealthPercent(c.quota.percent)+' · '+ppAdminTr('Verify current quota','Уточни текущую квоту')));
  if (unknown) list.append(ppAdminEl('span','pp-admin-muted',ppAdminTr('Stale or unavailable: ','Устарело или нет данных: ')+unknown));
  alerts.append(list);
  const disclosure=ppAdminEl('details','pp-health-alert-disclosure');
  const alertSummary=ppAdminEl('summary','pp-health-alert-summary');
  alertSummary.dataset.severity=alerts.dataset.severity;
  alertSummary.append(ppAdminEl('span','',hasWarnings?'⚠ '+(problems.length+estimates.length)+' '+ppAdminTr('warnings','предупр.'):ppAdminTr('Status','Статус')),ppAdminEl('span','pp-admin-muted',unknown?unknown+' '+ppAdminTr('stale / missing','устар. / нет данных'):''));
  if(showFair)alertSummary.append(ppAdminEl('span','pp-health-fair-indicator','Fair Use · '+ppHealthDateShort(data.observations.fair_use.event_at)));
  disclosure.append(alertSummary,alerts);top.append(disclosure);
  if(showFair){
    const dl=ppAdminEl('dl','');
    dl.append(ppHealthRow(data,ppHealthFair));
    fair.append(dl);disclosure.append(fair);
  }
  return top;
}


/* Static operator guide: no requests, no mutations, no credentials. */
const ppHealthFaqSections = [
  {
    "title": [
      "Start here: daily check",
      "С чего начать: ежедневная проверка"
    ],
    "rows": [
      [
        "1. Open System Health → Refresh. Read the top alert banner first, then the measurement date and billing reset on the affected metric.",
        "1. Открой System Health → Обновить. Сначала посмотри верхний блок предупреждений, затем дату замера и дату сброса периода у проблемной метрики."
      ],
      [
        "2. Open the metric history and compare 24 h / 7 d / 30 d. Is the growth sudden, sustained, or explained by a lesson, backup or release? Write down the value, timestamp and project.",
        "2. Открой историю метрики и сравни 24 ч / 7 д / 30 д. Рост резкий, постоянный или объясняется уроком, бэкапом либо релизом? Запиши значение, время и проект."
      ],
      [
        "3. In Supabase, verify the same organization and billing period in Usage/Billing; for project-specific investigation use the project's reports. Refresh does not itself fetch fresh provider billing observations.",
        "3. В Supabase проверь ту же организацию и расчётный период в Usage/Billing; для диагностики конкретного проекта используй его отчёты. Обновить здесь не означает автоматически получить свежие биллинговые данные Supabase."
      ],
      [
        "4. If there is a real problem, record a small reproducible scenario (idle, opening a page, lesson, backup) and compare before/after. Investigate on staging first; do not make a production change from one red number.",
        "4. Если проблема реальна, зафиксируй короткий воспроизводимый сценарий (простой, открытие страницы, урок, бэкап) и сравни до/после. Сначала диагностика на staging; не меняй production из-за одного красного числа."
      ]
    ]
  },
  {
    "title": [
      "Colors, dates and sidebar icons",
      "Цвета, даты и иконки в меню"
    ],
    "rows": [
      [
        "Below 60%: within quota; 60–<80%: warning; 80–<100%: critical; 100% or more: quota exceeded. These are ProfiProfit attention thresholds, not a guarantee of an outage or charge.",
        "До 60% — в пределах квоты; 60–<80% — внимание; 80–<100% — критично; от 100% — квота превышена. Это пороги внимания ProfiProfit, а не гарантия сбоя или списания денег."
      ],
      [
        "Stale means older than 48 hours or the recorded billing period has ended. A last-known red alert can remain visible; check the new Usage data before deciding it is still an overage. — means no data, not zero.",
        "Устарело — замер старше 48 часов или записанный расчётный период закончился. Последний красный алерт может оставаться; проверь свежие Usage-данные, прежде чем считать превышение актуальным. — означает нет данных, а не ноль."
      ],
      [
        "Triangle: quota/backup alert, unusual growth or unavailable check; card: invoice due within three days or date needs verification. Click to open System Health. Status is checked on admin sign-in/focus, at most once per 15 min, not continuously; the invoice date is checked locally.",
        "Треугольник — квота, бэкап, необычный рост или недоступная проверка; карточка — до счёта три дня или меньше либо дату пора уточнить. Клик открывает System Health. Статус проверяется при входе/возврате во вкладку администратора не чаще раза в 15 мин, а не непрерывно; дата счёта проверяется локально."
      ],
      [
        "No icon does not prove that everything is healthy. Check missing or stale observations and independent backup alerts.",
        "Отсутствие иконки не гарантирует, что всё в порядке. Проверяй отсутствующие и устаревшие замеры и независимые алерты бэкапов."
      ]
    ]
  },
  {
    "title": [
      "Database and Storage",
      "База данных и Storage"
    ],
    "rows": [
      [
        "Database size is current PostgreSQL size in the project (including tables and indexes); Database quota is the recorded billing metric. Free database size and Pro provisioned disk capacity are different measurements.",
        "Размер БД — текущий размер PostgreSQL в проекте (включая таблицы и индексы); квота БД — записанная биллинговая метрика. Размер базы на Free и выделенный диск на Pro — разные показатели."
      ],
      [
        "If DB grows unexpectedly, ask for a read-only table/index size breakdown, including cron.job_run_details, before touching anything. Old execution history may be large; use the approved retention policy and a reviewed maintenance plan. DELETE does not necessarily immediately shrink the database on disk.",
        "Если БД неожиданно растёт, запроси диагностику размеров таблиц и индексов только на чтение, включая cron.job_run_details. История заданий может занимать много места; используй согласованную политику хранения и план обслуживания. DELETE не обязательно сразу уменьшает размер базы на диске."
      ],
      [
        "Storage size is the sum of stored object metadata in the project, not the amount downloaded. Compare file counts, new uploads, duplicated media and unused files; confirm references and backup before any deletion. Storage quota is organization usage.",
        "Размер Storage — сумма размеров сохранённых объектов проекта, а не скачанный трафик. Сравни число файлов, новые загрузки, дубли медиа и неиспользуемые файлы; проверь связи и бэкап перед удалением. Квота Storage относится к организации."
      ]
    ]
  },
  {
    "title": [
      "Egress: downloaded traffic",
      "Egress: исходящий трафик"
    ],
    "rows": [
      [
        "Uncached egress is outgoing data not served as cached egress; cached egress is traffic served from cache. Both have separate recorded quotas. Traffic already consumed in a billing period cannot be undone by deleting files.",
        "Uncached egress — исходящий трафик вне категории кешированного; Cached egress — трафик из кеша. У них отдельные квоты. Уже израсходованный за период трафик нельзя отменить удалением файлов."
      ],
      [
        "Check Usage by project/service where available; compare lesson days, backup times, Storage, REST and Realtime. In browser DevTools → Network record a short idle scenario and one action, compare request count and transferred bytes, not just resource size. Do not share HAR files or auth headers.",
        "В Usage проверь разбивку по проектам/сервисам, если доступна; сопоставь дни уроков, время бэкапов, Storage, REST и Realtime. В DevTools → Network запиши короткий простой и одно действие, сравни число запросов и transferred bytes, а не только размер ресурса. Не пересылай HAR и заголовки авторизации."
      ],
      [
        "Fix the cause: unnecessary repeated requests, repeated media downloads, missing cache, full Storage backup diagnostics. Keep safe verified backups; do not disable them to reduce traffic. Measure the same scenario after the fix.",
        "Исправляй причину: лишние повторные запросы, повторные скачивания медиа, отсутствие кеша, полные скачивания Storage при диагностике бэкапа. Не отключай проверенные бэкапы ради экономии трафика. Повтори тот же замер после исправления."
      ]
    ]
  },
  {
    "title": [
      "Logs, Edge Functions and API errors",
      "Журналы, Edge Functions и ошибки API"
    ],
    "rows": [
      [
        "Log ingestion is the volume of logs written; Log query is the bytes scanned when reading logs. These are different metrics. Broad repeated log searches may make Log query worse; begin with narrow time ranges and filters, or existing aggregate counts.",
        "Log ingestion — объём записанных журналов; Log query — объём данных, просмотренных при чтении журналов. Это разные метрики. Широкие повторные запросы логов могут ухудшить Log query; начни с узкого интервала и фильтров либо готовых агрегатов."
      ],
      [
        "Edge invocations counts calls, not successful lessons. Compare per-function invocation and error counts, cron schedules, Telegram/webhooks and retry loops. A large number while no one is teaching needs attribution before changing schedules.",
        "Edge invocations — вызовы функций, а не проведённые уроки. Сравни число вызовов и ошибок по функциям, расписания cron, Telegram/webhooks и повторные попытки. Много вызовов без уроков — повод выяснить источник, прежде чем менять расписание."
      ],
      [
        "REST requests and Realtime requests are request counts for their supplied measurement window, not quota consumption. Server errors (5xx) are backend errors; inspect time, endpoint/function and status. Repeated errors affecting users are urgent even if all quotas are green.",
        "REST requests и Realtime requests — число запросов за указанный интервал, а не расход квот. Server errors (5xx) — серверные ошибки; проверь время, endpoint/функцию и статус. Повторяющиеся ошибки у пользователей срочны даже при зелёных квотах."
      ],
      [
        "Fix retry storms, duplicate scheduling or excessive debug output only after finding evidence. Keep necessary error reporting and audit logs. If a release caused the failure, use the reviewed rollback procedure rather than ad hoc SQL.",
        "Устраняй циклические повторы, дубли расписаний или избыточный debug-вывод только после подтверждения. Сохраняй нужные ошибки и аудит. Если сбой вызвал релиз, используй проверенный откат, а не случайный SQL."
      ]
    ]
  },
  {
    "title": [
      "Realtime and active users",
      "Realtime и активные пользователи"
    ],
    "rows": [
      [
        "Realtime messages counts messages; peak connections is the maximum concurrent connections in the period, not the number of messages or lessons. MAU counts distinct active users for the period. Peaks and unique counts are not additive daily consumption.",
        "Realtime messages — количество сообщений; peak connections — максимальное число одновременных подключений за период, а не сообщения или уроки. MAU — уникальные активные пользователи за период. Пиковые значения и уникальных пользователей нельзя складывать по дням."
      ],
      [
        "For unexpected traffic, compare teacher/student idle versus active lesson. Check duplicate subscriptions, reconnect loops, listeners left after leaving a lesson, and unnecessary polling; preserve Join lesson, synchronization and recovery after reconnect. Test both roles on staging.",
        "При неожиданном росте сравни простой учителя/ученика и активный урок. Проверь дубли подписок, циклы переподключения, слушатели после выхода с урока и лишний polling; сохрани Join lesson, синхронизацию и восстановление связи. Проверь обе роли на staging."
      ]
    ]
  },
  {
    "title": [
      "History, forecasts and unusual growth",
      "История, прогнозы и аномальный рост"
    ],
    "rows": [
      [
        "24 h / 7 d / 30 d compare real samples, not invented daily totals. Check the actual interval shown. A billing reset is a new period, not negative usage. The server archive keeps up to 90 UTC days; new verified observations populate quota history.",
        "24 ч / 7 д / 30 д сравнивают реальные замеры, а не выдуманные дневные суммы. Смотри фактический интервал. Сброс биллинга — новый период, не отрицательный расход. Серверный архив хранит до 90 дней UTC; новые подтверждённые замеры пополняют историю квот."
      ],
      [
        "Unusual growth is an estimate based on a rate at least 3× the recent median of at least three comparable intervals. A forecast is an estimate from comparable points, not a promise; peaks and MAU are not forecast. Missing history is not proof of stability.",
        "Необычный рост — эвристика: скорость не менее чем в 3 раза выше недавней медианы минимум трёх сопоставимых интервалов. Прогноз — оценка по сопоставимым точкам, не обещание; пики и MAU не прогнозируются. Отсутствие истории не доказывает стабильность."
      ],
      [
        "Export history if needed for investigation. The JSON is not a database backup. If server history is unavailable, the manual history controls allow loading/exporting a matching project archive; never mix projects.",
        "Экспортируй историю при необходимости диагностики. JSON — не бэкап базы. Если серверная история недоступна, ручные кнопки позволяют загрузить/выгрузить архив того же проекта; не смешивай проекты."
      ]
    ]
  },
  {
    "title": [
      "Backups and recovery",
      "Бэкапы и восстановление"
    ],
    "rows": [
      [
        "Daily database backup: attention after 30 hours since the last verified backup; full weekly backup: after eight days. Last verified restore is a separate recovery proof, not another backup. Check sample freshness too.",
        "Ежедневный бэкап БД: просрочка после 30 часов с последней проверенной копии; недельный полный — после восьми дней. Последнее проверенное восстановление — отдельное подтверждение восстановления, а не ещё один бэкап. Проверяй свежесть замера."
      ],
      [
        "If overdue: check Windows Task Scheduler → last run/result and backup log; then check Hetzner verified receipt/remote archive and independent Telegram alert. A local TAR or a successful upload alone does not prove a verified restore.",
        "Если просрочено: проверь Windows Task Scheduler → последний запуск/результат и лог бэкапа; затем подтверждённую квитанцию Hetzner/удалённый архив и независимый алерт Telegram. Наличие локального TAR или успешная загрузка сами по себе не доказывают проверенное восстановление."
      ],
      [
        "Do not delete the previous good copy, broaden permissions, expose tokens or repeatedly run full Storage diagnostics. Identify the failed phase (DB, API, Git, delivery or verification), fix that phase, use documented retry and verify the receipt. Restore tests go to an isolated database, never over production.",
        "Не удаляй предыдущую хорошую копию, не расширяй права, не раскрывай токены и не запускай повторно полное скачивание Storage ради диагностики. Найди упавший этап (БД, API, Git, доставка или проверка), исправь его, используй документированный повтор и проверь квитанцию. Тест восстановления — только в изолированную БД, не поверх production."
      ]
    ]
  },
  {
    "title": [
      "Billing, Fair Use and returning to Free",
      "Тариф, Fair Use и возврат на Free"
    ],
    "rows": [
      [
        "Billing settings are manually entered, stored in this browser for this admin/project, and do not change the actual subscription. Check the real organization plan, projects, estimated invoice and Spend Cap in Supabase Billing. Spend Cap is not a universal spending ceiling.",
        "Billing settings вводятся вручную и сохраняются в этом браузере для администратора/проекта; они не меняют подписку. Проверь реальный тариф организации, проекты, оценку счёта и Spend Cap в Supabase Billing. Spend Cap не является универсальным пределом всех расходов."
      ],
      [
        "Fair Use deadline is a separate provider notice, not the quota reset or invoice date. Verify the actual notice with Supabase; do not assume switching plan removed it.",
        "Fair Use deadline — отдельное уведомление провайдера, а не сброс квоты и не дата счёта. Проверь актуальное уведомление в Supabase; смена тарифа не доказывает, что оно отменено."
      ],
      [
        "The top scale follows the manually selected current plan; an estimate is explicitly labeled when the fresh recorded quota does not match. The alternative scale is reference only. Snapshot warnings retain their date and forecasts retain the recorded quota. Before comparing, set the current plan.  Before downgrading, verify current organization/project limits, current and projected monthly usage, project count and feature differences, backup/restore coverage and expected next period. Leave headroom; one quiet day is not enough. Do not downgrade automatically.",
        "Верхняя шкала — выбранный вручную текущий тариф; если свежая записанная квота не совпадает, это явно помеченный расчёт. Нижняя шкала — справочное сравнение. Предупреждения сохраняют дату снимка, прогноз — записанную квоту. Для сравнения сначала укажи тариф.  Перед возвратом проверь реальные ограничения организации/проектов, текущий и прогнозный месячный расход, число проектов и отличия возможностей, покрытие бэкапов и восстановления, следующий период. Оставь запас; одного спокойного дня мало. Автоматически тариф не меняем."
      ]
    ]
  },
  {
    "title": [
      "What to send for troubleshooting",
      "Что прислать для диагностики"
    ],
    "rows": [
      [
        "Metric name, value/quota, percent, measurement/reset date, project or organization, history delta, exact symptom and time, whether a lesson/backup/release was running, and a short Network count/bytes summary if relevant. Redact personal data, tokens, cookies, connection strings and lesson content.",
        "Название метрики, значение/квота, процент, дата замера/сброса, проект или организация, изменение по истории, точный симптом и время, шёл ли урок/бэкап/релиз, при необходимости краткий Network-замер количества и байтов. Скрывай личные данные, токены, cookies, строки подключения и содержимое уроков."
      ],
      [
        "Safe first actions: refresh once, check timestamps, compare same-period evidence, reproduce on staging, create a focused issue. Do not run destructive cleanup, disable protections, alter quotas or change billing merely to make the dashboard green.",
        "Безопасные первые действия: один раз обновить, проверить даты, сравнить сопоставимые данные, воспроизвести на staging, создать отдельную задачу. Не запускай разрушительную очистку, не отключай защиту, не меняй квоты или тариф лишь ради зелёного экрана."
      ]
    ]
  }
];
function ppHealthFaqButton(page){
 const button=ppAdminEl('button','pp-admin-button pp-health-faq-button','?');
 button.type='button';
 const label=ppAdminTr('System Health FAQ','System Health — справка');
 button.title=label;button.setAttribute('aria-label',label);
 button.addEventListener('click',()=>{
  if(!ppAdminAuthorized()||!page.isConnected||document.getElementById('tab-system-health')?.classList.contains('hidden'))return;
  if(page.querySelector('.pp-health-faq-dialog'))return;
  const dialog=ppAdminEl('dialog','pp-admin-dialog pp-health-faq-dialog');
  dialog.setAttribute('aria-labelledby','pp-health-faq-title');
  const head=ppAdminEl('header','pp-health-faq-head');
  const title=ppAdminEl('h2','',label);title.id='pp-health-faq-title';
  const close=ppAdminEl('button','pp-admin-button pp-health-faq-close','×');close.type='button';
  close.setAttribute('aria-label',ppAdminTr('Close','Закрыть'));close.title=close.getAttribute('aria-label');
  close.addEventListener('click',()=>dialog.close());
  head.append(title,close);
  const body=ppAdminEl('div','pp-health-faq-body');
  body.append(ppAdminEl('p','pp-health-faq-intro',ppAdminTr('An operator guide: check the facts, find the cause, then fix it.','Памятка администратора: проверь факты, найди причину, затем исправляй.')));
  for(const [index,section] of ppHealthFaqSections.entries()){
   const detail=ppAdminEl('details','pp-health-faq-section');
   detail.open=index===0;
   detail.append(ppAdminEl('summary','',ppAdminTr(...section.title)));
   const list=ppAdminEl('ul');
   for(const pair of section.rows)list.append(ppAdminEl('li','',ppAdminTr(...pair)));
   detail.append(list);body.append(detail);
  }
  const sources=ppAdminEl('p','pp-health-faq-links');
  for(const [href,name] of [['https://supabase.com/dashboard/organizations',ppAdminTr('Supabase dashboard · Usage / Billing','Supabase · Usage / Billing')],['https://github.com/ttsnmrz-cmd/tutor-finance/issues/240','System Health #240'],['https://github.com/ttsnmrz-cmd/tutor-finance/issues/416',ppAdminTr('Capacity audit #416','Аудит нагрузки #416')],['https://github.com/ttsnmrz-cmd/tutor-finance/issues/370',ppAdminTr('Backup troubleshooting #370','Диагностика бэкапов #370')]]){
   const link=ppAdminEl('a','',name);link.href=href;link.target='_blank';link.rel='noopener noreferrer';sources.append(link);
  }
  body.append(sources);dialog.append(head,body);page.append(dialog);
  dialog.addEventListener('close',()=>{dialog.remove();if(button.isConnected)button.focus();},{once:true});
  dialog.addEventListener('click',event=>{if(event.target===dialog){const rect=dialog.getBoundingClientRect();if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)dialog.close();}});
  dialog.showModal();close.focus();
 });
 return button;
}

function ppAdminRenderHealth(panel) {
  if(!ppAdminAuthorized()){panel.replaceChildren();return;}
  const snapshot = ppAdminState.health?.owner===window.currentUser.id?ppAdminState.health:null;
  if(snapshot?.loading&&!snapshot.data&&typeof ppShowContentSkeleton==='function'){ppShowContentSkeleton(panel,'health');return;}
  const header = ppAdminEl('div','pp-admin-heading pp-health-heading');
  const title = ppAdminEl('h2','',ppAdminTr('System Health','Состояние системы'));
  title.tabIndex = -1;
  const actions = ppAdminEl('div','pp-admin-actions pp-health-header-actions');
  const refresh = ppAdminButton(ppAdminTr('Refresh','Обновить'),()=>ppAdminLoadHealth(true),'primary');
  refresh.disabled = !!snapshot?.loading;
  actions.append(ppHealthHistoryActions(snapshot),refresh);
  const headingInfo=ppAdminEl('div','pp-health-heading-info');
  headingInfo.append(title);
  header.append(headingInfo,actions);
  const dashboard = ppAdminEl('div','pp-health-dashboard');
  const grid = ppAdminEl('div','pp-health-grid');
  const billing=ppHealthBillingRead();
  for (const idx of [1,0,2,3]) {
    const [label,metrics] = ppHealthGroups[idx];
    const card = ppAdminEl('section','pp-admin-chart pp-health-card'+(idx===1?' quota':''));
    const list = ppAdminEl('dl','');
    const days=snapshot?.historyDays??1;
    for (const metric of metrics) list.append(ppHealthRow(snapshot?.data,metric,snapshot?.history,days,billing.compare,billing.plan));
    const heading=ppAdminEl('h3','',ppAdminTr(...label));
    if(idx===1){
      const toolbar=ppAdminEl('div','pp-health-quota-heading'),period=ppAdminEl('div','pp-health-period');
      period.setAttribute('role','group');period.setAttribute('aria-label',ppAdminTr('History comparison period','Период сравнения истории'));
      for(const value of [1,7,30]){
        const b=ppAdminButton(value===1?'24 '+ppAdminTr('h','ч'):value+' '+ppAdminTr('d','д'),()=>{
          if(!snapshot||!ppAdminAuthorized()||ppAdminState.health!==snapshot)return;
          snapshot.historyDays=value;ppHealthRenderPage();
          panel.querySelector('.pp-health-period button[data-days="'+value+'"]')?.focus();
        });
        b.dataset.days=String(value);b.setAttribute('aria-pressed',String(days===value));b.disabled=!snapshot;
        period.append(b);
      }
      toolbar.append(heading,period);card.append(toolbar,list);
    }else card.append(heading,list);
    grid.append(card);
  }
  const status = ppAdminEl('p','pp-admin-muted pp-health-refresh-status',snapshot?.error
    ? ppAdminTr('Could not refresh data. Showing the last available values.','Не удалось обновить данные. Показаны последние доступные значения.')
    : snapshot?.loading ? ppAdminTr('Loading…','Загрузка…') : '');
  status.setAttribute('role','status');
  status.setAttribute('aria-live','polite');
  headingInfo.append(status);
  header.setAttribute('aria-busy',String(!!snapshot?.loading));
  const summaryPanel=ppAdminEl('div','pp-health-summary-panel');
  summaryPanel.append(ppHealthBillingBar(snapshot?.data,billing),ppHealthOverview(snapshot?.data,billing.plan,billing.fairCleared));
  dashboard.append(summaryPanel,grid);
  const page=ppAdminEl('div','pp-health-page');
  actions.append(ppHealthFaqButton(page));
  page.append(header,dashboard);
  page.addEventListener('click',event=>{
    if (!event.target.closest('.pp-health-info,.pp-health-billing-help')) page.querySelectorAll('.pp-health-info[open],.pp-health-billing-help[open]').forEach(x=>x.open=false);
    if (!event.target.closest('.pp-health-history-more')) page.querySelectorAll('.pp-health-history-more[open]').forEach(x=>x.open=false);
  });
  page.addEventListener('keydown',event=>{
    if(event.key==='Escape') page.querySelectorAll('.pp-health-info[open],.pp-health-history-more[open],.pp-health-billing-help[open]').forEach(x=>{x.querySelector('summary').focus();x.open=false;});
  });
  panel.replaceChildren(page);
  // A single scoped outside-pointer listener, cleaned up on page replacement.
  const closeOutside=event=>{
    if(!page.isConnected){document.removeEventListener('pointerdown',closeOutside,true);return;}
    for(const overlay of page.querySelectorAll('.pp-health-history-more[open],.pp-health-info[open],.pp-health-billing-help[open]')) if(!overlay.contains(event.target)) overlay.open=false;
  };
  document.addEventListener('pointerdown',closeOutside,true);
  const cleanup=new MutationObserver(()=>{
    if(!page.isConnected){document.removeEventListener('pointerdown',closeOutside,true);cleanup.disconnect();}
  });
  cleanup.observe(panel,{childList:true});

}

// Render the separate route, not the teacher-management dashboard. Never
// render another account's cached observations or request data while hidden.
function ppHealthRenderPage() {
  ppHealthSidebarRender();
  const panel=document.getElementById('platform-system-health-content');
  if(!panel)return;
  if(!ppAdminAuthorized()){panel.replaceChildren();return;}
  if(document.getElementById('tab-system-health')?.classList.contains('hidden'))return;
  ppAdminRenderHealth(panel);
}
async function ppAdminLoadHealth(force = false) {
  const panel=document.getElementById('platform-system-health-content');
  if(!panel)return;
  if(!ppAdminAuthorized()){ppAdminReset();return;}
  if(document.getElementById('tab-system-health')?.classList.contains('hidden'))return;
  const owner = window.currentUser.id;
  const previous = ppAdminState.health?.owner === owner ? ppAdminState.health : null;
  if (previous?.loading || (!force && previous?.loadedAt && Date.now() - previous.loadedAt < ppHealthCacheMs)) {
    ppHealthRenderPage();
    return;
  }
  const snapshot = {owner, data:previous?.data, loadedAt:previous?.loadedAt, history:previous?.history, historyExport:previous?.historyExport, historyDays:previous?.historyDays??1, loading:true};
  ppAdminState.health = snapshot;
  ppHealthRenderPage();
  try {
    let {data,error} = await supabaseClient.rpc('get_platform_system_health_with_history');
    if(error?.code==='PGRST202') ({data,error}=await supabaseClient.rpc('get_platform_system_health'));
    if (error || !data?.measured_at) throw error || Error('Invalid system health response');
    if(data.daily_history && typeof data.daily_history==='object'){
      const archive=ppHealthHistoryNormalize({version:1,project:ppHealthProject(),series:data.daily_history},ppHealthProject());
      snapshot.history={...archive,server:true};
    }
    snapshot.data = data;
    snapshot.loadedAt = Date.now();
    ppHealthSidebarAccept(data,snapshot.history,owner);
  } catch (error) {
    snapshot.error = true;
    if (error?.code === '42501' || Number(error?.status) === 401 || Number(error?.status) === 403) {
      snapshot.data = null;
      snapshot.history = null;
      snapshot.historyExport = null;
      snapshot.loadedAt = null;
      if(ppHealthSidebarSnapshot?.owner===owner)ppHealthSidebarReset();
    }
  } finally {
    snapshot.loading = false;
    if (ppAdminAuthorized() && window.currentUser.id === owner && ppAdminState.health === snapshot) ppHealthRenderPage();
  }
}
+ppAdminFmt(prefs.cost)+'/'+ppAdminTr('mo','мес.'):'');
 summary.append(planBadge);
 if(prefs.plan==='Pro'){
  const days=ppHealthRenewalDays(prefs.renewal);
  const reminder=days===null?ppAdminTr('Set next invoice date','Укажи дату следующего счёта'):days<0?ppAdminTr('Verify next invoice date','Уточни дату следующего счёта'):days===0?ppAdminTr('Invoice today','Счёт сегодня'):ppAdminTr('Next invoice in ','До счёта ')+days+' '+ppAdminTr('d','дн.');
  const msg=ppAdminEl('span','pp-health-billing-reminder',reminder);
  if(days!==null&&days<=3)msg.dataset.due='true';
  if(prefs.renewal)msg.title=prefs.renewal;
  summary.append(msg);
  if(prefs.spend!=='unknown')summary.append(ppAdminEl('span','pp-admin-muted','Spend Cap '+(prefs.spend==='on'?'ON':'OFF')));
 }
 const compare=ppAdminEl('label','pp-health-billing-field pp-health-toggle-field');
 const ref=ppAdminEl('input','pp-health-toggle');ref.type='checkbox';ref.setAttribute('role','switch');ref.checked=prefs.compare!=='none';ref.disabled=prefs.plan==='unknown';ref.dataset.healthCompare='true';
 compare.append(ppAdminEl('span','',ppAdminTr('Compare plans','Сравнить тарифы')),ref);
 const help=ppAdminEl('details','pp-health-billing-help');
 const helpIcon=ppAdminEl('summary','','ⓘ');
 helpIcon.setAttribute('aria-label',ppAdminTr('How billing comparison works','Как работает сравнение тарифов'));
 const note=ppAdminEl('div','pp-health-billing-note',prefs.plan==='unknown'?ppAdminTr('Set the current plan in Billing settings to compare. Recorded snapshot shown.','Укажи текущий тариф в настройках для сравнения. Сейчас показан снимок.'):ppAdminTr('Top: current plan; estimated if not verified by matching fresh quota. Bottom: alternative plan. Snapshot warnings and forecasts use recorded quota.','Сверху — текущий тариф; расчёт, если свежая квота не совпадает. Снизу — другой тариф. Предупреждения по снимку и прогнозы используют записанную квоту.'));
 helpIcon.title=note.textContent;
 const explanation=ppAdminEl('p','pp-admin-muted',ppAdminTr('Saved in this browser only. Enter the estimate and date shown in Supabase Billing. No subscription changes or payment access.','Настройки сохраняются только в этом браузере. Введи оценку и дату из Supabase Billing. Подписку и оплату не меняем.'));
 note.append(explanation);help.append(helpIcon,note);
 help.addEventListener('keydown',event=>{if(event.key==='Escape'){help.open=false;helpIcon.focus();}});
 const settings=ppAdminEl('details','pp-health-billing-settings');
 const caption=ppAdminEl('summary','',ppAdminTr('Settings','Настройки'));caption.title=ppAdminTr('Billing settings','Настройки тарифа');
 const form=ppAdminEl('form','pp-health-billing-form');
 const field=(title,input)=>{const label=ppAdminEl('label','pp-health-billing-field');label.append(ppAdminEl('span','',title),input);return label;};
 const plan=ppAdminEl('input');plan.type='hidden';plan.name='plan';plan.value=prefs.plan;
 const planToggle=ppAdminEl('input','pp-health-toggle pp-health-plan-toggle');planToggle.type='checkbox';planToggle.dataset.healthPlan='true';
 planToggle.setAttribute('aria-label',ppAdminTr('Current plan: Free or Pro (manual)','Текущий тариф: Free или Pro (вручную)'));
 const planSwitch=ppAdminEl('label','pp-health-toggle-field pp-health-plan-switch');
 const freeLabel=ppAdminEl('span','','Free'),proLabel=ppAdminEl('span','','Pro');
 const planStatus=ppAdminEl('span','pp-admin-muted pp-health-plan-status');planStatus.setAttribute('aria-live','polite');
 const planGroup=ppAdminEl('div','pp-health-plan-field');
 function renderPlan(){
  const unknown=plan.value==='unknown';
  planToggle.checked=plan.value==='Pro';planToggle.indeterminate=unknown;
  if(unknown)planToggle.removeAttribute('role');else planToggle.setAttribute('role','switch');
  freeLabel.dataset.selected=String(plan.value==='Free');proLabel.dataset.selected=String(plan.value==='Pro');
  planStatus.textContent=unknown?ppAdminTr('Not set','Не указан'):'';
  planStatus.hidden=!unknown;
 }
 planToggle.addEventListener('change',()=>{plan.value=planToggle.checked?'Pro':'Free';renderPlan();});
 planSwitch.append(freeLabel,planToggle,proLabel);
 planGroup.append(ppAdminEl('span','',ppAdminTr('Current plan (manual)','Текущий тариф (вручную)')),planSwitch,planStatus,plan);
 renderPlan();
 const spend=ppAdminEl('input');spend.type='hidden';spend.name='spend';spend.value=prefs.spend;
 const spendToggle=ppAdminEl('input','pp-health-toggle');spendToggle.type='checkbox';spendToggle.dataset.healthSpend='true';
 const spendField=field('Spend Cap',spendToggle);spendField.classList.add('pp-health-toggle-field');
 const spendGroup=ppAdminEl('div','pp-health-spend-field');
 const spendStatus=ppAdminEl('span','pp-admin-muted pp-health-spend-status');spendStatus.setAttribute('aria-live','polite');
 const spendReset=ppAdminEl('button','pp-health-spend-reset',ppAdminTr('Reset','Сбросить'));spendReset.type='button';spendReset.title=ppAdminTr('Mark Spend Cap as not checked','Отметить Spend Cap как непроверенный');spendReset.setAttribute('aria-label',spendReset.title);
 function renderSpend(){
  const unknown=spend.value==='unknown';
  spendToggle.checked=spend.value==='on';spendToggle.indeterminate=unknown;
  if(unknown)spendToggle.removeAttribute('role');else spendToggle.setAttribute('role','switch');
  spendStatus.textContent=unknown?ppAdminTr('Not checked','Не проверен'):spend.value==='on'?'ON':'OFF';
  spendReset.hidden=unknown;
 }
 spendToggle.addEventListener('change',()=>{spend.value=spendToggle.checked?'on':'off';renderSpend();});
 spendReset.addEventListener('click',()=>{spend.value='unknown';renderSpend();spendToggle.focus();});
 spendGroup.append(spendField,spendStatus,spendReset,spend);renderSpend();
 const cost=document.createElement('input');cost.type='number';cost.name='cost';cost.min='0';cost.max='100000';cost.step='0.01';cost.placeholder='35';cost.value=prefs.cost===null?'':String(prefs.cost);
 const renewal=document.createElement('input');renewal.type='date';renewal.name='renewal';renewal.value=prefs.renewal;
 form.append(planGroup,spendGroup,field(ppAdminTr('Estimated USD / month','Оценка USD / мес.'),cost),field(ppAdminTr('Next invoice date (Billing)','Дата следующего счёта (Billing)'),renewal));
 const fairKey=ppHealthFairKey(data);
 const fairAck=ppAdminEl('input');fairAck.type='checkbox';fairAck.dataset.healthFairAck='true';fairAck.checked=!!fairKey&&prefs.fairCleared===fairKey;
 if(fairKey){
  const fairField=ppAdminEl('label','pp-health-fair-confirm');
  fairField.append(fairAck,ppAdminEl('span','',ppAdminTr('Supabase has confirmed closure of the recorded Fair Use notice','Supabase подтвердил закрытие уведомления Fair Use')+' · '+ppHealthDateShort(data.observations.fair_use.event_at)));
  fairField.title=ppAdminTr('Only check after verifying in Supabase. Uncheck to show the recorded notice again. A new snapshot is not hidden.','Отмечай только после проверки в Supabase. Сними отметку, чтобы снова показать уведомление. Новый снимок не скрывается.');
  form.append(fairField);
 }
 const link=ppAdminEl('a','pp-health-billing-link',ppAdminTr('Supabase billing ↗','Тариф и оплата Supabase ↗'));link.href='https://supabase.com/dashboard/organizations';link.target='_blank';link.rel='noopener noreferrer';link.title=ppAdminTr('Open Supabase dashboard, choose your organization and Billing','Открыть Supabase, выбрать организацию и Billing');
 const save=ppAdminEl('button','pp-admin-button primary',ppAdminTr('Save','Сохранить'));save.type='submit';
 const err=ppAdminEl('span','pp-admin-muted');err.setAttribute('role','status');
 const actions=ppAdminEl('div','pp-health-billing-actions');actions.append(link,err,save);form.append(actions);
 function commit(next){
  if(!ppHealthBillingWrite(next)){err.textContent=ppAdminTr('Could not save browser settings','Не удалось сохранить настройки браузера');settings.open=true;return;}
  ppHealthRenderPage();
 }
 ref.addEventListener('change',()=>commit({...prefs,compare:ref.checked?(prefs.plan==='Pro'?'Free':'Pro'):'none'}));
 form.addEventListener('submit',event=>{event.preventDefault();if(!form.reportValidity())return;commit({...prefs,plan:plan.value,compare:plan.value!=='unknown'&&prefs.plan==='unknown'?true:prefs.compare,cost:cost.value===''?null:Number(cost.value),renewal:renewal.value,spend:spend.value,fairCleared:fairKey?(fairAck.checked?fairKey:''):prefs.fairCleared});});
 settings.append(caption,form);wrap.append(summary,compare,help,settings);
 return wrap;
}


/* Admin-only sidebar status. Small stored-observation read, no full resource scan. */
let ppHealthSidebarSnapshot=null,ppHealthSidebarRequest=null,ppHealthSidebarTimer=null;
const ppHealthSidebarRefreshMs=15*60*1000;
function ppHealthSidebarReset(){
 ppHealthSidebarSnapshot=null;ppHealthSidebarRequest=null;
 if(ppHealthSidebarTimer!==null){clearTimeout(ppHealthSidebarTimer);ppHealthSidebarTimer=null;}
 document.querySelector('[data-health-sidebar-alerts]')?.remove();
}
function ppHealthSidebarProblems(data,history,now=Date.now(),plan='unknown',fairCleared=''){
 const problems=[];
 for(const metric of ppHealthGroups.flatMap(group=>group[1])){
  let m=ppHealthModel(data,metric,now);
  // Daily stored resources retain their own real sample time.
  if(m.source==='postgres'||m.source==='storage'){
   const point=history?.series?.[m.id]?.at(-1);
   if(point&&ppHealthNumber(data?.[m.id])===null)m={...m,row:point,state:ppHealthStatus(point,m.kind,now)};
  }
  if(['warning','critical','exceeded','overdue'].includes(m.badgeStatus)){
   const current=ppHealthCurrentPlan(data,m,plan),snapshotOnly=!!current&&!current.matches;
   problems.push({level:snapshotOnly||m.badgeStatus==='warning'?'warning':'critical',label:m.label+' · '+(snapshotOnly?ppHealthSnapshotLabel(m)+' · '+ppAdminTr('Verify current quota','Уточни текущую квоту'):ppHealthAlertText(m))});
  }
  const estimate=ppHealthCurrentPlan(data,m,plan);
  if(estimate&&!estimate.matches&&estimate.state==='current'&&['warning','critical','exceeded'].includes(estimate.quota?.status))problems.push({level:'warning',label:m.label+' · '+plan+' · '+ppAdminTr('Estimate','Расчёт')+' '+ppHealthPercent(estimate.quota.percent)+' · '+ppAdminTr('Verify current quota','Уточни текущую квоту')});
  if(ppHealthHistoryIds.includes(m.id)&&ppHealthTrend(m,history,now,1).anomaly)problems.push({level:'warning',label:m.label+' · '+ppAdminTr('Unusual growth','Необычный рост')});
 }
 const fair=data?.observations?.fair_use;
 if(ppHealthFairVisible(data,fairCleared)){
  const left=Date.parse(fair.event_at)-now;
  if(left<=3*ppHealthDay)problems.push({level:left<=0?'critical':'warning',label:ppAdminTr('Fair Use deadline','Срок Fair Use')+' · '+ppHealthDateShort(fair.event_at)+(ppHealthStatus(fair,'date',now)==='stale'?' · '+ppAdminTr('last known','по последнему замеру'):'')});
 }
 return problems;
}
function ppHealthSidebarRender(now=new Date()){
 const old=document.querySelector('[data-health-sidebar-alerts]');
 if(!ppAdminAuthorized()){old?.remove();return;}
 const anchor=document.querySelector('[data-platform-admin-sidebar]');
 if(!anchor||anchor.hidden){old?.remove();return;}
 const owner=window.currentUser.id,s=ppHealthSidebarSnapshot?.owner===owner?ppHealthSidebarSnapshot:null;
 const billing=ppHealthBillingRead();
 const problems=s?.data?ppHealthSidebarProblems(s.data,s.history,now.getTime(),billing.plan,billing.fairCleared):[];
 const days=billing.plan==='Pro'?ppHealthRenewalDays(billing.renewal,now):null;
 const items=[];
 if(problems.length)items.push({type:'health',level:problems.some(p=>p.level==='critical')?'critical':'warning',label:problems.map(p=>p.label).join('\n')+(s?.error?'\n'+ppAdminTr('Latest check failed','Последняя проверка не удалась'):'')});
 else if(s?.error)items.push({type:'health',level:'unknown',label:ppAdminTr('Monitoring status unavailable','Статус мониторинга недоступен')});
 if(days!==null&&days<=3)items.push({type:'billing',level:'warning',label:days<0?ppAdminTr('Verify next invoice date','Уточни дату следующего счёта'):days===0?ppAdminTr('Supabase invoice today','Счёт Supabase сегодня'):ppAdminTr('Supabase invoice in ','Счёт Supabase через ')+days+' '+ppAdminTr('d','дн.')});
 if(!items.length){old?.remove();return;}
 const wrap=old||ppAdminEl('div','pp-health-sidebar-alerts');
 wrap.dataset.healthSidebarAlerts='true';
 wrap.setAttribute('aria-label',ppAdminTr('System alerts','Системные предупреждения'));
 const signature=JSON.stringify(items);
 if(wrap.dataset.signature===signature)return;
 wrap.dataset.signature=signature;wrap.replaceChildren();
 for(const item of items){
  const button=ppAdminEl('button','pp-health-sidebar-alert');
  button.type='button';button.dataset.alertType=item.type;button.dataset.severity=item.level;
  button.title=item.label;button.setAttribute('aria-label',item.label);
  const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');
  icon.setAttribute('viewBox','0 0 24 24');icon.setAttribute('fill','none');icon.setAttribute('stroke','currentColor');icon.setAttribute('stroke-width','1.8');icon.setAttribute('stroke-linecap','round');icon.setAttribute('stroke-linejoin','round');icon.setAttribute('aria-hidden','true');
  for(const d of item.type==='health'?['M10.3 3.9 2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z','M12 9v4','M12 17h.01']:['M3 5h18v14H3z','M3 9h18','M7 15h3']){
   const path=document.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d',d);icon.append(path);
  }
  button.append(icon);
  button.addEventListener('click',()=>{if(!ppAdminAuthorized())return;const side=document.querySelector('[data-platform-health-sidebar]');if(side&&!side.hidden)side.click();});
  wrap.append(button);
 }
 if(!old)anchor.before(wrap);
}
function ppHealthSidebarSchedule(){
 if(ppHealthSidebarTimer!==null)clearTimeout(ppHealthSidebarTimer);
 if(!ppAdminAuthorized()){ppHealthSidebarTimer=null;return;}
 // Local-only calendar/backup age refresh at most once per minute; never calls RPC.
 ppHealthSidebarTimer=setTimeout(()=>{ppHealthSidebarTimer=null;ppHealthSidebarRender();ppHealthSidebarSchedule();},60000);
}
function ppHealthSidebarAccept(data,history,owner){
 if(!ppAdminAuthorized()||window.currentUser.id!==owner)return;
 ppHealthSidebarSnapshot={owner,data,history,checkedAt:Date.now(),error:false};
 ppHealthSidebarRender();ppHealthSidebarSchedule();
}
async function ppHealthSidebarRefresh(){
 if(!ppAdminAuthorized())return;
 const owner=window.currentUser.id;
 ppHealthSidebarRender();ppHealthSidebarSchedule();
 if(ppHealthSidebarRequest?.owner===owner||ppHealthSidebarSnapshot?.owner===owner&&Date.now()-ppHealthSidebarSnapshot.checkedAt<ppHealthSidebarRefreshMs)return;
 const token={owner,startedAt:Date.now()};ppHealthSidebarRequest=token;
 try{
  const {data,error}=await supabaseClient.rpc('get_platform_health_sidebar');
  if(error||!data?.observations)throw error||Error('Invalid alert snapshot');
  if(ppHealthSidebarRequest!==token||!ppAdminAuthorized()||window.currentUser.id!==owner)return;
  const history=data.daily_history?{...ppHealthHistoryNormalize({version:1,project:ppHealthProject(),series:data.daily_history},ppHealthProject()),server:true}:null;
  // Do not replace a newer full snapshot received while this request was running.
  if(ppHealthSidebarSnapshot?.checkedAt>token.startedAt)return;
  ppHealthSidebarAccept(data,history,owner);
 }catch(e){
  if(ppHealthSidebarRequest!==token||!ppAdminAuthorized()||window.currentUser.id!==owner)return;
  if(e?.code==='42501'||Number(e?.status)===401||Number(e?.status)===403){ppHealthSidebarReset();return;}
  const previous=ppHealthSidebarSnapshot?.owner===owner?ppHealthSidebarSnapshot:null;
  ppHealthSidebarSnapshot={...previous,owner,checkedAt:Date.now(),error:true};
  ppHealthSidebarRender();
 }finally{if(ppHealthSidebarRequest===token)ppHealthSidebarRequest=null;}
}

function ppHealthRow(data,metric,history,days=1,compare='none',plan='unknown') {
  const m = ppHealthModel(data,metric);
  const {id,kind,source,row,state,quota,badgeStatus} = m;
  const format = kind === 'bytes' ? value=>ppHealthBytes(value,source) : ppAdminFmt;
  const observed = state === 'unavailable' ? '—' : kind === 'date' ? ppHealthDateShort(row.event_at) : format(row.value);
  const item = ppAdminEl('div','pp-health-row');
  item.dataset.metric = id;
  const dd = ppAdminEl('dd','pp-health-value');
  const current=ppHealthCurrentPlan(data,m,plan);
  const primaryValue=current?(!current.limit||current.state==='unavailable'?'—':format(current.value)):observed;
  dd.append(ppAdminEl('strong','pp-health-number',primaryValue));
  if(current&&!current.matches){
    const line=ppAdminEl('div','pp-health-line');
    const valid=!!current.quota&&current.state!=='unavailable';
    if(!current.limit){
      line.append(ppAdminEl('span','pp-health-limit',plan+' · '+ppAdminTr('Disk usage not available','Нет данных об использовании диска')));
      dd.append(line,ppAdminEl('div','pp-health-reference-note',current.note));
    }else{
      line.append(ppAdminEl('span','pp-health-limit',plan+' · '+ppAdminTr('of','из')+' '+format(current.limit)),ppAdminEl('span','pp-health-percent',valid?ppHealthPercent(current.quota.percent):'—'));
      const bar=ppAdminEl('div','pp-health-progress'+(!valid?' pp-health-empty-progress':''));
      bar.dataset.status=valid?current.quota.status:'unavailable';bar.setAttribute('aria-hidden','true');
      const fill=ppAdminEl('i');fill.style.width=(valid?Math.min(100,current.quota.percent):0)+'%';bar.append(fill);
      dd.append(line,bar);
      const note=[ppAdminTr('Estimate','Расчёт'),current.note,current.state==='stale'?ppAdminTr('Stale sample','Устаревший замер'):current.state==='unavailable'?ppAdminTr('Unavailable','Нет данных'):''].filter(Boolean).join(' · ');
      dd.append(ppAdminEl('div','pp-health-reference-note',note));
      if(valid)dd.append(ppHealthBadge(current.quota.status,ppAdminTr('Estimate: ','Расчёт: ')+ppAdminTr(...ppHealthLabels[current.quota.status])));
    }
    const snapshot=ppAdminEl('div','pp-health-recorded-note',ppHealthSnapshotLabel(m)+(state!=='unavailable'?' · '+observed:'')+(ppHealthNumber(row?.quota)>0?' '+ppAdminTr('of','из')+' '+format(row.quota):''));
    snapshot.dataset.snapshotStatus=m.badgeStatus||'unavailable';dd.append(snapshot);
  }else if (source === 'usage') {
    const line = ppAdminEl('div','pp-health-line');
    const percent = quota && state !== 'unavailable' ? ppHealthPercent(quota.percent) : '—';
    line.append(ppAdminEl('span','pp-health-limit',(current?plan+' · ':ppAdminTr('Snapshot · ','Снимок · '))+ppAdminTr('of','из')+' '+(ppHealthNumber(row?.quota)>0?format(row.quota):'—')),
      ppAdminEl('span','pp-health-percent',percent));
    dd.append(line);
    const bar = ppAdminEl('div','pp-health-progress'+(!quota||state==='unavailable'?' pp-health-empty-progress':''));
    bar.setAttribute('aria-hidden','true');
    bar.dataset.status = state==='unavailable'?'unavailable':state==='stale'&&badgeStatus==='stale'?'stale':quota?.status||state;
    const fill = ppAdminEl('i');
    fill.style.width = (quota && state !== 'unavailable' ? Math.min(100,quota.percent) : 0)+'%';
    bar.append(fill);
    dd.append(bar);
  }
  if (badgeStatus&&(!current||current.matches)) dd.append(ppHealthBadge(badgeStatus,ppHealthAlertText(m)));
  const reference=compare!==plan?ppHealthComparisonLine(data,m,compare,format):null;
  if(state==='stale'&&badgeStatus!=='stale'&&(!current||current.matches)){
    dd.append(ppAdminEl('div','pp-admin-muted',ppAdminTr('Stale','Устарело')+' · '+ppAdminDate(row?.measured_at)));
  }
  const info = ppAdminEl('details','pp-health-info');
  const summary = ppAdminEl('summary','','ⓘ');
  summary.setAttribute('aria-label',ppAdminTr('Details: ','Подробнее: ')+m.label);
  const tooltip = ppAdminEl('div','pp-health-tooltip');
  const facts = [ppAdminTr(...ppHealthSources[source]),ppAdminTr('Updated','Обновлено')+': '+ppAdminDate(row?.measured_at)];
  if (source === 'usage') facts.push(ppAdminTr('Resets','Сброс')+': '+ppAdminDate(row?.reset_at),ppAdminTr('Recorded quota','Квота по снимку')+': '+(ppHealthNumber(row?.quota)>0?format(row.quota):'—'));
  if (kind === 'date') facts.push(ppAdminTr('Event','Дата события')+': '+ppAdminDate(row?.event_at));
  if (kind === 'bytes' && state !== 'unavailable' && ppHealthNumber(row?.value)!==null) facts.push(ppAdminFmt(row.value)+' B');
  for (const fact of facts) tooltip.append(ppAdminEl('div','',fact));
  info.append(summary,tooltip);
  // Informational disclosure: hover/focus to read, native activation for touch.
  let hover=false, pointerFocus=false;
  info.addEventListener('pointerenter',event=>{
    if(event.pointerType==='mouse'){hover=true;info.open=true;}
  });
  info.addEventListener('pointerleave',event=>{
    if(event.pointerType==='mouse'){hover=false;info.open=false;}
  });
  summary.addEventListener('pointerdown',()=>{pointerFocus=true;});
  summary.addEventListener('focus',()=>{
    if(!pointerFocus)info.open=true;
    pointerFocus=false;
  });
  summary.addEventListener('blur',()=>{pointerFocus=false;if(!hover)info.open=false;});
  summary.addEventListener('click',event=>{
    if(hover && event.detail>0){event.preventDefault();info.open=true;}
  });
  info.addEventListener('focusout',event=>{
    if(!info.contains(event.relatedTarget)){if(!hover)info.open=false;}
  });
  info.addEventListener('toggle',()=>{
    if(info.open) for(const other of item.closest('.pp-health-dashboard')?.querySelectorAll('.pp-health-info[open]') || []) if(other!==info) other.open=false;
  });
  // Details must be inside the description for valid dl markup.
  dd.append(info);
  const trend=ppHealthHistoryIds.includes(id)?ppHealthTrendDetails(m,format,history,days):null;
  if(reference){
    item.classList.add('pp-health-split');
    const lower=ppAdminEl('div','pp-health-comparison-section');
    lower.append(reference);
    if(trend)lower.append(trend);
    dd.append(lower);
  }else if(trend)dd.append(trend);
  item.append(ppAdminEl('dt','',m.label),dd);
  return item;
}

function ppHealthOverview(data,plan='unknown',fairCleared='') {
  const top = ppAdminEl('div','pp-health-top');
  const alerts = ppAdminEl('section','pp-health-alerts');
  const fair = ppAdminEl('section','pp-health-fair');
  const showFair=ppHealthFairVisible(data,fairCleared);
  const metrics = ppHealthGroups.flatMap(g=>g[1]).concat(showFair?[ppHealthFair]:[]).map(m=>ppHealthModel(data,m));
  const problems = metrics.filter(m=>['critical','exceeded','overdue','warning'].includes(m.badgeStatus));
  const snapshotOnly=m=>{const current=ppHealthCurrentPlan(data,m,plan);return !!current&&!current.matches;};
  const critical = problems.filter(m=>m.badgeStatus!=='warning'&&!snapshotOnly(m));
  const estimates=metrics.flatMap(m=>{const c=ppHealthCurrentPlan(data,m,plan);return c&&!c.matches&&c.state==='current'&&['warning','critical','exceeded'].includes(c.quota?.status)?[{m,c}]:[];});
  const unknown = metrics.filter(m=>m.state==='stale'||m.state==='unavailable').length;
  const hasWarnings=problems.length||estimates.length;
  alerts.dataset.severity = critical.length?'critical':hasWarnings?'warning':'normal';
  const label=critical.length?ppAdminTr('Requires attention','Требует внимания'):hasWarnings?ppAdminTr('Warnings','Предупреждения'):unknown?ppAdminTr('Incomplete monitoring data','Неполные данные мониторинга'):ppAdminTr('No current quota or backup alerts','Нет актуальных предупреждений о квотах и копиях');
  alerts.setAttribute('aria-label',label);
  const icon=ppAdminEl('span','pp-health-alert-icon',hasWarnings?'!':'i');
  icon.setAttribute('aria-hidden','true');icon.title=label;
  const list = ppAdminEl('div','pp-health-alert-list');
  if(!hasWarnings)list.append(ppAdminEl('span','pp-health-alert-normal',label));
  alerts.append(icon);
  for (const m of [...critical,...problems.filter(m=>!critical.includes(m))]) {
    const value = m.quota?' · '+ppHealthPercent(m.quota.percent):'';
    list.append(ppAdminEl('span','',m.label+(snapshotOnly(m)?' · '+ppHealthSnapshotLabel(m)+' · '+ppAdminTr('Verify current quota','Уточни текущую квоту'):value+' · '+ppHealthAlertText(m))));
  }
  for(const {m,c} of estimates)list.append(ppAdminEl('span','',m.label+' · '+c.plan+' · '+ppAdminTr('Estimate','Расчёт')+' '+ppHealthPercent(c.quota.percent)+' · '+ppAdminTr('Verify current quota','Уточни текущую квоту')));
  if (unknown) list.append(ppAdminEl('span','pp-admin-muted',ppAdminTr('Stale or unavailable: ','Устарело или нет данных: ')+unknown));
  alerts.append(list);
  top.append(alerts);
  if(showFair){
    const dl=ppAdminEl('dl','');
    dl.append(ppHealthRow(data,ppHealthFair));
    fair.append(dl);top.append(fair);
  }
  return top;
}


/* Static operator guide: no requests, no mutations, no credentials. */
const ppHealthFaqSections = [
  {
    "title": [
      "Start here: daily check",
      "С чего начать: ежедневная проверка"
    ],
    "rows": [
      [
        "1. Open System Health → Refresh. Read the top alert banner first, then the measurement date and billing reset on the affected metric.",
        "1. Открой System Health → Обновить. Сначала посмотри верхний блок предупреждений, затем дату замера и дату сброса периода у проблемной метрики."
      ],
      [
        "2. Open the metric history and compare 24 h / 7 d / 30 d. Is the growth sudden, sustained, or explained by a lesson, backup or release? Write down the value, timestamp and project.",
        "2. Открой историю метрики и сравни 24 ч / 7 д / 30 д. Рост резкий, постоянный или объясняется уроком, бэкапом либо релизом? Запиши значение, время и проект."
      ],
      [
        "3. In Supabase, verify the same organization and billing period in Usage/Billing; for project-specific investigation use the project's reports. Refresh does not itself fetch fresh provider billing observations.",
        "3. В Supabase проверь ту же организацию и расчётный период в Usage/Billing; для диагностики конкретного проекта используй его отчёты. Обновить здесь не означает автоматически получить свежие биллинговые данные Supabase."
      ],
      [
        "4. If there is a real problem, record a small reproducible scenario (idle, opening a page, lesson, backup) and compare before/after. Investigate on staging first; do not make a production change from one red number.",
        "4. Если проблема реальна, зафиксируй короткий воспроизводимый сценарий (простой, открытие страницы, урок, бэкап) и сравни до/после. Сначала диагностика на staging; не меняй production из-за одного красного числа."
      ]
    ]
  },
  {
    "title": [
      "Colors, dates and sidebar icons",
      "Цвета, даты и иконки в меню"
    ],
    "rows": [
      [
        "Below 60%: within quota; 60–<80%: warning; 80–<100%: critical; 100% or more: quota exceeded. These are ProfiProfit attention thresholds, not a guarantee of an outage or charge.",
        "До 60% — в пределах квоты; 60–<80% — внимание; 80–<100% — критично; от 100% — квота превышена. Это пороги внимания ProfiProfit, а не гарантия сбоя или списания денег."
      ],
      [
        "Stale means older than 48 hours or the recorded billing period has ended. A last-known red alert can remain visible; check the new Usage data before deciding it is still an overage. — means no data, not zero.",
        "Устарело — замер старше 48 часов или записанный расчётный период закончился. Последний красный алерт может оставаться; проверь свежие Usage-данные, прежде чем считать превышение актуальным. — означает нет данных, а не ноль."
      ],
      [
        "Triangle: quota/backup alert, unusual growth or unavailable check; card: invoice due within three days or date needs verification. Click to open System Health. Status is checked on admin sign-in/focus, at most once per 15 min, not continuously; the invoice date is checked locally.",
        "Треугольник — квота, бэкап, необычный рост или недоступная проверка; карточка — до счёта три дня или меньше либо дату пора уточнить. Клик открывает System Health. Статус проверяется при входе/возврате во вкладку администратора не чаще раза в 15 мин, а не непрерывно; дата счёта проверяется локально."
      ],
      [
        "No icon does not prove that everything is healthy. Check missing or stale observations and independent backup alerts.",
        "Отсутствие иконки не гарантирует, что всё в порядке. Проверяй отсутствующие и устаревшие замеры и независимые алерты бэкапов."
      ]
    ]
  },
  {
    "title": [
      "Database and Storage",
      "База данных и Storage"
    ],
    "rows": [
      [
        "Database size is current PostgreSQL size in the project (including tables and indexes); Database quota is the recorded billing metric. Free database size and Pro provisioned disk capacity are different measurements.",
        "Размер БД — текущий размер PostgreSQL в проекте (включая таблицы и индексы); квота БД — записанная биллинговая метрика. Размер базы на Free и выделенный диск на Pro — разные показатели."
      ],
      [
        "If DB grows unexpectedly, ask for a read-only table/index size breakdown, including cron.job_run_details, before touching anything. Old execution history may be large; use the approved retention policy and a reviewed maintenance plan. DELETE does not necessarily immediately shrink the database on disk.",
        "Если БД неожиданно растёт, запроси диагностику размеров таблиц и индексов только на чтение, включая cron.job_run_details. История заданий может занимать много места; используй согласованную политику хранения и план обслуживания. DELETE не обязательно сразу уменьшает размер базы на диске."
      ],
      [
        "Storage size is the sum of stored object metadata in the project, not the amount downloaded. Compare file counts, new uploads, duplicated media and unused files; confirm references and backup before any deletion. Storage quota is organization usage.",
        "Размер Storage — сумма размеров сохранённых объектов проекта, а не скачанный трафик. Сравни число файлов, новые загрузки, дубли медиа и неиспользуемые файлы; проверь связи и бэкап перед удалением. Квота Storage относится к организации."
      ]
    ]
  },
  {
    "title": [
      "Egress: downloaded traffic",
      "Egress: исходящий трафик"
    ],
    "rows": [
      [
        "Uncached egress is outgoing data not served as cached egress; cached egress is traffic served from cache. Both have separate recorded quotas. Traffic already consumed in a billing period cannot be undone by deleting files.",
        "Uncached egress — исходящий трафик вне категории кешированного; Cached egress — трафик из кеша. У них отдельные квоты. Уже израсходованный за период трафик нельзя отменить удалением файлов."
      ],
      [
        "Check Usage by project/service where available; compare lesson days, backup times, Storage, REST and Realtime. In browser DevTools → Network record a short idle scenario and one action, compare request count and transferred bytes, not just resource size. Do not share HAR files or auth headers.",
        "В Usage проверь разбивку по проектам/сервисам, если доступна; сопоставь дни уроков, время бэкапов, Storage, REST и Realtime. В DevTools → Network запиши короткий простой и одно действие, сравни число запросов и transferred bytes, а не только размер ресурса. Не пересылай HAR и заголовки авторизации."
      ],
      [
        "Fix the cause: unnecessary repeated requests, repeated media downloads, missing cache, full Storage backup diagnostics. Keep safe verified backups; do not disable them to reduce traffic. Measure the same scenario after the fix.",
        "Исправляй причину: лишние повторные запросы, повторные скачивания медиа, отсутствие кеша, полные скачивания Storage при диагностике бэкапа. Не отключай проверенные бэкапы ради экономии трафика. Повтори тот же замер после исправления."
      ]
    ]
  },
  {
    "title": [
      "Logs, Edge Functions and API errors",
      "Журналы, Edge Functions и ошибки API"
    ],
    "rows": [
      [
        "Log ingestion is the volume of logs written; Log query is the bytes scanned when reading logs. These are different metrics. Broad repeated log searches may make Log query worse; begin with narrow time ranges and filters, or existing aggregate counts.",
        "Log ingestion — объём записанных журналов; Log query — объём данных, просмотренных при чтении журналов. Это разные метрики. Широкие повторные запросы логов могут ухудшить Log query; начни с узкого интервала и фильтров либо готовых агрегатов."
      ],
      [
        "Edge invocations counts calls, not successful lessons. Compare per-function invocation and error counts, cron schedules, Telegram/webhooks and retry loops. A large number while no one is teaching needs attribution before changing schedules.",
        "Edge invocations — вызовы функций, а не проведённые уроки. Сравни число вызовов и ошибок по функциям, расписания cron, Telegram/webhooks и повторные попытки. Много вызовов без уроков — повод выяснить источник, прежде чем менять расписание."
      ],
      [
        "REST requests and Realtime requests are request counts for their supplied measurement window, not quota consumption. Server errors (5xx) are backend errors; inspect time, endpoint/function and status. Repeated errors affecting users are urgent even if all quotas are green.",
        "REST requests и Realtime requests — число запросов за указанный интервал, а не расход квот. Server errors (5xx) — серверные ошибки; проверь время, endpoint/функцию и статус. Повторяющиеся ошибки у пользователей срочны даже при зелёных квотах."
      ],
      [
        "Fix retry storms, duplicate scheduling or excessive debug output only after finding evidence. Keep necessary error reporting and audit logs. If a release caused the failure, use the reviewed rollback procedure rather than ad hoc SQL.",
        "Устраняй циклические повторы, дубли расписаний или избыточный debug-вывод только после подтверждения. Сохраняй нужные ошибки и аудит. Если сбой вызвал релиз, используй проверенный откат, а не случайный SQL."
      ]
    ]
  },
  {
    "title": [
      "Realtime and active users",
      "Realtime и активные пользователи"
    ],
    "rows": [
      [
        "Realtime messages counts messages; peak connections is the maximum concurrent connections in the period, not the number of messages or lessons. MAU counts distinct active users for the period. Peaks and unique counts are not additive daily consumption.",
        "Realtime messages — количество сообщений; peak connections — максимальное число одновременных подключений за период, а не сообщения или уроки. MAU — уникальные активные пользователи за период. Пиковые значения и уникальных пользователей нельзя складывать по дням."
      ],
      [
        "For unexpected traffic, compare teacher/student idle versus active lesson. Check duplicate subscriptions, reconnect loops, listeners left after leaving a lesson, and unnecessary polling; preserve Join lesson, synchronization and recovery after reconnect. Test both roles on staging.",
        "При неожиданном росте сравни простой учителя/ученика и активный урок. Проверь дубли подписок, циклы переподключения, слушатели после выхода с урока и лишний polling; сохрани Join lesson, синхронизацию и восстановление связи. Проверь обе роли на staging."
      ]
    ]
  },
  {
    "title": [
      "History, forecasts and unusual growth",
      "История, прогнозы и аномальный рост"
    ],
    "rows": [
      [
        "24 h / 7 d / 30 d compare real samples, not invented daily totals. Check the actual interval shown. A billing reset is a new period, not negative usage. The server archive keeps up to 90 UTC days; new verified observations populate quota history.",
        "24 ч / 7 д / 30 д сравнивают реальные замеры, а не выдуманные дневные суммы. Смотри фактический интервал. Сброс биллинга — новый период, не отрицательный расход. Серверный архив хранит до 90 дней UTC; новые подтверждённые замеры пополняют историю квот."
      ],
      [
        "Unusual growth is an estimate based on a rate at least 3× the recent median of at least three comparable intervals. A forecast is an estimate from comparable points, not a promise; peaks and MAU are not forecast. Missing history is not proof of stability.",
        "Необычный рост — эвристика: скорость не менее чем в 3 раза выше недавней медианы минимум трёх сопоставимых интервалов. Прогноз — оценка по сопоставимым точкам, не обещание; пики и MAU не прогнозируются. Отсутствие истории не доказывает стабильность."
      ],
      [
        "Export history if needed for investigation. The JSON is not a database backup. If server history is unavailable, the manual history controls allow loading/exporting a matching project archive; never mix projects.",
        "Экспортируй историю при необходимости диагностики. JSON — не бэкап базы. Если серверная история недоступна, ручные кнопки позволяют загрузить/выгрузить архив того же проекта; не смешивай проекты."
      ]
    ]
  },
  {
    "title": [
      "Backups and recovery",
      "Бэкапы и восстановление"
    ],
    "rows": [
      [
        "Daily database backup: attention after 30 hours since the last verified backup; full weekly backup: after eight days. Last verified restore is a separate recovery proof, not another backup. Check sample freshness too.",
        "Ежедневный бэкап БД: просрочка после 30 часов с последней проверенной копии; недельный полный — после восьми дней. Последнее проверенное восстановление — отдельное подтверждение восстановления, а не ещё один бэкап. Проверяй свежесть замера."
      ],
      [
        "If overdue: check Windows Task Scheduler → last run/result and backup log; then check Hetzner verified receipt/remote archive and independent Telegram alert. A local TAR or a successful upload alone does not prove a verified restore.",
        "Если просрочено: проверь Windows Task Scheduler → последний запуск/результат и лог бэкапа; затем подтверждённую квитанцию Hetzner/удалённый архив и независимый алерт Telegram. Наличие локального TAR или успешная загрузка сами по себе не доказывают проверенное восстановление."
      ],
      [
        "Do not delete the previous good copy, broaden permissions, expose tokens or repeatedly run full Storage diagnostics. Identify the failed phase (DB, API, Git, delivery or verification), fix that phase, use documented retry and verify the receipt. Restore tests go to an isolated database, never over production.",
        "Не удаляй предыдущую хорошую копию, не расширяй права, не раскрывай токены и не запускай повторно полное скачивание Storage ради диагностики. Найди упавший этап (БД, API, Git, доставка или проверка), исправь его, используй документированный повтор и проверь квитанцию. Тест восстановления — только в изолированную БД, не поверх production."
      ]
    ]
  },
  {
    "title": [
      "Billing, Fair Use and returning to Free",
      "Тариф, Fair Use и возврат на Free"
    ],
    "rows": [
      [
        "Billing settings are manually entered, stored in this browser for this admin/project, and do not change the actual subscription. Check the real organization plan, projects, estimated invoice and Spend Cap in Supabase Billing. Spend Cap is not a universal spending ceiling.",
        "Billing settings вводятся вручную и сохраняются в этом браузере для администратора/проекта; они не меняют подписку. Проверь реальный тариф организации, проекты, оценку счёта и Spend Cap в Supabase Billing. Spend Cap не является универсальным пределом всех расходов."
      ],
      [
        "Fair Use deadline is a separate provider notice, not the quota reset or invoice date. Verify the actual notice with Supabase; do not assume switching plan removed it.",
        "Fair Use deadline — отдельное уведомление провайдера, а не сброс квоты и не дата счёта. Проверь актуальное уведомление в Supabase; смена тарифа не доказывает, что оно отменено."
      ],
      [
        "The top scale follows the manually selected current plan; an estimate is explicitly labeled when the fresh recorded quota does not match. The alternative scale is reference only. Snapshot warnings retain their date and forecasts retain the recorded quota. Before comparing, set the current plan.  Before downgrading, verify current organization/project limits, current and projected monthly usage, project count and feature differences, backup/restore coverage and expected next period. Leave headroom; one quiet day is not enough. Do not downgrade automatically.",
        "Верхняя шкала — выбранный вручную текущий тариф; если свежая записанная квота не совпадает, это явно помеченный расчёт. Нижняя шкала — справочное сравнение. Предупреждения сохраняют дату снимка, прогноз — записанную квоту. Для сравнения сначала укажи тариф.  Перед возвратом проверь реальные ограничения организации/проектов, текущий и прогнозный месячный расход, число проектов и отличия возможностей, покрытие бэкапов и восстановления, следующий период. Оставь запас; одного спокойного дня мало. Автоматически тариф не меняем."
      ]
    ]
  },
  {
    "title": [
      "What to send for troubleshooting",
      "Что прислать для диагностики"
    ],
    "rows": [
      [
        "Metric name, value/quota, percent, measurement/reset date, project or organization, history delta, exact symptom and time, whether a lesson/backup/release was running, and a short Network count/bytes summary if relevant. Redact personal data, tokens, cookies, connection strings and lesson content.",
        "Название метрики, значение/квота, процент, дата замера/сброса, проект или организация, изменение по истории, точный симптом и время, шёл ли урок/бэкап/релиз, при необходимости краткий Network-замер количества и байтов. Скрывай личные данные, токены, cookies, строки подключения и содержимое уроков."
      ],
      [
        "Safe first actions: refresh once, check timestamps, compare same-period evidence, reproduce on staging, create a focused issue. Do not run destructive cleanup, disable protections, alter quotas or change billing merely to make the dashboard green.",
        "Безопасные первые действия: один раз обновить, проверить даты, сравнить сопоставимые данные, воспроизвести на staging, создать отдельную задачу. Не запускай разрушительную очистку, не отключай защиту, не меняй квоты или тариф лишь ради зелёного экрана."
      ]
    ]
  }
];
function ppHealthFaqButton(page){
 const button=ppAdminEl('button','pp-admin-button pp-health-faq-button','?');
 button.type='button';
 const label=ppAdminTr('System Health FAQ','System Health — справка');
 button.title=label;button.setAttribute('aria-label',label);
 button.addEventListener('click',()=>{
  if(!ppAdminAuthorized()||!page.isConnected||document.getElementById('tab-system-health')?.classList.contains('hidden'))return;
  if(page.querySelector('.pp-health-faq-dialog'))return;
  const dialog=ppAdminEl('dialog','pp-admin-dialog pp-health-faq-dialog');
  dialog.setAttribute('aria-labelledby','pp-health-faq-title');
  const head=ppAdminEl('header','pp-health-faq-head');
  const title=ppAdminEl('h2','',label);title.id='pp-health-faq-title';
  const close=ppAdminEl('button','pp-admin-button pp-health-faq-close','×');close.type='button';
  close.setAttribute('aria-label',ppAdminTr('Close','Закрыть'));close.title=close.getAttribute('aria-label');
  close.addEventListener('click',()=>dialog.close());
  head.append(title,close);
  const body=ppAdminEl('div','pp-health-faq-body');
  body.append(ppAdminEl('p','pp-health-faq-intro',ppAdminTr('An operator guide: check the facts, find the cause, then fix it.','Памятка администратора: проверь факты, найди причину, затем исправляй.')));
  for(const [index,section] of ppHealthFaqSections.entries()){
   const detail=ppAdminEl('details','pp-health-faq-section');
   detail.open=index===0;
   detail.append(ppAdminEl('summary','',ppAdminTr(...section.title)));
   const list=ppAdminEl('ul');
   for(const pair of section.rows)list.append(ppAdminEl('li','',ppAdminTr(...pair)));
   detail.append(list);body.append(detail);
  }
  const sources=ppAdminEl('p','pp-health-faq-links');
  for(const [href,name] of [['https://supabase.com/dashboard/organizations',ppAdminTr('Supabase dashboard · Usage / Billing','Supabase · Usage / Billing')],['https://github.com/ttsnmrz-cmd/tutor-finance/issues/240','System Health #240'],['https://github.com/ttsnmrz-cmd/tutor-finance/issues/416',ppAdminTr('Capacity audit #416','Аудит нагрузки #416')],['https://github.com/ttsnmrz-cmd/tutor-finance/issues/370',ppAdminTr('Backup troubleshooting #370','Диагностика бэкапов #370')]]){
   const link=ppAdminEl('a','',name);link.href=href;link.target='_blank';link.rel='noopener noreferrer';sources.append(link);
  }
  body.append(sources);dialog.append(head,body);page.append(dialog);
  dialog.addEventListener('close',()=>{dialog.remove();if(button.isConnected)button.focus();},{once:true});
  dialog.addEventListener('click',event=>{if(event.target===dialog){const rect=dialog.getBoundingClientRect();if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)dialog.close();}});
  dialog.showModal();close.focus();
 });
 return button;
}

function ppAdminRenderHealth(panel) {
  if(!ppAdminAuthorized()){panel.replaceChildren();return;}
  const snapshot = ppAdminState.health?.owner===window.currentUser.id?ppAdminState.health:null;
  if(snapshot?.loading&&!snapshot.data&&typeof ppShowContentSkeleton==='function'){ppShowContentSkeleton(panel,'health');return;}
  const header = ppAdminEl('div','pp-admin-heading pp-health-heading');
  const title = ppAdminEl('h2','',ppAdminTr('System Health','Состояние системы'));
  title.tabIndex = -1;
  const actions = ppAdminEl('div','pp-admin-actions pp-health-header-actions');
  const refresh = ppAdminButton(ppAdminTr('Refresh','Обновить'),()=>ppAdminLoadHealth(true),'primary');
  refresh.disabled = !!snapshot?.loading;
  actions.append(ppHealthHistoryActions(snapshot),refresh);
  const headingInfo=ppAdminEl('div','pp-health-heading-info');
  headingInfo.append(title);
  header.append(headingInfo,actions);
  const dashboard = ppAdminEl('div','pp-health-dashboard');
  const grid = ppAdminEl('div','pp-health-grid');
  const billing=ppHealthBillingRead();
  for (const idx of [1,0,2,3]) {
    const [label,metrics] = ppHealthGroups[idx];
    const card = ppAdminEl('section','pp-admin-chart pp-health-card'+(idx===1?' quota':''));
    const list = ppAdminEl('dl','');
    const days=snapshot?.historyDays??1;
    for (const metric of metrics) list.append(ppHealthRow(snapshot?.data,metric,snapshot?.history,days,billing.compare,billing.plan));
    const heading=ppAdminEl('h3','',ppAdminTr(...label));
    if(idx===1){
      const toolbar=ppAdminEl('div','pp-health-quota-heading'),period=ppAdminEl('div','pp-health-period');
      period.setAttribute('role','group');period.setAttribute('aria-label',ppAdminTr('History comparison period','Период сравнения истории'));
      for(const value of [1,7,30]){
        const b=ppAdminButton(value===1?'24 '+ppAdminTr('h','ч'):value+' '+ppAdminTr('d','д'),()=>{
          if(!snapshot||!ppAdminAuthorized()||ppAdminState.health!==snapshot)return;
          snapshot.historyDays=value;ppHealthRenderPage();
          panel.querySelector('.pp-health-period button[data-days="'+value+'"]')?.focus();
        });
        b.dataset.days=String(value);b.setAttribute('aria-pressed',String(days===value));b.disabled=!snapshot;
        period.append(b);
      }
      toolbar.append(heading,period);card.append(toolbar,list);
    }else card.append(heading,list);
    grid.append(card);
  }
  const status = ppAdminEl('p','pp-admin-muted pp-health-refresh-status',snapshot?.error
    ? ppAdminTr('Could not refresh data. Showing the last available values.','Не удалось обновить данные. Показаны последние доступные значения.')
    : snapshot?.loading ? ppAdminTr('Loading…','Загрузка…') : '');
  status.setAttribute('role','status');
  status.setAttribute('aria-live','polite');
  headingInfo.append(status);
  header.setAttribute('aria-busy',String(!!snapshot?.loading));
  const summaryPanel=ppAdminEl('div','pp-health-summary-panel');
  summaryPanel.append(ppHealthBillingBar(snapshot?.data,billing),ppHealthOverview(snapshot?.data,billing.plan,billing.fairCleared));
  dashboard.append(summaryPanel,grid);
  const page=ppAdminEl('div','pp-health-page');
  actions.append(ppHealthFaqButton(page));
  page.append(header,dashboard);
  page.addEventListener('click',event=>{
    if (!event.target.closest('.pp-health-info')) page.querySelectorAll('.pp-health-info[open]').forEach(x=>x.open=false);
    if (!event.target.closest('.pp-health-history-more')) page.querySelectorAll('.pp-health-history-more[open]').forEach(x=>x.open=false);
  });
  page.addEventListener('keydown',event=>{
    if(event.key==='Escape') page.querySelectorAll('.pp-health-info[open],.pp-health-history-more[open],.pp-health-billing-help[open]').forEach(x=>{x.querySelector('summary').focus();x.open=false;});
  });
  panel.replaceChildren(page);
  // A single scoped outside-pointer listener, cleaned up on page replacement.
  const closeOutside=event=>{
    if(!page.isConnected){document.removeEventListener('pointerdown',closeOutside,true);return;}
    for(const overlay of page.querySelectorAll('.pp-health-history-more[open],.pp-health-info[open],.pp-health-billing-help[open]')) if(!overlay.contains(event.target)) overlay.open=false;
  };
  document.addEventListener('pointerdown',closeOutside,true);
  const cleanup=new MutationObserver(()=>{
    if(!page.isConnected){document.removeEventListener('pointerdown',closeOutside,true);cleanup.disconnect();}
  });
  cleanup.observe(panel,{childList:true});

}

// Render the separate route, not the teacher-management dashboard. Never
// render another account's cached observations or request data while hidden.
function ppHealthRenderPage() {
  ppHealthSidebarRender();
  const panel=document.getElementById('platform-system-health-content');
  if(!panel)return;
  if(!ppAdminAuthorized()){panel.replaceChildren();return;}
  if(document.getElementById('tab-system-health')?.classList.contains('hidden'))return;
  ppAdminRenderHealth(panel);
}
async function ppAdminLoadHealth(force = false) {
  const panel=document.getElementById('platform-system-health-content');
  if(!panel)return;
  if(!ppAdminAuthorized()){ppAdminReset();return;}
  if(document.getElementById('tab-system-health')?.classList.contains('hidden'))return;
  const owner = window.currentUser.id;
  const previous = ppAdminState.health?.owner === owner ? ppAdminState.health : null;
  if (previous?.loading || (!force && previous?.loadedAt && Date.now() - previous.loadedAt < ppHealthCacheMs)) {
    ppHealthRenderPage();
    return;
  }
  const snapshot = {owner, data:previous?.data, loadedAt:previous?.loadedAt, history:previous?.history, historyExport:previous?.historyExport, historyDays:previous?.historyDays??1, loading:true};
  ppAdminState.health = snapshot;
  ppHealthRenderPage();
  try {
    let {data,error} = await supabaseClient.rpc('get_platform_system_health_with_history');
    if(error?.code==='PGRST202') ({data,error}=await supabaseClient.rpc('get_platform_system_health'));
    if (error || !data?.measured_at) throw error || Error('Invalid system health response');
    if(data.daily_history && typeof data.daily_history==='object'){
      const archive=ppHealthHistoryNormalize({version:1,project:ppHealthProject(),series:data.daily_history},ppHealthProject());
      snapshot.history={...archive,server:true};
    }
    snapshot.data = data;
    snapshot.loadedAt = Date.now();
    ppHealthSidebarAccept(data,snapshot.history,owner);
  } catch (error) {
    snapshot.error = true;
    if (error?.code === '42501' || Number(error?.status) === 401 || Number(error?.status) === 403) {
      snapshot.data = null;
      snapshot.history = null;
      snapshot.historyExport = null;
      snapshot.loadedAt = null;
      if(ppHealthSidebarSnapshot?.owner===owner)ppHealthSidebarReset();
    }
  } finally {
    snapshot.loading = false;
    if (ppAdminAuthorized() && window.currentUser.id === owner && ppAdminState.health === snapshot) ppHealthRenderPage();
  }
}
