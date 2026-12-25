import {teacherLocale} from './telegramText.mjs';
// Only use destinations supplied by the notification template. Never parse names,
// support messages or other user content for possible links.
const labels = {
  ru: { studentList: 'Открыть список учеников', cabinet: 'Открыть кабинет', in_progress: 'Открыть домашку', submitted: 'Проверить домашку', meet: 'Войти в Google Meet' },
  en: { studentList: 'Open student list', cabinet: 'Open student cabinet', in_progress: 'Open homework', submitted: 'Review homework', meet: 'Join Google Meet' },
  pl: { studentList: 'Otwórz listę uczniów', cabinet: 'Otwórz panel ucznia', in_progress: 'Otwórz pracę domową', submitted: 'Sprawdź pracę domową', meet: 'Dołącz do Google Meet' }
};

export function telegramButtons(lang, links) {
  const copy = Object.hasOwn(labels, lang) ? labels[lang] : labels.en;
  const rows = links.filter(([action, url]) =>
    Object.hasOwn(copy, action) && typeof url === 'string' && /^https:\/\/[^\s]+$/.test(url)
  ).map(([action, url]) => [{ text: copy[action], url }]);
  return rows.length ? { reply_markup: { inline_keyboard: rows } } : {};
}

export function cabinetButtons(lang, studentId, meet = '') {
  return telegramButtons(lang, [
    ['meet', meet],
    ['cabinet', studentId && 'https://profiprofit.com/?student=' + studentId]
  ]);
}

// The teacher UI preference is independent of the homework notification switch.
async function teacherLanguage(db, teacherId) {
  try {
    const { data } = await db.from('teacher_appearance').select('language').eq('teacher_id', teacherId).maybeSingle();
    return teacherLocale(data?.language);
  } catch {
    return 'en';
  }
}

// Cache per invocation, never across jobs or requests.
export function teacherLanguages(db) {
  const cache = new Map();
  return teacherId => {
    if (!cache.has(teacherId)) cache.set(teacherId, teacherLanguage(db, teacherId));
    return cache.get(teacherId);
  };
}
