# Coffee Illy ERP & Checklist (v100.5.0)

Кроссплатформенная система управления кофейней и чек-листами: **Терминал бариста** (`index.html`) + **Дашборд владельца** (`dashboard.html`, алиас `owner.html`), работающая как **PWA** (Android, iOS, macOS, Windows) и **Telegram Mini App** с серверной частью на **Google Apps Script (V8)** и базой в **Google Sheets + Google Drive**.

## Архитектура проекта

```text
coffee-illy/
├── index.html                 # Терминал бариста (PWA + Telegram Mini App)
├── dashboard.html             # Дашборд владельца (8 вкладок ERP)
├── owner.html                 # Алиас-редирект на dashboard.html (с сохранением query/hash)
├── config.js                  # Runtime-конфигурация (URL Web App GAS, интервалы опроса)
├── config.example.js          # Шаблон конфигурации
├── version.js                 # Версия сборки (v100.5.0, единый источник — package.json)
├── sw.js                      # Service Worker (SWR для JS/CSS, network-first 1500ms для HTML)
├── manifest.webmanifest       # PWA-манифест
├── css/
│   └── m3-soft.css            # Единая дизайн-система (Unslop Editorial + M3 Soft)
├── js/
│   ├── app-index.js           # Логика терминала бариста (строгий CSP без unsafe-inline)
│   ├── app-dashboard.js       # Логика дашборда владельца (строгий CSP без unsafe-inline)
│   ├── shared-ui.js           # Общие UI-утилиты (esc, toast, тема, модалка подтверждения, sync)
│   ├── cloud-sync.js          # Офлайн-очередь (IndexedDB + localStorage), адаптивный polling и API-клиент
│   ├── camera.js              # Фото/видео-фиксация чек-листов
│   ├── custom-select.js       # Доступные выпадающие списки с клавиатурной навигацией
│   ├── pos-csv-parser.js      # Парсер POS CSV (UTF-8 / Windows-1251)
│   ├── time-picker.js         # Выбор времени смен и окон чек-листов
│   ├── sw-register.js         # Регистрация и безопасное автообновление Service Worker
│   └── owner-redirect.js      # Безопасный редирект owner.html -> dashboard.html
├── gas/
│   ├── Code.gs                # Сервер Google Apps Script (V8)
│   ├── appsscript.json        # Манифест Apps Script (OAuth scopes)
│   └── DEPLOY_GAS.md          # Пошаговая инструкция развёртывания GAS
├── scripts/
│   ├── stamp-version.mjs      # Единая простановка версии из package.json
│   └── package-gas.mjs        # Сборка комплекта GAS-артефактов
└── tests/                     # Автотесты (node:test, без внешних npm-зависимостей)
```

## Быстрый старт (локально и GitHub Pages)

1. Скопируйте `config.example.js` в `config.js` и укажите URL опубликованного Web App Google Apps Script (`API_URL`).
2. Для первичной настройки сервера следуйте инструкции в [`gas/DEPLOY_GAS.md`](gas/DEPLOY_GAS.md): запустите `INITIAL_SETUP_WITH_RANDOM_PIN` (генерирует одноразовый 8-значный PIN с обязательной сменой при первом входе) и `RUN_ONE_CLICK_SETUP`. При блокировке перебора используйте `RESET_RATE_LIMITS` (или `resetRateLimits_`).
3. Для публикации на **GitHub Pages**:
   - В настройках репозитория (**Settings → Pages**) выберите **Source: GitHub Actions**.
   - При каждом пуше в `main` workflow `.github/workflows/ci-deploy.yml` прогоняет тесты, скан секретов, собирает чистый артефакт `dist/` (без `gas/`, `tests/`, `.github/`, `.md` и `.env*`) и публикует сайт.

## Проверка и разработка

```bash
# Синтаксис + полный набор автотестов
npm run test:full

# Синхронизировать версию из package.json во все файлы проекта
node scripts/stamp-version.mjs

# Собрать комплект для Google Apps Script
node scripts/package-gas.mjs
```

> Перечень ручных действий при развёртывании и обновлении см. в [`HUMAN_CHECKLIST.md`](HUMAN_CHECKLIST.md).
