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
  const badgeStatus = state !== 'current' ? state : overdue ? 'overdue' : quota?.status;
  return {id,label:ppAdminTr(en,ru),kind,source,row,state,quota,badgeStatus};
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

function ppHealthBadge(status) {
  const badge = ppAdminEl('span','pp-health-status',ppAdminTr(...ppHealthLabels[status]));
  badge.dataset.status = status;
  return badge;
}

function ppHealthRow(data,metric) {
  const m = ppHealthModel(data,metric);
  const {id,kind,source,row,state,quota,badgeStatus} = m;
  const format = kind === 'bytes' ? value=>ppHealthBytes(value,source) : ppAdminFmt;
  const observed = state === 'unavailable' ? '—' : kind === 'date' ? ppHealthDateShort(row.event_at) : format(row.value);
  const item = ppAdminEl('div','pp-health-row');
  item.dataset.metric = id;
  const dd = ppAdminEl('dd','pp-health-value');
  dd.append(ppAdminEl('strong','pp-health-number',observed));
  if (source === 'usage') {
    const line = ppAdminEl('div','pp-health-line');
    const percent = quota && state !== 'unavailable' ? ppAdminFmt(Math.floor(quota.percent*10)/10)+'%' : '—';
    line.append(ppAdminEl('span','pp-health-limit',ppAdminTr('of','из')+' '+(ppHealthNumber(row?.quota)>0?format(row.quota):'—')),
      ppAdminEl('span','pp-health-percent',percent));
    dd.append(line);
    const bar = ppAdminEl('div','pp-health-progress'+(!quota||state==='unavailable'?' pp-health-empty-progress':''));
    bar.setAttribute('aria-hidden','true');
    bar.dataset.status = state === 'current' ? quota?.status || 'unavailable' : state;
    const fill = ppAdminEl('i');
    fill.style.width = (quota && state !== 'unavailable' ? Math.min(100,quota.percent) : 0)+'%';
    bar.append(fill);
    dd.append(bar);
  }
  if (badgeStatus) dd.append(ppHealthBadge(badgeStatus));
  const info = ppAdminEl('details','pp-health-info');
  const summary = ppAdminEl('summary','','ⓘ');
  summary.setAttribute('aria-label',ppAdminTr('Details: ','Подробнее: ')+m.label);
  const tooltip = ppAdminEl('div','pp-health-tooltip');
  const facts = [ppAdminTr(...ppHealthSources[source]),ppAdminTr('Updated','Обновлено')+': '+ppAdminDate(row?.measured_at)];
  if (source === 'usage') facts.push(ppAdminTr('Resets','Сброс')+': '+ppAdminDate(row?.reset_at));
  if (kind === 'date') facts.push(ppAdminTr('Event','Дата события')+': '+ppAdminDate(row?.event_at));
  if (kind === 'bytes' && state !== 'unavailable' && ppHealthNumber(row?.value)!==null) facts.push(ppAdminFmt(row.value)+' B');
  for (const fact of facts) tooltip.append(ppAdminEl('div','',fact));
  info.append(summary,tooltip);
  info.addEventListener('toggle',()=>{
    if(info.open) for(const other of item.closest('.pp-health-dashboard')?.querySelectorAll('.pp-health-info[open]') || []) if(other!==info) other.open=false;
  });
  // Details must be inside the description for valid dl markup.
  dd.append(info);
  item.append(ppAdminEl('dt','',m.label),dd);
  return item;
}

