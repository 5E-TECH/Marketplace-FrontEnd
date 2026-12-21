/**
 * FE-54: nazoratchi «Operatorlar → Hisobot» va operatorlar KPI fayli (OPR-7, BE-79 formati). Prefiks `nzh.`.
 * Hisobotning o'zi admin bilan umumiy (`rep.o.*`, dashboardTranslations).
 */
const uz = {
  'nzh.export.saving': 'Tayyorlanmoqda…',
  'nzh.export.error': 'Fayl berilmadi: {message}',
  'nzh.export.note': 'Faylda faqat jamoangiz operatorlari va jamlangan sonlar: mijoz ismi va raqami yo‘q. Upsell ustunlari hozircha bo‘sh.',
  'nzh.export.adminNote': 'Faylda faqat jamlangan sonlar: mijoz ismi va raqami yo‘q. Fayl serverda tayyorlanadi, eksport audit jurnaliga yoziladi.',
  'nzh.card.approveSale': 'Tasdiq · sotilish',
  'nzh.noTeam.title': 'Sizga hali jamoa biriktirilmagan',
  'nzh.noTeam.text': 'Hisobot jamoangiz operatorlari bo‘yicha tuziladi. Jamoani admin yaratadi va operatorlarni biriktiradi.',
};

const ru: Record<keyof typeof uz, string> = {
  'nzh.export.saving': 'Готовим…',
  'nzh.export.error': 'Файл не выдан: {message}',
  'nzh.export.note': 'В файле только операторы вашей команды и сводные числа: имени и номера клиента нет. Столбцы апселла пока пустые.',
  'nzh.export.adminNote': 'В файле только сводные числа: имени и номера клиента нет. Файл готовит сервер, экспорт записывается в журнал аудита.',
  'nzh.card.approveSale': 'Подтверждение · выкуп',
  'nzh.noTeam.title': 'Вам ещё не назначена команда',
  'nzh.noTeam.text': 'Отчёт строится по операторам вашей команды. Команду создаёт администратор и назначает в неё операторов.',
};

const en: Record<keyof typeof uz, string> = {
  'nzh.export.saving': 'Preparing…',
  'nzh.export.error': 'File was not issued: {message}',
  'nzh.export.note': 'The file has only your team’s operators and totals: no customer names or phone numbers. Upsell columns are empty for now.',
  'nzh.export.adminNote': 'The file has only totals: no customer names or phone numbers. The server prepares it and the export is written to the audit log.',
  'nzh.card.approveSale': 'Approval · sale',
  'nzh.noTeam.title': 'You have no team assigned yet',
  'nzh.noTeam.text': 'The report covers your team’s operators. An admin creates the team and assigns operators to it.',
};

export const supervisorReportTranslations = { uz, ru, en } as const;
