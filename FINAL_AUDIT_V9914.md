# Итоговый технический аудит и отчёт о готовности Coffee Illy (v99.13.x-hardened → test release candidate)

Дата отчёта: **2026-12-05**  
Среда проверки: локальный аудит кода, Node.js v22.22.0 sandbox (in-memory Google Sheets / ScriptProperties / DriveApp / UrlFetchApp / CacheService mocks, Node DOM/VM boot, статические анализаторы и сборщики пакетов).  
Базовая точка сравнения (baseline): оригинальные архивы `v99.13.0` (`coffee-illy-v99.13.0-github.zip` + `coffee-illy-v99.13.0-gas.zip`).

> [!IMPORTANT]
> **Статус готовности к развёртыванию:** **Готов к контролируемому test-деплою.**  
> Прямой publish на production **не выполнялся** (в полном соответствии с требованиями безопасности). Перед выкаткой в production необходимо выполнить обязательный **live smoke-тест** на тестовой копии Google Таблицы, тестовом GAS Web App и тестовом Telegram-чате (перечень шагов приведён в Разделе 12).

---

## 1. Общая оценка готовности проекта к production

| Область | Оценка | Комментарий |
|---|---|---|
| Резервное копирование и восстановление | **Высокая** | Добавлены `integritySha256`, `EXPORT_FULL_BACKUP_BUNDLE` и явный `RESTORE_FULL_BACKUP_BUNDLE_FROM_JSON(..., 'CONFIRM_FULL_RESTORE')`; проверен round-trip и отклонение повреждённого JSON в sandbox. |
| Авторизация и RBAC (Owner / Manager / Barista) | **Высокая** | Строгий серверный RBAC через `getServerSession_` и `bumpSessionEpoch_`; разделены счётчики rate-limit владельца и управляющего; устранены утечки `days[]`, `productsByDate`, секретных настроек, а также обход `delta_sync` и `announcements`. |
| Офлайн-сессия терминала | **Средне-высокая (с честным ограничением PWA)** | Неподписанный `initDataUnsafe` заблокирован. Офлайн-вход разрешён только при валидных `sessionToken`, `sessionSeal`, `offlineAssertion`, окне ≤ 6 ч и WebCrypto HMAC (при поддержке браузера). Удаление `sessionSeal` больше не даёт обхода. |
| Касса и POS CSV | **Высокая** | Идемпотентность `submit_cash`/`admin_cash`/`batch_submit_cash`; атомарное сторно при `replace` и удалении; парсер CSV проверяет пустые файлы, BOM, кавычки. *Примечание:* отрицательные возвраты пропускаются, а не вычитаются автоматически. |
| Склад, ТТК и автосписание | **Высокая** | Все существующие ID склада (`inv_cup_*`, `inv_milk_*`, `inv_tea_*`, `inv_syrup_*`, `inv_water`) сохранены 100%; приоритетное точное/длинно-специфичное сопоставление ТТК; точный учёт `actualDeducted` при нехватке остатка (предотвращает «раздувание» склада при сторно). |
| Медиа и Google Drive | **Высокая** | Новые загрузки по умолчанию `PRIVATE`; прокси `get_media` проверяет роль и регистрацию `fileId`; `openMediaViewer` загружает через `get_media` без преждевременных запросов к `drive.google.com/thumbnail`; кэш ограничен 40 Blob URL с очисткой при logout; `revokePublicPhotoLinks_` сканирует папки, листы и `zPhotoUrl`. |
| Frontend, UX и A11y | **Высокая** | Оба экрана (`index.html`, `dashboard.html`) инициализируются без ошибок; `todayISO` и `window.prompt`/`confirm`/`alert` удалены; XSS-экранирование заголовков модалок; sticky-док, клавиатурная навигация `custom-select` и `time-picker`. |
| Telegram и автопилот | **Условно проверено (sandbox)** | `escapeTgHtml_` экранирует HTML (включая `"` → `&quot;`); дедупликация; `HTTP 429` обрабатывается без падения GAS; multipart Blob для приватных фото. Живая сеть Telegram API требует live-теста. |
| DevOps / CI / Сборка | **Высокая** | `dist/` исключает `gas/`, `tests/`, `.github/`, `scripts/`, `.md`; `scripts/package-gas.mjs` собирает чистый пакет GAS; утечек `AKfycb` и дефолтных PIN вне разрешённых файлов нет (`0`). |