function ppHealthOverview(data) {
  const top = ppAdminEl('div','pp-health-top');
  const alerts = ppAdminEl('section','pp-health-alerts');
  const fair = ppAdminEl('section','pp-health-fair');
  const metrics = ppHealthGroups.flatMap(g=>g[1]).concat([ppHealthFair]).map(m=>ppHealthModel(data,m));
  const problems = metrics.filter(m=>['critical','exceeded','overdue','warning'].includes(m.badgeStatus));
  const critical = problems.filter(m=>m.badgeStatus!=='warning');
  alerts.dataset.severity = critical.length?'critical':problems.length?'warning':'normal';
  alerts.append(ppAdminEl('h3','',critical.length?ppAdminTr('Requires attention','Требует внимания'):problems.length?ppAdminTr('Warnings','Предупреждения'):ppAdminTr('No current quota or backup alerts','Нет актуальных предупреждений о квотах и копиях')));
  const list = ppAdminEl('div','pp-health-alert-list');
  for (const m of [...critical,...problems.filter(m=>m.badgeStatus==='warning')]) {
    const value = m.quota?' · '+ppAdminFmt(Math.floor(m.quota.percent*10)/10)+'%':'';
    list.append(ppAdminEl('span','',m.label+value+' · '+ppAdminTr(...ppHealthLabels[m.badgeStatus])));
  }
  const unknown = metrics.filter(m=>m.state==='stale'||m.state==='unavailable').length;
  if (unknown) list.append(ppAdminEl('span','pp-admin-muted',ppAdminTr('Stale or unavailable: ','Устарело или нет данных: ')+unknown));
  alerts.append(list);
  fair.append(ppAdminEl('h3','',ppAdminTr('Fair Use deadline','Срок Fair Use')));
  const dl = ppAdminEl('dl','');
  dl.append(ppHealthRow(data,ppHealthFair));
  fair.append(dl);
  top.append(alerts,fair);
  return top;
}

function ppAdminRenderHealth(panel) {
  if(!ppAdminAuthorized()){panel.replaceChildren();return;}
  const snapshot = ppAdminState.health?.owner===window.currentUser.id?ppAdminState.health:null;
  const header = ppAdminEl('div','pp-admin-heading');
  const title = ppAdminEl('h2','',ppAdminTr('System Health','Состояние системы'));
  title.tabIndex = -1;
  const actions = ppAdminEl('div','pp-admin-actions');
  const refresh = ppAdminButton(ppAdminTr('Refresh','Обновить'),()=>ppAdminLoadHealth(true),'primary');
  refresh.disabled = !!snapshot?.loading;
  actions.append(refresh);
  header.append(title,actions);
  const dashboard = ppAdminEl('div','pp-health-dashboard');
  const grid = ppAdminEl('div','pp-health-grid');
  for (const idx of [1,0,2,3]) {
    const [label,metrics] = ppHealthGroups[idx];
    const card = ppAdminEl('section','pp-admin-chart pp-health-card'+(idx===1?' quota':''));
    const list = ppAdminEl('dl','');
    for (const metric of metrics) list.append(ppHealthRow(snapshot?.data,metric));
    card.append(ppAdminEl('h3','',ppAdminTr(...label)),list);
    grid.append(card);
  }
  const status = ppAdminEl('p','pp-admin-muted pp-health-refresh-status',snapshot?.error
    ? ppAdminTr('Could not refresh data. Showing the last available values.','Не удалось обновить данные. Показаны последние доступные значения.')
    : snapshot?.loading ? ppAdminTr('Loading…','Загрузка…') : '');
  status.setAttribute('role','status');
  dashboard.append(ppHealthOverview(snapshot?.data),grid);
  dashboard.addEventListener('click',event=>{
    if (!event.target.closest('.pp-health-info')) dashboard.querySelectorAll('.pp-health-info[open]').forEach(x=>x.open=false);
  });
  dashboard.addEventListener('keydown',event=>{
    if(event.key==='Escape') dashboard.querySelectorAll('.pp-health-info[open]').forEach(x=>{x.open=false;x.querySelector('summary').focus();});
  });
  panel.replaceChildren(header,status,dashboard);
}

// Render the separate route, not the teacher-management dashboard. Never
// render another account's cached observations or request data while hidden.
function ppHealthRenderPage() {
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
  const snapshot = {owner, data:previous?.data, loadedAt:previous?.loadedAt, loading:true};
  ppAdminState.health = snapshot;
  ppHealthRenderPage();
  try {
    const {data,error} = await supabaseClient.rpc('get_platform_system_health');
    if (error || !data?.measured_at) throw error || Error('Invalid system health response');
    snapshot.data = data;
    snapshot.loadedAt = Date.now();
  } catch (error) {
    snapshot.error = true;
    if (error?.code === '42501' || Number(error?.status) === 401 || Number(error?.status) === 403) {
      snapshot.data = null;
      snapshot.loadedAt = null;
    }
  } finally {
    snapshot.loading = false;
    if (ppAdminAuthorized() && window.currentUser.id === owner && ppAdminState.health === snapshot) ppHealthRenderPage();
  }
}
