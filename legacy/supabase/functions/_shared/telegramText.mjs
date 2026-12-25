export const supported = value => ['en','ru','pl'].includes(value);
export const teacherLocale = value => supported(value) ? value : 'en';

// Resolve the two blocks before delivery so a second language never creates a second send.
export function studentText({notification_language: preferred, learning_language: study}, render) {
  if (!supported(preferred)) return '';
  const langs = supported(study) && study !== preferred ? [study, preferred] : [preferred];
  return langs.map(render).join('\n\n');
}

export function reminder(lang, type, time) {
  if (type === '10m') return {
    en:'👋 Our lesson starts in 10 minutes!\nSee you online! 😊',
    ru:'👋 Занятие начнётся через 10 минут!\nДо встречи онлайн! 😊',
    pl:'👋 Zajęcia zaczynają się za 10 minut!\nDo zobaczenia online! 😊'
  }[lang];
  return {
    en:`👋 Our lesson starts in an hour, at ${time}. See you soon! 😊`,
    ru:`👋 Занятие начнётся через час, в ${time}. До встречи! 😊`,
    pl:`👋 Zajęcia zaczynają się za godzinę, o ${time}. Do zobaczenia! 😊`
  }[lang];
}

export function teacherReminder(lang, type, students) {
  const names = [...new Set(students.filter(Boolean))].join(', ');
  const when = type === '10m'
    ? {en:'in 10 minutes', ru:'через 10 минут', pl:'za 10 minut'}
    : {en:'in an hour', ru:'через час', pl:'za godzinę'};
  const title = {en:'Lesson', ru:'Занятие', pl:'Zajęcia'}[lang];
  return (type === '10m' ? '⏰ ' : '📅 ') + title + ' ' + when[lang] + (names ? '\n'+names : '');
}

export function debt(lang, name, amount, fee) {
  return {
    en:`🚩 Negative student balance\n${name}: ${amount} BYN owed.\nUpcoming lesson fee: ${fee} BYN.`,
    ru:`🚩 Отрицательный баланс ученика\n${name}: задолженность ${amount} BYN.\nСтоимость предстоящего занятия: ${fee} BYN.`,
    pl:`🚩 Ujemne saldo ucznia\n${name}: zaległość ${amount} BYN.\nKoszt najbliższych zajęć: ${fee} BYN.`
  }[lang];
}

export function balance(lang, name, amount, price, {type, remaining}) {
  const text = {
    debt:{en:`🚩 Outstanding balance: ${amount} BYN.`,ru:`🚩 Задолженность: ${amount} BYN.`,pl:`🚩 Zaległość: ${amount} BYN.`},
    empty:{en:'⚠️ No funds left for lessons. Balance: 0 BYN.',ru:'⚠️ Средства на занятия закончились. Баланс: 0 BYN.',pl:'⚠️ Brak środków na zajęcia. Saldo: 0 BYN.'},
    less_than_one:{en:`⚠️ Balance: ${amount} BYN. One lesson costs ${price} BYN.`,ru:`⚠️ Осталось ${amount} BYN. Одно занятие стоит ${price} BYN.`,pl:`⚠️ Saldo: ${amount} BYN. Koszt jednych zajęć: ${price} BYN.`},
    low:{en:`🔔 Balance: ${amount} BYN. Lessons covered: ${remaining}.`,ru:`🔔 Остаток: ${amount} BYN. Оплаченных занятий: ${remaining}.`,pl:`🔔 Saldo: ${amount} BYN. Liczba opłaconych zajęć: ${remaining}.`}
  };
  return [name,text[type][lang]].filter(Boolean).join('\n');
}

export function payment(lang, teacher, {name,amount,total,count,rest}) {
  const intro = teacher ? {
    en:`💰 ${name} topped up their balance by ${amount} BYN.\nNew balance: ${total} BYN.`,
    ru:`💰 ${name} пополнил(а) баланс на ${amount} BYN.\nНовый баланс: ${total} BYN.`,
    pl:`💰 ${name} — doładowanie konta o ${amount} BYN.\nNowe saldo: ${total} BYN.`
  } : {
    en:`💚 Thank you for topping up your balance!\n\nWe received your payment of ${amount} BYN.`,
    ru:`💚 Спасибо за пополнение баланса!\n\nНа ваш счёт поступило ${amount} BYN.`,
    pl:`💚 Dziękujemy za doładowanie konta!\n\nKwota wpłaty: ${amount} BYN.`
  };
  const coverage = {en:'Lessons covered',ru:'Оплаченных занятий',pl:'Liczba opłaconych zajęć'};
  const remaining = {en:'Remaining balance',ru:'Остаток',pl:'Pozostałe środki'};
  const goodbye = {en:'See you in class!',ru:'До встречи на занятии!',pl:'Do zobaczenia na zajęciach!'};
  return intro[lang] + '\n' + coverage[lang] + ': ' + count + '.' +
    (rest ? '\n' + remaining[lang] + ': ' + rest + ' BYN.' : '') +
    (teacher ? '' : '\n\n' + goodbye[lang] + ' 😊');
}

const dateText = (lang, date, options) => new Intl.DateTimeFormat(lang==='en'?'en-GB':lang,
  {...options,timeZone:'UTC'}).format(new Date(date+'T12:00:00Z'));

export function change(lang, event, lesson, charged) {
  const date = dateText(lang,lesson.date,{day:'numeric',month:'long'}) + ', ' + lesson.time.slice(0,5);
  const title = {
    created:{en:'New lesson',ru:'Новое занятие',pl:'Nowe zajęcia'},
    updated:{en:'Lesson updated',ru:'Занятие изменено',pl:'Zmieniono zajęcia'},
    rescheduled:{en:'Lesson rescheduled',ru:'Занятие перенесено',pl:'Zmieniono termin zajęć'},
    cancelled:{en:'Lesson cancelled',ru:'Занятие отменено',pl:'Odwołano zajęcia'}
  }[event];
  const fee = event==='cancelled' && charged
    ? {en:'The lesson fee will be deducted.',ru:'Стоимость занятия будет списана.',pl:'Opłata za zajęcia zostanie pobrana.'}
    : {en:'No fee will be deducted.',ru:'Средства не спишутся.',pl:'Opłata nie zostanie pobrana.'};
  return title[lang]+': '+date+'.'+(['cancelled','rescheduled'].includes(event)?'\n'+fee[lang]:'');
}

export function deleted(lang, dates, weekdays, times) {
  const range = date => dateText(lang,date,{day:'numeric',month:'short',year:'numeric'});
  const days = weekdays.map(day=>dateText(lang,'2026-01-'+String(4+day).padStart(2,'0'),{weekday:'short'}));
  const title = {en:'Lessons removed from your schedule',ru:'Удалено занятий из расписания',pl:'Liczba zajęć usuniętych z planu'};
  return title[lang]+': '+dates.length+'.\n'+days.join('/')+' '+times.join(', ')+'\n'+range(dates[0].date)+'–'+range(dates.at(-1).date);
}
