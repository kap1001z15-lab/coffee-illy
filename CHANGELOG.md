## v99.14.0 (2026-12-07)
- **Возвраты POS (Вариант А) и единая классификация `'review'`:** поддержка отрицательных чеков и возвратов в `pos-csv-parser.js` и `gas/Code.gs`, возврат упакованного штучного товара на склад (`refund_restock`), запрет автовозврата ингредиентов готовых напитков с опцией per-TTK (`#k-ret-ing` / `ttkReturnIngredients`), защита от дублей (`COFFEE_REFUND_KEYS_JSON`).
- **Бэкап с сохранением формул:** `exportFullBackupBundle_` / `restoreFullBackupBundleFromJson_` сохраняют и восстанавливают пользовательские формулы (`sheetFormulas`) под контролем SHA-256.
- **Безопасность Drive и чистый лог запуска:** `revokePublicPhotoLinks_` охватывает все 4 папки медиаархива; убрано ложное предупреждение `[swallow:RUN_ONE_CLICK_SETUP] onOpen is not defined`.
- **Готовая production-конфигурация:** снята staging-блокировка в `config.js` и `env.js`, подключён рабочий `API_URL` и стандартный `STORE_KEY` (`coffee_illy_v90_live_state`).

## v99.13.0 (2026-12-04)
- **Архивация Google Sheets (`archiveOldLogs_`):** исправлен двойной подсчёт `totalArchived`, добавлена архивация листов `Продажи`, `Транзакции` и `Аудит`, все переносимые строки защищены `safeRow_()`.
- **Тихий мониторинг ошибок и здоровье системы:** кольцевой буфер `swallow_` (24ч, <=4 КБ в `CacheService`), `getSystemHealth_(ss)` (счётчик ошибок и строк по ключевым листам), ежедневный Telegram-дайджест ошибок `sendDailyErrorDigest_(ss)` (отправляется только при наличии сбоев) и панель здоровья системы в дашборде.
- **Сжатие загружаемых фото:** добавлен `CoffeeCameraV94.compressDataUrl()` (1280px, JPEG 0.78) в дополнение к сжатию живой камеры.
- **Прогноз остатков склада:** расчёт среднего дневного расхода за 14 дней и бейдж запаса `~N дн.` в таблице склада.
- **Режим «одной руки» для бариста:** 5 быстрых 1-тап чипов проблем в модалке фиксации инцидента (`index.html` / `js/app-index.js`).
- **Полная верификация кнопок и многоустройственной синхронизации:** добавлен набор `tests/v9913-full-verification.test.mjs` (аудит всех кнопок, вкладок, DOM ID, `gasPost`↔`doPost` паритета и 3-устройственный E2E-тест синхронизации).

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
