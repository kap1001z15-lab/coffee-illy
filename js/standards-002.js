/* Coffee Illy ERP & Checklist — Кофейня 002 Standards & OTCH-02 Engine (v101.2.2) */
(function (globalScope) {
  'use strict';

  var STANDARD_CODES_002 = {
    'Я-01': { code: 'Я-01', zone: 'Бариста', title: 'Внешний вид и селфи' },
    'Я-02': { code: 'Я-02', zone: 'Бариста', title: 'Лист смены' },
    'ВХ-01': { code: 'ВХ-01', zone: 'Вход', title: 'Крыльцо' },
    'ВХ-02': { code: 'ВХ-02', zone: 'Вход', title: 'Входная дверь' },
    'ВХ-03': { code: 'ВХ-03', zone: 'Вход', title: 'Коврик у входа' },
    'ВХ-04': { code: 'ВХ-04', zone: 'Вход', title: 'Ставни' },
    'ВХ-05': { code: 'ВХ-05', zone: 'Вход', title: 'Уличная мусорка' },
    'ЗАЛ-01': { code: 'ЗАЛ-01', zone: 'Зал', title: 'Столы, стулья и диваны' },
    'ЗАЛ-02': { code: 'ЗАЛ-02', zone: 'Зал', title: 'Скатерти' },
    'ЗАЛ-03': { code: 'ЗАЛ-03', zone: 'Зал', title: 'Декор и расходники на столах' },
    'ЗАЛ-04': { code: 'ЗАЛ-04', zone: 'Зал', title: 'Свет, музыка и атмосфера' },
    'ЗАЛ-05': { code: 'ЗАЛ-05', zone: 'Зал', title: 'Воздух' },
    'ЗАЛ-06': { code: 'ЗАЛ-06', zone: 'Зал', title: 'Зеркала и окна' },
    'ЗАЛ-07': { code: 'ЗАЛ-07', zone: 'Зал', title: 'Шторы' },
    'ЗАЛ-08': { code: 'ЗАЛ-08', zone: 'Зал', title: 'Картины' },
    'ЗАЛ-09': { code: 'ЗАЛ-09', zone: 'Зал', title: 'Декоративные зонтики и люстры' },
    'ЗАЛ-10': { code: 'ЗАЛ-10', zone: 'Зал', title: 'Пол в зале' },
    'КОМ-01': { code: 'КОМ-01', zone: 'Комната', title: 'Комната' },
    'ТЕР-01': { code: 'ТЕР-01', zone: 'Терраса', title: 'Мебель и пледы' },
    'БАР-01': { code: 'БАР-01', zone: 'Бар', title: 'Рабочее место бариста' },
    'БАР-02': { code: 'БАР-02', zone: 'Бар', title: 'Кофемашина и холдеры' },
    'БАР-03': { code: 'БАР-03', zone: 'Бар', title: 'Гриндеры' },
    'БАР-04': { code: 'БАР-04', zone: 'Бар', title: 'Термопот и турка' },
    'БАР-05': { code: 'БАР-05', zone: 'Бар', title: 'Блендер' },
    'БАР-06': { code: 'БАР-06', zone: 'Бар', title: 'Микроволновка' },
    'БАР-07': { code: 'БАР-07', zone: 'Бар', title: 'Холодильник под стойкой и витрина' },
    'БАР-08': { code: 'БАР-08', zone: 'Бар', title: 'Мойка за стойкой' },
    'БАР-09': { code: 'БАР-09', zone: 'Бар', title: 'Расходники бара' },
    'БАР-10': { code: 'БАР-10', zone: 'Бар', title: 'Посуда, питчеры и полотенца' },
    'БАР-11': { code: 'БАР-11', zone: 'Бар', title: 'Полки под рабочими зонами' },
    'БАР-12': { code: 'БАР-12', zone: 'Бар', title: 'Шкаф под раковиной' },
    'БАР-13': { code: 'БАР-13', zone: 'Бар', title: 'Декор стойки: турецкая посуда и банки кофе' },
    'БАР-14': { code: 'БАР-14', zone: 'Бар', title: 'Исправность техники' },
    'ПРОД-01': { code: 'ПРОД-01', zone: 'Продукты', title: 'Молочные продукты' },
    'ПРОД-02': { code: 'ПРОД-02', zone: 'Продукты', title: 'Сиропы, топпинги, чай, лёд' },
    'ПРОД-03': { code: 'ПРОД-03', zone: 'Продукты', title: 'Заготовки' },
    'ПРОД-04': { code: 'ПРОД-04', zone: 'Продукты', title: 'Десерты и витрина' },
    'ПРОД-05': { code: 'ПРОД-05', zone: 'Продукты', title: 'Заявка и кондитерка' },
    'ПРОД-06': { code: 'ПРОД-06', zone: 'Продукты', title: 'Снятие остатков' },
    'КАССА-01': { code: 'КАССА-01', zone: 'Касса', title: 'Касса и терминал' },
    'КАССА-02': { code: 'КАССА-02', zone: 'Касса', title: 'Закрытие кассы и отчёт' },
    'КАССА-03': { code: 'КАССА-03', zone: 'Касса', title: 'Показания счётчиков' },
    'СУ-01': { code: 'СУ-01', zone: 'Санузел', title: 'Чистота санузла' },
    'СУ-02': { code: 'СУ-02', zone: 'Санузел', title: 'Расходники санузла' },
    'СУ-03': { code: 'СУ-03', zone: 'Санузел', title: 'Мусорное ведро, свет и вытяжка' },
    'СКЛ-01': { code: 'СКЛ-01', zone: 'Склад', title: 'Холодильник на складе' },
    'СКЛ-02': { code: 'СКЛ-02', zone: 'Склад', title: 'Морозилки (верхняя и нижняя)' },
    'СКЛ-03': { code: 'СКЛ-03', zone: 'Склад', title: 'Льдогенератор' },
    'СКЛ-04': { code: 'СКЛ-04', zone: 'Склад', title: 'Мойка на складе' },
    'СКЛ-05': { code: 'СКЛ-05', zone: 'Склад', title: 'Полки, шкафы и хранение' },
    'ОТЧ-01': { code: 'ОТЧ-01', zone: 'Отчётность', title: 'Ежедневная заявка в 18:00' },
    'ОТЧ-02': { code: 'ОТЧ-02', zone: 'Отчётность', title: 'Дисциплина выполнения проверок, %' },
    'СЕР-01': { code: 'СЕР-01', zone: 'Сервис', title: 'Контакт (2–5 сек)' },
    'СЕР-02': { code: 'СЕР-02', zone: 'Сервис', title: 'Выбор («такой ИЛИ такой»)' },
    'СЕР-03': { code: 'СЕР-03', zone: 'Сервис', title: 'Оплата' },
    'СЕР-04': { code: 'СЕР-04', zone: 'Сервис', title: 'Тёплое завершение' },
    'СЕР-05': { code: 'СЕР-05', zone: 'Сервис', title: 'Мягкое предложение' },
    'СЕР-06': { code: 'СЕР-06', zone: 'Сервис', title: 'Стоп-слова' }
  };

  var SERVICE_SCRIPTS_002 = [
    {
      code: 'СЕР-01',
      title: 'СЕР-01 · Контакт (2–5 секунд)',
      say: '«Здравствуйте!», «Добрый день!», «Готова принять заказ», «Выбрали напиток?», «Если нужна помощь с выбором — скажите, я рядом».',
      avoid: '«Что вы желаете?», «Что будете?», уменьшительные формы, жаргон.'
    },
    {
      code: 'СЕР-02',
      title: 'СЕР-02 · Выбор («такой ИЛИ такой»)',
      say: '«Желаете кофе или прохладительный напиток?», «Больше хочется горячего или холодного?» — всегда сужаем выбор двумя вариантами.',
      avoid: 'Пустое «Какой?», «Что-нибудь ещё?», «Ну берите вот это, нормально».'
    },
    {
      code: 'СЕР-03',
      title: 'СЕР-03 · Оплата',
      say: '«Итак, у вас латте и облепиховый чай. С вас 120. Оплата наличными или картой? Спасибо, оплата прошла».',
      avoid: '«Быстрее, у меня очередь», «Карта/наличка?» без приветствия, комментарии о сумме.'
    },
    {
      code: 'СЕР-04',
      title: 'СЕР-04 · Тёплое завершение',
      say: '«Ваш латте. Доброго дня!», «Спасибо, что выбрали Illy cafe!».',
      avoid: '«Приходите ещё!», «Не забывайте нас!», жалобы вроде «а то у нас пусто».'
    },
    {
      code: 'СЕР-05',
      title: 'СЕР-05 · Мягкое предложение',
      say: 'Одна естественная фраза: «Желаете десерт или сандвич?». Если отказ — «Хорошо, тогда только латте», без повторных попыток.',
      avoid: 'Навязчивое «впаривание» и повторные уговоры.'
    },
    {
      code: 'СЕР-06',
      title: 'СЕР-06 · Стоп-слова и правило «Если всё забыл»',
      say: 'Начинай с «Здравствуйте», заканчивай «Доброго дня» или «Спасибо, что выбрали Illy cafe». Вместо «нет» в лоб — сразу предлагай альтернативу.',
      avoid: '1) «Нет» без альтернативы; 2) «Что вы желаете?/Что будете?»; 3) «Что-нибудь ещё?»; 4) «кофеёчек/десертик»; 5) жаргон; 6) «Какой?» в пустоту.'
    }
  ];

  var DEFAULT_FLAGS_002 = {
    DISCIPLINE_TARGET_PCT: 90,
    GRINDER_COUNTERS_MODE: 'house_only',
    WC_LINECHECK_MEDIA: 'photo',
    GOOD_DEEDS_SATURDAY_ENABLED: true
  };

  var BLOCKS_002 = [
    {
      id: 'blk_open',
      name: 'Открытие',
      openTime: '07:00',
      deadline: '08:15',
      sundayOpenTime: '08:00',
      sundayDeadline: '09:15',
      isCash: false,
      active: true,
      assignee: '',
      scheduleType: 'daily',
      scheduleDays: [],
      scheduleDate: '',
      warningBanner: '⚠️ Свет и оборудование включаем по очереди, не всё сразу — иначе выбьет автоматы.'
    },
    {
      id: 'blk_lc1',
      name: 'Лайн-чек 1',
      openTime: '08:30',
      deadline: '10:00',
      sundayOpenTime: '10:00',
      sundayDeadline: '11:00',
      isCash: false,
      active: true,
      assignee: '',
      scheduleType: 'daily',
      scheduleDays: [],
      scheduleDate: ''
    },
    {
      id: 'blk_lc2',
      name: 'Лайн-чек 2',
      openTime: '15:00',
      deadline: '17:00',
      isCash: false,
      active: true,
      assignee: '',
      scheduleType: 'weekly',
      scheduleDays: ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'],
      scheduleDate: ''
    },
    {
      id: 'blk_order',
      name: 'Заявка',
      openTime: '17:30',
      deadline: '18:00',
      isCash: false,
      active: true,
      assignee: '',
      scheduleType: 'daily',
      scheduleDays: [],
      scheduleDate: ''
    },
    {
      id: 'blk_close',
      name: 'Закрытие',
      openTime: '21:30',
      deadline: '23:59',
      isCash: false,
      active: true,
      assignee: '',
      scheduleType: 'daily',
      scheduleDays: [],
      scheduleDate: ''
    },
    {
      id: 'blk_cash',
      name: 'Касса',
      openTime: '22:00',
      deadline: '23:59',
      isCash: true,
      active: true,
      assignee: '',
      scheduleType: 'daily',
      scheduleDays: [],
      scheduleDate: ''
    },
    {
      id: 'blk_sun_clean',
      name: 'Большая воскресная уборка',
      openTime: '21:30',
      deadline: '23:59',
      isCash: false,
      active: true,
      assignee: '',
      scheduleType: 'weekly',
      scheduleDays: ['Вс'],
      scheduleDate: '',
      isSundayCleanup: true
    }
  ];

  var TASKS_002 = [
    // Открытие (15)
    { id: 'open_01', stdCode: 'Я-01', block: 'Открытие', group: '[Я-01] Я и смена', title: '📸 Селфи перед сменой', instruction: 'Волосы убраны, одежда чистая, аккуратный вид.', photo: true, owner: 'Бариста', active: true },
    { id: 'open_02', stdCode: 'ВХ-04', block: 'Открытие', group: '[ВХ-04] Вход и свет', title: '💡 Освещение и ставни', instruction: 'Освещение включено, ставни в зале и на кухне открыты. Свет и оборудование включать по очереди!', photo: false, owner: 'Бариста', active: true },
    { id: 'open_03', stdCode: 'ВХ-01', block: 'Открытие', group: '[ВХ-01/ВХ-02] Вход и свет', title: '🚪 Крыльцо и дверь', instruction: 'Крыльцо и входная дверь чистые.', photo: false, owner: 'Бариста', active: true },
    { id: 'open_04', stdCode: 'БАР-02', block: 'Открытие', group: '[БАР-02] Бар', title: '☕ Кофемашина', instruction: 'Включена, группы прогреты, холдеры чистые.', photo: false, owner: 'Бариста', active: true },
    { id: 'open_05', stdCode: 'БАР-03', block: 'Открытие', group: '[БАР-03] Бар', title: '⚙️ Гриндеры', instruction: 'Оба гриндера включены, помол проверен.', photo: false, owner: 'Бариста', active: true },
    { id: 'open_06', stdCode: 'БАР-04', block: 'Открытие', group: '[БАР-04] Бар', title: '🔥 Термопот и турка', instruction: 'Термопот заполнен и включён, турка включена.', photo: false, owner: 'Бариста', active: true },
    { id: 'open_07', stdCode: 'БАР-07', block: 'Открытие', group: '[БАР-07] Бар', title: '🍰 Витрина и холодильники', instruction: 'Витрина с шоколадками включена, холодильники работают без сигналов.', photo: false, owner: 'Бариста', active: true },
    { id: 'open_08', stdCode: 'БАР-01', block: 'Открытие', group: '[БАР-01] Бар', title: '🧽 Рабочее место', instruction: 'Чистое, расходники и посуда на местах.', photo: false, owner: 'Бариста', active: true },
    { id: 'open_09', stdCode: 'ЗАЛ-01', block: 'Открытие', group: '[ЗАЛ-01] Зал', title: '🪑 Столы и диваны', instruction: 'Столы, стулья и диваны чистые, подушки взбиты.', photo: false, owner: 'Бариста', active: true },
    { id: 'open_10', stdCode: 'ЗАЛ-02', block: 'Открытие', group: '[ЗАЛ-02/ЗАЛ-03] Зал', title: '🕯️ Скатерти и декор', instruction: 'Скатерти чистые, декор на столах на месте.', photo: false, owner: 'Бариста', active: true },
    { id: 'open_11', stdCode: 'ЗАЛ-04', block: 'Открытие', group: '[ЗАЛ-04] Зал', title: '🎵 Атмосфера', instruction: 'Столы и декоративный мох, проектор, приставка и музыка включены.', photo: false, owner: 'Бариста', active: true },
    { id: 'open_12', stdCode: 'ЗАЛ-05', block: 'Открытие', group: '[ЗАЛ-05] Зал', title: '🌬️ Воздух', instruction: 'Помещение проветрено.', photo: false, owner: 'Бариста', active: true },
    { id: 'open_13', stdCode: 'КАССА-01', block: 'Открытие', group: '[КАССА-01] Касса', title: '💰 Открытие кассы', instruction: 'Касса смены открыта в 1С, терминал работает, размен 250 руб. на месте.', photo: false, owner: 'Бариста', active: true },
    { id: 'open_14', stdCode: 'КАССА-01', block: 'Открытие', group: '[КАССА-01] Касса', title: '🧾 Лента и планшет', instruction: 'Запас кассовой ленты — 2 рулона, планшет заряжен.', photo: false, owner: 'Бариста', active: true },
    { id: 'open_15', stdCode: 'СУ-01', block: 'Открытие', group: '[СУ-01/СУ-02] Санузел', title: '🧼 Санузел 📸', instruction: 'Чистый, расходники в наличии.', photo: true, owner: 'Бариста', active: true },

    // Лайн-чек 1 (13)
    { id: 'lc1_01', stdCode: 'ЗАЛ-05', block: 'Лайн-чек 1', group: '[ЗАЛ-05] Воздух и зал', title: '🌬️ Воздух', instruction: 'Помещение проветрено, воздух свежий.', photo: false, owner: 'Бариста', active: true },
    { id: 'lc1_02', stdCode: 'ЗАЛ-01', block: 'Лайн-чек 1', group: '[ЗАЛ-01/БАР-01] Воздух и зал', title: '🪑 Столы и стойка', instruction: 'Столы чистые, гостевая сторона стойки без крошек и липких следов, грязная посуда убрана.', photo: false, owner: 'Бариста', active: true },
    { id: 'lc1_03', stdCode: 'ЗАЛ-02', block: 'Лайн-чек 1', group: '[ЗАЛ-02] Воздух и зал', title: '🧺 Скатерти', instruction: 'Скатерти чистые, грязные заменены.', photo: false, owner: 'Бариста', active: true },
    { id: 'lc1_04', stdCode: 'БАР-14', block: 'Лайн-чек 1', group: '[БАР-14] Оборудование', title: '⚙️ Оборудование', instruction: 'Кофемашина, гриндеры, термопот, холодильники и витрина работают штатно.', photo: false, owner: 'Бариста', active: true },
    { id: 'lc1_05', stdCode: 'ПРОД-01', block: 'Лайн-чек 1', group: '[ПРОД-01] Молоко и заготовки', title: '🥛 Молоко и сливки', instruction: 'Молоко не меньше 5 л, альтернативное не меньше 2 л, сливки не меньше 2 упаковок.', photo: false, owner: 'Бариста', active: true },
    { id: 'lc1_06', stdCode: 'ПРОД-02', block: 'Лайн-чек 1', group: '[ПРОД-02] Молоко и заготовки', title: '🍵 Чай', instruction: 'Не меньше 5 пакетиков каждого вида.', photo: false, owner: 'Бариста', active: true },
    { id: 'lc1_07', stdCode: 'ПРОД-03', block: 'Лайн-чек 1', group: '[ПРОД-03] Молоко и заготовки', title: '🍯 Заготовки', instruction: 'Свежие, без заветривания.', photo: false, owner: 'Бариста', active: true },
    { id: 'lc1_08', stdCode: 'ПРОД-01', block: 'Лайн-чек 1', group: '[ПРОД-01] Молоко и заготовки', title: '🧊 Холодильник за стойкой 📸', instruction: 'Фото после проверки заготовок.', photo: true, owner: 'Бариста', active: true },
    { id: 'lc1_09', stdCode: 'СКЛ-01', block: 'Лайн-чек 1', group: '[СКЛ-01] Молоко и заготовки', title: '❄️ Холодильник в подсобке 📸', instruction: 'Фото после проверки заготовок.', photo: true, owner: 'Бариста', active: true },
    { id: 'lc1_10', stdCode: 'ПРОД-04', block: 'Лайн-чек 1', group: '[ПРОД-04] Витрина', title: '🍰 Витрина', instruction: 'Заполнена, десертов достаточно, стекло чистое, всё выложено аккуратно.', photo: false, owner: 'Бариста', active: true },
    { id: 'lc1_11', stdCode: 'ПРОД-04', block: 'Лайн-чек 1', group: '[ПРОД-04] Витрина', title: '📅 Сроки кондитерки', instruction: 'Сроки годности кондитерки проверены.', photo: false, owner: 'Бариста', active: true },
    { id: 'lc1_12', stdCode: 'БАР-09', block: 'Лайн-чек 1', group: '[БАР-09] Расходники', title: '📦 Расходники', instruction: 'Стаканы, крышки, сахар, салфетки, трубочки пополнены до нормы.', photo: false, owner: 'Бариста', active: true },
    { id: 'lc1_13', stdCode: 'СУ-01', block: 'Лайн-чек 1', group: '[СУ-01/СУ-02] Санузел', title: '🧼 Санузел 📸', instruction: 'Чистый, бумага и полотенца в наличии.', photo: true, mediaKind: 'wc_linecheck', owner: 'Бариста', active: true },

    // Лайн-чек 2 (12, без сроков кондитерки, Пн–Сб)
    { id: 'lc2_01', stdCode: 'ЗАЛ-05', block: 'Лайн-чек 2', group: '[ЗАЛ-05] Воздух и зал', title: '🌬️ Воздух', instruction: 'Помещение проветрено, воздух свежий.', photo: false, owner: 'Бариста', active: true },
    { id: 'lc2_02', stdCode: 'ЗАЛ-01', block: 'Лайн-чек 2', group: '[ЗАЛ-01/БАР-01] Воздух и зал', title: '🪑 Столы и стойка', instruction: 'Столы чистые, гостевая сторона стойки без крошек и липких следов, грязная посуда убрана.', photo: false, owner: 'Бариста', active: true },
    { id: 'lc2_03', stdCode: 'ЗАЛ-02', block: 'Лайн-чек 2', group: '[ЗАЛ-02] Воздух и зал', title: '🧺 Скатерти', instruction: 'Скатерти чистые, грязные заменены.', photo: false, owner: 'Бариста', active: true },
    { id: 'lc2_04', stdCode: 'БАР-14', block: 'Лайн-чек 2', group: '[БАР-14] Оборудование', title: '⚙️ Оборудование', instruction: 'Кофемашина, гриндеры, термопот, холодильники и витрина работают штатно.', photo: false, owner: 'Бариста', active: true },
    { id: 'lc2_05', stdCode: 'ПРОД-01', block: 'Лайн-чек 2', group: '[ПРОД-01] Молоко и заготовки', title: '🥛 Молоко и сливки', instruction: 'Молоко не меньше 5 л, альтернативное не меньше 2 л, сливки не меньше 2 упаковок.', photo: false, owner: 'Бариста', active: true },
    { id: 'lc2_06', stdCode: 'ПРОД-02', block: 'Лайн-чек 2', group: '[ПРОД-02] Молоко и заготовки', title: '🍵 Чай', instruction: 'Не меньше 5 пакетиков каждого вида.', photo: false, owner: 'Бариста', active: true },
    { id: 'lc2_07', stdCode: 'ПРОД-03', block: 'Лайн-чек 2', group: '[ПРОД-03] Молоко и заготовки', title: '🍯 Заготовки', instruction: 'Свежие, без заветривания.', photo: false, owner: 'Бариста', active: true },
    { id: 'lc2_08', stdCode: 'ПРОД-01', block: 'Лайн-чек 2', group: '[ПРОД-01] Молоко и заготовки', title: '🧊 Холодильник за стойкой 📸', instruction: 'Фото после проверки заготовок.', photo: true, owner: 'Бариста', active: true },
    { id: 'lc2_09', stdCode: 'СКЛ-01', block: 'Лайн-чек 2', group: '[СКЛ-01] Молоко и заготовки', title: '❄️ Холодильник в подсобке 📸', instruction: 'Фото после проверки заготовок.', photo: true, owner: 'Бариста', active: true },
    { id: 'lc2_10', stdCode: 'ПРОД-04', block: 'Лайн-чек 2', group: '[ПРОД-04] Витрина', title: '🍰 Витрина', instruction: 'Заполнена, десертов достаточно, стекло чистое, всё выложено аккуратно.', photo: false, owner: 'Бариста', active: true },
    { id: 'lc2_11', stdCode: 'БАР-09', block: 'Лайн-чек 2', group: '[БАР-09] Расходники', title: '📦 Расходники', instruction: 'Стаканы, крышки, сахар, салфетки, трубочки пополнены до нормы.', photo: false, owner: 'Бариста', active: true },
    { id: 'lc2_12', stdCode: 'СУ-01', block: 'Лайн-чек 2', group: '[СУ-01/СУ-02] Санузел', title: '🧼 Санузел 📸', instruction: 'Чистый, бумага и полотенца в наличии.', photo: true, mediaKind: 'wc_linecheck', owner: 'Бариста', active: true },

    // Заявка (3)
    { id: 'ord_01', stdCode: 'ОТЧ-01', block: 'Заявка', group: '[ОТЧ-01] Шаг 1', title: '📦 Проверь остатки', instruction: 'Склад, холодильники, витрина, бар. Отдельно — то, что заканчивается чаще всего: шоколадный сироп, молоко, бумага, тряпочки, стаканы для кулера, фрукты.', photo: false, owner: 'Бариста', active: true },
    { id: 'ord_02', stdCode: 'ОТЧ-01', block: 'Заявка', group: '[ОТЧ-01] Шаг 2', title: '📝 Напиши по блокам', instruction: 'Продукты, молоко и сиропы, витрина, расходники, хозтовары. У каждой позиции — точное название и количество.', photo: false, owner: 'Бариста', active: true },
    { id: 'ord_03', stdCode: 'ОТЧ-01', block: 'Заявка', group: '[ОТЧ-01] Шаг 3', title: '❗ Отметь важное', instruction: '«!» — только то, что закончится завтра. Не привезли в прошлый раз — «повторно». Ничего не нужно — «Заявка: всё есть».', photo: false, owner: 'Бариста', active: true },

    // Закрытие (13)
    { id: 'cls_01', stdCode: 'БАР-02', block: 'Закрытие', group: '[БАР-02] Бар', title: '☕ Кофемашина 📸', instruction: 'Почищена, холдеры вымыты, кофемашина выключена.', photo: true, owner: 'Бариста', active: true },
    { id: 'cls_02', stdCode: 'БАР-03', block: 'Закрытие', group: '[БАР-03/КАССА-03] Бар', title: '⚙️ Гриндеры', instruction: 'Оба гриндера почищены и выключены, показания счётчиков записаны.', photo: false, owner: 'Бариста', active: true },
    { id: 'cls_03', stdCode: 'БАР-04', block: 'Закрытие', group: '[БАР-04] Бар', title: '🔥 Термопот и турка', instruction: 'Термопот заполнен и выключен, турка выключена.', photo: false, owner: 'Бариста', active: true },
    { id: 'cls_04', stdCode: 'БАР-07', block: 'Закрытие', group: '[БАР-07] Бар', title: '🍰 Витрина и холодильники', instruction: 'Витрина с шоколадками выключена, десерты закрыты, холодильники работают.', photo: false, owner: 'Бариста', active: true },
    { id: 'cls_05', stdCode: 'ПРОД-01', block: 'Закрытие', group: '[ПРОД-01/ПРОД-03] Бар', title: '🥛 Молоко и заготовки', instruction: 'Открытое молоко закрыто, испорченное списано, заготовки готовы на завтра.', photo: false, owner: 'Бариста', active: true },
    { id: 'cls_06', stdCode: 'БАР-01', block: 'Закрытие', group: '[БАР-01/БАР-08] Бар', title: '🧽 Рабочее место и посуда', instruction: 'Рабочее место и мойка чистые, посуда и питчеры вымыты.', photo: false, owner: 'Бариста', active: true },
    { id: 'cls_07', stdCode: 'БАР-09', block: 'Закрытие', group: '[БАР-09] Бар', title: '📦 Расходники', instruction: 'Пополнены на утро.', photo: false, owner: 'Бариста', active: true },
    { id: 'cls_08', stdCode: 'ЗАЛ-01', block: 'Закрытие', group: '[ЗАЛ-01/ЗАЛ-03] Зал', title: '🕯️ Столы и свечи', instruction: 'Столы и диваны чистые, свечи погашены.', photo: false, owner: 'Бариста', active: true },
    { id: 'cls_09', stdCode: 'ЗАЛ-04', block: 'Закрытие', group: '[ЗАЛ-04] Зал', title: '🎵 Атмосфера', instruction: 'Столы и декоративный мох, проектор, приставка и музыка выключены.', photo: false, owner: 'Бариста', active: true },
    { id: 'cls_10', stdCode: 'ВХ-04', block: 'Закрытие', group: '[ВХ-04] Зал', title: '🪟 Ставни', instruction: 'Ставни в зале и на кухне закрыты.', photo: false, owner: 'Бариста', active: true },
    { id: 'cls_11', stdCode: 'СУ-01', block: 'Закрытие', group: '[СУ-01/СУ-03] Санузел', title: '🧼 Санузел 📸', instruction: 'Чистый, ведро пустое, свет и вытяжка выключены.', photo: true, owner: 'Бариста', active: true },
    { id: 'cls_12', stdCode: 'ВХ-05', block: 'Закрытие', group: '[ВХ-05] Мусор', title: '🗑️ Мусор 📸', instruction: 'Вынесен, бак на улице пустой, новый пакет вставлен.', photo: true, owner: 'Бариста', active: true },
    { id: 'cls_13', stdCode: 'КАССА-02', block: 'Закрытие', group: '[КАССА-02/Я-02] Последним', title: '🔋 Зарядка и лист смены', instruction: 'Телефон и планшет на зарядке, лист смены закрыт.', photo: false, owner: 'Бариста', active: true },

    // Большая воскресная уборка (Вс после закрытия)
    { id: 'sun_01', stdCode: 'ЗАЛ-01', block: 'Большая воскресная уборка', group: '[ЗАЛ-01/ЗАЛ-10] Зал', title: '🛋️ Полы под диванами и зал', instruction: 'Диваны отодвинуты, пол под диванами и по всему залу тщательно вымыт; грязную воду выливать на улице.', photo: true, owner: 'Бариста', active: true },
    { id: 'sun_02', stdCode: 'ВХ-01', block: 'Большая воскресная уборка', group: '[ВХ-01] Вход', title: '🧹 Крыльцо вымыть', instruction: 'Крыльцо вымыто без окурков, листьев и песка.', photo: false, owner: 'Бариста', active: true },
    { id: 'sun_03', stdCode: 'ВХ-02', block: 'Большая воскресная уборка', group: '[ВХ-02] Вход', title: '🚪 Входная дверь натереть полностью', instruction: 'Стекло и ручка натёрты полностью без разводов.', photo: false, owner: 'Бариста', active: true },
    { id: 'sun_04', stdCode: 'ЗАЛ-06', block: 'Большая воскресная уборка', group: '[ЗАЛ-06] Зал', title: '🪞 Зеркала', instruction: 'Все зеркала протёрты до блеска без следов пальцев.', photo: false, owner: 'Бариста', active: true },
    { id: 'sun_05', stdCode: 'СУ-01', block: 'Большая воскресная уборка', group: '[СУ-01] Санузел', title: '🧼 Глубокая мойка санузла 📸', instruction: 'Вымыть и продезинфицировать санузел полностью.', photo: true, mediaKind: 'wc_sunday', owner: 'Бариста', active: true },
    { id: 'sun_06', stdCode: 'ВХ-05', block: 'Большая воскресная уборка', group: '[ВХ-05] Мусор', title: '🗑️ Уличный бак чистый', instruction: 'Бак на улице вымыт и с новым пакетом.', photo: false, owner: 'Бариста', active: true }
  ];

  var GOOD_DEEDS_002 = [
    { id: 'gd_bar02', stdCode: 'БАР-02', title: '☕ Глубокая чистка кофемашины (фото до/после)', frequency: 'Каждый день', days: ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'], window: '13:30–17:30 / смена', responsible: 'Бариста', reviewer: 'Управляющий', instruction: 'Химическая чистка групп средством, замочить портафильтры и корзины, очистить паровые трубки, вымыть поддон. Фото до и после.' },
    { id: 'gd_prod06', stdCode: 'ПРОД-06', title: '📋 Снятие фактических остатков', frequency: 'Раз в неделю (Пн)', days: ['Пн'], window: '13:30–17:30', responsible: 'Бариста', reviewer: 'Управляющий', instruction: 'Пересчитать фактические остатки по всем позициям и внести в учётную форму.' },
    { id: 'gd_bar06', stdCode: 'БАР-06', title: '🧼 Чистка микроволновки (фото до/после)', frequency: '2 раза в неделю (Пн, Пт)', days: ['Пн', 'Пт'], window: '13:30–17:30', responsible: 'Бариста', reviewer: 'Управляющий', instruction: 'Корпус без пятен, камера внутри чистая, тарелка вымыта. Фото до и после.' },
    { id: 'gd_bar11', stdCode: 'БАР-11', title: '📦 Полки под рабочими зонами и склад', frequency: '2 раза в неделю (Пн, Пт)', days: ['Пн', 'Пт'], window: 'до открытия / тихие часы', responsible: 'Бариста', reviewer: 'Управляющий', instruction: 'Порядок на полках, шкаф со стаканами и бутыли воды (3 шт.) протёрты.' },
    { id: 'gd_bar12', stdCode: 'БАР-12', title: '🧴 Шкаф под раковиной и турецкая посуда', frequency: '2 раза в неделю (Пн, Пт)', days: ['Пн', 'Пт'], window: 'после закрытия', responsible: 'Бариста', reviewer: 'Управляющий', instruction: 'Шкаф вымыт, химия закрыта, тряпки просушены, турецкая посуда протёрта.' },
    { id: 'gd_tue_4w', stdCode: 'ЗАЛ-06', title: '🪟 Окно 1, картины, зонтики/люстры и коврик', frequency: 'Раз в 4 недели (Вт)', days: ['Вт'], window: 'в смену / после закрытия', responsible: 'Бариста / Клининг', reviewer: 'Управляющий', instruction: 'Окно 1, картины и рамы, 3 зонтика и люстры без пыли; коврик у входа (клининг).' },
    { id: 'gd_wed_deep', stdCode: 'СКЛ-01', title: '🧊 Глубокая чистка: блендер, холодильники, морозилки, льдогенератор, мойки', frequency: 'Раз в 2 недели (Ср)', days: ['Ср'], window: '13:30–17:30', responsible: 'Бариста', reviewer: 'Управляющий', instruction: 'БАР-05, БАР-07, БАР-08, СКЛ-01..04: разморозка, уплотнители, фильтры, сливы. Фото до и после.' },
    { id: 'gd_fri_curtains', stdCode: 'ЗАЛ-07', title: '🪟 Шторы (клининг)', frequency: 'Раз в 4 недели (Пт)', days: ['Пт'], window: 'после закрытия', responsible: 'Клининг', reviewer: 'Управляющий', instruction: 'Три шторы без пыли, висят ровно, держатели целые.' },
    { id: 'gd_sat_weekly', stdCode: 'КОМ-01', title: '🧽 Суббота: банки кофе, комната, окно 2, документы и гладильная доска', frequency: 'Раз в неделю (Сб)', days: ['Сб'], window: '13:30–17:30 / после закрытия', responsible: 'Бариста', reviewer: 'Управляющий', instruction: 'БАР-13, КОМ-01, ЗАЛ-06 (окно 2), СКЛ-05 (документы и гладильная доска).' }
  ];

  function normBlockName002(s) {
    return String(s || '').trim().toLowerCase().replace(/[\s\-–—]+/g, ' ');
  }

  function toMin(hhmm) {
    var m = String(hhmm || '').match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return -1;
    return Number(m[1]) * 60 + Number(m[2]);
  }

  function getWeekdayRu(isoDate) {
    var s = String(isoDate || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '';
    var d = new Date(s + 'T12:00:00Z');
    return ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'][d.getUTCDay()];
  }

  function getStandardFlags(rawMap) {
    var m = rawMap || {};
    var target = Number(m.DISCIPLINE_TARGET_PCT);
    if (!isFinite(target) || target < 50 || target > 100) target = DEFAULT_FLAGS_002.DISCIPLINE_TARGET_PCT;
    var grinderMode = String(m.GRINDER_COUNTERS_MODE || DEFAULT_FLAGS_002.GRINDER_COUNTERS_MODE).trim().toLowerCase();
    if (grinderMode !== 'both') grinderMode = 'house_only';
    var wcMedia = String(m.WC_LINECHECK_MEDIA || DEFAULT_FLAGS_002.WC_LINECHECK_MEDIA).trim().toLowerCase();
    if (wcMedia !== 'video_3s') wcMedia = 'photo';
    var satRaw = m.GOOD_DEEDS_SATURDAY_ENABLED;
    var satEnabled = DEFAULT_FLAGS_002.GOOD_DEEDS_SATURDAY_ENABLED;
    if (satRaw !== undefined && satRaw !== null && satRaw !== '') {
      var sr = String(satRaw).trim().toLowerCase();
      satEnabled = !(sr === 'false' || sr === '0' || sr === 'нет' || sr === 'no');
    }
    return {
      DISCIPLINE_TARGET_PCT: Math.round(target),
      GRINDER_COUNTERS_MODE: grinderMode,
      WC_LINECHECK_MEDIA: wcMedia,
      GOOD_DEEDS_SATURDAY_ENABLED: satEnabled
    };
  }

  function getEffectiveBlockWindow(block, weekdayRu) {
    if (!block) return { openTime: '07:00', deadline: '23:59' };
    var openTime = String(block.openTime || '07:00');
    var deadline = String(block.deadline || '23:59');
    if (weekdayRu === 'Вс') {
      var nb = normBlockName002(block.name);
      if (block.sundayOpenTime) openTime = String(block.sundayOpenTime);
      else if (nb === 'открытие') openTime = '08:00';
      else if (nb === 'лайн чек 1') openTime = '10:00';

      if (block.sundayDeadline) deadline = String(block.sundayDeadline);
      else if (nb === 'открытие') deadline = '09:15';
      else if (nb === 'лайн чек 1') deadline = '11:00';
    }
    return { openTime: openTime, deadline: deadline };
  }

  function calcCyclicCounterDelta(prev, cur) {
    if (prev === null || prev === undefined || prev === '' || cur === null || cur === undefined || cur === '') return null;
    var p = Math.round(Number(prev));
    var c = Math.round(Number(cur));
    if (!isFinite(p) || !isFinite(c) || p < 0 || c < 0) return null;
    if (p < 1000 && c < 1000) return c >= p ? (c - p) : ((1000 - p) + c);
    return c >= p ? (c - p) : null;
  }

  function getPlannedChecksForDate(isoDate, blocks) {
    var wd = getWeekdayRu(isoDate);
    var src = (Array.isArray(blocks) && blocks.length) ? blocks : BLOCKS_002;
    var out = [];
    src.forEach(function (b) {
      if (!b || b.active === false) return;
      var nb = normBlockName002(b.name);
      if (b.isSundayCleanup || nb === 'большая воскресная уборка' || nb === 'карта добрых дел' || nb === 'лайн чек демо') return;
      var st = String(b.scheduleType || 'daily').trim().toLowerCase();
      if (st === 'weekly' && Array.isArray(b.scheduleDays) && b.scheduleDays.length && wd && b.scheduleDays.indexOf(wd) === -1) return;
      if (st === 'date' && b.scheduleDate && String(b.scheduleDate).slice(0, 10) !== isoDate) return;
      if (wd === 'Вс' && nb === 'лайн чек 2') return;
      var win = getEffectiveBlockWindow(b, wd);
      out.push({
        id: b.id || nb,
        name: b.name,
        isCash: !!(b.isCash || nb === 'касса'),
        openTime: win.openTime,
        deadline: win.deadline
      });
    });
    return out;
  }

  function computeDayDiscipline(isoDate, checklists, cashRows, opts) {
    var o = opts || {};
    var flags = getStandardFlags(o.flags);
    var planned = getPlannedChecksForDate(isoDate, o.blocks);
    var todayIso = String(o.todayIso || isoDate).slice(0, 10);
    var nowMin = (o.nowHm ? toMin(o.nowHm) : -1);
    var dayChks = (Array.isArray(checklists) ? checklists : []).filter(function (c) {
      return c && String(c.date || '').slice(0, 10) === isoDate;
    });
    var dayCash = (Array.isArray(cashRows) ? cashRows : []).find(function (c) {
      return c && String(c.date || '').slice(0, 10) === isoDate;
    });

    var items = [];
    var onTimeCount = 0;
    var lateCount = 0;
    var missedCount = 0;
    var pendingCount = 0;
    var baristaSet = {};

    planned.forEach(function (blk) {
      var nb = normBlockName002(blk.name);
      var status = 'missed';
      var who = '';
      var doneAt = '';
      if (blk.isCash) {
        if (dayCash) {
          who = String(dayCash.barista || dayCash.who || '').trim();
          doneAt = String(dayCash.time || '').trim();
          var cashDead = toMin(blk.deadline);
          var cashTm = toMin(doneAt);
          if (doneAt && cashDead >= 0 && cashTm > cashDead) {
            status = 'late';
          } else {
            status = 'on_time';
          }
        } else if (isoDate === todayIso && nowMin >= 0 && nowMin < toMin(blk.deadline)) {
          status = 'pending';
        }
      } else {
        var matches = dayChks.filter(function (c) { return normBlockName002(c.block) === nb; });
        if (matches.length) {
          var best = matches[0];
          for (var i = 0; i < matches.length; i++) {
            var m = matches[i];
            var mLate = !!(m.isLate || String(m.status || '').toLowerCase().indexOf('просроч') >= 0);
            if (!mLate) { best = m; break; }
          }
          who = String(best.who || '').trim();
          doneAt = String(best.time || '').trim();
          var isLate = !!(best.isLate || String(best.status || '').toLowerCase().indexOf('просроч') >= 0);
          if (!isLate && doneAt) {
            var recDMin = best.deadline ? toMin(best.deadline) : -1;
            var dMin = recDMin >= 0 ? recDMin : toMin(blk.deadline);
            var tMin = toMin(doneAt);
            if (dMin >= 0 && tMin > dMin) isLate = true;
          }
          status = isLate ? 'late' : 'on_time';
        } else if (isoDate === todayIso && nowMin >= 0 && nowMin < toMin(blk.deadline)) {
          status = 'pending';
        }
      }

      if (status === 'on_time') onTimeCount++;
      else if (status === 'late') lateCount++;
      else if (status === 'missed') missedCount++;
      else pendingCount++;

      if (who) baristaSet[who] = true;
      items.push({
        name: blk.name,
        openTime: blk.openTime,
        deadline: blk.deadline,
        status: status,
        who: who,
        time: doneAt
      });
    });

    var plannedCount = planned.length;
    var disciplinePct = plannedCount > 0 ? Math.round((onTimeCount / plannedCount) * 1000) / 10 : 0;
    return {
      date: isoDate,
      weekday: getWeekdayRu(isoDate),
      plannedCount: plannedCount,
      onTimeCount: onTimeCount,
      lateCount: lateCount,
      missedCount: missedCount,
      pendingCount: pendingCount,
      disciplinePct: disciplinePct,
      targetPct: flags.DISCIPLINE_TARGET_PCT,
      meetsTarget: disciplinePct >= flags.DISCIPLINE_TARGET_PCT,
      baristas: Object.keys(baristaSet),
      items: items
    };
  }

  function isDeedScheduledForWeekday(deed, weekdayRu, satEnabled) {
    if (!deed) return false;
    if (weekdayRu === 'Сб' && !satEnabled) return false;
    if (Array.isArray(deed.days) && deed.days.length) {
      return deed.days.indexOf(weekdayRu) !== -1;
    }
    var freq = String(deed.frequency || '').toLowerCase();
    if (/каждый день|ежеднев/.test(freq)) return true;
    if (freq.indexOf('(') !== -1) {
      return freq.indexOf(weekdayRu.toLowerCase()) !== -1;
    }
    return weekdayRu !== 'Вс';
  }

  function computeGoodDeedsDay(isoDate, goodDeeds, goodDeedsLog, flags) {
    var f = getStandardFlags(flags);
    var wd = getWeekdayRu(isoDate);
    var list = (Array.isArray(goodDeeds) && goodDeeds.length) ? goodDeeds : GOOD_DEEDS_002;
    var logMap = (goodDeedsLog && typeof goodDeedsLog === 'object') ? goodDeedsLog : {};
    var plannedList = list.filter(function (d) { return isDeedScheduledForWeekday(d, wd, f.GOOD_DEEDS_SATURDAY_ENABLED); });
    var done = 0;
    var deferred = 0;
    plannedList.forEach(function (d) {
      var entry = logMap[isoDate + ':' + d.id];
      if (!entry) return;
      if (entry.status === 'done') done++;
      else if (entry.status === 'deferred') deferred++;
    });
    var planned = plannedList.length;
    var pct = planned > 0 ? Math.round((done / planned) * 1000) / 10 : (wd === 'Сб' && !f.GOOD_DEEDS_SATURDAY_ENABLED ? 100 : 0);
    return { date: isoDate, weekday: wd, planned: planned, done: done, deferred: deferred, pct: pct };
  }

  function computeDisciplinePeriod(dates, checklists, cashRows, goodDeeds, goodDeedsLog, opts) {
    var o = opts || {};
    var flags = getStandardFlags(o.flags);
    var list = Array.isArray(dates) ? dates.slice().sort() : [];
    var days = [];
    var totalPlanned = 0;
    var totalOnTime = 0;
    var totalLate = 0;
    var totalMissed = 0;
    var gdPlanned = 0;
    var gdDone = 0;
    var gdDeferred = 0;
    var byBarista = {};
    var byWeek = {};

    list.forEach(function (dt, idx) {
      var dRes = computeDayDiscipline(dt, checklists, cashRows, o);
      var gRes = computeGoodDeedsDay(dt, goodDeeds, goodDeedsLog, flags);
      days.push({ disc: dRes, deeds: gRes });
      totalPlanned += dRes.plannedCount;
      totalOnTime += dRes.onTimeCount;
      totalLate += dRes.lateCount;
      totalMissed += dRes.missedCount;
      gdPlanned += gRes.planned;
      gdDone += gRes.done;
      gdDeferred += gRes.deferred;

      var weekBucket = 'Нед ' + (Math.floor(idx / 7) + 1);
      if (!byWeek[weekBucket]) byWeek[weekBucket] = { label: weekBucket, planned: 0, onTime: 0, pct: 0 };
      byWeek[weekBucket].planned += dRes.plannedCount;
      byWeek[weekBucket].onTime += dRes.onTimeCount;

      dRes.items.forEach(function (it) {
        if (!it.who) return;
        if (!byBarista[it.who]) byBarista[it.who] = { name: it.who, onTime: 0, late: 0, total: 0, pct: 0 };
        byBarista[it.who].total++;
        if (it.status === 'on_time') byBarista[it.who].onTime++;
        else if (it.status === 'late') byBarista[it.who].late++;
      });
    });

    var avgPct = totalPlanned > 0 ? Math.round((totalOnTime / totalPlanned) * 1000) / 10 : 0;
    var gdPct = gdPlanned > 0 ? Math.round((gdDone / gdPlanned) * 1000) / 10 : 0;
    var baristas = Object.keys(byBarista).map(function (k) {
      var b = byBarista[k];
      b.pct = b.total > 0 ? Math.round((b.onTime / b.total) * 1000) / 10 : 0;
      return b;
    }).sort(function (a, b) { return b.pct - a.pct; });

    var weeks = Object.keys(byWeek).map(function (wk) {
      var w = byWeek[wk];
      w.pct = w.planned > 0 ? Math.round((w.onTime / w.planned) * 1000) / 10 : 0;
      return w;
    });

    return {
      targetPct: flags.DISCIPLINE_TARGET_PCT,
      totalPlanned: totalPlanned,
      totalOnTime: totalOnTime,
      totalLate: totalLate,
      totalMissed: totalMissed,
      avgPct: avgPct,
      meetsTarget: avgPct >= flags.DISCIPLINE_TARGET_PCT,
      goodDeeds: { planned: gdPlanned, done: gdDone, deferred: gdDeferred, pct: gdPct },
      baristas: baristas,
      weeks: weeks,
      days: days
    };
  }

  var API = {
    STANDARD_CODES_002: STANDARD_CODES_002,
    SERVICE_SCRIPTS_002: SERVICE_SCRIPTS_002,
    DEFAULT_FLAGS_002: DEFAULT_FLAGS_002,
    BLOCKS_002: BLOCKS_002,
    TASKS_002: TASKS_002,
    GOOD_DEEDS_002: GOOD_DEEDS_002,
    normBlockName002: normBlockName002,
    getWeekdayRu: getWeekdayRu,
    getStandardFlags: getStandardFlags,
    getEffectiveBlockWindow: getEffectiveBlockWindow,
    calcCyclicCounterDelta: calcCyclicCounterDelta,
    getPlannedChecksForDate: getPlannedChecksForDate,
    computeDayDiscipline: computeDayDiscipline,
    isDeedScheduledForWeekday: isDeedScheduledForWeekday,
    computeGoodDeedsDay: computeGoodDeedsDay,
    computeDisciplinePeriod: computeDisciplinePeriod
  };

  if (globalScope) globalScope.CoffeeStandards002 = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
