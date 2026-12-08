## v100.5.0 (2026-12-09)
- **Устранение практических ограничений эксплуатации (`camera.js`, `cloud-sync.js`, `app-index.js`, `sw-register.js`, `app-dashboard.js`, `gas/Code.gs`)**:
  - **Видео MP4 в приоритете и сжатый битрейт (`js/camera.js`):** `pickSupportedVideoMime()` выбирает `video/mp4` раньше `video/webm` для воспроизведения на iPhone; `videoBitsPerSecond` снижен до `850 000` для стабильной загрузки в GAS на слабом мобильном интернете.
  - **Защита офлайн-очереди от переполнения `localStorage` (`js/cloud-sync.js`):** тяжёлые фото/видео (`> 80 КБ`) хранятся в памяти и IndexedDB, не забивая 5 МБ квоту `localStorage` — финансовые и чек-лист операции гарантированно сохраняются.
  - **Автосохранение черновика кассы (`js/app-index.js`):** введённые суммы, списания и сверка наличных сохраняются в `sessionStorage` (`coffee_illy_cash_draft_v1`) и восстанавливаются при переключении вкладок или случайном свайпе в Telegram Mini App.
  - **Умное обновление Service Worker (`js/sw-register.js`):** при возврате в приложение (`visibilitychange`, не чаще 1 раза в 5 мин) проверяется новая версия, а во время ввода текста показывается ненавязчивый Liquid Glass баннер с кнопкой «Обновить».
  - **Контроль версий и подсказка удаления (`js/app-dashboard.js`):** предупреждение `#dash-ver-mismatch-banner`, если `Code.gs` отстаёт от интерфейса, и подсказка о свайпе/долгом нажатии для удаления задач чек-листа.
  - **Автогигиена `PropertiesService` (`gas/Code.gs`):** `pruneEphemeralProps_` автоматически очищает черновики и активные сессии старше 48 часов, а также списанные/просроченные (>14 дн.) сроки годности, не давая хранилищу упереться в лимит 9 КБ / 500 КБ.

## v100.4.0 (2026-12-09)
- **Одноэкранная мобильная компоновка без перекрытий и засветов (`css/m3-soft.css`)**:
  - **Без наложений внизу экрана:** `.bnav` полностью скрывается на экране входа (`body.term-locked`) и при открытой клавиатуре (`body.kb-open`) даже внутри Telegram Mini App; строка поиска базы и кнопка `+ Задача` подняты выше плавающей капсулы `.bnav` (`bottom: calc(82px + safe-area)`), а `.shell` имеет отступ `146px + safe-area`.
  - **Вход бариста в одно окно (`#staff-login-card`):** адаптивная `clamp()`-геометрия клавиатуры PIN, точек, заголовка и нижней ссылки «Панель владельца →» — весь экран входа помещается без скролла на iOS/Android.
  - **Чистый Liquid Glass без засветов и кольцевого бандинга:** убраны радиальные пятна фона (`--lg-glass-canvas` заменён на плавный линейный градиент без ступеней на OLED), отключены прожекторные `::before` пятна за `.bnav` и `.dash-sticky-dock`, выровнены `--lg-glass-rim` и тени.
- **Кросс-платформенная синхронизация ПК ↔ iOS ↔ Android (`js/cloud-sync.js`, `js/app-index.js`, `js/app-dashboard.js`, `tests/v104-3device-sync-and-viewport.test.mjs`)**:
  - Немедленный cross-tab сигнал после прямых `gasPost`-записей (`notifyOtherTabs`), форсированный flush outbox при возврате в приложение (`wake()`), отложенный рендер после закрытия модалок (`_pendingSyncRender`).
  - Пройден сквозной тест между 3 независимыми профилями ОС (`Windows PC` ↔ `GAS` ↔ `iOS iPhone` ↔ `Android Pixel`) через автоматический `DATA_REV` polling.

