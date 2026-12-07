/**
 * Staging Environment Injection (Stage 5)
 * Insert ONLY the deployed STAGING GAS Web App URL after copying the spreadsheet.
 * config.js enforces a blocklist preventing production GAS URL usage in staging.
 */
window.__COFFEE_ENV__ = {
  ENV_NAME: 'staging',
  API_URL: '',
  STORE_KEY: 'coffee_illy_v9914_staging_state'
};
