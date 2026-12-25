import {studentText,teacherLocale} from '../_shared/telegramText.mjs';
import { telegramButtons } from '../_shared/telegramButtons.mjs';
const labels = {
  ru: { in_progress: 'Начато выполнение домашнего задания', submitted: 'Домашнее задание сдано' },
  en: { in_progress: 'Homework started', submitted: 'Homework submitted' },
  pl: { in_progress: 'Rozpoczęto pracę domową', submitted: 'Praca domowa oddana' }
};
const assignmentLabels = {
  ru: ['Назначено новое домашнее задание', 'Открой домашнее задание в своём кабинете ProfiProfit.'],
  en: ['New homework assigned', 'Open Homework in your ProfiProfit student cabinet.'],
  pl: ['Przydzielono nową pracę domową', 'Otwórz prace domowe w swoim panelu ucznia ProfiProfit.']
};
export function message(row) {
  const clean = value => String(value).replace(/[\r\n\u202a-\u202e]/g, ' ').slice(0, 500);
  if (row.status === 'assigned') {
    return studentText({notification_language:row.lang,learning_language:row.learning_language}, lang=>{
      const [heading, action] = assignmentLabels[lang];
      return ['📝 '+heading, clean(row.title), action].join('\n');
    });
  }
  return [labels[teacherLocale(row.lang)][row.status],
    clean(row.name), clean(row.title)].join('\n');
}

function homeworkButton(row) {
  if(typeof row.web_origin!=='string'||!/^https:\/\/[a-z0-9.-]+$/.test(row.web_origin))return {};
  if(row.status==='in_progress'||row.status==='submitted'){
    if(!row.student||!row.assignment)return {};
    return telegramButtons(row.lang, [[row.status, row.web_origin + '/?hwReview=' + row.student + '.' + row.assignment]]);
  }
  // The token is the existing personal Student Link, never the public ID or the Telegram binding token.
  // Leave the text-only fallback when no personal link exists; do not mint or rotate credentials here.
  if(row.status!=='assigned'||typeof row.portal_token!=='string'||
     !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(row.portal_token))return {};
  const url=new URL('/',row.web_origin);
  url.searchParams.set('token',row.portal_token);
  return telegramButtons(row.lang, [['cabinet',url.href]]);
}

// Only a definitive rejection can be retried safely. A timeout may mean delivery.
export async function deliver(token, row, request = fetch, wait = ms => new Promise(resolve => setTimeout(resolve, ms))) {
  const text = message(row);
  if (!text) return 'skipped';
  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      const response = await request('https://api.telegram.org/bot' + token + '/sendMessage', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        signal: AbortSignal.timeout(6000),
        body: JSON.stringify({chat_id: row.chat, text, disable_web_page_preview:true,...homeworkButton(row)})
      });
      const result = await response.json();
      if (response.ok && result.ok) return 'sent';
      const delay = result.parameters?.retry_after;
      if (attempt || result.error_code !== 429 || !(delay > 0 && delay <= 8)) return 'rejected';
      await wait(delay * 1000);
    }
  } catch { return 'unknown'; }
}
