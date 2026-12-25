const labels = {
  ru: { in_progress: 'Начато выполнение домашнего задания', submitted: 'Домашнее задание сдано' },
  en: { in_progress: 'Homework started', submitted: 'Homework submitted' },
  pl: { in_progress: 'Rozpoczęto pracę domową', submitted: 'Praca domowa oddana' }
};
const assignmentLabels = {
  ru: ['Назначено новое домашнее задание', 'Открой домашние задания в своём кабинете ProfiProfit.'],
  en: ['New homework assigned', 'Open Homework in your ProfiProfit student cabinet.'],
  pl: ['Przydzielono nową pracę domową', 'Otwórz prace domowe w swoim panelu ucznia ProfiProfit.']
};
export function message(row) {
  const clean = value => String(value).replace(/[\r\n\u202a-\u202e]/g, ' ').slice(0, 500);
  if (row.status === 'assigned') {
    const [heading, action] = Object.hasOwn(assignmentLabels,row.lang) ? assignmentLabels[row.lang] : assignmentLabels.ru;
    return ['📝 '+heading, clean(row.title), action].join('\n');
  }
  return [labels[row.lang]?.[row.status] ?? labels.ru[row.status],
    clean(row.name), clean(row.title),
    row.web_origin + '/?hwReview=' + row.student + '.' + row.assignment].join('\n');
}

// Only a definitive rejection can be retried safely. A timeout may mean delivery.
export async function deliver(token, row, request = fetch, wait = ms => new Promise(resolve => setTimeout(resolve, ms))) {
  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      const response = await request('https://api.telegram.org/bot' + token + '/sendMessage', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        signal: AbortSignal.timeout(6000),
        body: JSON.stringify({chat_id: row.chat, text: message(row), disable_web_page_preview:true})
      });
      const result = await response.json();
      if (response.ok && result.ok) return 'sent';
      const delay = result.parameters?.retry_after;
      if (attempt || result.error_code !== 429 || !(delay > 0 && delay <= 8)) return 'rejected';
      await wait(delay * 1000);
    }
  } catch { return 'unknown'; }
}
