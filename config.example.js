/**
 * Coffee Illy ERP & Checklist — Example Configuration (v99.14.0)
 * Скопируйте этот файл в config.js (или задайте через window.__COFFEE_ENV__ / GitHub Secrets).
 * НИКОГДА не коммитьте реальные секреты, PIN-коды или токены Telegram-бота в репозиторий.
 */
window.COFFEE_CONFIG = {
  // URL опубликованного веб-приложения Google Apps Script (/exec)
  API_URL: 'https://script.google.com/macros/s/REPLACE_WITH_YOUR_DEPLOYMENT_ID/exec',
  APP_VERSION: 'v99.14.0',
  APP_NAME: 'Coffee Illy ERP',
  SYNC_INTERVAL_MS: 3500,
  SYNC_ACTIVE_MS: 2500,
  SYNC_WARM_MS: 5000,
  SYNC_HIDDEN_MS: 45000,
  SYNC_IDLE_MS: 12000,
  SYNC_IDLE_INTERVAL_MS: 20000,
  STORE_KEY: 'coffee_illy_v90_live_state',
  OFFLINE_MAX_RETRIES: 8,
  OFFLINE_BASE_DELAY_MS: 1500
};