## v100.3.0 (2026-12-09)
- **Единый Apple iOS 26 Liquid Glass дизайн и iPhone-эргономика (`css/m3-soft.css`, `index.html`, `dashboard.html`, `js/shared-ui.js`)**:
  - **Системная типографика Apple (`SF Pro Text` / `SF Pro Display`):** единый стек шрифтов с плавным fallback на Inter/Manrope/Roboto/Segoe UI для Android и Windows.
  - **Unified Liquid Glass токены (Light & Dark):** единый полупрозрачный материал карточек (`backdrop-filter: blur(22px) saturate(185%)`), зеркальные кромки (`--lg-glass-rim`), верхние блики (`--lg-glass-specular`) и фоновая сетка для Терминала и Дашборда.
  - **Кнопки, PIN и навигация как на iPhone:** тактильные pill-кнопки со spring-анимацией нажатия, круглая стеклянная клавиатура PIN-кода как на экране блокировки iPhone, плавающая стеклянная капсула `.bnav` на телефонах и внутри Telegram Mini App (`html.is-tg-webapp`), iOS grabber-индикатор на выдвижных модалках (`::before`) и стеклянная боковая панель на ПК.
  - **Нативный тактильный отклик (`CoffeeShared.haptic`):** поддержка `Telegram.WebApp.HapticFeedback` и `navigator.vibrate` при нажатии кнопок, свайпах и вводе PIN с уважением к `prefers-reduced-motion` и `prefers-reduced-transparency`.
- **Исправление архива для GitHub Actions:** в `coffee-illy-v100.3.0-github.zip` включена папка `gas/` (`Code.gs`, `appsscript.json`, `DEPLOY_GAS.md`) с POSIX `/` путями, чтобы CI-тесты и деплой GitHub Pages проходили без ошибок.

## v100.2.0 (2026-12-09)
- **Кросс-платформенная адаптивность и строгий телефонный режим для Telegram Mini App**:
  - **Раннее определение устройства и среды (`js/shared-ui.js`, `js/cloud-sync.js`):** добавлены `detectDeviceEnvironment` и `initResponsiveEnv` (`is-tg-webapp`, `os-ios`, `os-android`, `os-desktop`, `is-touch`, `is-pwa`, `vp-phone`, `vp-tablet`, `vp-desktop`), синхронизация `--app-vh` и Telegram `viewportStableHeight`/`safeAreaInset`.
  - **ПК и ноутбуки (`>= 1024px`, `css/m3-soft.css`, `index.html`, `js/app-index.js`, `js/app-dashboard.js`):**
    - В Дашборде боковое меню закрепляется слева как постоянная панель (248 px) с контентом до 1360 px (на экране входа панель скрывается классом `dash-locked`).
    - В Терминале бариста убран жёсткий инлайн `max-width:460px` в шапке, а нижняя панель на ПК становится аккуратным левым сайдбаром (220 px), каталог ТТК перестраивается в 3 колонки (`term-locked` центрирует экран входа).
  - **iOS и Android / узкие экраны (`css/m3-soft.css`):** защита `font-size: 16px` от автозума на iOS и внутри Telegram, `overscroll-behavior-y: contain` на Android, скрытие мобильной панели `.kb-done-bar` на ПК с мышью, safe-area отступы в альбомной ориентации и компактная шапка до 380 px.
  - **Строгий режим телефона для Telegram Mini App (`html.is-tg-webapp`):** правила вынесены в конец каскада CSS и принудительно держат компактный телефонный интерфейс (`<= 480 px`, 2-колоночные KPI, выдвижной drawer, нижняя панель `.bnav` в 4 колонки, bottom-sheet модалки) даже при открытии Mini App в Telegram Desktop / Web / на планшете.

