# HUMAN_CHECKLIST — Ручные действия после обновления до v100.4.0

Ниже перечислены шаги, которые не могут быть выполнены автоматически без доступа к вашим аккаунтам Google / GitHub и внешней сети.

## 1. Google Apps Script — Деплой новой версии
- [ ] В редакторе Apps Script замените `Code.gs` на актуальный `gas/Code.gs` и сохраните.
- [ ] Через **Начать развёртывание → Управление развёртываниями → Редактировать → Новая версия (`v100.4.0`)** опубликуйте обновление (URL Web App останется прежним).
- [ ] Запустите `runSelfTests` (или проверьте `RESET_RATE_LIMITS`) в редакторе Apps Script и убедитесь в сообщении `ALL <N> SELF-TESTS PASSED`.
- [ ] Проверьте личные PIN-коды сотрудников в разделе **Команда**: в `v100.4.0` удалён универсальный PIN `1234`, вход только по личному PIN или Telegram.

## 2. OAuth Scope Google Drive (`P1-6` — `NEEDS_HUMAN`)
- [ ] Запустите `RUN_ONE_CLICK_SETUP` в редакторе Apps Script.
- [ ] Если самопроверка Drive выдаст предупреждение о правах доступа (`drive.file` не позволяет работать с ранее созданными папками/файлами или бэкапами):
  1. Откройте `appsscript.json` в редакторе Apps Script.
  2. Замените `"https://www.googleapis.com/auth/drive.file"` на `"https://www.googleapis.com/auth/drive"`.
  3. Сохраните и заново пройдите экран авторизации OAuth, затем повторите `RUN_ONE_CLICK_SETUP`.

## 3. Первичная установка на чистом инстансе (`P0-1`)
- [ ] На новой установке вместо удалённой функции `1234` запускайте `INITIAL_SETUP_WITH_RANDOM_PIN`.
- [ ] Скопируйте сгенерированный 8-значный одноразовый PIN из **Execution Log** и смените его при первом входе в `dashboard.html`.

## 4. GitHub Actions & Безопасность CI (`P2-9` — `NEEDS_HUMAN`)
- [ ] **GitHub Pages Source**: в настройках репозитория (**Settings → Pages**) убедитесь, что выбран **Source: GitHub Actions** (не «Deploy from a branch»).
- [ ] **SHA-pinning экшенов** (опционально для жёсткого hardening): закрепите `actions/checkout`, `actions/setup-node`, `actions/configure-pages`, `actions/upload-pages-artifact`, `actions/deploy-pages` в `.github/workflows/ci-deploy.yml` по полным commit SHA (Dependabot в `.github/dependabot.yml` уже настроен на еженедельное обновление).
- [ ] **ESLint** (опционально): в изолированной среде без npm-доступа пакет `eslint` не устанавливался. При желании добавьте `eslint` в `devDependencies` и шаг `npx eslint js/ scripts/ tests/` в CI.

## 5. Отложенный рефакторинг (`P2-8` — `DEFERRED`)
- Разбиение `gas/Code.gs` и дополнительная модульность клиента в `v100.4.0`: общие UI-утилиты вынесены в `js/shared-ui.js`, удалён мёртвый `js/dashboard-boot.js`, клиент и сервер синхронизированы до `v100.4.0`.
