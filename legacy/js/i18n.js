(() => {
  // BEGIN GENERATED SHARED MESSAGES
  const sharedMessages = {
    "en": {
      "navigation.dashboard": "Dashboard",
      "navigation.students": "Students",
      "navigation.materials": "Materials",
      "guide.brand": "ProfiProfit",
      "guide.title": "Frequently asked questions (FAQ)",
      "guide.subtitle": "Manage students, materials, live lessons, homework, payments and Telegram",
      "guide.closeIcon": "×",
      "guide.gettingStarted.title": "1. Getting started",
      "guide.gettingStarted.addStudent": "In Students, click “+” and select Student.",
      "guide.gettingStarted.details": "Enter the student's name and price per lesson. You can add their email and Telegram later.",
      "guide.gettingStarted.group": "For group lessons, create a group using “+” → Group and add students.",
      "guide.gettingStarted.payment": "Record payments already received using “+” → Payment or the student card.",
      "guide.calendar.title": "2. Calendar and lessons",
      "guide.calendar.create": "Open Calendar and click “+” to add a lesson. Select a student or group, date, time, duration, price and status. For a recurring schedule, enable Repeat weekly and select the days.",
      "guide.calendar.edit": "Click a lesson in the calendar to view or edit it. For recurring lessons, check whether you are deleting only this lesson or this and all subsequent lessons.",
      "guide.charges.title": "3. Statuses and charges",
      "guide.charges.scheduled": "Scheduled",
      "guide.charges.notYet": "— not charged yet.",
      "guide.charges.conducted": "Conducted",
      "guide.charges.lessonPrice": "— charge the lesson price.",
      "guide.charges.rescheduled": "Rescheduled",
      "guide.charges.noCharge": "— do not charge.",
      "guide.charges.cancelledCharged": "Cancelled — charge",
      "guide.charges.amount": "— charge the amount.",
      "guide.charges.cancelledFree": "Cancelled — no charge",
      "guide.charges.group": "For group lessons, attendance and charges can be adjusted separately for each participant. Open the lesson history on the student card and click the status of a past lesson.",
      "guide.balance.title": "4. Balance and payments",
      "guide.balance.formula": "Balance = recorded payments − lesson charges.",
      "guide.balance.example": "For example, a student pays 400 BYN and is charged 120 BYN for three lessons at 40 BYN each: the remaining balance is 280 BYN.",
      "guide.balance.payment": "To record a payment, click “+” → Payment or Add payment on the student card. Enter the actual amount and date received.",
      "guide.students.title": "5. Students and groups",
      "guide.students.card": "Click a student card to see their balance, top-ups and lesson history. The ⋮ menu lets you edit details, add the student to a group, copy their portal link, archive or delete the student.",
      "guide.students.groups": "A group has a ⋮ menu for renaming or deleting it. Deleting a group does not delete student cards. You can sort the student list and use a separate checkbox to show archived students.",
      "guide.portal.title": "6. Student portal",
      "guide.portal.share": "Open the student’s actions menu, choose Student link and send the personal link directly to the student. Do not share it in public chats.",
      "guide.portal.features": "The student portal shows the calendar, lessons and notes, balance and payments. Students can join an active lesson, complete assigned homework and open their personal notebook and vocabulary.",
      "guide.teacherTelegram.title": "7. How do teachers connect Telegram?",
      "guide.teacherTelegram.settings": "Open Settings → Teacher Telegram.",
      "guide.teacherTelegram.connect": "Click Create connection link and open it in Telegram.",
      "guide.teacherTelegram.press": "Press",
      "guide.telegram.start": "Start",
      "guide.teacherTelegram.connected": ". The Connected status should then appear in ProfiProfit settings.",
      "guide.teacherTelegram.features": "Connecting enables available ProfiProfit notifications. Notification types depend on enabled features and settings. You can enter a contact Telegram username separately.",
      "guide.studentTelegram.title": "8. How do students connect Telegram?",
      "guide.studentTelegram.card": "Open the student card in Students.",
      "guide.studentTelegram.share": "In Telegram notifications, click Copy Telegram connection link and send it to the student.",
      "guide.studentTelegram.press": "The student opens their personal link, goes to the ProfiProfit bot and presses",
      "guide.punctuation.period": ".",
      "guide.studentTelegram.connected": "After connecting, the Telegram status appears on the student card. Students must connect the bot themselves; a username alone is not enough.",
      "guide.telegram.openBot": "Open the ProfiProfit Telegram bot",
      "guide.notifications.title": "9. What notifications does Telegram send?",
      "guide.notifications.reminders": "Lesson reminders:",
      "guide.notifications.remindersBody": "you can enable messages for the student 1 hour and 10 minutes before a lesson.",
      "guide.notifications.changes": "Rescheduling and cancellations:",
      "guide.notifications.changesBody": "the student receives a notification when a lesson is changed or deleted if the corresponding option is enabled.",
      "guide.notifications.payments": "Payments:",
      "guide.notifications.paymentsBody": "the student receives a message about a payment received if payment notifications are enabled. A teacher with Telegram connected also receives a notification.",
      "guide.notifications.balance": "Balance:",
      "guide.notifications.balanceBody": "the bot reports a low or negative balance. Teachers also receive debt warnings before upcoming lessons.",
      "guide.notifications.messages": "Messages:",
      "guide.notifications.messagesBody": "students can message their teacher through the bot. Reply to the forwarded message in Telegram using Reply; the bot forwards your response to the student.",
      "guide.notifications.settings": "Reminder, schedule change and payment settings are on the individual student card. Teacher notifications are sent to the teacher’s connected Telegram account.",
      "guide.disconnect.title": "10. How do I disconnect Telegram?",
      "guide.disconnect.command": "The student can send the bot the command",
      "guide.disconnect.stop": "/stop",
      "guide.disconnect.or": "or",
      "guide.disconnect.disconnect": "/disconnect",
      "guide.disconnect.reconnect": ", to turn off notifications. To reconnect, use the personal link from the student card.",
      "guide.settings.title": "11. Settings",
      "guide.settings.body": "Use the profile menu to switch language and light/dark theme. In Settings, set your display name, time zone and currency. Changing currency only changes the displayed symbol; amounts are not converted.",
      "guide.materials.title": "12. Materials and builder",
      "guide.materials.body": "Open Materials, create a lesson, and add sections and exercises. Use Manual Input or Bulk Edit where supported by the exercise type. Save your changes and open Preview to check the activities.",
      "guide.live.title": "13. Live lesson",
      "guide.live.join": "Open a lesson in the calendar, start it and choose a material. The student joins from their personal portal. Use Google Meet for audio and video if a link is configured.",
      "guide.live.tools": "During a lesson, use Follow me, Bring student here, the pointer, Live Notes and Fillers. Review the student's answers and finish the lesson with Finish lesson.",
      "guide.homework.title": "14. Homework, notebook and vocabulary",
      "guide.homework.body": "Mark a section as homework in the builder and assign it to a student. The student opens Homework in the portal, completes it and presses Submit. The teacher opens the submission for review, leaves feedback and can return it for revision.",
      "guide.homework.notebook": "My Notebook is for the student's personal notes. In My Vocabulary, students can save words, pronunciation and translations, then practise selected words.",
      "guide.automaticCharges.title": "Important information about automatic charges:",
      "guide.automaticCharges.body": "ProfiProfit automatically charges the lesson price according to its status. If a lesson is rescheduled or cancelled without charge, change its status to Rescheduled or Cancelled — no charge. Record payments when you actually receive the money.",
      "guide.gotIt": "Got it",
      "guide.closeLabel": "Close",
      "guide.legacy.subtitle": "Manage students, schedules, payments and Telegram",
      "guide.legacy.portal": "In the student's ⋮ menu, choose Student portal link and send it to them. The student can view their balance, top-ups and lessons.",
      "guide.legacy.teacherTelegram": "After connecting, the bot can send the teacher lesson reminders and notifications about schedule changes, payments and student balances. Enter your Telegram username in Settings so students can contact you.",
      "guide.legacy.settings": "Use the profile menu to switch language, currency symbol and light/dark theme. Selecting a currency only changes the symbol; amounts are not converted. Set your teacher name and time zone in General settings.",
      "settings.title": "Settings",
      "settings.intro": "Set up ProfiProfit for your time zone and teaching workflow.",
      "settings.guideTitle": "ProfiProfit user guide",
      "settings.guideIntro": "Materials, live lessons, homework, student portal, calendar and payments.",
      "settings.openGuide": "Open guide",
      "settings.general": "General settings",
      "settings.generalIntro": "These settings affect how schedules and amounts are displayed.",
      "settings.teacherName": "Teacher name",
      "settings.namePlaceholder": "e.g. Tatiana",
      "settings.save": "Save",
      "settings.nameHint": "This name appears in the greeting on the home page.",
      "settings.timeZone": "Teacher time zone",
      "settings.city.minsk": "Minsk",
      "settings.city.riga": "Riga",
      "settings.city.warsaw": "Warsaw",
      "settings.city.vilnius": "Vilnius",
      "settings.city.berlin": "Berlin",
      "settings.city.london": "London",
      "settings.city.newYork": "New York",
      "settings.city.losAngeles": "Los Angeles",
      "settings.currency": "Currency",
      "settings.currencyHint": "Only the currency symbol changes. Amounts are not converted.",
      "settings.timer": "Lesson timer",
      "settings.timerAutostart": "Automatically start the timer when a lesson begins",
      "settings.timerHint": "This preference applies to new live lessons in this browser.",
      "settings.contact": "Student contact",
      "settings.contactHint": "Enter your Telegram username so students can contact you. It will be included in relevant bot notifications. This field is optional.",
      "settings.telegramUsername": "Telegram username",
      "settings.teacherTelegram": "Teacher Telegram",
      "settings.checking": "Checking…",
      "settings.connected": "Connected ✓",
      "settings.notConnected": "Not connected",
      "settings.createLink": "Create connection link",
      "settings.refreshLink": "Refresh connection link",
      "settings.copyLink": "Copy link",
      "settings.teacherTelegramHint": "Connect your teacher Telegram account for personal ProfiProfit notifications. Connecting the bot and entering a contact username for students are separate settings.",
      "settings.teacherTelegramSteps": "1. Create a connection link. 2. Open it in Telegram. 3. Press Start. Then check the connection status in Settings.",
      "settings.studentTelegram": "Student Telegram",
      "settings.studentTelegramHint": "Open the student card, then Telegram settings. Copy the personal connection link and send it directly to the student.",
      "settings.telegramLinksHint": "Teachers and students use different personal connection links. The general bot link does not replace a personal link.",
      "settings.studentOpensLink": "The student opens their personal link.",
      "settings.studentOpensBot": "Opens the ProfiProfit Telegram bot and presses",
      "settings.studentConnected": "After connecting, the Telegram status appears on the student card. Notification preferences can be selected there.",
      "settings.openBot": "Open Telegram bot ↗",
      "profile.heading": "Profile & settings",
      "profile.language": "Language",
      "profile.darkTheme": "Dark theme",
      "profile.lightTheme": "Light theme",
      "profile.logout": "Log out",
      "profile.profile": "Profile",
      "dashboard.hello": "Hello",
      "dashboard.goodMorning": "Good morning",
      "dashboard.goodAfternoon": "Good afternoon",
      "dashboard.goodEvening": "Good evening",
      "dashboard.welcome": "Welcome to ProfiProfit",
      "dashboard.activeStudents": "Active students",
      "dashboard.accruedMonth": "Accrued this month",
      "dashboard.earnedAll": "Earned all time",
      "dashboard.lessonsToday": "Lessons today",
      "dashboard.paymentsMonth": "Payments received this month",
      "dashboard.lowBalances": "Low student balances",
      "dashboard.lessonsMonth": "Lessons this month",
      "dashboard.activeStudentsCount": "Active students",
      "dashboard.debt": "Debt",
      "dashboard.topup": "Top up needed",
      "dashboard.lowBalance": "Low balance",
      "dashboard.noLowBalances": "No low balances",
      "dashboard.summary": "Summary",
      "calendar.title": "Calendar",
      "calendar.today": "Today",
      "calendar.addLesson": "Add lesson",
      "calendar.minutes": "min",
      "calendar.inProgress": "● In progress",
      "calendar.close": "Close",
      "calendar.editFeedback": "Edit feedback",
      "calendar.addFeedback": "Add feedback",
      "calendar.lessonFeedback": "Lesson feedback",
      "calendar.feedbackError": "Could not load feedback",
      "calendar.goToLesson": "▶ Go to lesson",
      "calendar.openLesson": "▶ Open lesson",
      "calendar.editLesson": "Edit lesson",
      "lessonStatus.pending": "Scheduled",
      "lessonStatus.conducted": "Completed",
      "lessonStatus.rescheduled": "Rescheduled",
      "lessonStatus.cancelledCharge": "Cancelled — charge",
      "lessonStatus.cancelledFree": "Cancelled — no charge"
    },
    "ru": {
      "navigation.dashboard": "Главная",
      "navigation.students": "Ученики",
      "navigation.materials": "Материалы",
      "guide.brand": "ProfiProfit",
      "guide.title": "Часто задаваемые вопросы",
      "guide.subtitle": "Работа с учениками, материалами, занятиями, домашними заданиями, оплатами и Telegram",
      "guide.closeIcon": "×",
      "guide.gettingStarted.title": "1. С чего начать",
      "guide.gettingStarted.addStudent": "В разделе «Ученики» нажмите «+» и выберите «Ученик».",
      "guide.gettingStarted.details": "Укажите имя и стоимость одного занятия. Электронную почту и Telegram можно добавить позже.",
      "guide.gettingStarted.group": "Для групповых уроков создайте группу через «+» → «Группа» и добавьте учеников.",
      "guide.gettingStarted.payment": "Внесите уже полученные деньги через «+» → «Платёж» или из карточки ученика.",
      "guide.calendar.title": "2. Календарь и занятия",
      "guide.calendar.create": "Откройте «Календарь» и нажмите «+», чтобы добавить занятие. Выберите ученика или группу, дату, время, длительность, стоимость и статус. Для повторяющегося расписания включите «Повторять еженедельно» и выберите дни.",
      "guide.calendar.edit": "Нажмите на занятие в календаре, чтобы посмотреть или изменить его. У повторяющихся занятий проверяйте, удаляете ли вы только один урок или этот и все последующие.",
      "guide.charges.title": "3. Статусы и списания",
      "guide.charges.scheduled": "Запланировано",
      "guide.charges.notYet": "— списания пока нет.",
      "guide.charges.conducted": "Проведено",
      "guide.charges.lessonPrice": "— списать стоимость занятия.",
      "guide.charges.rescheduled": "Перенесено",
      "guide.charges.noCharge": "— не списывать.",
      "guide.charges.cancelledCharged": "Отменено — списать",
      "guide.charges.amount": "— списать стоимость.",
      "guide.charges.cancelledFree": "Отменено — не списывать",
      "guide.charges.group": "В групповых занятиях посещаемость и списание можно корректировать отдельно для каждого участника. В карточке ученика откройте историю занятий и нажмите на статус прошедшего урока.",
      "guide.balance.title": "4. Баланс и платежи",
      "guide.balance.formula": "Баланс = внесённые платежи − списания за занятия.",
      "guide.balance.example": "Например, ученик внёс 400 BYN, а за три занятия по 40 BYN списано 120 BYN: остаток — 280 BYN.",
      "guide.balance.payment": "Чтобы записать оплату, нажмите «+» → «Платёж» или «Внести оплату» в карточке ученика. Укажите фактическую сумму и дату получения денег.",
      "guide.students.title": "5. Ученики и группы",
      "guide.students.card": "Нажмите на карточку ученика, чтобы увидеть баланс, пополнения и историю занятий. Меню «⋮» позволяет изменить данные, включить ученика в группу, скопировать ссылку в личный кабинет, заархивировать или удалить ученика.",
      "guide.students.groups": "У группы есть меню «⋮» для изменения названия или удаления группы. Удаление группы не удаляет карточки учеников. Список учеников можно сортировать, а архивных — показывать отдельным флажком.",
      "guide.portal.title": "6. Личный кабинет ученика",
      "guide.portal.share": "В меню «⋮» ученика выберите «Ссылка ученика» и отправьте персональную ссылку самому ученику. Не публикуйте её в общих чатах.",
      "guide.portal.features": "В кабинете ученик видит календарь, занятия и заметки, баланс и платежи. Здесь можно присоединиться к открытому преподавателем занятию, выполнить назначенную домашнюю работу, открыть свой блокнот и словарь.",
      "guide.teacherTelegram.title": "7. Как подключить Telegram преподавателю?",
      "guide.teacherTelegram.settings": "Откройте «Настройки» → «Telegram преподавателя».",
      "guide.teacherTelegram.connect": "Нажмите «Создать ссылку подключения» и откройте её в Telegram.",
      "guide.teacherTelegram.press": "Нажмите",
      "guide.telegram.start": "Start",
      "guide.teacherTelegram.connected": ". После этого в настройках ProfiProfit должен появиться статус «Подключён».",
      "guide.teacherTelegram.features": "Подключение позволяет получать доступные уведомления ProfiProfit. Набор уведомлений зависит от включённых функций и настроек. Контактное имя пользователя в Telegram можно указать отдельно.",
      "guide.studentTelegram.title": "8. Как подключить Telegram ученику?",
      "guide.studentTelegram.card": "Откройте карточку ученика в разделе «Ученики».",
      "guide.studentTelegram.share": "В блоке «Telegram-уведомления» нажмите «Скопировать ссылку для подключения Telegram» и отправьте её ученику.",
      "guide.studentTelegram.press": "Ученик открывает персональную ссылку, переходит в бот ProfiProfit и нажимает",
      "guide.punctuation.period": ".",
      "guide.studentTelegram.connected": "После подключения в карточке появится статус Telegram. Ученик должен подключить бота сам — одного имени пользователя недостаточно.",
      "guide.telegram.openBot": "Открыть Telegram-бота ProfiProfit",
      "guide.notifications.title": "9. Какие уведомления отправляет Telegram?",
      "guide.notifications.reminders": "Напоминания о занятиях:",
      "guide.notifications.remindersBody": "ученику можно включить сообщения за 1 час и за 10 минут до урока.",
      "guide.notifications.changes": "Переносы и отмены:",
      "guide.notifications.changesBody": "ученик получает уведомление об изменении или удалении занятия, если включён соответствующий переключатель.",
      "guide.notifications.payments": "Оплаты:",
      "guide.notifications.paymentsBody": "ученик получает сообщение о поступившей оплате, если включено уведомление об оплатах. Преподаватель с подключённым Telegram также получает уведомление.",
      "guide.notifications.balance": "Баланс:",
      "guide.notifications.balanceBody": "бот сообщает о низком или отрицательном балансе. Преподаватель также получает предупреждения о задолженности перед предстоящим занятием.",
      "guide.notifications.messages": "Сообщения:",
      "guide.notifications.messagesBody": "ученик может написать преподавателю через бота. Ответьте на пересланное сообщение в Telegram функцией «Ответить» — бот передаст ответ ученику.",
      "guide.notifications.settings": "Настройки напоминаний, изменений расписания и оплат находятся в карточке конкретного ученика. Преподавательские уведомления отправляются на подключённый Telegram преподавателя.",
      "guide.disconnect.title": "10. Как отключить Telegram?",
      "guide.disconnect.command": "Ученик может отправить боту команду",
      "guide.disconnect.stop": "/stop",
      "guide.disconnect.or": "или",
      "guide.disconnect.disconnect": "/disconnect",
      "guide.disconnect.reconnect": ", чтобы отключить уведомления. Чтобы снова подключиться, используйте персональную ссылку из карточки ученика.",
      "guide.settings.title": "11. Настройки",
      "guide.settings.body": "В меню профиля можно переключить язык и светлую/тёмную тему. В основных настройках укажите имя преподавателя, часовой пояс и валюту. Выбор валюты меняет только обозначение сумм — пересчёта по курсу нет.",
      "guide.materials.title": "12. Материалы и конструктор",
      "guide.materials.body": "Откройте раздел «Материалы», создайте урок и добавьте секции и упражнения. Используйте ручной или массовый ввод, если выбранный тип упражнения его поддерживает. Сохраните изменения и откройте предварительный просмотр, чтобы проверить задания.",
      "guide.live.title": "13. Интерактивное занятие",
      "guide.live.join": "Откройте занятие в календаре, запустите его и выберите материал. Ученик подключается через личный кабинет. Для голосовой и видеосвязи используйте Google Meet, если ссылка настроена.",
      "guide.live.tools": "Во время урока используйте режим следования за преподавателем, переход ученика к текущему заданию, указку, заметки урока и мини-игры. Проверьте ответы ученика и завершите занятие кнопкой завершения урока.",
      "guide.homework.title": "14. Домашние задания, блокнот и словарь",
      "guide.homework.body": "В конструкторе выделите секцию для домашней работы и назначьте её ученику. Ученик открывает домашнее задание в личном кабинете, выполняет задания и отправляет их на проверку. Преподаватель открывает отправленную работу для проверки, оставляет комментарий и при необходимости возвращает её на доработку.",
      "guide.homework.notebook": "Личный блокнот предназначен для записей ученика. В личном словаре можно сохранять слова, произношение и перевод, а затем практиковать выбранные слова.",
      "guide.automaticCharges.title": "Важно об автоматическом списании:",
      "guide.automaticCharges.body": "ProfiProfit автоматически списывает стоимость занятия в соответствии с его статусом. Если урок перенесён или отменён без оплаты, измените статус на «Перенесено» или «Отменено — не списывать». Вносите платежи в систему, когда действительно получили деньги.",
      "guide.gotIt": "Понятно",
      "guide.closeLabel": "Закрыть",
      "guide.legacy.subtitle": "Работа с учениками, расписанием, оплатами и Telegram",
      "guide.legacy.portal": "В меню «⋮» ученика выберите «Ссылка для ученика» и отправьте её. Ученик сможет просматривать баланс, пополнения и занятия.",
      "guide.legacy.teacherTelegram": "После подключения бот сможет присылать преподавателю напоминания о занятиях, уведомления об изменениях расписания, оплатах и состоянии балансов учеников. Для контакта с учениками можно указать своё имя пользователя в Telegram в настройках.",
      "guide.legacy.settings": "В меню профиля можно переключить язык, обозначение валюты и светлую/тёмную тему. Выбор валюты меняет только отображаемый символ — пересчёта по курсу нет. В основных настройках также можно указать имя преподавателя и часовой пояс.",
      "settings.title": "Настройки",
      "settings.intro": "Настройте ProfiProfit под свой часовой пояс и рабочий процесс.",
      "settings.guideTitle": "Инструкция по работе с ProfiProfit",
      "settings.guideIntro": "Материалы, интерактивные занятия, домашние задания, кабинет ученика, календарь и платежи.",
      "settings.openGuide": "Открыть инструкцию",
      "settings.general": "Основные настройки",
      "settings.generalIntro": "Эти параметры влияют на отображение расписания и сумм.",
      "settings.teacherName": "Имя преподавателя",
      "settings.namePlaceholder": "Например, Татьяна",
      "settings.save": "Сохранить",
      "settings.nameHint": "Это имя будет отображаться в приветствии на главной странице.",
      "settings.timeZone": "Часовой пояс преподавателя",
      "settings.city.minsk": "Минск",
      "settings.city.riga": "Рига",
      "settings.city.warsaw": "Варшава",
      "settings.city.vilnius": "Вильнюс",
      "settings.city.berlin": "Берлин",
      "settings.city.london": "Лондон",
      "settings.city.newYork": "Нью-Йорк",
      "settings.city.losAngeles": "Лос-Анджелес",
      "settings.currency": "Валюта",
      "settings.currencyHint": "Меняется только обозначение валюты, конвертации сумм нет.",
      "settings.timer": "Таймер урока",
      "settings.timerAutostart": "Автоматически запускать таймер с началом урока",
      "settings.timerHint": "Настройка действует в этом браузере только для новых интерактивных занятий.",
      "settings.contact": "Контакт для учеников",
      "settings.contactHint": "Укажите Telegram username, чтобы ученики могли связаться с вами. Контакт будет добавляться в подходящие уведомления бота. Поле необязательное.",
      "settings.telegramUsername": "Telegram username",
      "settings.teacherTelegram": "Telegram преподавателя",
      "settings.checking": "Проверяем…",
      "settings.connected": "Подключён ✓",
      "settings.notConnected": "Не подключён",
      "settings.createLink": "Создать ссылку подключения",
      "settings.refreshLink": "Обновить ссылку подключения",
      "settings.copyLink": "Скопировать ссылку",
      "settings.teacherTelegramHint": "Подключите Telegram преподавателя для личных уведомлений ProfiProfit. Подключение бота и указание контактного username для учеников — разные настройки.",
      "settings.teacherTelegramSteps": "1. Создайте ссылку. 2. Откройте её в Telegram. 3. Нажмите Start. После этого проверьте статус подключения в настройках.",
      "settings.studentTelegram": "Telegram учеников",
      "settings.studentTelegramHint": "Откройте карточку ученика, затем настройки Telegram. Скопируйте персональную ссылку подключения и отправьте её ученику.",
      "settings.telegramLinksHint": "Для преподавателя и ученика используются разные персональные ссылки подключения. Обычная ссылка на бота не заменяет персональную ссылку.",
      "settings.studentOpensLink": "Ученик открывает персональную ссылку.",
      "settings.studentOpensBot": "Переходит в Telegram-бот ProfiProfit и нажимает",
      "settings.studentConnected": "После подключения в карточке ученика появится статус Telegram. Там же можно выбрать, какие уведомления получать.",
      "settings.openBot": "Открыть Telegram-бота ↗",
      "profile.heading": "Профиль и настройки",
      "profile.language": "Язык",
      "profile.darkTheme": "Тёмная тема",
      "profile.lightTheme": "Светлая тема",
      "profile.logout": "Выйти",
      "profile.profile": "Профиль",
      "dashboard.hello": "Привет",
      "dashboard.goodMorning": "Доброе утро",
      "dashboard.goodAfternoon": "Добрый день",
      "dashboard.goodEvening": "Добрый вечер",
      "dashboard.welcome": "Рады видеть тебя в ProfiProfit",
      "dashboard.activeStudents": "Активные ученики",
      "dashboard.accruedMonth": "Начислено за месяц",
      "dashboard.earnedAll": "Заработано за всё время",
      "dashboard.lessonsToday": "Занятий сегодня",
      "dashboard.paymentsMonth": "Получено платежей за месяц",
      "dashboard.lowBalances": "Низкие балансы",
      "dashboard.lessonsMonth": "Занятий в этом месяце",
      "dashboard.activeStudentsCount": "Активных учеников",
      "dashboard.debt": "Задолженность",
      "dashboard.topup": "Нужно пополнить",
      "dashboard.lowBalance": "Низкий баланс",
      "dashboard.noLowBalances": "Нет учеников с низким балансом",
      "dashboard.summary": "Сводка",
      "calendar.title": "Календарь",
      "calendar.today": "Сегодня",
      "calendar.addLesson": "Добавить занятие",
      "calendar.minutes": "мин",
      "calendar.inProgress": "● Идёт занятие",
      "calendar.close": "Закрыть",
      "calendar.editFeedback": "Редактировать отзыв",
      "calendar.addFeedback": "Добавить отзыв",
      "calendar.lessonFeedback": "Отзыв о занятии",
      "calendar.feedbackError": "Не удалось загрузить отзыв",
      "calendar.goToLesson": "▶ Перейти к занятию",
      "calendar.openLesson": "▶ Открыть занятие",
      "calendar.editLesson": "Редактировать занятие",
      "lessonStatus.pending": "Запланировано",
      "lessonStatus.conducted": "Проведено",
      "lessonStatus.rescheduled": "Перенесено",
      "lessonStatus.cancelledCharge": "Отменено — списать",
      "lessonStatus.cancelledFree": "Отменено — не списывать"
    },
    "pl": {
      "navigation.dashboard": "Pulpit",
      "navigation.students": "Uczniowie",
      "navigation.materials": "Materiały",
      "guide.brand": "ProfiProfit",
      "guide.title": "Najczęściej zadawane pytania (FAQ)",
      "guide.subtitle": "Zarządzanie uczniami, materiałami, zajęciami na żywo, pracami domowymi, płatnościami i Telegramem",
      "guide.closeIcon": "×",
      "guide.gettingStarted.title": "1. Pierwsze kroki",
      "guide.gettingStarted.addStudent": "W sekcji „Uczniowie” kliknij „+” i wybierz „Uczeń”.",
      "guide.gettingStarted.details": "Podaj imię ucznia i cenę jednej lekcji. Adres e-mail i Telegram możesz dodać później.",
      "guide.gettingStarted.group": "Aby prowadzić zajęcia grupowe, utwórz grupę za pomocą „+” → „Grupa” i dodaj uczniów.",
      "guide.gettingStarted.payment": "Zarejestruj otrzymane płatności za pomocą „+” → „Płatność” lub z poziomu karty ucznia.",
      "guide.calendar.title": "2. Kalendarz i zajęcia",
      "guide.calendar.create": "Otwórz kalendarz i kliknij „+”, aby dodać zajęcia. Wybierz ucznia lub grupę, datę, godzinę, czas trwania, cenę i status. W przypadku zajęć cyklicznych włącz powtarzanie co tydzień i wybierz dni.",
      "guide.calendar.edit": "Kliknij zajęcia w kalendarzu, aby wyświetlić lub edytować ich szczegóły. W przypadku zajęć cyklicznych sprawdź, czy usuwasz tylko te zajęcia, czy również wszystkie kolejne.",
      "guide.charges.title": "3. Statusy i rozliczenia",
      "guide.charges.scheduled": "Zaplanowane",
      "guide.charges.notYet": "— opłata nie została jeszcze naliczona.",
      "guide.charges.conducted": "Przeprowadzone",
      "guide.charges.lessonPrice": "— nalicz opłatę za zajęcia.",
      "guide.charges.rescheduled": "Przełożone",
      "guide.charges.noCharge": "— nie naliczaj opłaty.",
      "guide.charges.cancelledCharged": "Odwołane — płatne",
      "guide.charges.amount": "— nalicz opłatę.",
      "guide.charges.cancelledFree": "Odwołane — bez opłaty",
      "guide.charges.group": "W przypadku zajęć grupowych można osobno skorygować obecność i opłatę każdego uczestnika. Otwórz historię zajęć na karcie ucznia i kliknij status zakończonych zajęć.",
      "guide.balance.title": "4. Saldo i płatności",
      "guide.balance.formula": "Saldo = zarejestrowane płatności − opłaty za zajęcia.",
      "guide.balance.example": "Na przykład uczeń wpłaca 400 BYN, a opłata za trzy zajęcia po 40 BYN wynosi 120 BYN: pozostałe saldo to 280 BYN.",
      "guide.balance.payment": "Aby zarejestrować płatność, kliknij „+” → „Płatność” lub „Dodaj płatność” na karcie ucznia. Wprowadź faktyczną kwotę i datę otrzymania pieniędzy.",
      "guide.students.title": "5. Uczniowie i grupy",
      "guide.students.card": "Kliknij kartę ucznia, aby zobaczyć saldo, wpłaty i historię zajęć. Menu „⋮” pozwala edytować dane, dodać ucznia do grupy, skopiować link do jego panelu, zarchiwizować lub usunąć ucznia.",
      "guide.students.groups": "Menu „⋮” grupy umożliwia zmianę jej nazwy lub usunięcie grupy. Usunięcie grupy nie usuwa kart uczniów. Listę uczniów można sortować, a zarchiwizowanych uczniów wyświetlić za pomocą osobnego pola wyboru.",
      "guide.portal.title": "6. Panel ucznia",
      "guide.portal.share": "W menu działań ucznia wybierz link do panelu ucznia i wyślij go bezpośrednio uczniowi. Nie udostępniaj go na publicznych czatach.",
      "guide.portal.features": "W panelu ucznia znajdują się kalendarz, zajęcia i notatki, saldo oraz płatności. Uczeń może dołączyć do aktywnych zajęć, wykonać zadaną pracę domową oraz otworzyć swój notatnik i słownik.",
      "guide.teacherTelegram.title": "7. Jak nauczyciel może połączyć Telegram?",
      "guide.teacherTelegram.settings": "Otwórz „Ustawienia” → „Telegram nauczyciela”.",
      "guide.teacherTelegram.connect": "Kliknij opcję utworzenia linku do połączenia i otwórz go w Telegramie.",
      "guide.teacherTelegram.press": "Naciśnij",
      "guide.telegram.start": "Start",
      "guide.teacherTelegram.connected": ". Następnie w ustawieniach ProfiProfit powinien pojawić się status „Połączono”.",
      "guide.teacherTelegram.features": "Połączenie umożliwia odbieranie dostępnych powiadomień ProfiProfit. Ich rodzaje zależą od włączonych funkcji i ustawień. Kontaktową nazwę użytkownika Telegram można podać osobno.",
      "guide.studentTelegram.title": "8. Jak uczeń może połączyć Telegram?",
      "guide.studentTelegram.card": "Otwórz kartę ucznia w sekcji „Uczniowie”.",
      "guide.studentTelegram.share": "W sekcji powiadomień Telegram skopiuj link do połączenia i wyślij go uczniowi.",
      "guide.studentTelegram.press": "Uczeń otwiera swój indywidualny link, przechodzi do bota ProfiProfit i naciska",
      "guide.punctuation.period": ".",
      "guide.studentTelegram.connected": "Po połączeniu na karcie ucznia pojawi się status Telegram. Uczeń musi sam połączyć bota; sama nazwa użytkownika nie wystarczy.",
      "guide.telegram.openBot": "Otwórz bota ProfiProfit w Telegramie",
      "guide.notifications.title": "9. Jakie powiadomienia wysyła Telegram?",
      "guide.notifications.reminders": "Przypomnienia o zajęciach:",
      "guide.notifications.remindersBody": "można włączyć powiadomienia dla ucznia na godzinę i 10 minut przed zajęciami.",
      "guide.notifications.changes": "Przełożenie i odwołanie zajęć:",
      "guide.notifications.changesBody": "uczeń otrzymuje powiadomienie o zmianie lub usunięciu zajęć, jeśli odpowiednia opcja jest włączona.",
      "guide.notifications.payments": "Płatności:",
      "guide.notifications.paymentsBody": "uczeń otrzymuje powiadomienie o otrzymanej płatności, jeśli powiadomienia o płatnościach są włączone. Nauczyciel z połączonym Telegramem również otrzymuje powiadomienie.",
      "guide.notifications.balance": "Saldo:",
      "guide.notifications.balanceBody": "bot informuje o niskim lub ujemnym saldzie. Nauczyciel otrzymuje również ostrzeżenia o zaległościach przed nadchodzącymi zajęciami.",
      "guide.notifications.messages": "Wiadomości:",
      "guide.notifications.messagesBody": "uczeń może napisać do nauczyciela za pośrednictwem bota. Odpowiedz na przekazaną wiadomość w Telegramie za pomocą funkcji „Odpowiedz” — bot przekaże odpowiedź uczniowi.",
      "guide.notifications.settings": "Ustawienia przypomnień, zmian harmonogramu i płatności znajdują się na karcie danego ucznia. Powiadomienia nauczyciela są wysyłane na jego połączone konto Telegram.",
      "guide.disconnect.title": "10. Jak odłączyć Telegram?",
      "guide.disconnect.command": "Uczeń może wysłać do bota polecenie",
      "guide.disconnect.stop": "/stop",
      "guide.disconnect.or": "lub",
      "guide.disconnect.disconnect": "/disconnect",
      "guide.disconnect.reconnect": ", aby wyłączyć powiadomienia. Aby ponownie połączyć konto, skorzystaj z indywidualnego linku z karty ucznia.",
      "guide.settings.title": "11. Ustawienia",
      "guide.settings.body": "W menu profilu można zmienić język i jasny lub ciemny motyw. W ustawieniach podaj wyświetlaną nazwę, strefę czasową i walutę. Zmiana waluty zmienia wyłącznie wyświetlany symbol — kwoty nie są przeliczane.",
      "guide.materials.title": "12. Materiały i kreator",
      "guide.materials.body": "Otwórz sekcję „Materiały”, utwórz lekcję i dodaj sekcje oraz ćwiczenia. Skorzystaj z ręcznego lub zbiorczego wprowadzania danych, jeśli dany typ ćwiczenia je obsługuje. Zapisz zmiany i otwórz podgląd, aby sprawdzić ćwiczenia.",
      "guide.live.title": "13. Zajęcia na żywo",
      "guide.live.join": "Otwórz zajęcia w kalendarzu, rozpocznij je i wybierz materiał. Uczeń dołącza ze swojego panelu. Do rozmów audio i wideo użyj Google Meet, jeśli skonfigurowano link.",
      "guide.live.tools": "Podczas zajęć korzystaj z funkcji śledzenia nauczyciela, przenoszenia ucznia do bieżącego ćwiczenia, wskaźnika, notatek z zajęć i gier. Sprawdź odpowiedzi ucznia i zakończ zajęcia odpowiednim przyciskiem.",
      "guide.homework.title": "14. Praca domowa, notatnik i słownik",
      "guide.homework.body": "Oznacz sekcję w kreatorze jako pracę domową i przydziel ją uczniowi. Uczeń otwiera pracę domową w panelu, wykonuje zadania i przesyła je do sprawdzenia. Nauczyciel otwiera przesłaną pracę, zostawia informację zwrotną i może zwrócić ją do poprawy.",
      "guide.homework.notebook": "Notatnik służy do osobistych notatek ucznia. W słowniku uczniowie mogą zapisywać słowa, wymowę i tłumaczenia, a następnie ćwiczyć wybrane słowa.",
      "guide.automaticCharges.title": "Ważne informacje o automatycznym naliczaniu opłat:",
      "guide.automaticCharges.body": "ProfiProfit automatycznie nalicza opłatę za zajęcia zgodnie z ich statusem. Jeśli zajęcia zostały przełożone lub odwołane bez opłaty, zmień status na „Przełożone” lub „Odwołane — bez opłaty”. Rejestruj płatności wtedy, gdy faktycznie otrzymasz pieniądze.",
      "guide.gotIt": "Rozumiem",
      "guide.closeLabel": "Zamknij",
      "guide.legacy.subtitle": "Zarządzanie uczniami, harmonogramem, płatnościami i Telegramem",
      "guide.legacy.portal": "W menu „⋮” ucznia wybierz link do panelu ucznia i wyślij go uczniowi. Uczeń będzie mógł sprawdzać saldo, wpłaty i zajęcia.",
      "guide.legacy.teacherTelegram": "Po połączeniu bot może wysyłać nauczycielowi przypomnienia o zajęciach oraz powiadomienia o zmianach harmonogramu, płatnościach i saldach uczniów. W ustawieniach możesz podać swoją nazwę użytkownika Telegram, aby uczniowie mogli się z Tobą kontaktować.",
      "guide.legacy.settings": "W menu profilu można zmienić język, symbol waluty oraz jasny lub ciemny motyw. Wybór waluty zmienia tylko symbol — kwoty nie są przeliczane. W ustawieniach ogólnych można podać nazwę nauczyciela i strefę czasową.",
      "settings.title": "Ustawienia",
      "settings.intro": "Dostosuj ProfiProfit do swojej strefy czasowej i sposobu pracy.",
      "settings.guideTitle": "Instrukcja obsługi ProfiProfit",
      "settings.guideIntro": "Materiały, zajęcia na żywo, prace domowe, panel ucznia, kalendarz i płatności.",
      "settings.openGuide": "Otwórz instrukcję",
      "settings.general": "Ustawienia ogólne",
      "settings.generalIntro": "Te ustawienia wpływają na sposób wyświetlania harmonogramu i kwot.",
      "settings.teacherName": "Imię nauczyciela",
      "settings.namePlaceholder": "np. Anna",
      "settings.save": "Zapisz",
      "settings.nameHint": "To imię pojawi się w powitaniu na stronie głównej.",
      "settings.timeZone": "Strefa czasowa nauczyciela",
      "settings.city.minsk": "Mińsk",
      "settings.city.riga": "Ryga",
      "settings.city.warsaw": "Warszawa",
      "settings.city.vilnius": "Wilno",
      "settings.city.berlin": "Berlin",
      "settings.city.london": "Londyn",
      "settings.city.newYork": "Nowy Jork",
      "settings.city.losAngeles": "Los Angeles",
      "settings.currency": "Waluta",
      "settings.currencyHint": "Zmienia się tylko symbol waluty. Kwoty nie są przeliczane.",
      "settings.timer": "Minutnik lekcji",
      "settings.timerAutostart": "Automatycznie uruchamiaj minutnik na początku lekcji",
      "settings.timerHint": "To ustawienie dotyczy nowych zajęć na żywo w tej przeglądarce.",
      "settings.contact": "Kontakt dla uczniów",
      "settings.contactHint": "Podaj nazwę użytkownika Telegram, aby uczniowie mogli się z Tobą kontaktować. Będzie ona dodawana do odpowiednich powiadomień bota. Pole jest opcjonalne.",
      "settings.telegramUsername": "Nazwa użytkownika Telegram",
      "settings.teacherTelegram": "Telegram nauczyciela",
      "settings.checking": "Sprawdzanie…",
      "settings.connected": "Połączono ✓",
      "settings.notConnected": "Nie połączono",
      "settings.createLink": "Utwórz link do połączenia",
      "settings.refreshLink": "Odśwież link do połączenia",
      "settings.copyLink": "Kopiuj link",
      "settings.teacherTelegramHint": "Połącz konto Telegram nauczyciela, aby otrzymywać osobiste powiadomienia ProfiProfit. Połączenie bota i podanie kontaktowej nazwy użytkownika dla uczniów to osobne ustawienia.",
      "settings.teacherTelegramSteps": "1. Utwórz link. 2. Otwórz go w Telegramie. 3. Naciśnij Start. Następnie sprawdź status połączenia w ustawieniach.",
      "settings.studentTelegram": "Telegram uczniów",
      "settings.studentTelegramHint": "Otwórz kartę ucznia, a następnie ustawienia Telegram. Skopiuj indywidualny link do połączenia i wyślij go bezpośrednio uczniowi.",
      "settings.telegramLinksHint": "Nauczyciele i uczniowie korzystają z różnych indywidualnych linków do połączenia. Ogólny link do bota nie zastępuje indywidualnego linku.",
      "settings.studentOpensLink": "Uczeń otwiera swój indywidualny link.",
      "settings.studentOpensBot": "Przechodzi do bota ProfiProfit w Telegramie i naciska",
      "settings.studentConnected": "Po połączeniu na karcie ucznia pojawi się status Telegram. Można tam również wybrać rodzaje powiadomień.",
      "settings.openBot": "Otwórz bota Telegram ↗",
      "profile.heading": "Profil i ustawienia",
      "profile.language": "Język",
      "profile.darkTheme": "Ciemny motyw",
      "profile.lightTheme": "Jasny motyw",
      "profile.logout": "Wyloguj się",
      "profile.profile": "Profil",
      "dashboard.hello": "Cześć",
      "dashboard.goodMorning": "Dzień dobry",
      "dashboard.goodAfternoon": "Dzień dobry",
      "dashboard.goodEvening": "Dobry wieczór",
      "dashboard.welcome": "Witaj w ProfiProfit",
      "dashboard.activeStudents": "Aktywni uczniowie",
      "dashboard.accruedMonth": "Naliczone w tym miesiącu",
      "dashboard.earnedAll": "Łączne zarobki",
      "dashboard.lessonsToday": "Dzisiejsze zajęcia",
      "dashboard.paymentsMonth": "Płatności otrzymane w tym miesiącu",
      "dashboard.lowBalances": "Niskie salda uczniów",
      "dashboard.lessonsMonth": "Zajęcia w tym miesiącu",
      "dashboard.activeStudentsCount": "Aktywni uczniowie",
      "dashboard.debt": "Zadłużenie",
      "dashboard.topup": "Wymagane doładowanie",
      "dashboard.lowBalance": "Niskie saldo",
      "dashboard.noLowBalances": "Brak uczniów z niskim saldem",
      "dashboard.summary": "Podsumowanie",
      "calendar.title": "Kalendarz",
      "calendar.today": "Dzisiaj",
      "calendar.addLesson": "Dodaj zajęcia",
      "calendar.minutes": "min",
      "calendar.inProgress": "● Zajęcia w toku",
      "calendar.close": "Zamknij",
      "calendar.editFeedback": "Edytuj opinię",
      "calendar.addFeedback": "Dodaj opinię",
      "calendar.lessonFeedback": "Opinia o zajęciach",
      "calendar.feedbackError": "Nie udało się wczytać opinii",
      "calendar.goToLesson": "▶ Przejdź do zajęć",
      "calendar.openLesson": "▶ Otwórz zajęcia",
      "calendar.editLesson": "Edytuj zajęcia",
      "lessonStatus.pending": "Zaplanowane",
      "lessonStatus.conducted": "Przeprowadzone",
      "lessonStatus.rescheduled": "Przełożone",
      "lessonStatus.cancelledCharge": "Odwołane — płatne",
      "lessonStatus.cancelledFree": "Odwołane — bez opłaty"
    }
  };
  // END GENERATED SHARED MESSAGES
  function sharedMessage(id,locale) {
    return sharedMessages[locale]?.[id] ?? sharedMessages.en[id];
  }
  const sharedNavigation = [
    ['[data-native-tab="dashboard"],#nav-dashboard','navigation.dashboard'],
    ['[data-native-tab="students"],#nav-students','navigation.students'],
    ['[data-native-tab="materials"],#nav-materials','navigation.materials']
  ];
  const STORAGE_KEY = 'profiprofit-language';
  const dictionaries = {
    en: {
"В основе — методика. В центре — преподаватель.":"Built around teaching. Designed around you.","Создавайте уроки, которые хочется преподавать.":"Create lessons you love to teach.","От идеи до интерактивного занятия. Материалы, ученики и финансы в едином пространстве.":"From idea to interactive lesson. Materials, students and finances in one place.","Попробовать ProfiProfit":"Try ProfiProfit","Подсказки только для преподавателя":"Teacher-only hints","Методика встроена в продукт":"Teaching methodology at the core","Структура урока":"Lesson structure","Организуйте материалы по этапам PPP или создайте собственный сценарий.":"Organize materials into PPP stages or create your own lesson structure.","Правильные ответы и приватные заметки всегда под рукой.":"Correct answers and private notes at your fingertips.","Интерактивные упражнения":"Interactive exercises","Разнообразие интерактивных заданий делает уроки динамичными и увлекательными для учеников любого возраста.":"A variety of interactive activities makes lessons dynamic and engaging for learners of all ages.","Ваши ученики. Ваши деньги. Ваши правила.":"Your students. Your money. Your rules.","Принимайте оплату наличными или переводом. ProfiProfit помогает вести учёт, не проводя платежи через платформу.":"Accept cash or transfers. ProfiProfit tracks payments without processing them.","Комиссии с платежей учеников":"Commission on student payments","Всё остальное тоже под контролем":"Everything else under control","Синхронные занятия":"Live lessons","Работайте над упражнениями вместе в реальном времени. Используйте интерактивную указку и общие заметки.":"Work on exercises together in real time, using an interactive pointer and shared notes.","Домашние задания":"Homework","Создавайте и назначайте интерактивные домашние задания, отслеживайте выполнение и проверяйте результаты.":"Create and assign interactive homework, track completion and review results.","Кабинет ученика":"Student portal","Материалы, история занятий и баланс по персональной ссылке.":"Materials, lesson history and balance via a personal link.","Кто вы?":"Who are you?","Я преподаватель":"I am a teacher","Я ученик":"I am a student","Ранний доступ для преподавателей. Приём заявок через Telegram готовится.":"Early access for teachers. Telegram applications are coming soon.","Обратитесь к своему преподавателю за персональной ссылкой на кабинет ученика.":"Ask your teacher for your personal student portal link.","Уже есть аккаунт?":"Already have an account?","Проверить ответ":"Check answer","Верно!":"Correct!","Попробуйте ещё раз.":"Try again.","Сбросить ответ":"Reset answer","Войти":"Sign in","Заметки и личный блокнот":"Lesson notes and personal notebook","Заметки с каждого занятия сохраняются в истории уроков. Ученики могут повторять пройденное и вести собственный блокнот.":"Notes from each lesson are saved in the lesson history. Students can review past material and keep their own notebook.","Попробуйте сами":"Try it yourself","Подпишите части велосипеда. Перетащите слово на изображение или выберите его и нажмите на нужную зону.":"Label the bicycle. Drag a word onto the image or select it and tap a zone.","Начните свою историю с ProfiProfit":"Start your journey with ProfiProfit","Выберите, как вы хотите использовать платформу.":"Choose how you want to use the platform.","Создавайте уроки, вдохновляйте учеников и управляйте своей практикой в одном пространстве.":"Create lessons, inspire learners and manage your teaching practice in one place.","Запросить ранний доступ":"Request early access","Связаться через Telegram":"Contact via Telegram","Ваши уроки, домашние задания и заметки всегда под рукой.":"Your lessons, homework and notes, always at your fingertips.","Попросите преподавателя прислать вашу персональную ссылку.":"Ask your teacher to send your personal link.",
      'Выберите ученика':'Select a student',
      'Основные данные':'General','Часовой пояс ученика':'Student time zone','Минск (Europe/Minsk)':'Minsk (Europe/Minsk)','Рига (Europe/Riga)':'Riga (Europe/Riga)','Варшава (Europe/Warsaw)':'Warsaw (Europe/Warsaw)','Вильнюс (Europe/Vilnius)':'Vilnius (Europe/Vilnius)','Берлин (Europe/Berlin)':'Berlin (Europe/Berlin)','Лондон (Europe/London)':'London (Europe/London)','Нью-Йорк (America/New_York)':'New York (America/New_York)','Лос-Анджелес (America/Los_Angeles)':'Los Angeles (America/Los_Angeles)','Telegram-уведомления':'Telegram notifications','Telegram не подключён':'Telegram not connected','Telegram подключён':'Telegram connected','Скопировать ссылку для подключения Telegram':'Copy Telegram connection link','Отправь ссылку ученику. Он должен открыть её и нажать Start в боте.':'Send the link to the student. They should open it and press Start in the bot.','Напоминать за 1 час':'Remind 1 hour before','Напоминать за 10 минут':'Remind 10 minutes before','Сообщать о переносах и отменах':'Notify about rescheduling and cancellations','Сообщать об оплатах':'Notify about payments','Сообщать о низком балансе':'Notify about low balance',
      'Личный кабинет':'Student Portal','Ваши занятия и баланс':'Your lessons and balance',
      'Внесено':'Payments received','Списано':'Amount charged','Баланс':'Balance',
      'Проведенных занятий':'Lessons completed','Стоимость занятия':'Lesson price',
      'Пополнения':'Top-ups','Занятия':'Lessons','Показаны все прошедшие занятия и ближайшие 5 запланированных.':'All past lessons and the next 5 scheduled lessons are shown.',
      'Занятия, ученики и оплаты':'Lessons, students and payments','Календарь':'Calendar','Финансы':'Finances',
      'Управление занятиями и оплатами':'Manage lessons and payments','Для преподавателей':'For tutors',
      'Меньше ручной работы.':'Less admin work.','Больше контроля над оплатами.':'More control over payments.',
      'ProfiProfit помогает вести календарь занятий, отслеживать посещаемость, оплаты и баланс учеников — без таблиц и сложных систем.':'ProfiProfit helps you manage your lesson calendar, attendance, payments and student balances — without spreadsheets or complicated tools.',
      'Войти':'Log in','Регистрация':'Sign up','Войти в аккаунт':'Log in to your account','Создать аккаунт':'Create an account',
      'После регистрации может потребоваться подтверждение email.':'You may need to confirm your email after signing up.',
      'Пароль':'Password','Повторите пароль':'Confirm password','Показать пароль':'Show password','Скрыть пароль':'Hide password',
      'Зарегистрироваться':'Create account','Продолжить с Google':'Continue with Google',
      'Зачем ProfiProfit':'Why ProfiProfit','Всё, что нужно преподавателю для финансового учёта':'Everything tutors need to manage lesson finances',
      'Занятия, группы, посещаемость и оплаты находятся в одном месте, поэтому не приходится собирать информацию из календаря, заметок и таблиц.':'Lessons, groups, attendance and payments in one place — no need to juggle calendars, notes and spreadsheets.',
      'Оплаты':'Payments','Группы':'Groups','Календарь, повторяющиеся занятия и статусы проведённых, перенесённых и отменённых уроков.':'A calendar, recurring lessons, and statuses for completed, rescheduled and cancelled lessons.',
      'Пополнения, списания и актуальный баланс каждого ученика.':'Track top-ups, charges and each student’s current balance.',
      'Стоимость занятия группы рассчитывается автоматически с учётом участников.':'Group lesson costs are calculated automatically based on participants.',
      'Дальше':'What’s next','Как будем развивать ProfiProfit':'The future of ProfiProfit',
      'Удобство':'Ease of use','Более быстрый ввод занятий и оплат, удобная работа с группами и посещаемостью.':'Faster lesson and payment entry, with easier group and attendance management.',
      'Аналитика':'Analytics','Отчёты по доходам, загрузке, ученикам и группам.':'Reports on income, workload, students and groups.',
      'Кабинет ученика':'Student portal','Развитие личного кабинета и прозрачное взаимодействие с учениками.':'A better student portal and clearer communication with students.',
      'Новое занятие':'New lesson','Ученик / группа':'Student / group','Дата':'Date','Длительность':'Duration','минут':'minutes','Время':'Time',
      'Стоимость':'Price','Статус':'Status','Комментарий':'Notes','(необязательно)':'(optional)','Повторять еженедельно':'Repeat weekly',
      'Пн':'Mon','Вт':'Tue','Ср':'Wed','Чт':'Thu','Пт':'Fri','Сб':'Sat','Вс':'Sun','Удалить':'Delete',
      'Удалить занятие и все последующие':'Delete this and all following lessons','Сохранить':'Save','Внести оплату':'Add payment',
      'Сумма':'Amount','Ученик':'Student','Имя':'Name','Email':'Email','Telegram':'Telegram','Стоимость занятия':'Lesson price',
      'Включить в группу':'Add to group','Добавить':'Add','Платёж':'Payment','Сегодня':'Today','Ученики':'Students',
      'Настройка списка':'List settings','Нажмите на ученика, чтобы увидеть детали':'Select a student to view details',
      'Сортировать':'Sort by','Сначала новые':'Newest first','Сначала старые':'Oldest first','А-Я (A-Z)':'A–Z','Я-А (Z-A)':'Z–A',
      'Как работает автоматическое списание:':'How automatic charges work:','ProfiProfit автоматически списывает стоимость занятия по расписанию. Если урок перенесён или отменён без оплаты, измените его статус — иначе списание сохранится. Вносите платежи в систему, когда действительно получили деньги.':'ProfiProfit automatically charges for lessons according to the schedule. If a lesson is rescheduled or cancelled without charge, change its status; otherwise, the charge will remain. Record payments when you have actually received the money.','Инструкция':'Help guide','Инструкция для преподавателя':'Tutor guide','Как вести учеников, расписание и оплаты':'How to manage students, lessons and payments','С чего начать':'Getting started','Календарь и занятия':'Calendar and lessons','Добавить занятие':'Add lesson','Статусы и списания':'Statuses and charges','Баланс и платежи':'Balance and payments','Ученики и группы':'Students and groups','Личный кабинет ученика':'Student portal','Настройки':'Settings','Понятно':'Got it','Полезный совет:':'Tip:','после каждого урока проверяйте статус, а платежи записывайте в день получения. Именно эти записи определяют актуальный баланс ученика.':'Check each lesson status after class and record payments on the day they are received. These records determine each student’s current balance.','В разделе «Финансы» нажмите «+» и выберите «Ученик».':'In “Finances”, click “+” and choose “Student”.','Укажите имя и стоимость одного занятия. Email и Telegram можно добавить по желанию.':'Enter the student’s name and lesson price. Email and Telegram are optional.','Если ведёте групповые уроки, создайте группу через «+» → «Группа» и добавьте в неё учеников.':'For group lessons, create a group via “+” → “Group” and add students to it.','Внесите уже полученные деньги через «+» → «Платёж» или из карточки ученика.':'Record money already received via “+” → “Payment” or from the student card.','В меню профиля можно переключить язык, обозначение валюты и светлую/тёмную тему. Выбор валюты меняет только отображаемый символ — пересчёта по курсу нет.':'The profile menu lets you change language, currency symbol and light/dark theme. Currency selection changes only the displayed symbol; it does not convert amounts.','Показать архив':'Show archived','Учеников нет':'No students yet','без группы':'No group','архив':'archived',
      'Изменить':'Edit','Ожидаемый платёж за занятие':'Expected payment per lesson','Учеников в группе пока нет':'No students in this group yet',
      '+ Добавить ученика':'+ Add student','Групп пока нет':'No groups yet','Название группы':'Group name','Создать группу':'Create group',
      'Внести платеж':'Record payment','Отмена':'Cancel','Группа':'Group','Включить в группу':'Add to group',
      'Внесите сумму, отличную от нуля':'Enter an amount other than zero','Введите сумму':'Enter an amount',
      'Введите имя':'Enter a name','Сначала создайте группу':'Create a group first','Заполните данные платежа':'Complete the payment details',
      'Заполните все поля':'Fill in all fields','Пароли не совпадают':'Passwords do not match',
      'Пароль должен содержать минимум 6 символов':'Password must contain at least 6 characters',
      'Аккаунт создан. Проверьте email для подтверждения.':'Account created. Check your email to confirm your address.',
      'Не удалось зарегистрироваться':'Could not create account','Введите email и пароль':'Enter your email and password',
      'Пользователь не авторизован':'User is not authenticated','На этот день занятий нет':'No lessons for this day',
      'Запланировано':'Scheduled','Проведено':'Completed','Перенесено':'Rescheduled','Отменено — списать':'Cancelled — charge','Отменено — не списывать':'Cancelled — no charge',
      'Пробный урок — бесплатно':'Trial lesson — free','Пробный урок — бесплатно':'Trial lesson — free',
      'Списывать за это занятие':'Charge for this lesson','Например: пробный урок — бесплатно':'For example: free trial lesson',
      'Редактировать занятие':'Edit lesson','Сохраняем…':'Saving…','Не удалось создать групповое занятие':'Could not create group lesson',
      'Добавить ученика в занятие':'Add student to lesson','Все ученики группы уже добавлены':'All group students have already been added',
      'Заполните ученика, дату и длительность':'Enter a student, date and duration','В группе пока нет учеников':'There are no students in this group yet',
      'Добавить учеников':'Add students','Нет доступных учеников':'No available students','Выберите хотя бы одного ученика':'Select at least one student',
      'Удалить это занятие?':'Delete this lesson?','Ученик не найден':'Student not found','Проверьте ссылку ученика.':'Check the student link.',
      'Не удалось загрузить данные ученика.':'Could not load student data.','Стоимость занятия:':'Lesson price:','Пополнений нет':'No top-ups',
      'Занятий нет':'No lessons','Все занятия':'All lessons','Ссылка для ученика':'Student portal link','Ссылка для ученика скопирована.':'Student link copied.',
      'Скопируйте ссылку:':'Copy this link:','Вернуть из архива':'Restore from archive','Заархивировать':'Archive',
      'Удалить ученика':'Delete student','Не посетил, списать оплату':'Absent — charge payment',
      'Не посетил, не списывать оплату':'Absent — no charge','Ученик не добавлен в это групповое занятие':'Student is not included in this group lesson',
      'Стоимость за занятие':'Price per lesson','Убрать':'Remove','Добавить ученика в группу':'Add student to group',
      'Пользователь не авторизован':'User is not authenticated','Сессия преподавателя не найдена. Войдите в аккаунт снова.':'Tutor session not found. Please log in again.',
      'Ошибка:':'Error:','Загрузка...':'Loading...','Сумма, BYN':'Amount, BYN','Управление списком':'Manage list',
      'Учеников в группе пока нет':'No students in this group yet','Группы пока нет':'No groups yet','Сначала создайте группу':'Create a group first',
      'мин ·':'min ·','BYN':'BYN','Выйти':'Log out','Язык':'Language','Профиль и настройки':'Profile & settings','Профиль':'Profile','Тёмная тема':'Dark theme','Светлая тема':'Light theme',
      'Главная':'Dashboard','Низкие балансы':'Low balances','Сводка':'Summary',
      'Активные ученики':'Active students','Начислено за месяц':'Accrued this month','Заработано за всё время':'Earned all time',
      'Занятий сегодня':'Lessons today','Получено платежей за месяц':'Payments received this month','Нужно пополнить':'Top up needed',
      'Низкий баланс':'Low balance','Задолженность':'Debt','Нет учеников с низким балансом':'No students with low balances',
      'осталось занятий:':'lessons left:','Нет учеников с низким балансом':'No students with low balances'
    },
    ru: {}
  };
  // Exact UI labels only: avoid substring replacements in lesson material and notes.
  const uiLabels = {
    'Администрирование':'Administration','Состояние системы':'System Health','Свернуть или развернуть меню':'Collapse or expand menu',
    'Обзор':'Overview','Последние занятия':'Recent lessons','Последние оплаты':'Recent payments',
    'Индивидуальный ученик':'Individual student','Смотреть все':'View all','Все записи':'View all records',
    'Ссылка ученика':'Student link','Копировать ссылку кабинета ученика':'Copy student cabinet link',
    'Действия с учеником':'Student actions','Редактировать данные ученика':"Edit student's info",
    'Настройки Telegram':'Edit Telegram settings','Все даты':'All dates','Прошедшие':'Past',
    'Предстоящие':'Upcoming','Все статусы':'All statuses','Фильтр по датам занятий':'Filter lesson dates',
    'Фильтр по статусу занятий':'Filter lesson status','Отменено · списано':'Cancelled · charged',
    'Отменено · бесплатно':'Cancelled · free','Внести оплату':'Add payment',
    'Низкие балансы учеников':'Low student balances','Загрузка…':'Loading…',
    'Закрыть':'Close','Проверка домашней работы':'Homework review','Без материала (выбрать позже)':'No material (choose later)',
    'Поиск материала…':'Search materials…','Библиотека материалов':'Material library',
    'Черновик':'Draft','Готово':'Ready','Материалы не найдены.':'No matching materials.',
    'Платежей нет':'No payments yet','Переключить тему':'Toggle theme'
  };
  Object.assign(uiLabels, {
  "Работа с учениками, материалами, занятиями, домашними заданиями, оплатами и Telegram": "Manage students, materials, live lessons, homework, payments and Telegram",
  "6. Личный кабинет ученика": "6. Student portal",
  "В меню «⋮» ученика выберите «Ссылка ученика» и отправьте персональную ссылку самому ученику. Не публикуйте её в общих чатах.": "Open the student’s actions menu, choose Student link and send the personal link directly to the student. Do not share it in public chats.",
  "В кабинете ученик видит календарь, занятия и заметки, баланс и платежи. Здесь можно присоединиться к открытому преподавателем занятию, выполнить назначенную домашнюю работу, открыть свой блокнот и словарь.": "The student portal shows the calendar, lessons and notes, balance and payments. Students can join an active lesson, complete assigned homework and open their personal notebook and vocabulary.",
  "12. Материалы и конструктор": "12. Materials and builder",
  "Откройте раздел «Материалы», создайте урок и добавьте секции и упражнения. Используйте Manual Input или Bulk Edit, если выбранный тип упражнения поддерживает массовый ввод. Сохраните изменения и откройте Preview, чтобы проверить задания.": "Open Materials, create a lesson, and add sections and exercises. Use Manual Input or Bulk Edit where supported by the exercise type. Save your changes and open Preview to check the activities.",
  "13. Интерактивное занятие": "13. Live lesson",
  "Откройте занятие в календаре, запустите его и выберите материал. Ученик подключается через личный кабинет. Для голосовой и видеосвязи используйте Google Meet, если ссылка настроена.": "Open a lesson in the calendar, start it and choose a material. The student joins from their personal portal. Use Google Meet for audio and video if a link is configured.",
  "Во время урока используйте Follow me, Bring student here, указку, Live Notes и Fillers. Проверьте ответы ученика и завершите занятие кнопкой Finish lesson.": "During a lesson, use Follow me, Bring student here, the pointer, Live Notes and Fillers. Review the student's answers and finish the lesson with Finish lesson.",
  "14. Домашние задания, блокнот и словарь": "14. Homework, notebook and vocabulary",
  "В конструкторе выделите секцию для домашней работы и назначьте её ученику. Ученик открывает Homework в личном кабинете, выполняет задания и отправляет их кнопкой Submit. Преподаватель открывает отправленную работу для проверки, оставляет комментарий и при необходимости возвращает её на доработку.": "Mark a section as homework in the builder and assign it to a student. The student opens Homework in the portal, completes it and presses Submit. The teacher opens the submission for review, leaves feedback and can return it for revision.",
  "My Notebook предназначен для личных записей ученика. В My Vocabulary можно сохранять слова, произношение и перевод, а затем практиковать выбранные слова.": "My Notebook is for the student's personal notes. In My Vocabulary, students can save words, pronunciation and translations, then practise selected words.",
  "Настройте ProfiProfit под свой часовой пояс и рабочий процесс.": "Set up ProfiProfit for your time zone and teaching workflow.",
  "Инструкция по работе с ProfiProfit": "ProfiProfit user guide",
  "Материалы, интерактивные занятия, домашние задания, кабинет ученика, календарь и платежи.": "Materials, live lessons, homework, student portal, calendar and payments.",
  "Открыть инструкцию": "Open guide",
  "Подключите Telegram преподавателя для личных уведомлений ProfiProfit. Подключение бота и указание контактного username для учеников — разные настройки.": "Connect your teacher Telegram account for personal ProfiProfit notifications. Connecting the bot and entering a contact username for students are separate settings.",
  "1. Создайте ссылку. 2. Откройте её в Telegram. 3. Нажмите Start. После этого проверьте статус подключения в настройках.": "1. Create a connection link. 2. Open it in Telegram. 3. Press Start. Then check the connection status in Settings.",
  "Для преподавателя и ученика используются разные персональные ссылки подключения. Обычная ссылка на бота не заменяет персональную ссылку.": "Teachers and students use different personal connection links. The general bot link does not replace a personal link.",
  "Откройте карточку ученика, затем настройки Telegram. Скопируйте персональную ссылку подключения и отправьте её ученику.": "Open the student card, then Telegram settings. Copy the personal connection link and send it directly to the student.",
  "Подключение позволяет получать доступные уведомления ProfiProfit. Набор уведомлений зависит от включённых функций и настроек. Контактный Telegram username можно указать отдельно.": "Connecting enables available ProfiProfit notifications. The types of notifications depend on enabled features and settings. The contact Telegram username can be entered separately.",
  "В меню профиля можно переключить язык и светлую/тёмную тему. В основных настройках укажите имя преподавателя, часовой пояс и валюту. Выбор валюты меняет только обозначение сумм — пересчёта по курсу нет.": "Use the profile menu to switch language and light/dark theme. In Settings, set your display name, time zone and currency. Changing currency only changes the displayed symbol; amounts are not converted."
});
  const settingsLabels = {...uiLabels,...{
  "Настройки": "Settings",
  "Основные настройки": "General settings",
  "Таймер урока": "Lesson timer",
  "Автоматически запускать таймер с началом урока": "Automatically start the timer when a lesson begins",
  "Настройка действует в этом браузере только для новых интерактивных занятий.": "This preference applies to new live lessons in this browser.",
  "Эти параметры влияют на отображение расписания и сумм.": "These settings affect how schedules and amounts are displayed.",
  "Имя преподавателя": "Teacher name",
  "Например, Татьяна": "e.g. Tatiana",
  "Сохранить": "Save",
  "Это имя будет отображаться в приветствии на главной странице.": "This name appears in the greeting on the home page.",
  "Часовой пояс преподавателя": "Teacher time zone",
  "Минск": "Minsk",
  "Рига": "Riga",
  "Варшава": "Warsaw",
  "Вильнюс": "Vilnius",
  "Берлин": "Berlin",
  "Лондон": "London",
  "Нью-Йорк": "New York",
  "Лос-Анджелес": "Los Angeles",
  "Валюта": "Currency",
  "Меняется только обозначение валюты, конвертации сумм нет.": "Only the currency symbol changes. Amounts are not converted.",
  "Контакт для учеников": "Student contact",
  "Укажите Telegram username, чтобы ученики могли связаться с вами. Контакт будет добавляться в подходящие уведомления бота. Поле необязательное.": "Enter your Telegram username so students can contact you. It will be included in relevant bot notifications. This field is optional.",
  "Telegram username": "Telegram username",
  "Telegram преподавателя": "Teacher Telegram",
  "Проверяем…": "Checking…",
  "Подключён ✓": "Connected ✓",
  "Не подключён": "Not connected",
  "Создать ссылку подключения": "Create connection link",
  "Обновить ссылку подключения": "Refresh connection link",
  "Скопировать ссылку": "Copy link",
  "Telegram учеников": "Student Telegram",
  "Ученик открывает персональную ссылку.": "The student opens their personal link.",
  "Переходит в Telegram-бот ProfiProfit и нажимает": "Opens the ProfiProfit Telegram bot and presses",
  "После подключения в карточке ученика появится статус Telegram. Там же можно выбрать, какие уведомления получать.": "After connecting, the Telegram status appears on the student card. Notification preferences can be selected there.",
  "Открыть Telegram-бота ↗": "Open Telegram bot ↗"
}};
  const settingsReverse=Object.fromEntries(Object.entries(settingsLabels).map(([ru,en])=>[en,ru]));
  // Settings labels are complete phrases. Never run substring replacements
  // on them: a translated fragment would no longer match on the next toggle.
  function translateSettingsText(value){
    const trimmed=value.trim(), map=language==='ru'?settingsReverse:settingsLabels;
    return Object.hasOwn(map,trimmed)?value.replace(trimmed,map[trimmed]):value;
  }
  // Guide nodes carry explicit stable IDs; never infer a key from rendered text.
  function translateGuideText(value,id,locale=language){
    if(typeof value!=='string'||typeof id!=='string'||!id.startsWith('guide.')||!Object.hasOwn(sharedMessages.en,id))return value;
    const trimmed=value.trim();
    return trimmed?value.replace(trimmed,()=>sharedMessage(id,locale)):value;
  }
  // Transitional exact-match adapter for scoped system labels only.
  const settingsMessageIds=new Map(), profileMessageIds=new Map();
  for(const id of Object.keys(sharedMessages.en)){
    const map=id.startsWith('settings.')?settingsMessageIds:id.startsWith('profile.')?profileMessageIds:null;
    if(map)for(const locale of ['ru','en','pl'])map.set(sharedMessages[locale][id],id);
  }
  for(const locale of ['ru','en','pl'])profileMessageIds.set(sharedMessages[locale]['settings.title'],'settings.title');
  function translateSharedSettings(value,profile=false,locale=language){
    if(typeof value!=='string')return value;
    const trimmed=value.trim();
    const id=(profile?profileMessageIds:settingsMessageIds).get(trimmed);
    return id?value.replace(trimmed,()=>sharedMessage(id,locale)):value;
  }
  const lessonStatusMessageIds={pending:'lessonStatus.pending',conducted:'lessonStatus.conducted',rescheduled:'lessonStatus.rescheduled',cancelled_charge:'lessonStatus.cancelledCharge',cancelled_free:'lessonStatus.cancelledFree'};
  function translateDashboardKey(value,id,locale=language){
    if(typeof value!=='string'||typeof id!=='string'||! /^(dashboard|calendar|navigation)\./.test(id)||!Object.hasOwn(sharedMessages.en,id))return value;
    const trimmed=value.trim();
    return trimmed?value.replace(trimmed,()=>sharedMessage(id,locale)):value;
  }
  function translateForNode(value,node){
    const el=node?.nodeType===1?node:node?.parentElement;
    if(node?.nodeType===3&&el?.closest('#tab-dashboard,#tab-calendar')){
      const id=el.getAttribute?.('data-dashboard-message');
      if(id)return translateDashboardKey(value,id);
    }
    if(el?.closest('#help-modal')){
      const id=node?.nodeType===1?el.getAttribute?.('data-guide-aria'):el.getAttribute?.('data-guide-message');
      return translateGuideText(value,id);
    }
    // Pilot stable IDs only on known navigation controls; never on authored titles.
    if(typeof value==='string'){
      const trimmed=value.trim();
      for(const [selector,id] of sharedNavigation){
        if(el?.closest(selector) && Object.values(sharedMessages).some(messages=>messages[id]===trimmed)){
          return value.replace(trimmed,()=>sharedMessage(id,language));
        }
      }
    }
    if(el?.closest('#tab-settings')){
      return settingsMessageIds.has(value?.trim?.())?translateSharedSettings(value):translateSettingsText(value);
    }
    if(el?.closest('#profile-menu')&&profileMessageIds.has(value?.trim?.()))return translateSharedSettings(value,true);
    return translateText(value);
  }
  const exactReverse=Object.fromEntries(Object.entries(uiLabels).map(([ru,en])=>[en,ru]));
  const reverse = {};
  Object.entries(dictionaries.en).forEach(([ru,en]) => reverse[en] = ru);
  dictionaries.ru = reverse;
  let language = localStorage.getItem(STORAGE_KEY) === 'en' ? 'en' : 'ru';
  const originalStatusLabels = {
    pending:'Запланировано', conducted:'Проведено', rescheduled:'Перенесено',
    cancelled_charge:'Отменено — списать', cancelled_free:'Отменено — не списывать'
  };
  function translateText(value) {
    if(typeof value!=='string')return value;
    const exact=language==='ru'?exactReverse:uiLabels;
    const trimmed=value.trim();
    if(Object.hasOwn(exact,trimmed))return value.replace(trimmed,exact[trimmed]);
    let result = value;
    const map = dictionaries[language];
    Object.keys(map).sort((a,b)=>b.length-a.length).forEach(key => {
      if (result.includes(key)) result = result.split(key).join(map[key]);
    });
    return result;
  }
  function insideClassroom(node) { return !!(node?.nodeType === 1 ? node.closest?.('[data-classroom-root]') : node?.parentElement?.closest?.('[data-classroom-root]')); }
  function translateNode(node) {
    if (!node || node.nodeType !== 1 || insideClassroom(node)) return;
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    const textNodes = [];
    while (walker.nextNode()) textNodes.push(walker.currentNode);
    textNodes.forEach(t => {
      if (insideClassroom(t) || (t.parentElement && ['SCRIPT','STYLE'].includes(t.parentElement.tagName))) return;
      const next = translateForNode(t.nodeValue,t);
      if (next !== t.nodeValue) t.nodeValue = next;
    });
    node.querySelectorAll('input[placeholder],textarea[placeholder],[title],[aria-label]').forEach(el => {
      if (insideClassroom(el)) return;
      ['placeholder','title','aria-label'].forEach(attr => {
        if (el.hasAttribute(attr)) el.setAttribute(attr, translateForNode(el.getAttribute(attr),el));
      });
    });
  }
  function updateButtons() {
    document.querySelectorAll('[data-language-toggle]').forEach(el => {
      el.textContent = language === 'ru' ? 'EN' : 'RU';
      el.setAttribute('aria-label', language === 'ru' ? 'Switch to English' : 'Переключить на русский');
      el.title = language === 'ru' ? 'Switch to English' : 'Переключить на русский';
    });
    document.documentElement.lang = language;
    if (typeof statusLabels !== 'undefined') {
      Object.keys(originalStatusLabels).forEach(key => {
        statusLabels[key] = sharedMessage(lessonStatusMessageIds[key],language) ?? originalStatusLabels[key];
      });
    }
  }
  function setLanguage(next) {
    language = next === 'en' ? 'en' : 'ru';
    try { localStorage.setItem(STORAGE_KEY, language); localStorage.setItem('mec:language', language); } catch {}
    updateButtons();
    window.dispatchEvent(new CustomEvent('profiprofit:language',{detail:{language}}));
    translateNode(document.body);
    if (typeof renderWeek === 'function') renderWeek();
    if (typeof renderDay === 'function') renderDay();
    if (typeof renderStudents === 'function' && document.getElementById('students-list')) renderStudents();
    if (typeof renderDashboard === 'function' && document.getElementById('dashboard-cards')) renderDashboard();
    if (typeof updateCurrencyLabel === 'function') updateCurrencyLabel();
    if (typeof renderTeacherHeaderGreeting === 'function') renderTeacherHeaderGreeting();
    if (typeof applyTheme === 'function') { try { applyTheme(localStorage.getItem('profiprofit-theme') === 'dark' ? 'dark' : 'light'); } catch(e) { applyTheme('light'); } }
  }
  window.addEventListener('classroom:language', event => { const next=event.detail?.language; if ((next==='en'||next==='ru') && next!==language) setLanguage(next); });
  window.ppSharedMessage = id => Object.hasOwn(sharedMessages.en,id)?sharedMessage(id,language):undefined;
  window.getLanguage = () => language;
  window.setLanguage = setLanguage;
  window.toggleLanguage = () => setLanguage(language === 'ru' ? 'en' : 'ru');
  // Listen in capture so a profile/menu handler cannot swallow a language click.
  document.addEventListener('click', event => { const toggle = event.target.closest?.('[data-language-toggle]'); if (!toggle || toggle.disabled) return; event.preventDefault(); window.toggleLanguage(); }, true);
  document.addEventListener('DOMContentLoaded', () => {
    updateButtons();
    translateNode(document.body);
    const observer = new MutationObserver(records => records.forEach(record => {
      if (record.type === 'childList') record.addedNodes.forEach(n => {
        if (n.nodeType === 1) translateNode(n);
        else if (n.nodeType === 3 && !insideClassroom(n)) { const next=translateForNode(n.nodeValue,n); if(next!==n.nodeValue)n.nodeValue=next; }
      });
      if (record.type === 'characterData' && !insideClassroom(record.target)) {
        const next = translateForNode(record.target.nodeValue,record.target);
        if (next !== record.target.nodeValue) record.target.nodeValue = next;
      }
      if (record.type === 'attributes' && record.target.nodeType === 1 && !insideClassroom(record.target)) {
        const el = record.target;
        ['placeholder','title','aria-label'].forEach(attr => {
          if (el.hasAttribute(attr)) {
            const next = translateForNode(el.getAttribute(attr),el);
            if (next !== el.getAttribute(attr)) el.setAttribute(attr,next);
          }
        });
      }
    }));
    observer.observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['placeholder','title','aria-label']});
  });
})();