## v100.1.0 (2026-12-08)
- **UX-переработка дашборда (по замечаниям Бориса)**:
  - **1. Фильтр дат в кнопке + дефолт «2 смены» (`dashboard.html`, `js/shared-ui.js`, `js/app-dashboard.js`):** кнопки периода убраны под триггер `🗓 2 смены` в шапке; по умолчанию показываются последние 2 закрытые смены (`lastClosedShiftsRange`).
  - **2. Боковое выдвижное меню разделов (`dashboard.html`, `css/m3-soft.css`, `js/app-dashboard.js`):** вместо широкой полосы табов добавлено боковое меню в стиле 1С/iiko по кнопке `☰` с закрытием по фону, выбору раздела и `Escape`.
  - **3. Обзор с акцентом на эмодзи (`js/app-dashboard.js`):** сводка привязана к выбранному периоду, удалена лишняя подсказка про клик на столбик, удалена подпись «Красные флаги отсутствуют — команда работает по стандарту.», сокращены подписи карточек и KPI.
  - **4. Единый раздел «📥 Импорт / экспорт» (`dashboard.html`, `js/app-dashboard.js`):** все загрузки CSV перенесены сюда с переключателем типа (`Продажи` / `Транзакции` / `Оба файла`) и автопроверкой несоответствия типа; кнопки CSV удалены из «Продаж» и «Финансов»; экспорт отчёта за период и быстрый переход к бэкапу перенесены в карточку «📤 Экспорт».
  - **5. Продажи с COGS по ТТК (`js/shared-ui.js`, `js/app-dashboard.js`):** верхние плитки заменены на `Выручка`, `Себестоимость`, `Фудкост %`, `Валовая маржа` (общий расчёт `salesCogs`).
  - **6. Единый раздел «📅 Смены и планы» (`dashboard.html`, `js/app-dashboard.js`):** график смен, недельный план и назначение блоков чек-листов вынесены из «Финансов» в отдельный раздел.
  - **7. Склад «🧭 Что проверить» (`js/app-dashboard.js`):** добавлена карточка приоритетных рекомендаций (дефицит, сроки годности, запас <3 дней по расходу, позиции без движения 14 дн., давняя/отсутствующая инвентаризация).
  - **8. Безопасное удаление задач чек-листа (`css/m3-soft.css`, `js/app-dashboard.js`):** кнопка `✕` удалена из строки задачи во избежание случайных нажатий; удаление выполняется свайпом влево (>80 px) или долгим нажатием (600 мс) с подтверждением `appConfirm`.

## v100.0.0 (2026-12-08)
- **Архитектура и безопасность входа (варианты 1A–6A)**:
  - **1A — Lock-free авторизация (`gas/Code.gs`):** `handleAuthLogin_` вынесен из глобального `ScriptLock` (исключён `SERVER_BUSY` при утреннем входе), добавлена роль `manager` с полной серверной фильтрацией финансов (`days`, `shifts`, `productsByDate`, `plan`, `cost` в `ttk`), удалён универсальный бэкдор `1234`, удалён `body.tgUsername` без криптоподписи, `TG_LOGIN_MAX_AGE_SEC = 86400`, исправлена перегрузка HMAC `Byte[]` + UTF-8 в GAS, изолированы счётчики перебора (`rl_staff_*`, `rl_manager`, `rl_admin`) и добавлен `RESET_RATE_LIMITS()`.
  - **2A — Chunked CacheService (`gas/Code.gs`):** введены `cachePutJsonChunked_`/`cacheGetJsonChunked_`, ускорено чтение admin bootstrap и инцидентов без `ScriptLock` при read-only.
  - **3A — Все RPC Drive и Telegram строго вне `ScriptLock`:** загрузка медиа (`prepareChecklistMediaOutsideLock_`), уведомления (`pendingAlerts`), `cronCheckDeadlinesAndDigest`, пакетная раздача прав `grantPhotoFolderReaderAccess_`, приватные бэкапы `createSpreadsheetBackup_`, батч-запись `shSales` и дедупликация инцидентов чек-листа.
  - **4A — Целостность данных (`gas/Code.gs`, `js/pos-csv-parser.js`):** исправлена формула себестоимости ТТК (`cost`) и `saveFoodCostMeta_`, лист `Движения_склада` + `INVENTORY_SEEDED` + SKU-алиасы в `syncInventoryToSheetV97_`, архивация `Продажи`, RFC-4180 CSV с разделителями тысяч и строками возврата.
  - **5A/6A — Клиент, PWA и общий модуль UI (`js/shared-ui.js`, `js/cloud-sync.js`, `js/camera.js`, `js/app-index.js`, `js/app-dashboard.js`, `sw.js`):** создан единый `js/shared-ui.js` (удалён `js/dashboard-boot.js`), убраны застревающие очереди без `photoOpId`, добавлен persistent `cashDraft` без фейковых значений, живой поиск `#tq`/`#sales-q`/`#wh-search` без перерисовки инпута и сброса клавиатуры, асинхронная подпись SW v100.0.0 без перезагрузки во время ввода (`__COFFEE_BUSY_EDITING__`).