---

## 2. Полная таблица всех проблем (`BUG-001`..`BUG-028` и `SEC-01`..`SEC-08`)

> **Принцип честной классификации:**
> - **Исправлено и подтверждено** — исправление проверено чтением кода и подтверждено прохождением автотестов/sandbox-проверок.
> - **Исправлено частично** — основная проблема устранена, но сохраняется архитектурное ограничение или часть поведения намеренно отложена по решению владельца.
> - **Невозможно проверить без production-среды** — логика реализована, но полноценное подтверждение невозможно без живых Google Sheets/Drive/GAS triggers/Telegram API.

### 2.1. Баги (`BUG-001` — `BUG-028`)

| ID | Приоритет | Краткая суть | Статус | Что сделано и чем подтверждено / честные оговорки |
|---|---|---|---|---|
| **BUG-001** | Критический | `changeAdminPin` не передавал `sessionToken`; 14 экшенов вне словаря ролей | **Исправлено и подтверждено** | В `js/cloud-sync.js` переведена передача `_role: 'admin'`, пересборка `ADMIN_ONLY_ACTIONS`, обновление `adminToken` при смене PIN; проверено в `p0-security-integrity.test.mjs` и `audit-remediation-v9914.test.mjs`. |
| **BUG-002** | Критический | `ReferenceError: todayISO is not defined` в `app-dashboard.js` | **Исправлено и подтверждено** | Заменено на `getTodayISO()` с `Europe/Chisinau`; поиск по `js/app-dashboard.js` подтвердил `0` голых вызовов `todayISO()`. |
| **BUG-003** | Критический | `sendTelegramAlert(txt, 'admin')` шлёт строку вместо объекта | **Исправлено и подтверждено** | Объект опций передаётся корректно; проверено в `audit-remediation-v9914.test.mjs` (#15). |
| **BUG-004** | Критический | `save_task` затенён в `STAFF_OR_ADMIN_ACTIONS_`, блокировал `manager` | **Исправлено и подтверждено** | В `gas/Code.gs:doPost` регулярный `save_task` переведён в `requireAdminOrManagerSession_`; системные `__SYS_CONFIG_V19__`/`__SYS_SYNC__` отделены; подтверждено в тесте RBAC (#12, #17). |
| **BUG-005** | Критический | Утечка финансов роли `manager` (`days`, `productsByDate`, `settings`, `lastBackup`) | **Исправлено и подтверждено** | В `getAdminData_` / `getDashboard_` очищаются выручка, себестоимость, `productsByDate`, `lastBackup`, `TG_TOKEN`, `ADMIN_PIN`, `TG_CHAT`; подтверждено в #13 и #17. |
| **BUG-006** | Критический | Склад и ТТК: ID позиций, движения, дедупликация, несуществующая `syncInventorySheet_` | **Исправлено и подтверждено** | Реальные ID сохранены (`auditInventoryIdsReadonly_`), добавлен `Движения_склада`, ТТК + алиасы с длинно-специфичным матчингом, сторно при `delete_cash` и `replace`, точный `actualDeducted`; подтверждено в #11, #18. |
| **BUG-007** | Высокий | Split-brain и потеря черновиков >45 КБ (`USER_DRAFTS_JSON` и др.) | **Исправлено и подтверждено** | Хранение и слияние в `ScriptProperties` (`COFFEE_USER_DRAFTS_JSON`, `COFFEE_PERSONAL_TASKS_DONE_JSON`), явная ошибка `PAYLOAD_TOO_LARGE` при >48К символов вместо тихой обрезки. |
| **BUG-008** | Высокий | `STORE_KEY is not defined`; выход с терминала не чистит `localStorage` | **Исправлено и подтверждено** | `clearStaffSessionAuth()`, `authLogout()` и сброс состояния (`stepPhotos`, `parsedCashBatch`, `zReportPhotoUrl`, `releaseMediaCaches`) в `cloud-sync.js` и `app-index.js`. |
| **BUG-009** | Высокий | `sendStepProgress` слал плоские поля вместо `activeState` | **Исправлено и подтверждено** | `cloud-sync.js:sendStepProgress` формирует `activeState: { userName, block, done, total, updatedAt }`. |
| **BUG-010** | Высокий | Офлайн-вход по неподписанным данным / обход `outbox` | **Исправлено частично** | Неподписанный `initDataUnsafe` и беспарольные токены заблокированы; добавлены `sessionSeal`, обязательный `offlineAssertion`, 6-ч окно, WebCrypto HMAC (где поддерживается). *Честная оговорка:* клиентский `sessionSeal` на `localStorage` повышает порог защиты от случайной/ручной правки в браузере, но не эквивалентен криптографической подписи с секретным ключом на сервере — реальная безопасность обеспечивается серверными токенами GAS. |
| **BUG-011** | Высокий | Обход отзыва сессий при увольнении/TG-привязке; `canonicalStaffName_` | **Исправлено и подтверждено** | `saveStaff_`/`deleteStaff_` повышают `SESSION_EPOCH` через `bumpSessionEpoch_`; `issue_staff_reset_code` и привязки используют каноническое имя; подтверждено в #12. |
| **BUG-012** | Высокий | Legacy-путь смены `ADMIN_PIN` через `save_setting` | **Исправлено и подтверждено** | `saveSettingSecure_` и `saveAllSettings_` отклоняют `ADMIN_PIN` с `SECURITY_VIOLATION`, единственный путь — `change_admin_pin`; подтверждено в #12. |
| **BUG-013** | Высокий | `archiveOldLogs_` и `getSystemHealth_` искали `'Аудит'` вместо `'Журнал'` | **Исправлено и подтверждено** | Имена листов и `Движения_склада` выровнены; архивация и `getSystemHealth_` проверены в `v99.13.0` тестах (#137, #138). *Примечание:* на живой таблице с историческими листами требуется smoke-проверка. |
| **BUG-014** | Высокий | Потеря полей `expiryItems.disposed`, ТТК, `cash`/`incidents` при sync | **Исправлено и подтверждено** | `mergeServerIntoState` синхронизирует все поля, включая `ttkPosAliases`, `zPhotoUrl`, `expiryItems.disposed`; подтверждено тестами (`#15`, `e2e-multidevice-sync`). |
| **BUG-015** | Высокий | Ручная правка CSV не сбрасывает `parsedCashBatch` | **Исправлено и подтверждено** | Кнопка `#csv-modal-fill` в `app-index.js` обнуляет `parsedCashBatch = null` и сохраняет ручные поля. |
| **BUG-016** | Высокий | Нет `clientMediaRef` для инцидентов и Z-отчётов; нет блокировки кнопки `#ns` | **Исправлено и подтверждено** | Реализован `clientMediaRef` / `uploadedPhotoUrls` в `cloud-sync.js`, `app-index.js` (`submitChecklist`, инцидент, `#c-zphoto-btn`, `#cs`). |
| **BUG-017** | Высокий | Стирание `Продажи` при `admin_cash` без `products`; `appendRow` в цикле; 11 vs 12 колонок ТТК | **Исправлено и подтверждено** | При пустом `products` строки `Продажи` не удаляются; массовые записи объединены через batch `setValues`; ТТК выровнены по 12 колонкам (подтверждено #12, #18). |
| **BUG-018** | Высокий | `INC-LATE-*` не закрывается при объектах `Date` в листе `Поломки` | **Исправлено и подтверждено** | `submitChecklist_` нормализует ячейку даты через `fmtIso_(iRows[ri][1])` перед сравнением с `dt`. |
| **BUG-019** | Средний | Непокрытые `safeRow_()` пути записи в Google Sheets | **Исправлено и подтверждено** | `safeRow_()` / `safeCell_()` покрывают все пути записи, включая update и архивацию; проверено #2, #8, #12, #137. |
| **BUG-020** | Средний | Общий счётчик rate-limit `admin`/`manager`; гонки `TG_SESS_LIST`; `auth_logout` | **Исправлено и подтверждено** | Блокировка `dash_manager` не блокирует владельца (`admin`); отзыв токена в `auth_logout`; lock в `doPost`; проверено #12. |
| **BUG-021** | Средний | Фиктивный фильтр мультиточек; `staff` менял `LOCATION`; неверный ключ `cfgMap` | **Исправлено частично** | По решению владельца переключатель торговых точек скрыт (`!state.multiShopEnabled`), пока не готова полная серверная изоляция таблиц по `ShopID`; `switch_shop_location` ограничен ролью `admin`. Архитектура `shopId` в дашборде оставлена в режиме подготовки. |
| **BUG-022** | Средний | `CoffeeHaptic.impact`, XSS в `camera.js`, `multi` видео, утечка чтений | **Исправлено и подтверждено** | Заменено на `CoffeeHaptic.tap`, `opts.title` через `textContent`; проверено тестом #15. |
| **BUG-023** | Средний | Сломанный keyboard nav в `custom-select.js`, утечка `onKey` в `time-picker.js` | **Исправлено и подтверждено** | Исправлены `.m3-sel-overlay.open .m3-sel-list`, ARIA `listbox`, и проверка `Cancel` по `Enter`; подтверждено #15, #131. |
| **BUG-024** | Средний | Конфликт тем CSS, дубль кнопок, предкэш SW, `SYNC_HIDDEN_MS` | **Исправлено и подтверждено** | `SYNC_HIDDEN_MS` и `visibilitychange` активны в `cloud-sync.js`; `sw.js` разделяет `CRITICAL_ASSETS` / `OPTIONAL_ASSETS`; проверено #74 (`P2-5`). |
| **BUG-025** | Средний | Падение 17 тестов на Windows (`pathname`, ESM import) | **Исправлено и подтверждено** | Заменено на `fileURLToPath(import.meta.url)` в тестах; все 140 тестов проходят на Windows без пропусков. |
| **BUG-026** | Средний | Продовый URL зашит в репо, CI не генерирует `env.js` | **Исправлено частично** | CI генерирует `dist/env.js` из `secrets.GAS_WEBAPP_URL`; `env.js` в корне пустой. *Честная оговорка:* в `config.js` остаётся fallback `API_URL`, если секрет GitHub не настроен — после настройки `secrets.GAS_WEBAPP_URL` `dist/env.js` переопределяет его, а прямой fallback из `config.js` можно будет убрать при желании владельца. |
| **BUG-027** | Низкий | N+1 чтение `COFFEE_TG_USER_BINDINGS_JSON` и конфликт ключей | **Исправлено и подтверждено** | Оптимизировано в `gas/Code.gs`; `bind_telegram_user` и рассылки используют консистентное сопоставление. |
| **BUG-028** | Низкий | Регулярки версии `99.`, несинхронный lint `Code.gs`, хардкод `POS_USER_MAP` | **Исправлено частично** | Исправлены регулярки версий (`stamp-version.mjs`, `P2-6`), добавлена синтаксическая и качественная проверка для `Code.gs`. Клиентский `POS_USER_MAP` в `pos-csv-parser.js` сохранён как совместимый fallback помимо сопоставления по `state.staff`. Монолитность `app-dashboard.js` (~293 КБ) и `Code.gs` (~425 КБ) не разбивалась во избежание регрессий (долг на будущее). |

### 2.2. Уязвимости безопасности (`SEC-01` — `SEC-08`)

| ID | Тема (OWASP) | Статус | Что подтверждено и какие остаточные меры обязательны при деплое |
|---|---|---|---|
| **SEC-01** | Broken Access Control (`manager` vs `owner`, IDOR в `delta_sync`) | **Исправлено и подтверждено** | Роль проверяется на сервере (`getServerSession_`), финансы/настройки секретов/backup/отчёты недоступны `manager` и `staff`; бариста в `delta_sync` не может создавать или удалять/менять текст объявлений и чужих черновиков. |
| **SEC-02** | Слабая аутентификация / legacy `ADMIN_PIN` / `initDataUnsafe` | **Исправлено частично** | На сервере `ADMIN_PIN` через `save_setting` запрещён; без серверной подписи `tg.initData` новый авто-вход невозможен. На клиенте офлайн-режим требует `sessionSeal` + `offlineAssertion` + `≤6h` (см. ограничение PWA в `BUG-010`). |
| **SEC-03** | Неполный отзыв сессий при увольнении / TG-привязке | **Исправлено и подтверждено** | `bumpSessionEpoch_` немедленно инвалидирует выданные `sessionToken` при деактивации, удалении или смене PIN; TG-привязка очищает старую при смене пользователя. |
| **SEC-04** | Утечка PIN / чувствительных данных на общем терминале | **Исправлено и подтверждено** | Буфер PIN, локальные сессионные поля, `stepPhotos`, кэш медиа Blob и `parsedCashBatch` сбрасываются при выходе. |
| **SEC-05** | Formula Injection (`=`, `+`, `-`, `@`, пробел/таб/перенос/BOM) | **Исправлено и подтверждено** | `safeCell_` и `safeRow_` применяются на всех путях записи и архивации, включая пробелы/переносы/BOM до управляющих символов (`#2`, `#8`). |
| **SEC-06** | DOM XSS в модалках камеры и выбора времени | **Исправлено и подтверждено** | Заголовки ставятся через `.textContent`, превью-ссылки проходят белый список протоколов (`#5`, `#15`). |
| **SEC-07** | `ANYONE_ANONYMOUS` в GAS, OAuth `drive`, публичные фото Drive, CSP | **Исправлено частично** | Внедрены `PRIVATE` права по умолчанию при загрузке, авторизованный прокси `get_media`, медиа через Telegram Blob и расширенный `revokePublicPhotoLinks_` (папки, `Медиафайлы`, `Чек-листы`, `Поломки`, `zPhotoUrl`). <br>⚠️ **Обязательно для prod:** в HTML сохранён `'unsafe-inline'` для inline-стилей (`dashboard.html`/`index.html`), GAS Web App требует `ANYONE_ANONYMOUS` из-за CORS браузера к `script.google.com`, scope `drive` нужен до полной миграции старых файлов; на живом Drive **нужно один раз запустить `revoke_public_photo_links`** с учёткой владельца, если старые фото ещё публичны. |
| **SEC-08** | Shared rate-limit DoS против владельца со стороны `manager` | **Исправлено и подтверждено** | Изоляция ключа блокировки `dash_manager` vs `owner`; подтверждено автотестом `#12`. |

---

## 3. Новые баги и пробелы, выявленные и исправленные в Этапе 4

Во время глубокой аудиторской проверки **после** baseline `v99.13.0` на Этапе 4 найдены и устранены ещё **7 реальных дефектов**:

1. **Неполное восстановление из бэкапа (`gas/Code.gs`)**: `RESTORE_PROPS_FROM_BACKUP_JSON` восстанавливал только `ScriptProperties`, но не содержимое листов Google Таблицы. Добавлены `integritySha256` в `exportFullBackupBundle_` и функция `restoreFullBackupBundleFromJson_` / `RESTORE_FULL_BACKUP_BUNDLE_FROM_JSON` с защитой от случайного запуска (`confirmToken === 'CONFIRM_FULL_RESTORE'`), проверкой SHA-256 и сбросом кэша листов.
2. **Обход проверки `sessionSeal` при его удалении (`js/cloud-sync.js`)**: при удалении поля `sessionSeal` из `localStorage` проверка подписи пропускалась. Теперь `!sess.sessionSeal || !sess.offlineAssertion` жёстко блокирует офлайн-вход (`SESSION_SEAL_MISSING`); добавлен дополнительный неэкспортируемый WebCrypto `HMAC-SHA256` в IndexedDB (`coffee_illy_crypto_v1`).
3. **Уязвимость целостности объявлений в `delta_sync` (`gas/Code.gs`)**: роль `staff` могла перезаписать заголовок/текст или поставить `deleted: true` на чужое объявление через `delta_sync`. В `handleDeltaSync_` запрещено создание новых `announcements` не-админом, а обновления сведены к `readBy`/`acks` текущего сотрудника с сохранением `lockedPrev.deleted`.
4. **Блокировка `delta_sync` для `admin` и `manager` в маршрутизаторе `doPost` (`gas/Code.gs`)**: `delta_sync` попадал в `requireVerifiedStaffSession_`, что отклоняло токены владельца и управляющего. Исправлено на общую проверку `admin` / `manager` / `staff` (с ролевым фильтром внутри `handleDeltaSync_`).
5. **Двойное списание склада при `mode: 'replace'` и завышенный возврат при нулевом остатке (`gas/Code.gs`)**: повторная загрузка/редактирование кассы в режиме `replace` удаляла строки `Продажи` без сторнирования прошлых списаний склада; при этом при нулевом остатке списание ограничивалось нулём, а сторно возвращало полную расчётную сумму («раздувая» остатки из воздуха). Вынесен `stornoInventoryForDateV97_` (`m.reversed = true`), в `Движения_склада` и `pos_sale` записывается `actualDeducted` + `shortages`.
6. **Неоднозначное сопоставление ТТК по подстрокам (`gas/Code.gs`)**: при поиске ТТК брался первый совпавший алиас в порядке перебора (например, короткий `'Латте'` мог перехватить `'Латте Большой'`). Теперь кандидаты ранжируются по точному совпадению и убыванию длины алиаса/названия.
7. **Утечка запросов к `drive.google.com/thumbnail` и утечка Blob URL в медиа-просмотрщике (`js/app-dashboard.js`, `js/cloud-sync.js`) + 5 пустых `catch (_) {}` в `gas/Code.gs`**: `openMediaViewer` больше не дёргает публичный `drive.google.com/thumbnail` при наличии прокси `get_media`; добавлена LRU-очистка `MAX_MEDIA_BLOB_CACHE = 40` с `URL.revokeObjectURL` и очисткой при logout; `revokePublicPhotoLinks_` сканирует папки, 3 листа и `zPhotoUrl` и использует `swallow_()` вместо пустых `catch`.

---

## 4. Результаты проверок и автотестов

Все проверки ниже запущены **после финальных правок** на актуальном дереве файлов (`scratch/github` == `scratch/gas`):

| Проверка | Команда | Результат |
|---|---|---|
| Синтаксис JS / GAS / HTML | `node tests/check-syntax.mjs` | **16/16 JS/GAS + 3/3 HTML OK** (`0` ошибок) |
| Качественный линтинг | `node scripts/lint-quality.mjs` | **14/14 файлов OK** (`no-redeclare`, `no-dupe-keys`, `no-native-dialog`, `no-utc-date-slice`) |
| Полный набор unit / integration / security / E2E тестов | `node --test tests/*.test.mjs` | **140/140 PASS** (`0` failed, `0` skipped, длительность ~566 мс) |
| Инвентаризация и пустые catch | `P2-4` в `audit-spec-p2-p3.test.mjs` | **0** пустых `catch (_) {}` в `gas/Code.gs` |
| Headless DOM Boot (`index.html`, `dashboard.html`) | Node VM + extracted HTML IDs (`_stage_8_11_verify.mjs`) | **`asyncErrors = 0`** на обеих страницах (offline sandbox DOM mock) |
| Секреты и хардкодные PIN | Scan `AKfycb` и `DEFAULT_ADMIN_PIN` | **0** утечек |
| Чистая сборка `dist/` и `package-gas` | Симуляция `.github/workflows/ci-deploy.yml` и `scripts/package-gas.mjs` | **`DIST_LEAKS_COUNT = 0`**; пакет GAS = `Code.gs`, `appsscript.json`, `DEPLOY_GAS.md`; синхронность `github/gas == scratch/gas` подтверждена (`GAS_SYNC_EQUAL: True`) |

---

## 5. Анализ кассы, импорта POS CSV и учёта

- **Идемпотентность:** повторная отправка `submit_cash` / `batch_submit_cash` / `admin_cash` с тем же `operationId` возвращает сохранённый результат (`getIdempotentResult_`), не дублируя выручку, чеки и списание склада.
- **CSV edge cases (`CoffeePosCsvV93`):**
  - Пустые и нераспознанные файлы отклоняются (`{ ok: false }`).
  - Корректно обрабатываются UTF-8 BOM, разделители `;` / `,` / `\t`, кавычки внутри названий (`"Латте, карамель 350"`), строка `Итого`.
  - **Важное наблюдение:** отрицательные суммы и возвраты (`qty <= 0 && sum <= 0` или `amount <= 0`) намеренно пропускаются парсером (`continue`), а не вычитаются из дневной выручки — если POS экспортирует отдельный возвратный чек в общем файле, сверка наличных/безнала должна учитываться по финальному Z-отчёту смены.
  - Позиции с неизвестным названием на клиенте попадают в `non_coffee`, на сервере (`classifyCoffeeServer_`) маркируются как `'review'` для проверки управляющим/владельцем.
- **Офлайн Z-отчёты:** `clientMediaRef` корректно связывает офлайн-фото из очереди с `submit_cash` (`zPhotoUrl`) при восстановлении сети.

---

## 6. Анализ склада, ТТК и сохранности реальных ID (`BUG-006`)

- **Сохранность данных:** все существующие ID склада (`inv_cup_180`, `inv_cup_250`, `inv_cup_350`, `inv_cup_cold`, `inv_milk_oat`, `inv_milk_lactose`, `inv_tea_black`, `inv_syrup_vanilla`, `inv_water` и т.д.) полностью сохранены (`AUDIT_INVENTORY_IDS_READONLY` пройдено).
- **Алгоритм списания:** приоритет 1 — точное совпадение настроенной ТТК/алиаса (`COFFEE_FOODCOST_META_JSON.ttkPosAliases`); приоритет 2 — совпадение по длине подстроки (от длинных к коротким); приоритет 3 — встроенные алиасы `INV_DEDUCT_ALIASES_V97_`.
- **Обработка нехватки и сторно:** `dec()` фиксирует реально списанный `actualDeducted` (`delta = prev - next`) и список нехваток `shortages`; `stornoInventoryForDateV97_` возвращает строго фактически списанное количество, ставит `m.reversed = true` и пишет запись `'storno'` в лист `Движения_склада`. Повторный `delete_cash` или `replace` не приводит к повторному сторно и не создаёт несуществующий товар на складе.

---

## 7. Анализ авторизации, сессий, RBAC и офлайн-режима

- Серверные сессии хранятся в `PropertiesService` (`SESS_*`), защищены `SESSION_EPOCH` и отзываются мгновенно при увольнении/деактивации сотрудника, смене PIN или `auth_logout`.
- **Матрица доступов (подтверждена тестом #17):**
  - **Barista (`staff`):** только собственные смены, чек-листы, инциденты, касса, собственные черновики, отметка прочтения объявлений; запрещены `save_task`, создание/удаление объявлений, смена точки, дашборд и финансы.
  - **Manager (`manager`):** управление задачами чек-листа, ТТК, складом, поломками, дедлайнами; запрещены `report`, `admin_cash`, `delete_cash`, `add_expense`, `save_shops`, `save_all_settings`, `export_backup_bundle`, `revoke_public_photo_links`, `issue_staff_reset_code`, а из `admin`/`dashboard` вырезаны финансовые показатели и секреты.
  - **Owner (`admin`):** полный доступ с изолированным от `manager` счётчиком brute-force.

---

## 8. Анализ синхронизации и офлайн-работы

- Офлайн-очередь (`outbox`) изолирует операции по `ownerRole` и `ownerName` — чужие операции другого бариста на том же терминале не отправляются под чужой сессией.
- При конфликтах (`LOCK_TIMEOUT`, `SERVER_BUSY`) действует экспоненциальный backoff без потери `ownerRole`.
- `mergeServerIntoState` синхронизирует все коллекции без затирания, `pullNow` подавляет перезапись состояния, если во время сетевого запроса произошла локальная мутация (anti-race).
- Повторные черновики (`save_checklist_draft`) и чек-ины (`staff_checkin`) коалесцируются перед отправкой.

---

## 9. Анализ медиафайлов и приватности Google Drive

- Новые фото и видео создаются через `DriveApp` с правами `PRIVATE / NONE` (без публичной ссылки `ANYONE_WITH_LINK`).
- Отображение в `dashboard.html` выполняется авторизованно через GAS-прокси `get_media` (`serveMediaProxy_`) с проверкой регистрации `fileId` (`isRegisteredCoffeeMediaFile_`) — посторонние ID на Drive отклоняются с `FORBIDDEN`.
- Пересылка медиа в Telegram выполняется через `UrlFetchApp.fetch` с multipart Blob без публикации файла наружу.
- Функция `revokePublicPhotoLinks_()` при запуске владельцем переводит в `PRIVATE` файлы в `DRIVE_MEDIA_FOLDER_ID`, папках `'Coffee_ERP_Photos'` / `'Кофейня — Медиаархив Смен'` (рекурсивно по подпапкам до лимита 600 за запуск), а также ссылки в листах `Медиафайлы`, `Чек-листы`, `Поломки` и `COFFEE_CASH_META_JSON.zPhotoUrl`.

---

## 10. Анализ Telegram-бота и автопилота

- Все пользовательские строки перед вставкой в HTML-уведомления проходят `escapeTgHtml_` (проверено: `<script>alert("x")</script> & <b>` → `&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &lt;b&gt;`).
- Реализованы маршрутизация адресатов (`all_baristas`, `targetStaffName`, владелец), 30-минутное дедуплицирование и `sendDailyErrorDigest_()`.
- При ответах Telegram `HTTP 429` / `500` ошибка возвращается как `{ ok: false }` с записью в лог без аварийного прерывания транзакции GAS.
- **Ограничение проверки:** реальная сетевая доставка сообщений через `api.telegram.org` и работа триггеров автопилота в Apps Script не проверялись в offline-sandbox и включены в live smoke-тест.

---

## 11. Измеренная производительность и размер сборки

### 11.1. Замеры производительности (Node.js v22.22.0 VM, in-memory mocks)

| Сценарий | Объём нагрузки | Замеренное время | Примечание к production |
|---|---|---|---|
| Парсинг POS CSV (`parseSingleCsvFile`) | 1000 транзакций + 500 товарных позиций | **7.95 ms** | На клиенте не блокирует UI дольше 1 кадра |
| Приём кассы (`submit_cash`) + автосписание | 500 товарных строк | **10.32 ms** (CPU JS) | В реальном GAS добавится I/O таблиц (`getRange`/`setValues` ~0.4–1.5 с — пакетный batch используется) |
| Дельта-синхронизация (`delta_sync`) | 500 записей в листе + 50 входящих | **3.50 ms** (CPU JS) | Возвращено `500` отфильтрованных дельт; в GAS лимитировано 20 000 строками + TTL 30 дней для tombstones |
| Дашборд (`getDashboard_`) | ~700 продаж + 100 чек-листов | **5.53 ms** (CPU JS) | В реальном GAS I/O ~0.5–1.2 с (в пределах 30 с лимита WebApp) |

### 11.2. Вес файлов сборки

- **Frontend (итого для публичного деплоя):** **703,106 B (~686.6 KB)** raw / **176,197 B (~172.1 KB)** gzip.
- **GAS Backend (`gas/Code.gs`):** **424,731 B** raw / **107,921 B** gzip.
- Крупнейшие модули: `js/app-dashboard.js` (**292,772 B**, gz **68,820 B**), `js/cloud-sync.js` (**101,949 B**, gz **25,382 B**), `js/app-index.js` (**101,517 B**, gz **26,769 B**), `css/m3-soft.css` (**69,065 B**, gz **14,755 B**).

---

## 12. План тестового развёртывания и чеклист перед выкаткой в production

1. **Резервная копия production (до любых изменений):**
   - В текущем production Apps Script выполнить `EXPORT_FULL_BACKUP_BUNDLE()` и сохранить JSON в безопасном месте (включая `integritySha256`).
   - Сделать копию рабочей Google Таблицы («Файл → Создать копию»).
2. **Тестовый деплой (Staging):**
   - Загрузить содержимое `gas/` (`Code.gs`, `appsscript.json`) в отдельный тестовый Apps Script проект, привязанный к копии Google Таблицы.
   - Развернуть Web App (test URL) и выполнить `RUN_ONE_CLICK_SETUP` / `AUDIT_INVENTORY_IDS_READONLY` для проверки, что все существующие ID склада сошлись без ошибок.
   - Указать test GAS URL в секрете `GAS_WEBAPP_URL` тестовой ветки GitHub Pages (или локально в `env.js`).
3. **Обязательный Live Smoke-Test в тестовом контуре:**
   - Вход бариста (PIN + Telegram Mini App с настоящим `initData`), сдача чек-листа с фото → проверка, что файл на Drive имеет доступ `PRIVATE` и открывается в `dashboard.html` через `get_media`.
   - Загрузка реальной пары POS CSV за день → списание склада по ТТК → повторная отправка `replace` → проверка отсутствия дублирования остатков в `Движения_склада`.
   - Вход `manager` vs `owner` → проверка скрытия выручки и секретов у управляющего.
   - Доставка реального Telegram-алерта и тестовый запуск `revoke_public_photo_links` на тестовой папке Drive.
4. **План отката (Rollback):**
   - В случае инцидента в GAS: переключить версию Deployment Web App обратно на предыдущую стабильную ревизию `v99.13.0`; при повреждении `ScriptProperties` или листов — выполнить `RESTORE_FULL_BACKUP_BUNDLE_FROM_JSON(backupJson, 'CONFIRM_FULL_RESTORE')` из шага 1.
   - В случае инцидента на Frontend: откат коммита GitHub Pages на тег `v99.13.0` (`env.js` и Service Worker обновятся автоматически).
