/**
 * Coffee Illy ERP & Checklist — Example Configuration (v100.1.0)
 * Скопируйте этот файл в config.js (или задайте через window.__COFFEE_ENV__ / GitHub Secrets).
 * НИКОГДА не коммитьте реальные секреты, PIN-коды или токены Telegram-бота в репозиторий.
 */
window.COFFEE_CONFIG = {
  // URL опубликованного веб-приложения Google Apps Script (/exec)
  API_URL: 'https://script.google.com/macros/s/REPLACE_WITH_YOUR_DEPLOYMENT_ID/exec',
  APP_VERSION: 'v100.1.0',
  APP_NAME: 'Coffee Illy ERP',
  SYNC_INTERVAL_MS: 5000,
  SYNC_ACTIVE_MS: 5000,
  SYNC_WARM_MS: 10000,
  SYNC_IDLE_MS: 30000,
  SYNC_IDLE_INTERVAL_MS: 30000,
  SYNC_HIDDEN_MS: 60000,
  OFFLINE_MAX_RETRIES: 8,
  OFFLINE_BASE_DELAY_MS: 1500
};