## v99.12.1 (2026-12-07)
- **Понятный вход в дашборд (`dashboard.html` / `js/app-dashboard.js`):** при открытии без сессии вместо пустого дашборда с нулями сразу открывается карточка входа с выбором роли (**Владелец** / **Управляющий**), поддержкой `Enter`, переключением видимости PIN (`👁`), явным текстом ошибки и ссылкой на терминал бариста.
- **Корректное отображение всех сотрудников (`gas/Code.gs` + `js/app-index.js`):** нормализована проверка поля «Активен» (учитывает `'да'`, `'ДА'`, `true`, пустые ячейки и имена с кавычками), на экране входа бариста добавлены 1-тап чипы всех сотрудников со счётчиком, кнопка «🔄 Обновить список», ввод PIN с физической клавиатуры (`0–9`, `Backspace`, `Enter`) и ссылка на дашборд.
- **Чистый лог и точная архивация (`gas/Code.gs`):** убрано ложное предупреждение `[swallow:RUN_ONE_CLICK_SETUP] onOpen is not defined`, исправлен двойной подсчёт `totalArchived` в `archiveOldLogs_`.

## v99.12.0 (2026-12-04)
- **Этап 1 и 7 — Исправление смены PIN владельца (`changeAdminPin` + модалка)**:
  - Удалён дубликат функции `changeAdminPin` и дублирующийся ключ экспорта в `js/cloud-sync.js`; исправлен вызов `gasPost('change_admin_pin', { oldPin, newPin })` с автоматическим обновлением `sessionToken`.
  - В `js/app-dashboard.js` удалены `window.prompt()` и несуществующий вызов `toast(...)`; добавлена полноценная модалка принудительной смены временного PIN (без обхода отменой) и поле «Текущий PIN» в настройках владельца.
- **Этап 2 — Защита от Formula Injection в `gas/Code.gs`**:
  - Все ветки обновления строк через `setValues` в `saveGoodDeed_`, `saveServiceAudit_`, `saveAnnouncement_`, `saveTtk_` и `submitCash_` обёрнуты в `safeRow_()` с сохранением чисел, отрицательных сумм и ISO-дат.
- **Этап 4 — Синхронизация OAuth-scope Google Drive**:
  - В `gas/appsscript.json` обновлён scope `https://www.googleapis.com/auth/drive` в соответствии с требованиями `DriveApp.getFileById` / `makeCopy` / `getFoldersByName`.
- **Этап 5 — Единый механизм локальных дат (без сдвига UTC в 00:00–02:59)**:
  - Введён `formatLocalISO()` и устранены все вызовы `.toISOString().slice(0, 10)` в `js/app-dashboard.js`, `js/app-index.js`, `js/pos-csv-parser.js` и `js/cloud-sync.js`.
- **Этап 6 — Актуализация `DATA_REV`**:
  - Добавлен `bumpDataRev_()` в ветки обновления `saveGoodDeed_`, `saveServiceAudit_` и `saveAnnouncement_`.
- **Этап 8 — Безопасное сохранение настроек (`save_all_settings`)**:
  - Добавлены предварительная валидация всех элементов (`validateSettingItem_`) и `saveAllSettings_()` с откатом при сбое.
- **Этап 9 — Защита медиа-превью (`js/app-index.js`)**:
  - Добавлены `safeMediaUrl()` (whitelist схем `data:image/`, `data:video/`, `blob:`, `https://`) и экранирование `esc()` для `mediaObj.preview`.
- **Этап 10 — Гигиена версий и статический анализ качества**:
  - `config.js` и `config.example.js` включены в `scripts/stamp-version.mjs`; добавлены `.eslintrc.json` и zero-dependency линтер `scripts/lint-quality.mjs` (`no-redeclare`, `no-dupe-keys`, `no-prompt`) в `npm run test:full` и CI.

## v99.11.0 (2026-12-04)
- **Сводка за 30 секунд на телефоне и «Красные флаги» (по протоколу от 03.12.2026)**:
  - Вверху вкладки **Обзор** (`js/app-dashboard.js`) добавлен мобильный блок **«⚡ Сводка за 7 дней»** с автоматическими «красными флагами» (опоздания, фото на переделку, открытые поломки, позиции склада ниже минимума, расхождения POS/Касса для владельца) и переходом по 1 клику в нужный раздел.
  - Добавлена компактная карточка **«Команда за 7 дней»** с подсчётом сданных чек-листов, опозданий, проблем и автоматическим выделением **🏆 Лидера недели**.
