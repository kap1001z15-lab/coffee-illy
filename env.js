/**
 * Coffee Illy ERP & Checklist — Runtime Environment Overrides
 * В CI/CD (GitHub Actions) может перезаписываться из GitHub Secrets (GAS_WEBAPP_URL).
 * Если API_URL пустой — используется рабочий URL по умолчанию из config.js.
 */
window.__COFFEE_ENV__ = window.__COFFEE_ENV__ || {};
