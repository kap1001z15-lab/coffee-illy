# Security Policy — Coffee Illy ERP & Checklist

## Хранение секретов и конфигурация
- В репозитории **запрещено** хранить реальные токены Telegram-бота, PIN-коды, пароли, ключи подписи приложений и ID приватных таблиц.
- Все серверные секреты (`SPREADSHEET_ID`, `TG_BOT_TOKEN_SECRET`, `TG_CHAT_ID_SECRET`, `ADMIN_PIN_HASH`, `PIN_PEPPER`, `STAFF_PIN_HASH_*`) хранятся исключительно в Google Apps Script `PropertiesService.getScriptProperties()`.
- URL опубликованного Web App GAS передаётся на фронтенд через `config.js`.

## Аутентификация и контроль доступа
- Проверка PIN-кодов и ролей (`staff` / `manager` / `admin`) выполняется исключительно на сервере (`gas/Code.gs`) в быстром пути без глобального `ScriptLock` (`handleAuthLogin_`). Для роли `manager` все финансовые поля (`cash`, `expenses`, `days`, `shifts`, `productsByDate`, `plan`, себестоимость `ttk`) отфильтровываются на сервере.
- Универсальный PIN-бэкдор (`1234`) полностью удалён: вход возможен только по личному PIN сотрудника, PIN управляющего/владельца или криптографически проверенной подписи Telegram `initData`.
- Первичная инициализация (`INITIAL_SETUP_WITH_RANDOM_PIN`) генерирует криптографически стойкий 8-значный одноразовый PIN и выставляет флаг `ADMIN_PIN_CHANGE_REQUIRED='1'`, обязывающий владельца задать собственный PIN (6–12 цифр) при первом входе.
- Все рабочие вызовы API принимают только серверный `sessionToken`; передача сырых `pin`/`pinHash` разрешена только в точках входа и смены PIN (`auth_login`, `change_admin_pin`, `change_staff_pin`).
- Хранение PIN-кодов использует солёный хеш `v2$` с `PIN_PEPPER`; `pinHash` никогда не отдаётся клиенту (`getStaffList_`); новые PIN проходят проверку политикой `validateNewPin_`.
- Для Telegram Mini App проверяется HMAC-SHA256 подпись `initData` с корректными UTF-8 `Byte[]` ключом и строкой за постоянное время (`timingSafeEqualStr_`), действует лимит свежести `TG_LOGIN_MAX_AGE_SEC = 86400` (24 часа) и replay-защита по `CacheService`.
- Защита от перебора (brute-force): изолированные счётчики `rl_staff_<name>`, `rl_manager`, `rl_admin` в `CacheService` (generation-based) с ограничением блокировки до 15 минут (`[60, 300, 900]` после 10 попыток) и аварийным сбросом через `RESET_RATE_LIMITS()`.
- Сессии привязываются к эпохе (`EPOCH_*`, кэшируется на 300 с с мгновенной инвалидацией в `bumpSessionEpoch_`) для немедленного отзыва доступа.

## Контентная безопасность (CSP) и клиентское состояние
- `index.html`, `dashboard.html` и `owner.html` работают под строгим `<meta http-equiv="Content-Security-Policy">` без `'unsafe-inline'` в `script-src` и с `object-src 'none'`.
- При сохранении PIN сотрудников в дашборде значение `s.pin` удаляется из локального `STORE_KEY` сразу после постановки операции в очередь; при выходе бариста вызывается `scrubSensitiveState()`.
- Внешние URL медиа проверяются белым списком схем (`CoffeeShared.safeMediaUrl`), а бэкапы Drive создаются с приватным доступом `DriveApp.Access.PRIVATE`.

## Медиафайлы, права Drive и логирование
- Фото и видео чек-листов ограничены `MAX_MEDIA_BYTES = 8 МБ` (по декодированному размеру base64) и загружаются в Google Drive с приватным доступом (`DriveApp.Access.PRIVATE`), если явно не включён флаг `ALLOW_PUBLIC_PHOTO_LINKS=1`.
- Для создания и управления медиафайлами и бэкапами Drive требуется OAuth scope `https://www.googleapis.com/auth/drive` (проверяется в `RUN_ONE_CLICK_SETUP`).
- Логи ошибок (`Errors` sheet) и `swallow_()` автоматически маскируют параметры `token`, `sessionToken`, `pin`, `adminPin`, `botToken` и токены Telegram.