- **Ускорение редактирования чек-листов (снятие узкого места «15 задач за 15 минут»)**:
  - В `gas/Code.gs` добавлен атомарный action **`save_tasks_batch`** (`saveTasksBatch_`), обновляющий/добавляющий/удаляющий до 200 задач блока за **1 вызов `setValues`** и **1 инкремент `DATA_REV`** (с защитой от формульных инъекций `safeRow_`).
  - В `js/cloud-sync.js` добавлен `saveTasksBatch()` с защитой от гонок (`_activeMutations`) и офлайн-очередью; в дашборде (`openTasksModal`) добавлен **«⚡ Пакетный редактор»** для сохранения всех правок блока в 1 клик.
  - В `saveTask_` исправлена запись `seedTasks` (заменён цикл `appendRow` на один пакетный `setValues`) и добавлена обёртка `safeRow_` при обновлении строк.
- **Исправления безопасности и тестов**:
  - Исправлен баг отзыва сессий в `getServerSession_` (`gas/Code.gs`): сессии с `epoch: 0` теперь корректно отзываются при увеличении `EPOCH_<name>`.
  - Исправлен падающий тест `P2-2` в `tests/audit-spec-p2-p3.test.mjs` (сигнатура `saveServerSession_(sessionObj)`).
  - Исправлен `scripts/stamp-version.mjs` для автоматического обновления `COFFEE_BUILD_DATE` в `version.js`.

## v99.10.0 (2026-11-30)
- **P0 — Безопасность аутентификации и первичной настройки**:
  - Заменена функция `УСТАНОВИТЬ_ПАРОЛЬ_1234_И_ЗАПУСТИТЬ` на `INITIAL_SETUP_WITH_RANDOM_PIN`: генерируется одноразовый 8-значный случайный PIN (через `Utilities.getUuid()` + SHA-256), выставляется флаг `ADMIN_PIN_CHANGE_REQUIRED='1'`, а дашборд при первом входе требует сменить PIN через новый action `change_admin_pin`. Упоминания дефолтного `1234` удалены из `gas/*.gs`, `DEPLOY_GAS.md` и `README.md`.
  - Удалён fallback по сырым `pin`/`pinHash` в `requireAuth_` и `resolveVerifiedStaffSession_` — доступ к API разрешён исключительно по серверному `sessionToken`.
  - Исправлен `recordFailedAttempt_`: теперь возвращается точное число оставшихся попыток (`Math.max(0, maxAtt - rl.state.count)`) вместо `undefined`.
- **P1 — Надёжность, квоты GAS, Telegram, атомарность и строгий CSP**:
  - `getDataRev_` читает `CacheService` первым (Properties только при промахе); `EPOCH_<name>` кэшируется на 300 с с мгновенной инвалидацией в `bumpSessionEpoch_`; клиентский polling адаптирован (`4000 / 5000 / 45000 мс`).
  - Блокировка владельца ограничена 10 попытками и максимумом 15 мин (`[60, 300, 900]`) с подсказкой сброса через `resetRateLimits_()`.
  - Для Telegram `initData` установлен лимит свежести `TG_LOGIN_MAX_AGE_SEC = 1800` (30 мин), ограничение до 5 одновременных сессий на `tgUserId` (вытеснение самой старой) и аудит входов.
  - Устранена тихая потеря данных: `saveTask_` возвращает `PAYLOAD_TOO_LARGE` при превышении 48 КБ, `setJsonProp_` выбрасывает `PROPERTY_TOO_LARGE` при >78 КБ вместо `cur.shift()`, добавлен `setJsonPropCapped_` и атомарные версионированные чанки (`key__v<rev>__i`) с обратной совместимостью со старыми чанками.
  - В `RUN_ONE_CLICK_SETUP` добавлена самопроверка прав Google Drive (create/getId/trash) с понятной подсказкой по scope `https://www.googleapis.com/auth/drive`.
  - Клиентский `STORE_KEY` очищает `s.pin` сразу после постановки `save_staff_pins` в очередь, а при выходе бариста вызывается `scrubSensitiveState`.
  - Внедрён строгий CSP без `'unsafe-inline'` в `script-src` и с `object-src 'none'`; все inline-скрипты и `onclick` вынесены в `js/app-index.js`, `js/app-dashboard.js`, `js/sw-register.js`, `js/dashboard-boot.js`, `js/owner-redirect.js`.
  - Добавлен CI-guard на чистоту артефакта `dist/` (проверка отсутствия `gas/`, `tests/`, `.github/`, `scripts/`, `.md`, `.env*`, `.gs`).
