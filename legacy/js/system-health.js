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
    ['fair_use','Fair Use deadline','Срок Fair Use','date','notice'],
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

function ppHealthRow(data, [id, en, ru, kind, source]) {
  const live = source === 'postgres' || source === 'storage';
  const row = live ? {value:data?.[id], measured_at:data?.measured_at} : data?.observations?.[id];
  const state = ppHealthStatus(row, kind, Date.now());
  const format = kind === 'bytes' ? (source === 'usage' ? value => ppAdminFmt(value / 1e9) + ' GB' : ppAdminBytes) : ppAdminFmt;
  const observed = state === 'unavailable' ? '—' : kind === 'date' ? ppAdminDate(row.event_at) : format(row.value);
  const quota = source === 'usage' ? ppHealthQuota(row?.value, row?.quota) : null;
  const statusLabels = {
    unavailable: ['Unavailable','Нет данных'], stale: ['Stale','Устарело'], normal: ['Within quota','В пределах лимита'],
    warning: ['Warning','Внимание'], critical: ['Critical','Критично'], exceeded: ['Exceeded','Лимит превышен'], overdue: ['Overdue','Просрочено'],
  };
  const sourceLabels = {
    postgres:['PostgreSQL · project','PostgreSQL · проект'], storage:['Storage metadata · project','Метаданные Storage · проект'],
    usage:['Supabase Usage · organization','Supabase Usage · организация'], notice:['Supabase notice','Уведомление Supabase'],
    analytics:['Management API · project','Management API · проект'], logs:['Supabase Logs · project','Supabase Logs · проект'],
    monitor:['Hetzner verified receipts','Проверенные квитанции Hetzner'], recovery:['Recovery report','Отчёт о восстановлении'],
  };
  const dd = ppAdminEl('dd','pp-health-value');
  dd.append(ppAdminEl('strong','',observed));
  if (source === 'usage') {
    const limit = ppHealthNumber(row?.quota);
    const percentage = quota ? ppAdminFmt(Math.floor(quota.percent * 10) / 10) + '%' : '—';
    const limitText = limit > 0 ? format(limit) : '—';
    dd.append(ppAdminEl('span','pp-admin-muted',ppAdminTr('Limit','Лимит')+' '+limitText+' · '+percentage),
      ppAdminEl('span','pp-admin-muted',ppAdminTr('Resets','Сброс')+' '+ppAdminDate(row?.reset_at)));
  }
  const freshnessLimit = {backup_database:30 * 3600000, backup_weekly:8 * ppHealthDay}[id];
  const overdue = freshnessLimit && Date.now() - Date.parse(row?.event_at) > freshnessLimit;
  const badgeStatus = state !== 'current' ? state : overdue ? 'overdue' : quota?.status;
  if (badgeStatus) {
    const badge = ppAdminEl('span','pp-health-status',ppAdminTr(...statusLabels[badgeStatus]));
    badge.dataset.status = badgeStatus;
    dd.append(badge);
  }
  dd.append(ppAdminEl('small','pp-admin-muted',ppAdminTr(...sourceLabels[source])+' · '+ppAdminTr('Updated','Обновлено')+' '+ppAdminDate(row?.measured_at)));
  const item = ppAdminEl('div','pp-health-row');
  item.append(ppAdminEl('dt','',ppAdminTr(en,ru)),dd);
  return item;
}

function ppAdminRenderHealth(panel) {
  const snapshot = ppAdminState.health;
  const header = ppAdminEl('div','pp-admin-heading');
  const title = ppAdminEl('h2','',ppAdminTr('System Health','Состояние системы'));
  title.tabIndex = -1;
  const actions = ppAdminEl('div','pp-admin-actions');
  const refresh = ppAdminButton(ppAdminTr('Refresh','Обновить'),()=>ppAdminLoadHealth(true));
  refresh.disabled = !!snapshot?.loading;
  actions.append(ppAdminButton(ppAdminTr('Back to administration','Назад в администрирование'),()=>{
    ppAdminState.section = null;
    ppAdminRender();
    panel.querySelector('[data-system-health-entry]')?.focus();
  }),refresh);
  header.append(title,actions);
  const grid = ppAdminEl('div','pp-health-grid');
  for (const [label, metrics] of ppHealthGroups) {
    const card = ppAdminEl('section','pp-admin-chart pp-health-card');
    const list = ppAdminEl('dl','');
    for (const metric of metrics) list.append(ppHealthRow(snapshot?.data,metric));
    card.append(ppAdminEl('h3','',ppAdminTr(...label)),list);
    grid.append(card);
  }
  const status = ppAdminEl('p','pp-admin-muted',snapshot?.error
    ? ppAdminTr('Could not refresh data. Showing the last available values.','Не удалось обновить данные. Показаны последние доступные значения.')
    : snapshot?.loading ? ppAdminTr('Loading…','Загрузка…') : '');
  status.setAttribute('role','status');
  panel.replaceChildren(header,status,grid);
}

async function ppAdminLoadHealth(force = false) {
  if (!ppAdminAuthorized() || ppAdminState.section !== 'health') return;
  const owner = window.currentUser.id;
  const previous = ppAdminState.health?.owner === owner ? ppAdminState.health : null;
  if (previous?.loading || (!force && previous?.loadedAt && Date.now() - previous.loadedAt < ppHealthCacheMs)) return;
  const snapshot = {owner, data:previous?.data, loadedAt:previous?.loadedAt, loading:true};
  ppAdminState.health = snapshot;
  ppAdminRender();
  try {
    const {data,error} = await supabaseClient.rpc('get_platform_system_health');
    if (error || !data?.measured_at) throw error || Error('Invalid system health response');
    snapshot.data = data;
    snapshot.loadedAt = Date.now();
  } catch (error) {
    snapshot.error = true;
    if (error?.code === '42501' || error?.status === 401 || error?.status === 403) {
      snapshot.data = null;
      snapshot.loadedAt = null;
    }
  } finally {
    snapshot.loading = false;
    if (ppAdminAuthorized() && window.currentUser.id === owner && ppAdminState.health === snapshot && ppAdminState.section === 'health') ppAdminRender();
  }
}
