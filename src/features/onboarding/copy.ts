const labels = {
  welcomeTime: ['Ish vaqtingizni nazorat qiling','Контролируйте рабочее время','Track your work time'],
  welcomePay: ['Daromadingizni aniq hisoblang','Рассчитывайте доход точно','Calculate your earnings accurately'],
  welcomeMoney: ['Avanslar va hisobotlarni boshqaring','Управляйте авансами и отчётами','Manage advances and reports'],
  skip: ['O‘tkazib yuborish','Пропустить','Skip'], next: ['Davom etish','Продолжить','Continue'], back: ['Orqaga','Назад','Back'],
  setup: ['Ish haqi sozlamalari','Настройки оплаты труда','Payroll setup'],
  name: ['Ismingiz','Ваше имя','Your name'], currency: ['Valyuta','Валюта','Currency'],
  method: ['Hisoblash usuli','Способ расчёта','Pay calculation'],
  hourly: ['Soatbay','Почасовая','Hourly'], daily: ['Kunbay','Подневная','Daily'], monthly: ['Belgilangan oylik','Месячный оклад','Fixed monthly'],
  shift: ['Smenabay','За смену','Per shift'], variable: ['O‘zgaruvchan','Переменная','Variable'],
  variableHint: ['Har bir smena uchun summani alohida tasdiqlaysiz.','Сумма подтверждается для каждой смены.','Confirm the amount for each shift.'],
  schedule: ['Ish jadvali','График работы','Work schedule'], minutes: ['Smena davomiyligi, daqiqada','Длительность смены, минуты','Shift length in minutes'],
  startDay: ['Hisob davri boshlanadigan kun','День начала расчётного периода','Pay period start day'],
  payday: ['To‘lov kuni','День выплаты','Payday'],
  monthlyPolicy: ['Oylik davrdagi rejalashtirilgan kunlarga taqsimlanadi. Yopilgan har bir rejalashtirilgan ish kuni bir marta hisoblanadi.','Оклад распределяется по рабочим дням периода. Каждый запланированный отработанный день учитывается один раз.','Salary is spread across scheduled days in the period. Each scheduled day with a completed shift is credited once.'],
  gps: ['GPS bilan tasdiqlash','Подтверждение по GPS','Verify with GPS'],
  gpsReady: ['Ishxona joylashuvi saqlandi.','Местоположение сохранено.','Workplace location saved.'],
  noGps: ['GPSsiz ishlash','Без GPS','Work without GPS'],
  estimate: ['Taxminiy daromad','Прогноз дохода','Estimated earnings'],
  confirm: ['Tasdiqlash va saqlash','Подтвердить и сохранить','Confirm and save'],
  valid: ['Kiritilgan qiymatlarni tekshiring.','Проверьте введённые значения.','Check the values entered.'],
  privacy: ['Maxfiylik siyosati','Политика конфиденциальности','Privacy policy'],
  terms: ['Foydalanish shartlari','Условия использования','Terms of use'],
} as const;

export function setupCopy(language: 'uz' | 'ru' | 'en') {
  return (key: keyof typeof labels) => labels[key][language === 'uz' ? 0 : language === 'ru' ? 1 : 2];
}