- **P2/P3 — Медиа, обработка ошибок, SW, версионирование, CI и доступность**:
  - Лимит медиафайлов `MAX_MEDIA_BYTES = 8 * 1024 * 1024` считается по декодированному размеру base64.
  - Все 140 пустых `catch (_) {}` в `gas/Code.gs` переведены на `swallow_(ctx, err)`, кэш-перехваты помечены `/* cache is best-effort */`.
  - Service Worker (`sw.js`) переведён на stale-while-revalidate для JS/CSS, network-first 1500 мс для HTML, строгий `Promise.all` для критичных ассетов и единый `VERSION` → `CACHE_NAME`.
  - Добавлены `scripts/stamp-version.mjs` (единый источник версии из `package.json`), `scripts/package-gas.mjs`, `.github/dependabot.yml`, покрытие тестов в CI, `HUMAN_CHECKLIST.md`, a11y (`aria-live="polite"`, `role="dialog"`, `aria-modal="true"`, клавиатурная навигация в `custom-select.js`).

## v97.20.0 → v99.9.0
- *Журнал изменений в этот период не велся отдельно в `CHANGELOG.md` (крупные вехи включали редизайн Unslop Editorial Design System, переработку офлайн-очереди и уведомлений Telegram, защиту от DoS на базе `CacheService` и фикс `stripDashboardFinancialsForManager_`).*

## v97.19.0 (2026-11-25)
- **Умные уведомления Telegram без спама и утренних побудок в 05:47**:
  - Добавлены «Тихие часы» (по умолчанию `07:30 – 23:30`, настраиваются до минуты прямо в дашборде в разделе **Управление → Telegram-бот**).
  - Уведомления «За 15 мин до старта» отключены по умолчанию, а одновременные уведомления по нескольким блокам группируются в **одно аккуратное сообщение** вместо 3–5 подряд.
  - В дашборде (**Управление**) появились понятные галочки включения/выключения каждого типа уведомлений (`За 15 мин до старта`, `При открытии`, `За 15 мин до дедлайна`, `При просрочке`).
- **Устранена ложная просрочка сданных чек-листов**: проверка выполнения в `cronCheckDeadlinesAndDigest` и `checkAndNotifyChecklistWindows_` теперь сверяет и лист `Чек-листы`, и завершённые черновики (`completed: true`) без учёта регистра/пробелов, а также исправлен поиск ручных продлений дедлайнов в `DEADLINE_EXTENSIONS_JSON` (`YYYY-MM-DD:Блок`).

## v97.18.2 (2026-11-25)
- **Защита от обхода rate-limit (критично)**: счётчик неудачных попыток входа в `handleAuthLogin_()` привязан строго к аккаунту (`admin` / `staff_<имя>`), а не к клиентскому `clientId`.
- **Средний приоритет**: `ensureSheets_()` в `doPost` перенесён строго после авторизации; публичный `get_checklists` отдаёт только имена активных сотрудников; удалён устаревший GET-путь с приёмом токена в URL.
- **Низкий приоритет и CI**: генерация временного PIN переведена на `Utilities.getUuid()` + `sha256Hex_()`.

## v97.18.1 (2026-11-25)
- **Авто-декодирование POS CSV (UTF-8 / Windows-1251)**: добавлены `decodeCsvBuffer()` и `readCsvFile()` в `js/pos-csv-parser.js`.
- **Content-Security-Policy (CSP)**: добавлен `<meta http-equiv="Content-Security-Policy">` в `dashboard.html` и `index.html`.
- **Уборка заглушек и авто-подчистка `API_OPERATIONS`**: реальное создание приватной копии таблицы на Google Drive (`createServerBackup_`).

## v97.18.0 (2026-11-25)
- **Zero Default PIN**: убрано скрытое автосоздание дефолтного PIN на непроинициализированных установках.
- **Green CI/CD**: единый workflow `.github/workflows/ci-deploy.yml` (Node 20 + Node 22) с деплоем на GitHub Pages из чистой папки `dist/`.
