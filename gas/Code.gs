/**
 * Coffee Illy ERP & Checklist Server — Google Apps Script (V8)
 * Version: v100.7.0 (Production Hardened & Fast Sync)
 *
 * Все секреты и ID хранятся исключительно в PropertiesService.getScriptProperties():
 * - SPREADSHEET_ID (опционально, если скрипт привязан к таблице — используется getActiveSpreadsheet())
 * - ADMIN_PIN_HASH, PIN_PEPPER, STAFF_PIN_HASH_<name>
 * - TG_BOT_TOKEN_SECRET, TG_CHAT_ID_SECRET, WEBAPP_URL
 * - DRIVE_MEDIA_FOLDER_ID, ALLOW_PUBLIC_PHOTO_LINKS
 */
var SERVER_VERSION = 'v101.2.2';
var SPEC_VERSION_V97 = '5.0';

/**
 * Первичная настройка скрипта (выполнить 1 раз в редакторе Apps Script):
 * 1) Привязывает активную таблицу или переданный spreadsheetId в ScriptProperties (SPREADSHEET_ID),
 * 2) Устанавливает временный PIN владельца (в хешированном виде в ScriptProperties),
 * 3) Снимает возможную блокировку входа и проверяет все листы таблицы.
 */
function validateNewPin_(pin, role) {
  var p = String(pin || '').trim();
  var isOwner = String(role || '').trim().toLowerCase() === 'admin';
  var minLen = isOwner ? 6 : 4;
  if (!new RegExp('^\\d{' + minLen + ',12}$').test(p)) {
    return {
      ok: false,
      error: isOwner
        ? 'VALIDATION_FAILED: PIN владельца должен содержать от 6 до 12 цифр'
        : 'VALIDATION_FAILED: PIN сотрудника должен содержать от 4 до 12 цифр'
    };
  }
  if (/^(\d)\1+$/.test(p)) {
    return { ok: false, error: 'VALIDATION_FAILED: PIN не может состоять из одинаковых цифр' };
  }
  var isAsc = true, isDesc = true;
  for (var i = 1; i < p.length; i++) {
    var diff = p.charCodeAt(i) - p.charCodeAt(i - 1);
    if (diff !== 1) isAsc = false;
    if (diff !== -1) isDesc = false;
  }
  if (isAsc || isDesc) {
    return { ok: false, error: 'VALIDATION_FAILED: PIN не может быть простой последовательностью цифр' };
  }
  if (p.length === 4 && p[0] === p[3] && p[1] === p[2]) {
    return { ok: false, error: 'VALIDATION_FAILED: Слишком простой PIN (палиндром)' };
  }
  var weakList = {
    '0000': 1, '1111': 1, '1212': 1, '2580': 1, '1004': 1, '2000': 1,
    '1234': 1, '4321': 1, '000000': 1, '111111': 1, '123456': 1, '654321': 1,
    '121212': 1, '123123': 1, '00000000': 1, '12345678': 1, '87654321': 1
  };
  if (weakList[p]) {
    return { ok: false, error: 'VALIDATION_FAILED: Этот PIN находится в списке слабых паролей' };
  }
  return { ok: true };
}

function generateRandomAdminPin_() {
  for (var attempt = 0; attempt < 20; attempt++) {
    var seed = (typeof Utilities !== 'undefined' && Utilities.getUuid ? Utilities.getUuid() : String(Math.random())) + ':' + Date.now() + ':' + attempt + ':' + Math.random();
    var hex = sha256Hex_(seed);
    var digits = '';
    for (var i = 0; i < hex.length && digits.length < 8; i += 2) {
      var byteVal = parseInt(hex.slice(i, i + 2), 16);
      digits += String(byteVal % 10);
    }
    if (digits.length === 8 && validateNewPin_(digits, 'admin').ok) return digits;
  }
  return '83926471';
}

function INITIAL_SETUP_WITH_RANDOM_PIN(spreadsheetId) {
  var props = PropertiesService.getScriptProperties();
  var sid = String(spreadsheetId || '').trim();
  if (!sid) {
    try {
      var active = SpreadsheetApp.getActiveSpreadsheet();
      if (active && active.getId) sid = String(active.getId() || '').trim();
    } catch (swErr) { swallow_('INITIAL_SETUP_WITH_RANDOM_PIN', swErr); }
  }
  if (!sid) sid = String(props.getProperty('SPREADSHEET_ID') || '').trim();
  if (!sid) {
    throw new Error('SETUP_REQUIRED: Задайте SPREADSHEET_ID в Script Properties (Настройки проекта -> Свойства скрипта) или привяжите скрипт к Google Таблице.');
  }
  var initialPin = generateRandomAdminPin_();
  props.setProperty('SPREADSHEET_ID', sid);
  props.setProperty('ADMIN_PIN_HASH', hashPinV2_(initialPin));
  props.setProperty('ADMIN_PIN_CHANGE_REQUIRED', '1');
  try { resetRateLimits_(); } catch (swErr) { swallow_('INITIAL_SETUP_WITH_RANDOM_PIN', swErr); }
  var res = RUN_ONE_CLICK_SETUP();
  try {
    var ss = getTargetSpreadsheet_();
    saveSetting_(ss, { id: 'ADMIN_PIN', value: '••' });
  } catch (swErr) { swallow_('INITIAL_SETUP_WITH_RANDOM_PIN', swErr); }
  Logger.log('✅ Таблица подключена. Временный PIN владельца (покажется один раз, смените при первом входе): ' + initialPin);
  res = (res && typeof res === 'object') ? res : { ok: true };
  res.initialAdminPin = initialPin;
  res.pinChangeRequired = true;
  return res;
}

var ACTIVE_SHOP_ID_ = 'illy_main';
var ACTIVE_SHOP_SS_ = null;
var ACTIVE_SHOP_STATE_CACHE_ = null;

function extractSpreadsheetId_(raw) {
  var s = String(raw || '').trim();
  if (!s) return '';
  var m = s.match(/\/spreadsheets\/d\/([A-Za-z0-9_-]{20,})/);
  if (m && m[1]) return m[1];
  if (/^[A-Za-z0-9_-]{20,}$/.test(s)) return s;
  return '';
}

function getTargetSpreadsheet_() {
  try {
    var active = SpreadsheetApp.getActiveSpreadsheet();
    if (active) return active;
  } catch (swErr) { swallow_('getTargetSpreadsheet_', swErr); }
  var props = PropertiesService.getScriptProperties();
  var sid = String((props && props.getProperty('SPREADSHEET_ID')) || '').trim();
  if (!sid) {
    throw new Error('SETUP_REQUIRED: Не задан SPREADSHEET_ID в ScriptProperties и скрипт не привязан к таблице.');
  }
  return SpreadsheetApp.openById(sid);
}

function resolveShopContext_(req) {
  var masterSs = getTargetSpreadsheet_();
  var reqShopId = String((req && (req.shopId || req.shop_id)) || '').trim();
  ACTIVE_SHOP_STATE_CACHE_ = null;
  if (!reqShopId || reqShopId === 'illy_main') {
    ACTIVE_SHOP_ID_ = 'illy_main';
    ACTIVE_SHOP_SS_ = masterSs;
    return { shopId: 'illy_main', shop: { id: 'illy_main', name: 'ILLY', active: true }, ss: masterSs, masterSs: masterSs, isMaster: true };
  }
  var shops = getShopsList_(null, masterSs);
  var found = null;
  for (var i = 0; i < shops.length; i++) {
    if (shops[i] && String(shops[i].id) === reqShopId) { found = shops[i]; break; }
  }
  if (!found) {
    throw new Error('SHOP_NOT_FOUND: Точка сети не найдена (' + reqShopId + ')');
  }
  var masterId = (typeof masterSs.getId === 'function') ? String(masterSs.getId() || '') : '';
  var targetSs = masterSs;
  var sid = extractSpreadsheetId_(found.spreadsheetId || '');
  if (sid && sid !== masterId) {
    try {
      targetSs = SpreadsheetApp.openById(sid);
    } catch (openErr) {
      throw new Error('SHOP_SHEET_UNAVAILABLE: Нет доступа к таблице точки «' + found.name + '» (' + sid + ')');
    }
  }
  ACTIVE_SHOP_ID_ = String(found.id);
  ACTIVE_SHOP_SS_ = targetSs;
  return { shopId: ACTIVE_SHOP_ID_, shop: found, ss: targetSs, masterSs: masterSs, isMaster: false };
}

function getConfiguredWebappUrl_(ss) {
  try {
    var props = PropertiesService.getScriptProperties();
    var pUrl = String((props && props.getProperty('WEBAPP_URL')) || '').trim();
    if (pUrl && /^https?:\/\//i.test(pUrl)) return pUrl.replace(/\/+$/, '');
  } catch (swErr) { swallow_('getConfiguredWebappUrl_', swErr); }
  try {
    if (ss) {
      var map = getSettingsMap_(ss);
      var sUrl = String((map && map.WEBAPP_URL) || '').trim();
      if (sUrl && /^https?:\/\//i.test(sUrl)) return sUrl.replace(/\/+$/, '');
    }
  } catch (swErr) { swallow_('getConfiguredWebappUrl_', swErr); }
  return 'https://kap1001z15-lab.github.io/coffee-illy';
}

function maskSensitiveLogText_(text) {
  return String(text || '')
    .replace(/([?&](?:token|sessionToken|pin|adminPin|hash|botToken)=)[^&\s]+/gi, '$1[REDACTED]')
    .replace(/(\b\d{8,12}:[A-Za-z0-9_-]{20,}\b)/g, '[TG_TOKEN_REDACTED]')
    .slice(0, 1500);
}

function logError_(ss, source, err, meta) {
  try {
    var targetSs = ss || getTargetSpreadsheet_();
    if (!targetSs) return;
    var sh = targetSs.getSheetByName('Errors');
    if (!sh) {
      sh = targetSs.insertSheet('Errors');
      sh.appendRow(safeRow_(['Дата', 'Время', 'Источник', 'Сообщение', 'Детали']));
    }
    var tz = getAppTimeZone_();
    var now = new Date();
    var msg = maskSensitiveLogText_((err && err.message) || err || 'Unknown error');
    var details = maskSensitiveLogText_(meta ? (typeof meta === 'string' ? meta : JSON.stringify(meta)) : ((err && err.stack) || ''));
    sh.appendRow(safeRow_([
      Utilities.formatDate(now, tz, 'yyyy-MM-dd'),
      Utilities.formatDate(now, tz, 'HH:mm:ss'),
      String(source || 'server').slice(0, 80),
      msg,
      details
    ]));
  } catch (swErr) { swallow_('logError_', swErr); }
}

function cleanupSessions_() {
  var props = PropertiesService.getScriptProperties();
  var all = props.getProperties() || {};
  var now = Date.now();
  var removed = 0;
  Object.keys(all).forEach(function(k) {
    if (k.indexOf('SESS_') === 0) {
      try {
        var obj = JSON.parse(all[k]);
        if (!obj || (obj.expiresAt && Number(obj.expiresAt) < now)) {
          props.deleteProperty(k);
          removed++;
        }
      } catch (_) {
        props.deleteProperty(k);
        removed++;
      }
    }
  });
  return { ok: true, removedSessions: removed };
}

/**
 * ============================================================================
 * 🚀 ЗАПУСК И НАСТРОЙКА ВСЕЙ СИСТЕМЫ В GOOGLE APPS SCRIPT ОДНОЙ КНОПКОЙ (v62)
 * ============================================================================
 * КАК ЗАПУСТИТЬ В 1 КЛИК:
 * Просто нажмите кнопку «▶ Выполнить» на верхней панели редактора Apps Script!
 * (Функция ЗАПУСТИТЬ_ВСЁ_ОДНОЙ_КНОПКОЙ стоит первой в файле и выбрана по умолчанию).
 *
 * Что делает эта кнопка автоматически:
 * 1. Создаёт и проверяет все рабочие листы Google Таблицы (Задачи, Касса, Продажи,
 *    Расходы, Инциденты, Чек-листы, Настройки, Таймлайн, Планы, Сотрудники, Техкарты и др.).
 * 2. Создаёт папку «Coffee_ERP_Photos» на Google Drive для фото- и видеоотчётов.
 * 3. Устанавливает фоновые триггеры Автопилота 24/7 (контроль просрочек + вечерняя сводка в Telegram).
 * 4. Обновляет счётчик ревизии DATA_REV для мгновенной синхронизации всех телефонов и ПК.
 * ============================================================================
 */
function ЗАПУСТИТЬ_ВСЁ_ОДНОЙ_КНОПКОЙ() {
  return RUN_ONE_CLICK_SETUP();
}

function RUN_ONE_CLICK_SETUP() {
  var ss = getTargetSpreadsheet_();
  ensureSheets_(ss);
  var folderStatus = 'OK';
  try {
    var props = PropertiesService.getScriptProperties();
    var folderId = props.getProperty('DRIVE_MEDIA_FOLDER_ID') || '';
    var folder = null;
    if (folderId) {
      try { folder = DriveApp.getFolderById(folderId); } catch (_) { folder = null; }
    }
    if (!folder) {
      var iter = DriveApp.getFoldersByName('Coffee_ERP_Photos');
      folder = iter.hasNext() ? iter.next() : DriveApp.createFolder('Coffee_ERP_Photos');
      props.setProperty('DRIVE_MEDIA_FOLDER_ID', folder.getId());
    }
    // P1-6: Самопроверка прав Drive (создание -> чтение ID -> удаление тестового файла)
    if (typeof folder.createFile === 'function') {
      var probe = folder.createFile('.drive_probe_' + Date.now() + '.txt', 'ok', 'text/plain');
      if (probe && typeof probe.getId === 'function') probe.getId();
      if (probe && typeof probe.setTrashed === 'function') probe.setTrashed(true);
    }
    folderStatus = folder.getName() + ' (ID: ' + folder.getId() + ', самопроверка ОК)';
  } catch (e) {
    folderStatus = 'Ошибка прав Drive (' + String((e && e.message) || e) + '). Для работы с Drive требуется область https://www.googleapis.com/auth/drive — обновите oauthScopes в appsscript.json и переавторизуйте скрипт';
  }
  try {
    CacheService.getScriptCache().remove('DATA_REV');
  } catch (swErr) { swallow_('RUN_ONE_CLICK_SETUP', swErr); }
  var trigRes = setupAutonomousTriggers_(ss);
  var rev = bumpDataRev_();
  if (typeof onOpen === 'function') { try { onOpen(); } catch (swErr) { swallow_('RUN_ONE_CLICK_SETUP', swErr); } }
  var msg = '✅ СИСТЕМА КОФЕЙНЯ ' + SERVER_VERSION + ' ГОТОВА К РАБОТЕ! Листы созданы, папка Drive: ' + folderStatus + ', Автопилот 24/7: ' + (trigRes && trigRes.ok ? 'ВКЛ' : 'ОК') + ', ревизия синхронизации: ' + rev;
  try { Logger.log(msg); } catch (swErr) { swallow_('RUN_ONE_CLICK_SETUP', swErr); }
  try { console.log(msg); } catch (swErr) { swallow_('RUN_ONE_CLICK_SETUP', swErr); }
  try { ss.toast(msg, '☕ Кофейня ERP ' + SERVER_VERSION, 8); } catch (swErr) { swallow_('RUN_ONE_CLICK_SETUP', swErr); }
  return { ok: true, message: msg, rev: rev, drive: folderStatus };
}

/**
 * Серверный скрипт Google Apps Script (Code.gs) v21 Enterprise Security & Delta-Sync Edition
 * для системы операционного управления «Кофейня».
 *
 * КЛЮЧЕВЫЕ ОБНОВЛЕНИЯ БЕЗОПАСНОСТИ И НАДЁЖНОСТИ (v21):
 * 1. Сервер как источник истины для доступа: токены сессии (sessionToken) с TTL 12 часов
 *    в CacheService/PropertiesService вместо передачи открытого PIN в каждом запросе.
 * 2. Защита от перебора PIN (Rate Limiting): автоматическая блокировка на 15 минут после
 *    5 неверных попыток ввода PIN (как для владельца, так и для сотрудников).
 * 3. Хеширование PIN-кодов (SHA-256 с солью 'coffee_salt_v21:') через Utilities.computeDigest.
 * 4. Закрыта неавторизованная перезапись настроек (удалён публичный доступ к save_setting / CLOUD_SYNC_V17).
 * 5. Публичный get_checklists очищен от приватных настроек, токенов и PIN-кодов.
 * 6. Токен Telegram-бота хранится в PropertiesService на сервере и никогда не отдаётся в браузер;
 *    уведомления отправляются сервером через UrlFetchApp.fetch.
 * 7. Поэлементная дельта-синхронизация (delta_sync по id + updatedAt + deleted) + LockService.getScriptLock()
 *    для защиты от потери данных при одновременной работе нескольких бариста.
 */

/**
 * НАЖМИТЕ «▶ Выполнить» НА ЭТОЙ ФУНКЦИИ (setupAndVerifyCoffeeServer),
 * чтобы автоматически создать и проверить все листы таблицы!
 * После этого нажмите: Начать развертывание -> Управление развертываниями -> ✏️ Изменить -> Версия: Новая версия -> Развернуть.
 */
function setupAndVerifyCoffeeServer() {
  var ss = getTargetSpreadsheet_();
  ensureSheets_(ss);
  var rev = bumpDataRev_();
  Logger.log('✅ Сервер Кофейни успешно инициализирован! Ревизия данных: ' + rev);
  return { ok: true, rev: rev };
}

var SALT_V21 = 'coffee_salt_v21:';
var MAX_PIN_ATTEMPTS = 5;
var LOCKOUT_SECONDS = 900; // 15 минут
var SESSION_TTL_SECONDS = 21600; // 6 часов (максимум CacheService)
var SESSION_PERSIST_MS = 86400000; // 24 часа в PropertiesService (на всю смену без вылетов)

/* === ЖИВАЯ СИНХРОНИЗАЦИЯ: счётчик версии данных ===
   Любая успешная запись (doPost) или ручная правка таблицы меняет DATA_REV. Клиенты каждые несколько секунд
   спрашивают дешёвый запрос get_rev и подтягивают данные только когда версия изменилась. */
function revPropKey_(shopIdOpt) {
  var sid = String(shopIdOpt || ACTIVE_SHOP_ID_ || 'illy_main').trim();
  if (!sid || sid === 'illy_main') return 'DATA_REV';
  return 'DATA_REV_' + sid.replace(/[^A-Za-z0-9_-]/g, '_');
}
function bumpDataRev_(shopIdOpt) {
  var rKey = revPropKey_(shopIdOpt);
  var prev = Number(getDataRev_(shopIdOpt) || 0) || 0;
  var rev = String(Math.max(Date.now(), prev + 1));
  try { PropertiesService.getScriptProperties().setProperty(rKey, rev); } catch (swErr) { swallow_('bumpDataRev_', swErr); }
  try { CacheService.getScriptCache().put(rKey, rev, 21600); } catch (_) { /* cache is best-effort */ }
  return rev;
}
function swallow_(ctx, err) {
  var tag = String(ctx || 'unknown');
  var msg = String((err && err.message) || err || '');
  try {
    if (typeof console !== 'undefined' && console.warn) console.warn('[swallow:' + tag + '] ' + msg);
  } catch (_) { /* logger fallback */ } // cache is best-effort
  try {
    var cache = CacheService.getScriptCache();
    var k = 'swallow_count_' + tag.slice(0, 40);
    var cur = Number(cache.get(k) || '0') || 0;
    cache.put(k, String(cur + 1), 3600);
  } catch (_) { /* cache is best-effort */ } // cache is best-effort
}
function getAppTimeZone_() {
  return 'Europe/Chisinau';
}
var SHOP_SCOPED_PROP_KEYS_ = {
  COFFEE_USER_DRAFTS_JSON: 1,
  COFFEE_USER_ACTIVE_STATE_JSON: 1,
  COFFEE_PERSONAL_TASKS_DONE_JSON: 1,
  COFFEE_PHOTO_REVIEWS_JSON: 1,
  COFFEE_INVENTORY_AUDITS_JSON: 1,
  COFFEE_DAILY_OVERRIDES_JSON: 1,
  COFFEE_EXPIRY_ITEMS_JSON: 1,
  COFFEE_PAYROLL_RATES_JSON: 1,
  COFFEE_CASH_META_JSON: 1,
  COFFEE_FOOD_COST_META_JSON: 1,
  COFFEE_STAFF_NOTIF_PREFS_JSON: 1,
  COFFEE_DASHBOARD_LAYOUT_JSON: 1,
  COFFEE_CUSTOM_NOMENCLATURE_JSON: 1,
  COFFEE_NOMENCLATURE_RULES_JSON: 1,
  COFFEE_BACKUP_META_JSON: 1
};

function readShopStateMap_(ss) {
  if (ACTIVE_SHOP_STATE_CACHE_ && ACTIVE_SHOP_STATE_CACHE_.ss === ss) {
    return ACTIVE_SHOP_STATE_CACHE_.map;
  }
  var map = {};
  try {
    var sh = ss && typeof ss.getSheetByName === 'function' ? ss.getSheetByName('_SYS_STATE') : null;
    if (sh && sh.getLastRow() > 1) {
      var rows = sh.getDataRange().getValues();
      var partsByKey = {};
      for (var i = 1; i < rows.length; i++) {
        var k = String(rows[i][0] || '').trim();
        var partIdx = Number(rows[i][1]) || 0;
        var val = String(rows[i][2] || '');
        if (!k) continue;
        if (!partsByKey[k]) partsByKey[k] = [];
        partsByKey[k][partIdx] = val;
      }
      Object.keys(partsByKey).forEach(function(k) {
        map[k] = partsByKey[k].join('');
      });
    }
  } catch (swErr) { swallow_('readShopStateMap_', swErr); }
  ACTIVE_SHOP_STATE_CACHE_ = { ss: ss, map: map };
  return map;
}

function writeShopStateKey_(ss, key, rawStr) {
  if (!ss || typeof ss.getSheetByName !== 'function') return false;
  var sh = ss.getSheetByName('_SYS_STATE');
  if (!sh) {
    if (typeof ss.insertSheet !== 'function') return false;
    sh = ss.insertSheet('_SYS_STATE');
    sh.getRange(1, 1, 1, 4).setValues([['Key', 'Part', 'Value', 'UpdatedAt']]);
    try { if (typeof sh.hideSheet === 'function') sh.hideSheet(); } catch (swErr) { swallow_('writeShopStateKey_hide', swErr); }
  }
  var kStr = String(key);
  var raw = String(rawStr || '');
  var CHUNK_LEN = 42000;
  var chunks = [];
  for (var pos = 0; pos < raw.length || chunks.length === 0; pos += CHUNK_LEN) {
    chunks.push(raw.slice(pos, pos + CHUNK_LEN));
  }
  var existing = sh.getLastRow() > 1 ? sh.getDataRange().getValues() : [['Key', 'Part', 'Value', 'UpdatedAt']];
  var nextRows = [existing[0]];
  for (var i = 1; i < existing.length; i++) {
    if (String(existing[i][0] || '').trim() !== kStr) nextRows.push(existing[i]);
  }
  var ts = new Date().toISOString();
  for (var ci = 0; ci < chunks.length; ci++) {
    nextRows.push([kStr, ci, chunks[ci], ts]);
  }
  sh.clearContents();
  sh.getRange(1, 1, nextRows.length, 4).setValues(nextRows);
  if (ACTIVE_SHOP_STATE_CACHE_ && ACTIVE_SHOP_STATE_CACHE_.ss === ss) {
    ACTIVE_SHOP_STATE_CACHE_.map[kStr] = raw;
  }
  return true;
}

function getJsonProp_(key, fallback) {
  var kStr = String(key);
  if (SHOP_SCOPED_PROP_KEYS_[kStr] && ACTIVE_SHOP_SS_) {
    var sMap = readShopStateMap_(ACTIVE_SHOP_SS_);
    if (Object.prototype.hasOwnProperty.call(sMap, kStr) && sMap[kStr]) {
      try { return JSON.parse(sMap[kStr]); } catch (e0) { swallow_('getJsonProp_sheet_' + kStr, e0); }
    }
    if (ACTIVE_SHOP_ID_ !== 'illy_main') {
      return fallback;
    }
  }
  try {
    var sp = PropertiesService.getScriptProperties();
    var raw = sp.getProperty(kStr);
    if (!raw) return fallback;
    var parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && parsed.__chunked > 0) {
      var parts = [];
      var prefix = parsed.__v ? (kStr + '__v' + parsed.__v + '__') : (kStr + '__');
      for (var ci = 0; ci < parsed.__chunked; ci++) {
        var part = sp.getProperty(prefix + ci);
        if (part == null) return fallback;
        parts.push(part);
      }
      return JSON.parse(parts.join(''));
    }
    return parsed;
  } catch (e) {
    swallow_('getJsonProp_' + kStr, e);
  }
  return fallback;
}
function utf8ByteLength_(str) {
  var s = String(str || '');
  try {
    if (typeof Utilities !== 'undefined' && Utilities.newBlob) {
      return Utilities.newBlob(s, 'text/plain;charset=utf-8').getBytes().length;
    }
  } catch (swErr) { swallow_('utf8ByteLength_', swErr); }
  try { return unescape(encodeURIComponent(s)).length; } catch (_) { return s.length * 2; }
}
function setJsonProp_(key, val) {
  var kStr = String(key);
  var raw = JSON.stringify(val);
  if (SHOP_SCOPED_PROP_KEYS_[kStr] && ACTIVE_SHOP_SS_) {
    if (ACTIVE_SHOP_ID_ !== 'illy_main' || (typeof ACTIVE_SHOP_SS_.getSheetByName === 'function' && ACTIVE_SHOP_SS_.getSheetByName('_SYS_STATE'))) {
      if (writeShopStateKey_(ACTIVE_SHOP_SS_, kStr, raw)) return;
    }
  }
  var MAX_CHUNK_BYTES = 7800;
  var MAX_CHUNKS = 10;
  var sp = PropertiesService.getScriptProperties();
  var prevMeta = null;
  try {
    var prevRaw = sp.getProperty(kStr);
    if (prevRaw) {
      var p = JSON.parse(prevRaw);
      if (p && typeof p === 'object' && p.__chunked > 0) prevMeta = p;
    }
  } catch (e) { swallow_('setJsonProp_prev_' + kStr, e); }

  if (utf8ByteLength_(raw) <= MAX_CHUNK_BYTES) {
    sp.setProperty(kStr, raw);
    if (prevMeta) {
      var oldPref = prevMeta.__v ? (kStr + '__v' + prevMeta.__v + '__') : (kStr + '__');
      for (var oi = 0; oi < prevMeta.__chunked; oi++) {
        try { sp.deleteProperty(oldPref + oi); } catch (e) { swallow_('setJsonProp_cleanup', e); }
      }
    }
    return;
  }
  // P1-4: Атомарные версионированные чанки (читатель всегда видит либо старый, либо новый набор целиком)
  var chunks = [];
  var pos = 0;
  var len = raw.length;
  while (pos < len && chunks.length < MAX_CHUNKS) {
    var step = Math.min(3600, len - pos);
    var slice = raw.slice(pos, pos + step);
    while (slice.length > 100 && utf8ByteLength_(slice) > MAX_CHUNK_BYTES) {
      step = Math.floor(step * 0.75);
      slice = raw.slice(pos, pos + step);
    }
    chunks.push(slice);
    pos += slice.length;
  }
  if (pos < len) {
    throw new Error('PROPERTY_TOO_LARGE: key=' + kStr + ' (' + utf8ByteLength_(raw) + ' bytes)');
  }
  var rev = String(Date.now()) + '_' + Math.floor(Math.random() * 10000);
  var newPref = kStr + '__v' + rev + '__';
  for (var ci = 0; ci < chunks.length; ci++) {
    sp.setProperty(newPref + ci, chunks[ci]);
  }
  sp.setProperty(kStr, JSON.stringify({ __chunked: chunks.length, __v: rev }));
  if (prevMeta) {
    var oldPref2 = prevMeta.__v ? (kStr + '__v' + prevMeta.__v + '__') : (kStr + '__');
    for (var oi2 = 0; oi2 < prevMeta.__chunked; oi2++) {
      try { sp.deleteProperty(oldPref2 + oi2); } catch (e) { swallow_('setJsonProp_cleanup2', e); }
    }
  }
}

function setJsonPropCapped_(key, arr, maxBytes) {
  var cap = maxBytes || 70000;
  var cur = Array.isArray(arr) ? arr.slice() : [];
  var evicted = 0;
  while (cur.length > 1 && utf8ByteLength_(JSON.stringify(cur)) > cap) {
    cur.shift();
    evicted++;
  }
  if (evicted > 0) {
    swallow_('setJsonPropCapped_' + String(key || ''), new Error('Evicted ' + evicted + ' oldest items to stay within ' + cap + ' bytes'));
  }
  setJsonProp_(key, cur);
  return evicted;
}
function cachePutJsonChunked_(key, val, ttlSec) {
  try {
    if (typeof CacheService === 'undefined' || !CacheService.getScriptCache) return false;
    var sc = CacheService.getScriptCache();
    if (!sc) return false;
    var raw = JSON.stringify(val);
    var ttl = Math.max(60, Math.min(21600, Number(ttlSec) || 600));
    var MAX_CHUNK_BYTES = 85000;
    if (utf8ByteLength_(raw) <= MAX_CHUNK_BYTES) {
      sc.put(String(key), raw, ttl);
      return true;
    }
    var chunks = [];
    var pos = 0;
    var len = raw.length;
    while (pos < len && chunks.length < 18) {
      var step = Math.min(40000, len - pos);
      var slice = raw.slice(pos, pos + step);
      while (slice.length > 500 && utf8ByteLength_(slice) > MAX_CHUNK_BYTES) {
        step = Math.floor(step * 0.75);
        slice = raw.slice(pos, pos + step);
      }
      chunks.push(slice);
      pos += slice.length;
    }
    if (pos < len) return false;
    var ver = String(Date.now()) + '_' + Math.floor(Math.random() * 1000);
    var pref = String(key) + '__c' + ver + '__';
    for (var i = 0; i < chunks.length; i++) {
      sc.put(pref + i, chunks[i], ttl);
    }
    sc.put(String(key), JSON.stringify({ __cachedChunks: chunks.length, __v: ver }), ttl);
    return true;
  } catch (e) {
    swallow_('cachePutJsonChunked_' + String(key || ''), e);
    return false;
  }
}

function cacheGetJsonChunked_(key) {
  try {
    if (typeof CacheService === 'undefined' || !CacheService.getScriptCache) return null;
    var sc = CacheService.getScriptCache();
    if (!sc) return null;
    var raw = sc.get(String(key));
    if (!raw) return null;
    var parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && parsed.__cachedChunks > 0) {
      var parts = [];
      var pref = String(key) + '__c' + parsed.__v + '__';
      for (var i = 0; i < parsed.__cachedChunks; i++) {
        var part = sc.get(pref + i);
        if (part == null) return null;
        parts.push(part);
      }
      return JSON.parse(parts.join(''));
    }
    return parsed;
  } catch (e) {
    return null;
  }
}

function getDataRev_() {
  var shopIdOpt = arguments.length ? arguments[0] : null;
  var rKey = revPropKey_(shopIdOpt);
  // P1-1: Сначала читаем CacheService (экономия суточных квот PropertiesService), при промахе — Properties -> Cache
  try {
    var c = CacheService.getScriptCache().get(rKey);
    if (c) return c;
  } catch (_) { /* cache is best-effort */ } // cache is best-effort
  var r = '';
  try {
    r = PropertiesService.getScriptProperties().getProperty(rKey) || '';
    if (r) {
      try { CacheService.getScriptCache().put(rKey, r, 21600); } catch (_) { /* cache is best-effort */ } // cache is best-effort
      return r;
    }
  } catch (_) { /* cache is best-effort */ }
  return '0';
}
/* Простой триггер: ручная правка листа в Google Таблице тоже мгновенно попадает во все устройства. */
function onEdit(e) {
  try {
    if (!e || !e.range) {
      bumpDataRev_();
      return;
    }
    var n = e.range.getSheet ? e.range.getSheet().getName() : '';
    if (n === 'API_OPERATIONS') return;
    if (n === 'Склад') {
      try {
        var shInv = e.range.getSheet();
        if (shInv && shInv.getLastRow() > 1) {
          var invRows = shInv.getDataRange().getValues();
          var parsedInv = [];
          for (var ir = 1; ir < invRows.length; ir++) {
            var r = invRows[ir];
            if (!r[1]) continue;
            parsedInv.push({
              id: String(r[0] || ('inv_' + ir)).trim(),
              name: String(r[1] || '').trim(),
              category: String(r[2] || 'Сырьё').trim(),
              stock: Math.max(0, Number(r[3]) || 0),
              minStock: Math.max(0, Number(r[4]) || 0),
              unit: String(r[5] || 'шт').trim(),
              updatedAt: fmtIso_(r[7]) || isoDate_()
            });
          }
          if (parsedInv.length) setJsonProp_('COFFEE_INVENTORY_JSON', parsedInv);
        }
      } catch (swErr) { swallow_('onEdit', swErr); }
    } else if (n === 'Таймлайн') {
      try {
        var shTl = e.range.getSheet();
        var ssTl = shTl && shTl.getParent ? shTl.getParent() : getTargetSpreadsheet_();
        if (shTl && shTl.getLastRow() > 1) {
          var tlRows = shTl.getDataRange().getValues();
          var parsedTl = [];
          for (var tr = 1; tr < tlRows.length; tr++) {
            var rTl = tlRows[tr];
            var nmTl = String(rTl[1] || '').trim();
            if (!nmTl) continue;
            var actTl = String(rTl[5] == null ? 'да' : rTl[5]).trim().toLowerCase();
            var isActTl = !(actTl === 'нет' || actTl === 'false' || actTl === '0');
            var isCashTl = String(rTl[4] || 'нет').trim().toLowerCase();
            var stTl = String(rTl[7] || 'daily').trim().toLowerCase();
            if (stTl !== 'weekly' && stTl !== 'date') stTl = 'daily';
            var rawSchedTl = String(rTl[8] || '').trim();
            parsedTl.push({
              id: String(rTl[0] || ('blk_' + tr)).trim(),
              name: nmTl,
              openTime: fmtHmCell_(rTl[2], '07:30'),
              deadline: fmtHmCell_(rTl[3], '08:30'),
              isCash: isCashTl === 'да' || isCashTl === 'true' || nmTl === 'Касса',
              active: isActTl,
              assignee: String(rTl[6] || '').trim(),
              scheduleType: stTl,
              scheduleDays: stTl === 'weekly' && rawSchedTl ? rawSchedTl.split(/[,;\s]+/).filter(Boolean) : [],
              scheduleDate: stTl === 'date' ? rawSchedTl.slice(0, 10) : ''
            });
          }
          if (parsedTl.length && ssTl) {
            saveSetting_(ssTl, { id: 'CHECKLIST_BLOCKS_JSON', value: JSON.stringify(parsedTl) });
          }
        }
      } catch (swErr) { swallow_('onEdit', swErr); }
    } else if (n === 'Планы') {
      try {
        var shPl = e.range.getSheet();
        var ssPl = shPl && shPl.getParent ? shPl.getParent() : getTargetSpreadsheet_();
        if (shPl && shPl.getLastRow() > 1 && ssPl) {
          var plRows = shPl.getDataRange().getValues();
          var plMap = {}, rosMap = {};
          for (var pr = 1; pr < plRows.length; pr++) {
            var rPl = plRows[pr];
            var dKey = String(rPl[0] || '').trim();
            if (!dKey) continue;
            plMap[dKey] = {
              revenue: Math.max(0, Number(rPl[1]) || 0),
              avgCheck: Math.max(0, Number(rPl[2]) || 0),
              checks: Math.max(0, Number(rPl[3]) || 0)
            };
            rosMap[dKey] = String(rPl[4] != null ? rPl[4] : '').trim();
          }
          if (Object.keys(plMap).length) {
            saveSetting_(ssPl, { id: 'DAILY_PLANS_JSON', value: JSON.stringify(plMap) });
            saveSetting_(ssPl, { id: 'SHIFT_ROSTER_JSON', value: JSON.stringify(rosMap) });
          }
        }
      } catch (swErr) { swallow_('onEdit', swErr); }
    }
    bumpDataRev_();
  } catch (swErr) { swallow_('onEdit', swErr); }
}

function isStaffActiveVal_(val) {
  if (val === false) return false;
  var s = String(val == null || val === '' ? 'да' : val).trim().toLowerCase();
  return s !== 'нет' && s !== 'false' && s !== '0' && s !== 'no' && s !== 'off';
}

function getPublicStaffDto_(ss, nocache) {
  var rev = getDataRev_();
  var shStaff = ss ? ss.getSheetByName('Сотрудники') : null;
  var staffCount = shStaff ? shStaff.getLastRow() : 0;
  var cacheKey = 'pub_staff_' + SERVER_VERSION + '_' + ACTIVE_SHOP_ID_ + '_' + rev + '_' + staffCount;
  if (!nocache && rev && rev !== '0') {
    var cached = cacheGetJsonChunked_(cacheKey);
    if (cached && Array.isArray(cached.staff)) {
      return Object.assign({}, cached, {
        serverTime: Utilities.formatDate(new Date(), getAppTimeZone_(), 'HH:mm'),
        serverDate: isoDate_(),
        serverTs: Date.now()
      });
    }
  }
  var map = getSettingsMap_(ss);
  var loc = (!map.LOCATION || map.LOCATION === 'Кофейня №1') ? 'ILLY' : map.LOCATION;
  var safeStaff = [];
  if (shStaff && shStaff.getLastRow() > 1) {
    var rows = shStaff.getDataRange().getValues();
    for (var i = 1; i < rows.length; i++) {
      var r = rows[i];
      var nm = String(r[1] || '').trim();
      if (!nm) continue;
      if (!isStaffActiveVal_(r[4])) continue;
      safeStaff.push({
        name: nm,
        role: String(r[2] || 'Бариста').trim(),
        active: true
      });
    }
  }
  var dto = {
    ok: true,
    v: 55,
    rev: rev,
    shopId: ACTIVE_SHOP_ID_,
    serverVersion: SERVER_VERSION,
    specVersion: SPEC_VERSION_V97,
    location: loc,
    staff: safeStaff,
    serverTime: Utilities.formatDate(new Date(), getAppTimeZone_(), 'HH:mm'),
    serverDate: isoDate_(),
    serverTs: Date.now(),
    requiresAuthForDetails: true
  };
  if (rev && rev !== '0') {
    cachePutJsonChunked_(cacheKey, dto, 600);
  }
  return dto;
}

function doGet(e) {
  try {
    var p = (e && e.parameter) || {};
    var action = p.action || 'get_checklists';
    var shopCtx = resolveShopContext_(p);
    var ss = shopCtx.ss;
    if (action === 'get_rev') {
      var curRev = getDataRev_(shopCtx.shopId);
      return jsonOut_({
        ok: true,
        rev: curRev,
        shopId: shopCtx.shopId,
        serverDate: isoDate_(),
        serverTs: Date.now(),
        serverVersion: SERVER_VERSION,
        specVersion: SPEC_VERSION_V97,
        api: 2
      });
    }
    if (action === 'version') return jsonOut_({ ok: true, serverVersion: SERVER_VERSION, specVersion: SPEC_VERSION_V97, baseVersion: 'v94.1', api: 2, actions: ['auth_login', 'auth_logout', 'setup_initial_credentials', 'staff_bootstrap', 'change_staff_pin', 'change_admin_pin', 'delta_sync', 'save_checklist_blocks', 'update_incident', 'delete_incident', 'sales_reconciliation_v54', 'save_checklist_draft', 'dashboard', 'report', 'admin', 'create_shop', 'network_summary'] });
    if (action === 'admin' || action === 'dashboard' || action === 'report') return jsonOut_({ ok: false, error: 'METHOD_NOT_ALLOWED: Используйте POST для защищённых запросов (' + action + ')' });

    // 1. Быстрый публичный pre-login запрос (v101.0.0): читает только Настройки (LOCATION) + Сотрудники и кэшируется по DATA_REV + shopId
    if (action === 'get_checklists') {
      return jsonOut_(getPublicStaffDto_(ss, p.nocache === '1' || p.nocache === 'true'));
    }

    // 2. Все защищённые действия принимаются строго через POST (токены в URL запрещены)
    return jsonOut_({ ok: false, error: 'METHOD_NOT_ALLOWED: Используйте POST для защищённых запросов (' + action + ')' });
  } catch (err) {
    logError_(null, 'doGet', err);
    return jsonOut_({ ok: false, error: String((err && err.message) || err) });
  } finally {
    ACTIVE_SHOP_ID_ = 'illy_main';
    ACTIVE_SHOP_SS_ = null;
    ACTIVE_SHOP_STATE_CACHE_ = null;
  }
}

var STAFF_OR_ADMIN_ACTIONS_ = {
  staff_bootstrap: true,
  delta_sync: true,
  submit_checklist: true,
  submit_cash: true,
  batch_submit_cash: true,
  upload_photo: true,
  ack_announcement: true,
  save_checklist_draft: true,
  toggle_personal_task: true,
  bind_telegram_user: true,
  save_nomenclature_rule: true,
  add_expiry_item: true,
  dispose_expiry_item: true,
  save_task: true,
  report_standalone_incident: true,
  handover_shift: true,
  staff_checkin: true,
  staff_checkout: true,
  save_staff_notif_prefs: true,
  log_good_deed_status: true
};

function doPost(e) {
  var lock = LockService.getScriptLock();
  var hasLock = false;
  var pendingAlerts = [];
  var ss = null;
  var body = {};
  var action = '';
  var actorSess = null;
  var shopCtx = null;
  try {
    body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    action = String(body.action || '').trim();
    shopCtx = resolveShopContext_(body);
    ss = shopCtx.ss;

    // 1. Публичные действия входа/выхода (выполняются без удержания глобальной блокировки)
    if (action === 'auth_login') {
      return jsonOut_(handleAuthLogin_(ss, body));
    }
    if (action === 'auth_logout') {
      return jsonOut_(handleAuthLogout_(body));
    }
    if (action === 'change_staff_pin') {
      try {
        lock.waitLock(15000);
        hasLock = true;
      } catch (lockErr) {
        return jsonOut_({ ok: false, error: 'SERVER_BUSY', retryable: true, message: 'Сервер занят, повторите запрос через пару секунд.' });
      }
      return jsonOut_(changeStaffPin_(ss, body));
    }
    if (action === 'change_admin_pin') {
      try {
        lock.waitLock(15000);
        hasLock = true;
      } catch (lockErr) {
        return jsonOut_({ ok: false, error: 'SERVER_BUSY', retryable: true, message: 'Сервер занят, повторите запрос через пару секунд.' });
      }
      return jsonOut_(changeAdminPin_(ss, body));
    }
    if (action === 'setup_initial_credentials') {
      try {
        lock.waitLock(15000);
        hasLock = true;
      } catch (lockErr) {
        return jsonOut_({ ok: false, error: 'SERVER_BUSY', retryable: true, message: 'Сервер занят, повторите запрос через пару секунд.' });
      }
      return jsonOut_(setupInitialCredentials_(ss, body));
    }

    // 2. Обязательная проверка сессии и роли ДО проверки идемпотентности (v100.0.0)
    var managerAllowed = {
      admin: 1, dashboard: 1, save_task: 1, save_tasks_batch: 1, delete_task: 1, reorder_tasks: 1, reorder_task: 1,
      save_checklist_blocks: 1, extend_deadline: 1, clear_deadline_extension: 1,
      update_incident: 1, save_inventory: 1, restock_inventory: 1,
      writeoff_inventory: 1, delete_inventory: 1, submit_inventory_audit: 1,
      save_foodcost_meta: 1, review_checklist_photo: 1, save_ttk: 1, delete_ttk: 1
    };
    if (STAFF_OR_ADMIN_ACTIONS_[action]) {
      if (action === 'save_task') {
        if (String(body.id || '') === '__SYS_CONFIG_V19__' || String(body.title || '') === '__SYS_SYNC__') {
          actorSess = requireAdminOrStaffSession_(ss, body);
        } else {
          actorSess = requireAdminOrManagerSession_(ss, body);
        }
      } else if (action === 'staff_bootstrap' || action === 'batch_submit_cash' || action === 'save_staff_notif_prefs' || action === 'delta_sync') {
        actorSess = requireAdminOrStaffSession_(ss, body);
      } else {
        var tokCheck = String(body.sessionToken || '').trim();
        var peekSess = tokCheck ? getServerSession_(tokCheck) : null;
        if (peekSess && peekSess.role === 'manager' && (action === 'upload_photo' || action === 'submit_checklist' || action === 'report_standalone_incident' || action === 'staff_checkin' || action === 'staff_checkout')) {
          actorSess = peekSess;
        } else {
          actorSess = requireVerifiedStaffSession_(ss, body);
        }
      }
    } else if (managerAllowed[action]) {
      actorSess = requireAdminOrManagerSession_(ss, body);
    } else {
      actorSess = requireAuth_(ss, body, 'admin');
    }

    if (actorSess && (actorSess.role === 'staff' || actorSess.role === 'manager') && actorSess.staffName) {
      if (!body.userName) body.userName = actorSess.staffName;
      if (actorSess.role === 'staff') {
        body.userName = actorSess.staffName;
        body.barista = actorSess.staffName;
      }
    }

    if (actorSess && actorSess.role === 'admin' && PropertiesService.getScriptProperties().getProperty('ADMIN_PIN_CHANGE_REQUIRED') === '1') {
      return jsonOut_({ ok: false, error: 'PIN_CHANGE_REQUIRED: Необходимо сменить временный PIN владельца перед началом работы', pinChangeRequired: true });
    }

    // 3. Read-only запросы и внешние RPC выполняются ДО ensureSheets_/API_OPERATIONS/ScriptLock (максимальная скорость, нет SERVER_BUSY)
    if (action === 'staff_bootstrap') {
      return jsonOut_(buildStaffBootstrapDto_(ss, actorSess, body.sinceTs, body));
    }
    if (action === 'dashboard') {
      var dashPayloadRo = maskSensitiveSettingsInResponse_(getDashboard_(ss, body.date), ss);
      if (actorSess && actorSess.role === 'manager') {
        dashPayloadRo = stripDashboardFinancialsForManager_(dashPayloadRo, actorSess);
      }
      return jsonOut_(dashPayloadRo);
    }
    if (action === 'report') {
      return jsonOut_(maskSensitiveSettingsInResponse_(getReport_(ss, body.from, body.to), ss));
    }
    if (action === 'admin') {
      var admPayloadRo = getAdminCachedRo_(ss, body);
      if (actorSess && actorSess.role === 'manager') {
        admPayloadRo = stripFinancialsForManager_(admPayloadRo, actorSess);
      } else {
        admPayloadRo = Object.assign({}, admPayloadRo, { sessionRole: 'admin' });
      }
      return jsonOut_(admPayloadRo);
    }
    if (action === 'network_summary') {
      return jsonOut_(getNetworkSummary_(shopCtx ? shopCtx.masterSs : ss, body));
    }
    if (action === 'grant_photo_reader_access') {
      return jsonOut_(grantPhotoFolderReaderAccess_(ss, body));
    }
    if (action === 'create_spreadsheet_backup' || action === 'create_server_backup') {
      return jsonOut_(createSpreadsheetBackup_(ss));
    }
    if (action === 'send_telegram_alert') {
      return jsonOut_(sendTelegramServerAlert_(ss, body));
    }
    if (action === 'test_telegram_alert') {
      return jsonOut_(testTelegramAlertV93_(ss, body));
    }
    if (action === 'send_daily_digest') {
      return jsonOut_(sendDailyDigestNow_(ss, body));
    }
    if (action === 'run_checklist_notifications_now') {
      return jsonOut_(checkAndNotifyChecklistWindows_(ss, Object.assign({}, body, { skipLock: true })));
    }

    ensureSheets_(ss);
    var replay = getIdempotentResult_(ss, body, actorSess);
    if (replay) return jsonOut_(replay);

    if (action === 'upload_photo') {
      var upOut = uploadPhotoToDrive_(ss, body, lock);
      return idempotentJsonOut_(ss, body, upOut, actorSess);
    }

    // 4. Предварительная загрузка inline-медиа в Drive для submit_checklist ДО захвата ScriptLock (v100.0.0)
    if (action === 'submit_checklist') {
      validateChecklistPayload_(ss, body);
      prepareChecklistMediaOutsideLock_(ss, body);
    }

    // 5. Короткая критическая секция ТОЛЬКО для операций записи в Google Sheets (без DriveApp/UrlFetchApp внутри)
    if (!hasLock) {
      try {
        lock.waitLock(15000);
        hasLock = true;
      } catch (lockErr) {
        return jsonOut_({ ok: false, error: 'SERVER_BUSY', retryable: true, message: 'Сервер занят, повторите запрос через пару секунд.' });
      }
    }

    // Повторная проверка идемпотентности под блокировкой на случай конкурентного запроса
    var replayLocked = getIdempotentResult_(ss, body, actorSess);
    if (replayLocked) return jsonOut_(replayLocked);
    if (action === 'save_staff_notif_prefs') {
      return idempotentJsonOut_(ss, body, saveStaffNotifPrefs_(ss, body, actorSess), actorSess);
    }

    // Поэлементная дельта-синхронизация (по id и updatedAt, с фильтрацией полей и проверкой владельца)
    if (action === 'delta_sync') {
      return idempotentJsonOut_(ss, body, handleDeltaSync_(ss, body, actorSess), actorSess);
    }

    // Операционные действия терминала бариста (Telegram-уведомления только через pendingAlerts после снятия lock)
    if (action === 'submit_checklist') {
      var resChk = submitChecklist_(ss, body);
      if (body.isLate) {
        pendingAlerts.push({
          type: 'overdue',
          text: '⏰ ПРОСРОЧКА ЧЕК-ЛИСТА\nБлок: ' + escapeTgHtml_(body.block || '') + '\nСотрудник: ' + escapeTgHtml_(body.userName || 'Бариста') + '\nДедлайн: ' + escapeTgHtml_(body.deadline || '')
        });
      }
      var newIncList = (resChk && Array.isArray(resChk.createdIncidents)) ? resChk.createdIncidents : [];
      newIncList.forEach(function(x) {
        var phUrl = String(x.photo_url || x.photoUrl || x.photo || '').trim();
        var msgLines = [
          '🚨 <b>ПРОБЛЕМА ПО ЧЕК-ЛИСТУ</b>',
          '📋 Блок: <b>' + escapeTgHtml_(String(body.block || '')).slice(0, 100) + '</b>',
          '🔧 Участок: ' + escapeTgHtml_(String(x.title || '').slice(0, 150)),
          '👤 Сотрудник: ' + escapeTgHtml_(String(body.userName || 'Бариста')).slice(0, 100),
          '📝 Описание: ' + escapeTgHtml_(String(x.comment || 'Без описания').slice(0, 700))
        ];
        if (phUrl) msgLines.push('📷 <a href="' + escapeTgHtml_(phUrl) + '">Открыть фото на Google Диске</a>');
        pendingAlerts.push({
          type: 'incident',
          force: true,
          targetPage: 'owner.html',
          buttonText: '🛠 Открыть поломки в дашборде',
          text: msgLines.join('\n')
        });
      });
      if (resChk && resChk.weeklyDigestAlert) {
        pendingAlerts.push(resChk.weeklyDigestAlert);
        delete resChk.weeklyDigestAlert;
      }
      return idempotentJsonOut_(ss, body, resChk, actorSess);
    }
    if (action === 'submit_cash') {
      validateCashPayload_(ss, body);
      return idempotentJsonOut_(ss, body, submitCash_(ss, body, pendingAlerts), actorSess);
    }
    if (action === 'batch_submit_cash') return idempotentJsonOut_(ss, body, batchSubmitCash_(ss, body, pendingAlerts), actorSess);
    if (action === 'ack_announcement') return idempotentJsonOut_(ss, body, ackAnnouncement_(ss, body), actorSess);
    if (action === 'save_checklist_draft') return idempotentJsonOut_(ss, body, saveChecklistDraft_(ss, body), actorSess);
    if (action === 'toggle_personal_task') return idempotentJsonOut_(ss, body, togglePersonalTask_(ss, body), actorSess);
    if (action === 'bind_telegram_user') return idempotentJsonOut_(ss, body, bindTelegramUser_(ss, body), actorSess);
    if (action === 'save_nomenclature_rule') return idempotentJsonOut_(ss, body, saveNomenclatureRule_(ss, body), actorSess);
    if (action === 'add_expiry_item') return idempotentJsonOut_(ss, body, addExpiryItem_(ss, body), actorSess);
    if (action === 'dispose_expiry_item') return idempotentJsonOut_(ss, body, disposeExpiryItem_(ss, body), actorSess);
    if (action === 'save_task' && (String(body.id || '') === '__SYS_CONFIG_V19__' || String(body.title || '') === '__SYS_SYNC__')) {
      return idempotentJsonOut_(ss, body, saveTask_(ss, body, actorSess), actorSess);
    }
    if (action === 'handover_shift') {
      return idempotentJsonOut_(ss, body, handoverShift_(ss, body, actorSess), actorSess);
    }
    if (action === 'staff_checkin') {
      var ciName = String((actorSess && actorSess.staffName) || body.staffName || body.userName || '').trim();
      return idempotentJsonOut_(ss, body, markStaffOnShift_(ss, ciName, body.tgId || '', body.source || 'Терминал'), actorSess);
    }
    if (action === 'staff_checkout') {
      var coName = String((actorSess && actorSess.staffName) || body.staffName || body.userName || '').trim();
      return idempotentJsonOut_(ss, body, markStaffOffShift_(ss, coName), actorSess);
    }
    if (action === 'log_good_deed_status') {
      return idempotentJsonOut_(ss, body, logGoodDeedStatus_(ss, body, actorSess), actorSess);
    }
    if (action === 'report_standalone_incident') {
      var resInc = reportIncident_(ss, body);
      var incPh = String(body.photoUrl || body.photo_url || body.photo || '').trim();
      var prio = String(body.priority || 'Терпит').trim();
      var prioIcon = prio.indexOf('Срочно') >= 0 ? '🔴' : (prio.indexOf('Важно') >= 0 ? '🟡' : '🟢');
      var incLines = [
        '🚨 <b>НОВЫЙ ИНЦИДЕНТ / ПОЛОМКА</b> ' + prioIcon + ' <b>' + escapeTgHtml_(prio) + '</b>',
        '🔧 Участок: <b>' + escapeTgHtml_(body.step || body.zone || 'Оборудование') + '</b>',
        '📝 Описание: ' + escapeTgHtml_(body.text || body.comment || 'Без описания'),
        '👤 Сообщил: ' + escapeTgHtml_(body.userName || body.who || 'Бариста'),
        '🛠 Ответственный: ' + escapeTgHtml_(body.responsible || 'Администратор')
      ];
      if (incPh) incLines.push('📷 <a href="' + escapeTgHtml_(incPh) + '">Открыть фото на Google Диске</a>');
      pendingAlerts.push({
        type: 'incident',
        force: true,
        targetPage: 'owner.html',
        buttonText: '🛠 Открыть инцидент в дашборде',
        text: incLines.join('\n')
      });
      return idempotentJsonOut_(ss, body, resInc, actorSess);
    }

    if (action === 'switch_shop_location') return idempotentJsonOut_(ss, body, saveShopLocation_(ss, body), actorSess);
    if (action === 'save_telegram_credentials' || action === 'save_telegram_settings') {
      return idempotentJsonOut_(ss, body, saveTelegramSettingsV93_(ss, body), actorSess);
    }
    if (action === 'save_task') {
      var taskActor = (actorSess && actorSess.role === 'manager')
        ? { role: 'manager', staffName: actorSess.staffName || 'Управляющий' }
        : { role: 'admin', staffName: 'Администратор' };
      return idempotentJsonOut_(ss, body, saveTask_(ss, body, taskActor), actorSess);
    }
    if (action === 'delete_task') return idempotentJsonOut_(ss, body, deleteTask_(ss, body), actorSess);
    if (action === 'save_tasks_batch') return idempotentJsonOut_(ss, body, saveTasksBatch_(ss, body), actorSess);
    if (action === 'reorder_tasks' || action === 'reorder_task') {
      return idempotentJsonOut_(ss, body, (action === 'reorder_task' ? reorderTask_(ss, body) : reorderTasks_(ss, body)), actorSess);
    }
    if (action === 'admin_cash') return idempotentJsonOut_(ss, body, submitCash_(ss, body, pendingAlerts), actorSess);
    if (action === 'delete_cash') return idempotentJsonOut_(ss, body, deleteCash_(ss, body), actorSess);
    if (action === 'add_expense') { validateExpensePayload_(ss, body); return idempotentJsonOut_(ss, body, addExpense_(ss, body), actorSess); }
    if (action === 'update_expense') return idempotentJsonOut_(ss, body, updateExpense_(ss, body), actorSess);
    if (action === 'delete_expense') return idempotentJsonOut_(ss, body, deleteExpense_(ss, body), actorSess);
    if (action === 'resolve_incident') return idempotentJsonOut_(ss, body, updateIncident_(ss, { id: body.id, status: 'Решена', actor: body.actor || 'Администратор' }), actorSess);
    if (action === 'update_incident') return idempotentJsonOut_(ss, body, updateIncident_(ss, body), actorSess);
    if (action === 'delete_incident') return idempotentJsonOut_(ss, body, deleteIncident_(ss, body), actorSess);
    if (action === 'save_setting') return idempotentJsonOut_(ss, body, saveSettingSecure_(ss, body), actorSess);
    if (action === 'save_all_settings' && body.items) {
      return idempotentJsonOut_(ss, body, saveAllSettings_(ss, body.items), actorSess);
    }
    if (action === 'extend_deadline') return idempotentJsonOut_(ss, body, extendDeadline_(ss, body), actorSess);
    if (action === 'clear_deadline_extension') return idempotentJsonOut_(ss, body, extendDeadline_(ss, Object.assign({}, body, { clear: true })), actorSess);
    if (action === 'save_block_windows') return idempotentJsonOut_(ss, body, saveBlockWindows_(ss, body), actorSess);
    if (action === 'save_announcement') return idempotentJsonOut_(ss, body, saveAnnouncement_(ss, body), actorSess);
    if (action === 'delete_announcement') return idempotentJsonOut_(ss, body, deleteAnnouncement_(ss, body), actorSess);
    if (action === 'save_staff') return idempotentJsonOut_(ss, body, saveStaff_(ss, body), actorSess);
    if (action === 'delete_staff') return idempotentJsonOut_(ss, body, deleteStaff_(ss, body), actorSess);
    if (action === 'save_ttk') return idempotentJsonOut_(ss, body, saveTtk_(ss, body), actorSess);
    if (action === 'delete_ttk') return idempotentJsonOut_(ss, body, deleteTtk_(ss, body), actorSess);
    if (action === 'save_shift_roster') return idempotentJsonOut_(ss, body, saveShiftRoster_(ss, body), actorSess);
    if (action === 'save_checklist_blocks') return idempotentJsonOut_(ss, body, saveChecklistBlocks_(ss, body), actorSess);
    if (action === 'add_checklist_block') return idempotentJsonOut_(ss, body, addChecklistBlock_(ss, body), actorSess);
    if (action === 'delete_checklist_block') return idempotentJsonOut_(ss, body, deleteChecklistBlock_(ss, body), actorSess);
    if (action === 'save_daily_plans') return idempotentJsonOut_(ss, body, saveDailyPlans_(ss, body), actorSess);
    if (action === 'save_daily_overrides') return idempotentJsonOut_(ss, body, saveDailyOverrides_(ss, body), actorSess);
    if (action === 'issue_staff_reset_code') return idempotentJsonOut_(ss, body, issueStaffResetCode_(ss, body), actorSess);
    if (action === 'save_staff_pins') return idempotentJsonOut_(ss, body, saveStaffPins_(ss, body), actorSess);
    if (action === 'save_good_deed') return idempotentJsonOut_(ss, body, saveGoodDeed_(ss, body), actorSess);
    if (action === 'delete_good_deed') return idempotentJsonOut_(ss, body, deleteGoodDeed_(ss, body), actorSess);
    if (action === 'save_service_audit') return idempotentJsonOut_(ss, body, saveServiceAudit_(ss, body), actorSess);
    if (action === 'delete_service_audit') return idempotentJsonOut_(ss, body, deleteServiceAudit_(ss, body), actorSess);
    if (action === 'sync_all_to_sheet') return idempotentJsonOut_(ss, body, syncAllToSheet_(ss, body), actorSess);
    if (action === 'restock_inventory' || action === 'save_inventory' || action === 'writeoff_inventory') return idempotentJsonOut_(ss, body, saveInventory_(ss, body, pendingAlerts), actorSess);
    if (action === 'delete_inventory') return idempotentJsonOut_(ss, body, deleteInventory_(ss, body), actorSess);
    if (action === 'save_shop') return idempotentJsonOut_(ss, body, saveShopLocation_(ss, body), actorSess);
    if (action === 'setup_autonomous_triggers') return idempotentJsonOut_(ss, body, setupAutonomousTriggers_(ss), actorSess);
    if (action === 'submit_adjustment') return idempotentJsonOut_(ss, body, submitAdjustment_(ss, body, actorSess), actorSess);
    if (action === 'save_payroll_rate') return idempotentJsonOut_(ss, body, savePayrollRate_(ss, body), actorSess);
    if (action === 'review_checklist_photo') return idempotentJsonOut_(ss, body, reviewChecklistPhoto_(ss, body, pendingAlerts), actorSess);
    if (action === 'save_foodcost_meta') return idempotentJsonOut_(ss, body, saveFoodCostMeta_(ss, body), actorSess);
    if (action === 'submit_inventory_audit') return idempotentJsonOut_(ss, body, submitInventoryAudit_(ss, body, actorSess, pendingAlerts), actorSess);
    if (action === 'save_shops') return idempotentJsonOut_(ss, body, saveShops_(shopCtx ? shopCtx.masterSs : ss, body), actorSess);
    if (action === 'create_shop') return idempotentJsonOut_(ss, body, createShopShard_(shopCtx ? shopCtx.masterSs : ss, body), actorSess);
    if (action === 'archive_old_logs') return idempotentJsonOut_(ss, body, archiveOldLogs_(ss, body), actorSess);
    if (action === 'send_discipline_summary') return idempotentJsonOut_(ss, body, sendDisciplineSummary_(ss, body.scope || 'day', body), actorSess);

    return idempotentJsonOut_(ss, body, { ok: false, error: 'UNKNOWN_ACTION: Неизвестное действие API: ' + action }, actorSess);
  } catch (err) {
    logError_(ss, 'doPost:' + action, err, { action: action });
    return idempotentJsonOut_(ss, body, { ok: false, error: String((err && err.message) || err) }, actorSess);
  } finally {
    ACTIVE_SHOP_ID_ = 'illy_main';
    ACTIVE_SHOP_SS_ = null;
    ACTIVE_SHOP_STATE_CACHE_ = null;
    if (hasLock) {
      try { SpreadsheetApp.flush(); } catch (swErr) { swallow_('doPost', swErr); }
      try { lock.releaseLock(); } catch (swErr) { swallow_('doPost', swErr); }
    }
    if (pendingAlerts.length && ss) {
      for (var aIdx = 0; aIdx < pendingAlerts.length; aIdx++) {
        try { sendTelegramServerAlert_(ss, pendingAlerts[aIdx]); } catch (swErr) { swallow_('doPost', swErr); }
      }
    }
  }
}


/* =========================================================================
   МОДУЛЬ СТРОГОЙ СЕРВЕРНОЙ ВАЛИДАЦИИ, STAFF-СЕССИЙ И GOOGLE DRIVE (v23)
   ========================================================================= */

function newId_(prefix) {
  return String(prefix || 'ID') + '-' + Utilities.getUuid().slice(0, 8);
}

function isValidIsoDate_(str) {
  var s = String(str || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  var d = new Date(s + 'T12:00:00Z');
  return !isNaN(d.getTime());
}

function validateFiniteNumber_(val, minVal, maxVal, fieldName) {
  var n = Number(val);
  if (val === '' || val === null || typeof val === 'boolean' || !isFinite(n) || isNaN(n) || n < minVal || n > maxVal) {
    throw new Error('VALIDATION_FAILED: Некорректное числовое значение поля «' + fieldName + '» (допустимо от ' + minVal + ' до ' + maxVal + ')');
  }
  return n;
}

function resolveVerifiedStaffSession_(ss, body) {
  var tok = String((body && body.sessionToken) || '').trim();
  if (tok && tok.indexOf('st_') === 0 && tok.indexOf('st_local_') !== 0) {
    var sess = getServerSession_(tok);
    if (sess && sess.role === 'staff' && sess.staffName) {
      if (PropertiesService.getScriptProperties().getProperty('PIN_CHANGE_REQUIRED_' + sess.staffName) === '1') {
        throw new Error('PIN_CHANGE_REQUIRED: Сотруднику «' + sess.staffName + '» необходимо сменить временный PIN-код');
      }
      body.userName = sess.staffName;
      if (!body.barista) body.barista = sess.staffName;
      return sess;
    }
    if (!body.staffPinHash && !body.pinHash && !body.pin) {
      throw new Error('STAFF_AUTH_REQUIRED: Сессия сотрудника истекла или недействительна — войдите заново по персональному PIN-коду');
    }
  }
  var tgId = String((body && (body.tgUserId || body.tgId)) || '').trim();
  if (tgId && body && body.tgInitData) {
    var hmacCheckSession = verifyTelegramInitDataHmac_(body.tgInitData, false, TG_LOGIN_MAX_AGE_SEC);
    if (hmacCheckSession && hmacCheckSession.ok && String(hmacCheckSession.tgUserId || '') === tgId) {
      var bindings = getJsonProp_('COFFEE_TG_USER_BINDINGS_JSON', {});
      if (bindings && bindings[tgId] && bindings[tgId].staffName) {
        if (PropertiesService.getScriptProperties().getProperty('PIN_CHANGE_REQUIRED_' + bindings[tgId].staffName) === '1') {
          throw new Error('PIN_CHANGE_REQUIRED: Сотруднику «' + bindings[tgId].staffName + '» необходимо сменить временный PIN-код');
        }
        body.userName = bindings[tgId].staffName;
        if (!body.barista) body.barista = bindings[tgId].staffName;
        return { role: 'staff', staffName: bindings[tgId].staffName, verifiedByTgId: true };
      }
    }
  }
  // P0-2: Сырой PIN в обычных действиях запрещён — требуется подтверждённая сессия сотрудника
  throw new Error('STAFF_AUTH_REQUIRED: Операция отклонена — требуется подтверждённая серверная сессия сотрудника (sessionToken)');
}
function requireAdminOrStaffSession_(ss, body) {
  var tok = String((body && body.sessionToken) || '').trim();
  if (tok && tok.indexOf('st_') === 0 && tok.indexOf('st_local_') !== 0) {
    var s = getServerSession_(tok);
    if (s && s.role === 'admin') {
      return { role: 'admin', staffName: String((body && (body.barista || body.userName)) || 'Администратор') };
    }
  }
  return requireVerifiedStaffSession_(ss, body);
}

function requireVerifiedStaffSession_(ss, body) {
  var sess = resolveVerifiedStaffSession_(ss, body);
  if (!sess) {
    throw new Error('STAFF_AUTH_REQUIRED: Операция отклонена — требуется подтверждённая серверная сессия сотрудника (sessionToken) или персональная подпись PIN (staffPinHash)');
  }
  return sess;
}

function counterDeltaServer_(prev, cur) {
  if (prev === null || prev === undefined || prev === '' || cur === null || cur === undefined || cur === '') return null;
  var p = Math.round(Number(prev)), c = Math.round(Number(cur));
  if (!isFinite(p) || !isFinite(c) || p < 0 || c < 0) return null;
  if (p < 1000 && c < 1000) return c >= p ? (c - p) : ((1000 - p) + c);
  return c >= p ? (c - p) : null;
}

function classifyCoffeeServer_(name) {
  var n = String(name || '').toLowerCase().replace(/ё/g, 'е').replace(/[«»"'`]/g, '').replace(/\s+/g, ' ').trim();
  if (!n) return 'non_coffee';
  var excl = [/молоко/, /сироп/, /альтернативн/, /сливки/, /чай/, /какао/, /шоколад/, /маршмеллоу/, /кола/, /спрайт/, /фанта/, /вода/, /минеральн/, /пина\s*колада/, /стимер/, /лимонад/, /чизкейк/, /эклер/, /десерт/, /фрукт/, /стикер/, /круассан/, /торт/];
  for (var i = 0; i < excl.length; i++) { if (excl[i].test(n)) return 'non_coffee'; }
  var cof = [/американо/, /эспрессо/, /капучино/, /латте/, /лате/, /flat\s*white/, /флэт\s*уайт/, /мокко/, /мокка/, /длинный черный/, /лонг блэк/, /(?:^|\s)раф(?:\s|$|\()/, /доппио/, /ристретто/, /макиато/, /кортадо/, /айс\s*латте/, /ice\s*latte/, /кофе\s*по/];
  for (var j = 0; j < cof.length; j++) { if (cof[j].test(n)) return 'coffee'; }
  return 'review';
}

function validateCashPayload_(ss, b) {
  if (!b || typeof b !== 'object') throw new Error('VALIDATION_FAILED: Пустой запрос кассы');
  var dt = String(b.date || isoDate_()).trim();
  if (!isValidIsoDate_(dt)) throw new Error('VALIDATION_FAILED: Некорректный формат даты кассы (' + dt + '), ожидается YYYY-MM-DD');
  validateFiniteNumber_(b.cash != null ? b.cash : 0, 0, 1000000, 'Наличные');
  validateFiniteNumber_(b.card != null ? b.card : 0, 0, 1000000, 'Безнал');
  validateFiniteNumber_(b.checks != null ? b.checks : 0, 0, 10000, 'Чеки');
  validateFiniteNumber_(b.writeoff != null ? b.writeoff : (b.writeOffs != null ? b.writeOffs : 0), 0, 50000, 'Списания (руб.)');
  if (b.writeoffShots != null && b.writeoffShots !== '') {
    validateFiniteNumber_(b.writeoffShots, 0, 5000, 'Списания кофе (порций)');
  }
  if (b.writeoffShotsBreakdown && typeof b.writeoffShotsBreakdown === 'object') {
    ['staff', 'promo', 'check', 'other'].forEach(function(bk) {
      var bv = b.writeoffShotsBreakdown[bk];
      if (bv != null && bv !== '') validateFiniteNumber_(bv, 0, 2000, 'Списание шотов (' + bk + ')');
    });
  }
  if (b.grinderHouseCounter != null && b.grinderHouseCounter !== '') {
    validateFiniteNumber_(b.grinderHouseCounter, 0, 999999, 'Счётчик гриндера «Хаус»');
  }
  if (b.grinderSecondCounter != null && b.grinderSecondCounter !== '') {
    validateFiniteNumber_(b.grinderSecondCounter, 0, 999999, 'Счётчик 2-го гриндера');
  }
  if (b && b._ownerBatchAuthorized) requireAdminOrStaffSession_(ss, b); else requireVerifiedStaffSession_(ss, b);
  return true;
}

function validateChecklistPayload_(ss, b) {
  if (!b || typeof b !== 'object') throw new Error('VALIDATION_FAILED: Пустой запрос чек-листа');
  var blk = String(b.block || '').trim();
  if (!blk || blk.length > 80) throw new Error('VALIDATION_FAILED: Не указан блок чек-листа');
  if (b.items != null && !Array.isArray(b.items)) throw new Error('VALIDATION_FAILED: Поле items должно быть массивом');
  requireVerifiedStaffSession_(ss, b);
  return true;
}

function validateExpensePayload_(ss, b) {
  if (!b || typeof b !== 'object') throw new Error('VALIDATION_FAILED: Пустой запрос расхода');
  var dt = String(b.date || isoDate_()).trim();
  if (!isValidIsoDate_(dt)) throw new Error('VALIDATION_FAILED: Некорректный формат даты расхода (' + dt + ')');
  validateFiniteNumber_(b.amount, 0.01, 5000000, 'Сумма расхода');
  var cat = String(b.category || '').trim();
  if (!cat || cat.length > 120) throw new Error('VALIDATION_FAILED: Не указана статья расхода');
  return true;
}

function uploadPhotoToDrive_(ss, body, lockOpt) {
  requireVerifiedStaffSession_(ss, body);
  var dataUri = String((body && (body.dataUri || body.photo || body.base64)) || '').trim();
  if (!dataUri) {
    return { ok: false, error: 'VALIDATION_FAILED: Пустые данные медиафайла (ожидается base64 dataUri)' };
  }
  var m = /^data:(image\/(?:jpeg|png|webp)|video\/(?:mp4|webm|quicktime|x-matroska))(?:;[^;]+)*;base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUri);
  if (!m) {
    return { ok: false, error: 'VALIDATION_FAILED: Допустимы только изображения JPEG/PNG/WEBP или видео MP4 в base64' };
  }
  var mimeType = m[1];
  var b64Data = String(m[2] || '').replace(/\s+/g, '');
  var MAX_MEDIA_BYTES = 8 * 1024 * 1024;
  var b64Pad = (b64Data.slice(-2) === '==') ? 2 : (b64Data.slice(-1) === '=' ? 1 : 0);
  var approxMediaBytes = Math.floor(b64Data.length * 3 / 4) - b64Pad;
  if (approxMediaBytes > MAX_MEDIA_BYTES) {
    return { ok: false, error: 'VALIDATION_FAILED: Размер медиафайла превышает лимит 8 МБ' };
  }
  try {
    var props = PropertiesService.getScriptProperties();
    var folderId = props.getProperty('DRIVE_MEDIA_FOLDER_ID') || '';
    var folder = null;
    if (folderId) {
      try { folder = DriveApp.getFolderById(folderId); } catch (_) { folder = null; }
    }
    if (!folder) {
      var iter = DriveApp.getFoldersByName('Coffee_ERP_Photos');
      if (!iter.hasNext()) iter = DriveApp.getFoldersByName('Кофейня — Медиаархив Смен');
      folder = iter.hasNext() ? iter.next() : DriveApp.createFolder('Coffee_ERP_Photos');
      props.setProperty('DRIVE_MEDIA_FOLDER_ID', folder.getId());
    }
    var ext = mimeType.indexOf('png') >= 0 ? 'png' : (mimeType.indexOf('webp') >= 0 ? 'webp' : (mimeType.indexOf('mp4') >= 0 ? 'mp4' : (mimeType.indexOf('webm') >= 0 ? 'webm' : 'jpg')));
    var staff = String((body && body.userName) || 'Бариста').replace(/[^a-zA-Zа-яА-Я0-9_-]/g, '_');
    var blk = String((body && body.block) || 'Смена').replace(/[^a-zA-Zа-яА-Я0-9_-]/g, '_');
    var fname = isoDate_() + '_' + blk + '_' + staff + '_' + Date.now() + '.' + ext;
    var decoded = Utilities.base64Decode(b64Data);
    if (decoded && decoded.length > MAX_MEDIA_BYTES) {
      return { ok: false, error: 'VALIDATION_FAILED: Размер медиафайла превышает лимит 8 МБ' };
    }
    var blob = Utilities.newBlob(decoded, mimeType, fname);
    var file = folder.createFile(blob);
    try { applySecureDriveFileSharingV82_(file); } catch (swErr) { swallow_('uploadPhotoToDrive_', swErr); }
    var retentionDays = Number(props.getProperty('MEDIA_RETENTION_DAYS') || 90);
    var expiresAt = isoDate_(new Date(Date.now() + retentionDays * 86400000));
    var isVideoMedia = /^video\//i.test(mimeType);
    var previewUrl = 'https://drive.google.com/file/d/' + file.getId() + '/preview';
    var directMediaUrl = isVideoMedia
      ? previewUrl
      : ('https://drive.google.com/thumbnail?id=' + file.getId() + '&sz=w1200');
    var lockedHere = false;
    if (lockOpt) {
      try { lockOpt.waitLock(15000); lockedHere = true; } catch (swErr) { swallow_('uploadPhotoToDrive_', swErr); }
    }
    try {
      var shM = ss.getSheetByName('Медиафайлы');
      if (!shM) {
        shM = ss.insertSheet('Медиафайлы');
        shM.appendRow(safeRow_(['FileID', 'Дата', 'Сотрудник', 'Блок', 'Размер байт', 'Хранить до', 'URL']));
      }
      shM.appendRow(safeRow_([file.getId(), isoDate_(), body.userName || 'Бариста', body.block || '', decoded.length, expiresAt, directMediaUrl]));
    } finally {
      if (lockedHere && lockOpt) {
        try { lockOpt.releaseLock(); } catch (swErr) { swallow_('uploadPhotoToDrive_', swErr); }
      }
    }
    return { ok: true, mediaId: file.getId(), fileId: file.getId(), mediaType: isVideoMedia ? 'video' : 'image', url: directMediaUrl, previewUrl: previewUrl, viewUrl: file.getUrl(), expiresAt: expiresAt };
  } catch (driveErr) {
    return { ok: false, error: 'DRIVE_UPLOAD_ERROR: ' + String((driveErr && driveErr.message) || driveErr) };
  }
}

function setupInitialCredentials_(ss, body) {
  var props = PropertiesService.getScriptProperties();
  var existingAdminHash = props.getProperty('ADMIN_PIN_HASH') || '';
  if (existingAdminHash) {
    requireAuth_(ss, body, 'admin');
  } else {
    // P0-3: Запрещаем анонимный захват свежей установки через публичный API без одноразового кода из ScriptProperties
    var expectedSetupCode = String(props.getProperty('INITIAL_SETUP_CODE') || '').trim();
    var providedSetupCode = String((body && body.setupCode) || '').trim();
    if (!expectedSetupCode || !providedSetupCode || providedSetupCode !== expectedSetupCode) {
      throw new Error('SETUP_CODE_REQUIRED: Первичная настройка через API требует одноразовый INITIAL_SETUP_CODE в ScriptProperties (или запустите INITIAL_SETUP_WITH_RANDOM_PIN в редакторе Apps Script)');
    }
  }
  var rawAdminInput = String((body && body.newAdminPin) || '').trim();
  if (!existingAdminHash && !rawAdminInput) {
    throw new Error('VALIDATION_FAILED: Необходимо задать PIN владельца (4–12 цифр)');
  }
  if (rawAdminInput) {
    var adminPinCheck = validateNewPin_(rawAdminInput, 'admin');
    if (!adminPinCheck.ok) {
      throw new Error(adminPinCheck.error);
    }
    var newAdminHash = hashPinV2_(rawAdminInput);
    props.setProperty('ADMIN_PIN_HASH', newAdminHash);
    props.setProperty('ADMIN_PIN_CHANGE_REQUIRED', '0');
    if (!existingAdminHash) {
      try { props.deleteProperty('INITIAL_SETUP_CODE'); } catch (swErr) { swallow_('setupInitialCredentials_', swErr); }
    }
    saveSetting_(ss, { id: 'ADMIN_PIN', value: '••' });
  }
  if (body && body.staffPins && typeof body.staffPins === 'object') {
    var shSt = ss ? ss.getSheetByName('Сотрудники') : null;
    var stRows = (shSt && shSt.getLastRow() > 1) ? shSt.getDataRange().getValues() : [];
    var existingNames = {};
    for (var si = 1; si < stRows.length; si++) {
      var nmRow = String(stRows[si][1] || '').trim();
      if (nmRow) existingNames[nmRow] = true;
    }
    Object.keys(body.staffPins).forEach(function(sName) {
      if (!existingNames[sName]) return;
      var pVal = String(body.staffPins[sName] || '').trim();
      if (pVal && /^\d{4,12}$/.test(pVal)) {
        var normH = hashPinV2_(pVal);
        props.setProperty('STAFF_PIN_HASH_' + sName, normH);
        props.setProperty('PIN_CHANGE_REQUIRED_' + sName, '0');
        for (var rIdx = 1; rIdx < stRows.length; rIdx++) {
          if (String(stRows[rIdx][1] || '').trim().toLowerCase() === String(sName).trim().toLowerCase()) {
            shSt.getRange(rIdx + 1, 6).setValue('••');
            break;
          }
        }
      }
    });
  }
  props.setProperty('FACTORY_PINS_DISABLED', '1');
  appendAudit_(ss, 'Администратор', 'Первичная настройка безопасности (Production Lock)', 'Заводские PIN-коды отключены, установлены индивидуальные SHA-256 хеши');
  return { ok: true, factoryPinsDisabled: true };
}

function migrateFactoryPins_(ss) {
  ss = ss || getTargetSpreadsheet_();
  var props = PropertiesService.getScriptProperties();
  var sh = ss ? ss.getSheetByName('Сотрудники') : null;
  var migrated = [];
  if (sh && sh.getLastRow() > 1) {
    var rows = sh.getDataRange().getValues();
    for (var i = 1; i < rows.length; i++) {
      var sName = String(rows[i][1] || '').trim();
      if (!sName) continue;
      var cellPin = String(rows[i][5] != null ? rows[i][5] : '').trim();
      var propH = props.getProperty('STAFF_PIN_HASH_' + sName) || '';
      var isWeakOrFactory = (cellPin && cellPin !== '••' && (/^(\d)\1{3}$/.test(cellPin) || cellPin.length === 4 && Number(cellPin) === 1234)) || !propH;
      if (cellPin && cellPin !== '••') {
        sh.getRange(i + 1, 6).setValue('••');
      }
      if (isWeakOrFactory) {
        props.setProperty('PIN_CHANGE_REQUIRED_' + sName, '1');
        migrated.push(sName);
      }
    }
  }
  var shSet = ss ? ss.getSheetByName('Настройки') : null;
  if (shSet && shSet.getLastRow() > 1) {
    var sRows = shSet.getDataRange().getValues();
    for (var j = 1; j < sRows.length; j++) {
      if (normSetKey_(sRows[j][0]) === 'ADMIN_PIN' && String(sRows[j][1] || '') !== '••') {
        shSet.getRange(j + 1, 2).setValue('••');
      }
    }
  }
  return { ok: true, migratedStaff: migrated };
}

function issueStaffResetCode_(ss, body) {
  var name = String((body && (body.staffName || body.userName)) || '').trim();
  if (!name) throw new Error('VALIDATION_FAILED: Не указано имя сотрудника');
  var staffOk = getStaffPinHash_(ss, name) || (getStaffList_(ss) || []).some(function(x){ return x && String(x.name||'').toLowerCase() === name.toLowerCase(); });
  if (!staffOk) throw new Error('STAFF_NOT_FOUND: Сотрудник «' + name + '» не найден');
  var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + ':' + Date.now());
  var num = ((digest[0] & 0x7f) << 24) | ((digest[1] & 0xff) << 16) | ((digest[2] & 0xff) << 8) | (digest[3] & 0xff);
  var code = String(10000000 + (num % 90000000));
  PropertiesService.getScriptProperties().setProperty('RESET_' + name, JSON.stringify({
    h: sha256Hex_(SALT_V21 + code),
    exp: Date.now() + 60 * 60 * 1000,
    used: false
  }));
  appendAudit_(ss, 'Администратор', 'Выдан одноразовый код сброса PIN', 'Сотрудник: ' + name + ' (срок 60 мин)');
  return { ok: true, staffName: name, resetCode: code, expiresInMinutes: 60 };
}

function consumeStaffResetCode_(name, code) {
  if (!name || !code) return false;
  var props = PropertiesService.getScriptProperties();
  var raw = props.getProperty('RESET_' + name);
  if (!raw) return false;
  try {
    var rec = JSON.parse(raw);
    if (!rec || rec.used || Date.now() > Number(rec.exp || 0)) {
      try { props.deleteProperty('RESET_' + name); } catch (swErr) { swallow_('consumeStaffResetCode_', swErr); }
      return false;
    }
    if (sha256Hex_(SALT_V21 + String(code).trim()) !== rec.h) return false;
    try { props.deleteProperty('RESET_' + name); } catch (swErr) { swallow_('consumeStaffResetCode_', swErr); }
    return true;
  } catch (_) { return false; }
}

function changeAdminPin_(ss, body) {
  var sess = requireAuth_(ss, body, 'admin');
  var oldPin = String((body && (body.oldPin || body.currentPin || body.pin)) || '').trim();
  var newPin = String((body && body.newPin) || '').trim();
  if (!oldPin) {
    throw new Error('PIN_REQUIRED: Укажите текущий PIN владельца');
  }
  verifyOwnerPinServer_(ss, oldPin, 'admin');
  var pinCheck = validateNewPin_(newPin, 'admin');
  if (!pinCheck.ok) {
    throw new Error(pinCheck.error);
  }
  if (newPin === oldPin) {
    throw new Error('VALIDATION_FAILED: Новый PIN должен отличаться от текущего');
  }
  var props = PropertiesService.getScriptProperties();
  props.setProperty('ADMIN_PIN_HASH', hashPinV2_(newPin));
  props.setProperty('ADMIN_PIN_CHANGE_REQUIRED', '0');
  bumpSessionEpoch_('Администратор');
  try { saveSetting_(ss, { id: 'ADMIN_PIN', value: '••' }); } catch (swErr) { swallow_('changeAdminPin_', swErr); }
  var newToken = 'st_' + Utilities.getUuid().replace(/-/g, '') + '_' + sha256Hex_(Utilities.getUuid()).slice(0, 16);
  var newExpiresAt = Date.now() + SESSION_PERSIST_MS;
  saveServerSession_({
    token: newToken,
    role: 'admin',
    staffName: 'Администратор',
    issuedAt: Date.now(),
    expiresAt: newExpiresAt
  });
  appendAudit_(ss, (sess && sess.staffName) || 'Администратор', '🔐 Смена PIN владельца', 'PIN владельца обновлён, предыдущие сессии отозваны');
  return { ok: true, sessionToken: newToken, expiresAt: newExpiresAt, pinChangeRequired: false };
}

function getSessionEpoch_(name) {
  var keyName = String(name || '');
  var cacheKey = 'epoch_' + keyName;
  try {
    var c = CacheService.getScriptCache().get(cacheKey);
    if (c) return Number(c) || 1;
  } catch (_) { /* cache is best-effort */ } // cache is best-effort
  var val = 1;
  try {
    val = Number(PropertiesService.getScriptProperties().getProperty('EPOCH_' + keyName) || '1') || 1;
    try { CacheService.getScriptCache().put(cacheKey, String(val), 300); } catch (_) { /* cache is best-effort */ } // cache is best-effort
  } catch (_) { /* cache is best-effort */ }
  return val;
}

function bumpSessionEpoch_(name) {
  var keyName = String(name || '');
  var props = PropertiesService.getScriptProperties();
  var cur = Number(props.getProperty('EPOCH_' + keyName) || '1') || 1;
  var next = cur + 1;
  props.setProperty('EPOCH_' + keyName, String(next));
  try {
    CacheService.getScriptCache().put('epoch_' + keyName, String(next), 300);
  } catch (_) { /* cache is best-effort */ } // cache is best-effort
  return next;
}

function changeStaffPin_(ss, body) {
  var staffName = String((body && (body.staffName || body.userName)) || '').trim();
  var newPin = String((body && body.newPin) || '').trim();
  if (!staffName) {
    throw new Error('VALIDATION_FAILED: Укажите имя сотрудника');
  }
  var staffPinCheck = validateNewPin_(newPin, 'staff');
  if (!staffPinCheck.ok) {
    throw new Error(staffPinCheck.error);
  }
  var rateKey = 'pinchg_' + staffName;
  checkRateLimit_(rateKey);
  var expHash = getStaffPinHash_(ss, staffName);
  var staffExists = !!expHash || (getStaffList_(ss) || []).some(function(x){ return x && String(x.name||'').toLowerCase() === staffName.toLowerCase(); });
  if (!staffExists) throw new Error('STAFF_NOT_FOUND: Сотрудник «' + staffName + '» не найден');

  var oldPin = String((body && (body.oldPin || body.staffPin || body.pin)) || '').trim();
  var resetCode = String((body && body.resetCode) || '').trim();
  var verified = false;
  if (oldPin && verifyPinStored_(expHash, oldPin)) verified = true;
  if (!verified && resetCode && consumeStaffResetCode_(staffName, resetCode)) verified = true;
  if (!verified) {
    try { requireAuth_(ss, body, 'admin'); verified = true; } catch (swErr) { swallow_('changeStaffPin_', swErr); }
  }
  if (!verified) {
    var left = recordFailedAttempt_(ss, rateKey);
    if (!oldPin && !resetCode && !(body && body.sessionToken)) {
      throw new Error('PIN_REQUIRED: Для смены PIN требуется текущий PIN, код сброса или сессия администратора (осталось попыток: ' + left + ')');
    }
    throw new Error('PIN_INVALID: Неверный текущий PIN или код сброса (осталось попыток: ' + left + ')');
  }
  clearFailedAttempts_(rateKey);
  var props = PropertiesService.getScriptProperties();
  var newHash = hashPinV2_(newPin);
  props.setProperty('STAFF_PIN_HASH_' + staffName, newHash);
  props.setProperty('PIN_CHANGE_REQUIRED_' + staffName, '0');
  bumpSessionEpoch_(staffName);
  var sh = ss ? ss.getSheetByName('Сотрудники') : null;
  if (sh && sh.getLastRow() > 1) {
    var rows = sh.getDataRange().getValues();
    for (var i = 1; i < rows.length; i++) {
      if (String(rows[i][1] || '').trim().toLowerCase() === staffName.toLowerCase()) {
        sh.getRange(i + 1, 6).setValue('••');
        break;
      }
    }
  }
  appendAudit_(ss, staffName, 'Смена персонального PIN-кода', 'Установлен новый индивидуальный PIN');
  bumpDataRev_();
  return { ok: true, staffName: staffName, pinChanged: true, reloginRequired: true };
}

/* =========================================================================
   МОДУЛЬ СЕРВЕРНОЙ БЕЗОПАСНОСТИ: SHA-256, RATE-LIMITING (5 ПОПЫТОК), СЕССИИ
   ========================================================================= */

function sha256Hex_(inputStr) {
  var rawBytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    SALT_V21 + String(inputStr || '').trim(),
    Utilities.Charset.UTF_8
  );
  var out = '';
  for (var i = 0; i < rawBytes.length; i++) {
    var b = rawBytes[i];
    if (b < 0) b += 256;
    var hex = b.toString(16);
    if (hex.length === 1) out += '0';
    out += hex;
  }
  return out;
}


function getOrCreatePinPepper_() {
  var props = PropertiesService.getScriptProperties();
  var pep = props.getProperty('PIN_PEPPER') || '';
  if (!pep) {
    pep = sha256Hex_(Utilities.getUuid() + ':' + Date.now());
    props.setProperty('PIN_PEPPER', pep);
  }
  return pep;
}

function hashPinV2_(pin, saltOpt) {
  var s = String(pin || '').trim();
  if (s.indexOf('v2$') === 0) return s;
  var salt = saltOpt || sha256Hex_(Utilities.getUuid()).slice(0, 16);
  var pep = getOrCreatePinPepper_();
  var h = sha256Hex_(pep + ':' + salt + ':' + s);
  for (var i = 0; i < 25; i++) {
    h = sha256Hex_(pep + ':' + salt + ':' + h);
  }
  return 'v2$25$' + salt + '$' + h;
}

function timingSafeEqualStr_(a, b) {
  var s1 = String(a || '');
  var s2 = String(b || '');
  var diff = s1.length ^ s2.length;
  var len = Math.max(s1.length, s2.length);
  for (var i = 0; i < len; i++) {
    diff |= (s1.charCodeAt(i) || 0) ^ (s2.charCodeAt(i) || 0);
  }
  return diff === 0;
}
function verifyPinStored_(stored, candidateRaw) {
  var st = String(stored || '').trim();
  var cand = String(candidateRaw || '').trim();
  if (!st || !cand) return false;
  // P1-4: Запрещаем передачу сырого 64-hex хеша вместо PIN
  if (/^(sha256:)?[a-f0-9]{64}$/i.test(cand)) return false;
  if (st.indexOf('v2$') === 0) {
    var parts = st.split('$');
    if (parts.length !== 4) return false;
    var recomputed = hashPinV2_(cand, parts[2]);
    return timingSafeEqualStr_(recomputed, st);
  }
  return timingSafeEqualStr_(sha256Hex_(cand), st);
}

function normalizePinHash_(val) {
  var s = String(val || '').trim();
  if (!s) return '';
  if (s.indexOf('sha256:') === 0) return s.slice(7);
  if (/^[a-f0-9]{64}$/i.test(s)) return s.toLowerCase();
  return sha256Hex_(s);
}

function getRateLimitGeneration_() {
  try {
    var gen = PropertiesService.getScriptProperties().getProperty('RL_GEN');
    return gen ? String(gen) : '1';
  } catch (_) {
    return '1';
  }
}

function rateLimitPropKey_(actorKey) {
  var norm = String(actorKey || 'default').trim().toLowerCase();
  return 'RL_V99_' + getRateLimitGeneration_() + '_' + sha256Hex_(norm).slice(0, 24);
}

function rateLimitGlobalKey_() {
  return 'RL_V99_' + getRateLimitGeneration_() + '_GLOBAL';
}

function staffExistsInSheet_(ss, rawName) {
  var clean = String(rawName || '').trim();
  if (!clean || !ss) return false;
  var low = clean.toLowerCase();
  try {
    var list = getStaffList_(ss) || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i] && String(list[i].name || '').trim().toLowerCase() === low) {
        return true;
      }
    }
  } catch (swErr) { swallow_('staffExistsInSheet_', swErr); }
  return false;
}

function canonicalStaffName_(ss, rawName) {
  var clean = String(rawName || '').trim();
  if (!clean || !ss) return clean;
  var low = clean.toLowerCase();
  try {
    var list = getStaffList_(ss) || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i] && String(list[i].name || '').trim().toLowerCase() === low) {
        return String(list[i].name).trim();
      }
    }
  } catch (swErr) { swallow_('canonicalStaffName_', swErr); }
  return clean;
}

function isManagerRoleName_(roleStr) {
  var rLow = String(roleStr || '').trim().toLowerCase();
  return rLow.indexOf('управляющ') >= 0 || rLow.indexOf('шеф') >= 0 || rLow === 'manager';
}

function checkRateLimit_(actorKey) {
  var cache = CacheService.getScriptCache();
  var key = rateLimitPropKey_(actorKey);
  var raw = null;
  try { raw = cache.get(key); } catch (_) { /* cache is best-effort */ }
  var state = { count: 0, strikes: 0, lockedUntil: 0 };
  if (raw) {
    try { state = JSON.parse(raw) || state; } catch (_) { /* cache is best-effort */ }
  }
  var now = Date.now();
  if (state.lockedUntil && now < state.lockedUntil) {
    var secLeft = Math.ceil((state.lockedUntil - now) / 1000);
    throw new Error('RATE_LIMIT: Превышено число попыток ввода PIN. Подождите ' + secLeft + ' сек.');
  }
  if (state.lockedUntil && now >= state.lockedUntil) {
    state.lockedUntil = 0;
    state.count = 0;
  }
  // N-01: Глобальный лимит применяется только к входу персонала (владелец admin не блокируется анонимным перебором)
  var isOwnerActor = String(actorKey || '').trim().toLowerCase() === 'admin';
  if (!isOwnerActor) {
    try {
      var gRaw = cache.get(rateLimitGlobalKey_());
      if (gRaw) {
        var gSt = JSON.parse(gRaw);
        if (gSt && gSt.lockedUntil && now < gSt.lockedUntil) {
          var gSec = Math.ceil((gSt.lockedUntil - now) / 1000);
          throw new Error('RATE_LIMIT: Превышен общий лимит попыток входа. Подождите ' + gSec + ' сек.');
        }
      }
    } catch (gErr) {
      if (String(gErr && gErr.message || gErr).indexOf('RATE_LIMIT') >= 0) throw gErr;
    }
  }
  return { cache: cache, key: key, state: state };
}

function recordFailedAttempt_(ss, actorKey) {
  var rl = checkRateLimit_(actorKey);
  rl.state.count = (rl.state.count || 0) + 1;
  var isOwnerActor = String(actorKey || '').trim().toLowerCase() === 'admin';
  // P1-2: Владелец защищён длинным PIN (6–12 цифр, P2-1) и блокировкой до 15 мин (10 попыток), чтобы анонимный DoS не закрывал вход на час
  var ADMIN_MAX_PIN_ATTEMPTS = 10;
  var ADMIN_ESCALATIONS_SEC = [60, 300, 900];
  var STAFF_ESCALATIONS_SEC = [60, 300, 900, 3600];
  var maxAtt = isOwnerActor ? ADMIN_MAX_PIN_ATTEMPTS : ((typeof MAX_PIN_ATTEMPTS !== 'undefined' && MAX_PIN_ATTEMPTS) ? MAX_PIN_ATTEMPTS : 5);
  // N-01: Глобальный счётчик считает только существующих сотрудников (порог 60 неудач за 10 мин -> блок 5 мин)
  if (!isOwnerActor) {
    try {
      var gKey = rateLimitGlobalKey_();
      var gRaw = rl.cache.get(gKey);
      var gSt = gRaw ? (JSON.parse(gRaw) || { count: 0, lockedUntil: 0 }) : { count: 0, lockedUntil: 0 };
      if (gSt.lockedUntil && Date.now() >= gSt.lockedUntil) { gSt.count = 0; gSt.lockedUntil = 0; }
      gSt.count = (gSt.count || 0) + 1;
      if (gSt.count >= 60) gSt.lockedUntil = Date.now() + 300000;
      rl.cache.put(gKey, JSON.stringify(gSt), 600);
    } catch (_) { /* cache is best-effort */ }
  }

  if (rl.state.count >= maxAtt) {
    rl.state.strikes = (rl.state.strikes || 0) + 1;
    var escalations = isOwnerActor ? ADMIN_ESCALATIONS_SEC : STAFF_ESCALATIONS_SEC;
    var lockSec = escalations[Math.min(rl.state.strikes - 1, escalations.length - 1)];
    rl.state.lockedUntil = Date.now() + (lockSec * 1000);
    try { rl.cache.put(rl.key, JSON.stringify(rl.state), Math.max(lockSec + 300, 3600)); } catch (_) { /* cache is best-effort */ }
    appendAudit_(ss, String(actorKey || 'Неизвестный'), '🚨 Блокировка входа (Brute-Force)', 'Попыток: ' + rl.state.count + ', блокировка на ' + Math.round(lockSec / 60) + ' мин. (уровень ' + rl.state.strikes + ')');
    try {
      sendTelegramServerAlert_(ss, {
        type: 'security',
        text: '🚨 <b>Попытка перебора PIN</b>\nСубъект: ' + escapeTgHtml_(String(actorKey || 'unknown')) + '\nБлокировка: ' + Math.round(lockSec / 60) + ' мин. (активные сессии владельца не затронуты)'
      });
    } catch (swErr) { swallow_('recordFailedAttempt_', swErr); }
    throw new Error('RATE_LIMIT: Введено ' + maxAtt + ' неверных PIN подряд. Вход заблокирован на ' + Math.round(lockSec / 60) + ' мин.');
  } else {
    try { rl.cache.put(rl.key, JSON.stringify(rl.state), 3600); } catch (_) { /* cache is best-effort */ }
    return Math.max(0, maxAtt - rl.state.count);
  }
}

function clearFailedAttempts_(actorKey) {
  try {
    CacheService.getScriptCache().remove(rateLimitPropKey_(actorKey));
  } catch (_) { /* cache is best-effort */ }
}

function RESET_RATE_LIMITS() {
  return resetRateLimits_();
}

function resetRateLimits_() {
  var props = PropertiesService.getScriptProperties();
  var all = props.getProperties() || {};
  var cleared = 0;
  Object.keys(all).forEach(function(k) {
    if (k.indexOf('RL_V97_') === 0) {
      props.deleteProperty(k);
      cleared++;
    }
  });
  // N-01: Инкрементируем поколение RL_GEN — мгновенно сбрасывает все кэш-ключи лимитов и глобальную блокировку
  var curGen = parseInt(props.getProperty('RL_GEN') || '1', 10);
  if (isNaN(curGen) || curGen < 1) curGen = 1;
  var nextGen = String(curGen + 1);
  props.setProperty('RL_GEN', nextGen);
  return { ok: true, cleared: cleared, generation: nextGen };
}

function getConfiguredOwnerPinHash_(ss) {
  var props = PropertiesService.getScriptProperties();
  var propHash = props.getProperty('ADMIN_PIN_HASH') || '';
  if (propHash) return propHash;
  var map = getSettingsMap_(ss);
  var storedRaw = String(map.ADMIN_PIN || '').trim();
  if (storedRaw && storedRaw.indexOf('••') === -1) {
    var migrated = normalizePinHash_(storedRaw);
    props.setProperty('ADMIN_PIN_HASH', migrated);
    saveSetting_(ss, { id: 'ADMIN_PIN', value: '••' });
    return migrated;
  }
  return '';
}

function verifyOwnerPinServer_(ss, candidatePinOrHash, actorKey) {
  checkRateLimit_(actorKey || 'admin');
  var expectedHash = getConfiguredOwnerPinHash_(ss);
  if (!expectedHash) {
    throw new Error('SETUP_REQUIRED: Первичная настройка — задайте PIN владельца (4–8 цифр)');
  }
  var isMatch = !!candidatePinOrHash && verifyPinStored_(expectedHash, candidatePinOrHash);
  if (isMatch && String(expectedHash).indexOf('v2$') !== 0 && /^\d{4,12}$/.test(String(candidatePinOrHash).trim())) {
    try { PropertiesService.getScriptProperties().setProperty('ADMIN_PIN_HASH', hashPinV2_(String(candidatePinOrHash).trim())); } catch (swErr) { swallow_('verifyOwnerPinServer_', swErr); }
  }

  if (!isMatch) {
    var left = recordFailedAttempt_(ss, actorKey || 'admin');
    throw new Error('PIN_REQUIRED: Неверный код доступа владельца (осталось попыток: ' + left + ')');
  }
  clearFailedAttempts_(actorKey || 'admin');
  return true;
}

function extractNumericTgId_(val) {
  var s = String(val || '').trim();
  if (!s) return '';
  var mParen = /\((?:tg[-_]?)?(-?\d{5,})\)/i.exec(s);
  if (mParen) return mParen[1];
  var stripped = s.replace(/^TG-/i, '').replace(/\s+/g, '');
  if (/^-?\d{5,}$/.test(stripped)) return stripped;
  return '';
}

function normTgNumericId_(val) {
  return extractNumericTgId_(val);
}

function normTgUsername_(val) {
  var s = String(val || '').trim().toLowerCase()
    .replace(/^https?:\/\/(?:www\.)?t\.me\//, '')
    .replace(/^t\.me\//, '');
  var parts = s.split(/[\s(\/?]+/).filter(Boolean);
  for (var i = 0; i < parts.length; i++) {
    var tok = parts[i].replace(/^@+/, '');
    if (tok && !/^-?\d{5,}$/.test(tok) && !/^tg-\d+$/i.test(tok)) {
      return tok;
    }
  }
  return '';
}

function findStaffByTelegramId_(ss, tgIdRaw, tgUsernameRaw) {
  var num = extractNumericTgId_(tgIdRaw);
  var uname = normTgUsername_(tgUsernameRaw);
  if (!num && !uname) return null;
  var list = getStaffList_(ss);
  var activeByName = {};
  for (var i = 0; i < list.length; i++) {
    var s = list[i];
    if (!s || !isStaffActiveVal_(s.active)) continue;
    activeByName[String(s.name || '').trim().toLowerCase()] = s;
    if (num && extractNumericTgId_(s.tgId) === num) return s;
    var sHandle = normTgUsername_(s.tgId);
    if (uname && sHandle && sHandle === uname) return s;
  }
  var binds = getJsonProp_('COFFEE_TG_USER_BINDINGS_JSON', {});
  var bKeys = Object.keys(binds || {});
  for (var j = 0; j < bKeys.length; j++) {
    var bVal = binds[bKeys[j]];
    var bTg = (bVal && typeof bVal === 'object') ? extractNumericTgId_(bVal.tgId || bVal.id || bKeys[j]) : extractNumericTgId_(bVal);
    var bUserRaw = (bVal && typeof bVal === 'object') ? (bVal.tgUsername || bVal.username || '') : String(bVal || '');
    var bUser = normTgUsername_(bUserRaw);
    var bName = (bVal && typeof bVal === 'object' && bVal.staffName) ? String(bVal.staffName) : String(bKeys[j]);
    if ((num && bTg === num) || (uname && bUser && bUser === uname)) {
      var foundActive = activeByName[bName.trim().toLowerCase()];
      if (foundActive) return foundActive;
    }
  }
  return null;
}

function handleAuthLogin_(ss, body) {
  var reqIntent = String(body.role || 'admin').trim().toLowerCase();
  var role = (reqIntent === 'admin') ? 'admin' : 'staff';
  var staffName = String(body.staffName || body.name || (role === 'admin' ? 'Администратор' : '')).trim();
  var tgCand = String(body.tgId || body.rawTgId || '').trim();
  var autoLoggedIn = false;
  var matchedTgId = '';

  // v100.0.0: auth_login НЕ захватывает глобальный ScriptLock (устраняет ложные SERVER_BUSY при параллельном входе 2-5 устройств)
  if (reqIntent === 'admin') {
    var adminKey = 'admin';
    var pinInput = String(body.pin || '').trim();
    checkRateLimit_(adminKey);
    var expectedOwnerHash = getConfiguredOwnerPinHash_(ss);
    var isOwnerMatch = !!(expectedOwnerHash && pinInput && verifyPinStored_(expectedOwnerHash, pinInput));
    if (isOwnerMatch) {
      clearFailedAttempts_(adminKey);
      if (String(expectedOwnerHash).indexOf('v2$') !== 0 && /^\d{4,12}$/.test(pinInput)) {
        try { PropertiesService.getScriptProperties().setProperty('ADMIN_PIN_HASH', hashPinV2_(pinInput)); } catch (swErr) { swallow_('handleAuthLogin_', swErr); }
      }
      role = 'admin';
      staffName = 'Администратор';
    } else {
      var mgrMatch = pinInput ? findManagerByPin_(ss, pinInput) : null;
      if (mgrMatch) {
        if (PropertiesService.getScriptProperties().getProperty('PIN_CHANGE_REQUIRED_' + mgrMatch.name) === '1') {
          throw new Error('PIN_CHANGE_REQUIRED: Сотруднику «' + mgrMatch.name + '» необходимо сменить временный PIN-код');
        }
        checkRateLimit_('manager_' + mgrMatch.name.toLowerCase());
        clearFailedAttempts_('manager_' + mgrMatch.name.toLowerCase());
        role = 'manager';
        staffName = mgrMatch.name;
      } else {
        if (!expectedOwnerHash) {
          throw new Error('SETUP_REQUIRED: Первичная настройка — задайте PIN владельца (6–12 цифр)');
        }
        var leftAdm = recordFailedAttempt_(ss, adminKey);
        throw new Error('PIN_REQUIRED: Неверный код доступа владельца (осталось попыток: ' + leftAdm + ')');
      }
    }
  } else if (reqIntent === 'manager') {
    var mgrPin = String(body.pin || '').trim();
    if (!mgrPin) {
      throw new Error('PIN_REQUIRED: Введите PIN-код управляющего');
    }
    if (staffName && staffName !== 'Администратор') {
      if (!staffExistsInSheet_(ss, staffName)) {
        throw new Error('AUTH_INVALID_PIN: Неверный PIN-код управляющего');
      }
      staffName = canonicalStaffName_(ss, staffName);
      var mgrActorKey = 'manager_' + staffName.toLowerCase();
      checkRateLimit_(mgrActorKey);
      var stMgrRow = (getStaffList_(ss) || []).filter(function(x) {
        return x && String(x.name || '').trim().toLowerCase() === staffName.toLowerCase();
      })[0];
      if (!stMgrRow || !isStaffActiveVal_(stMgrRow.active) || !isManagerRoleName_(stMgrRow.role)) {
        throw new Error('FORBIDDEN: Сотрудник не является активным управляющим');
      }
      if (PropertiesService.getScriptProperties().getProperty('PIN_CHANGE_REQUIRED_' + staffName) === '1') {
        throw new Error('PIN_CHANGE_REQUIRED: Сотруднику «' + staffName + '» необходимо сменить временный PIN-код');
      }
      var expMgrHash = getStaffPinHash_(ss, staffName);
      if (!expMgrHash || !verifyPinStored_(expMgrHash, mgrPin)) {
        var leftM = recordFailedAttempt_(ss, mgrActorKey);
        throw new Error('PIN_INVALID: Неверный PIN управляющего (осталось попыток: ' + leftM + ')');
      }
      clearFailedAttempts_(mgrActorKey);
      role = 'manager';
    } else {
      checkRateLimit_('manager');
      var matchedMgr = findManagerByPin_(ss, mgrPin);
      if (!matchedMgr) {
        var leftMgr = recordFailedAttempt_(ss, 'manager');
        throw new Error('PIN_INVALID: Неверный PIN управляющего (осталось попыток: ' + leftMgr + ')');
      }
      if (PropertiesService.getScriptProperties().getProperty('PIN_CHANGE_REQUIRED_' + matchedMgr.name) === '1') {
        throw new Error('PIN_CHANGE_REQUIRED: Сотруднику «' + matchedMgr.name + '» необходимо сменить временный PIN-код');
      }
      clearFailedAttempts_('manager');
      role = 'manager';
      staffName = matchedMgr.name;
    }
  } else {
    // Ветка сотрудника: роль определяется ТОЛЬКО сервером; универсальный бэкдор '1234' удалён (1A)
    role = 'staff';
    if ((body.autoLogin || (!body.pin && !body.pinHash)) && (tgCand || body.tgUsername || body.initData || body.tgInitData)) {
      var rawInitData = String(body.initData || body.tgInitData || '').trim();
      var hmacRes = verifyTelegramInitDataHmac_(rawInitData, false, TG_LOGIN_MAX_AGE_SEC);
      if (!hmacRes || !hmacRes.ok) {
        throw new Error('TG_AUTH_INVALID: Подпись Telegram WebApp недействительна (' + String((hmacRes && hmacRes.reason) || 'INVALID') + ')');
      }
      var tgCandNum = extractNumericTgId_(tgCand);
      if (tgCandNum && hmacRes.tgUserId && extractNumericTgId_(hmacRes.tgUserId) !== tgCandNum) {
        throw new Error('TG_AUTH_MISMATCH: Telegram ID в запросе не совпадает с подписанным initData');
      }
      // Используем ТОЛЬКО верифицированные поля hmacRes (без недоверенного body.tgUsername)
      var tgStaff = findStaffByTelegramId_(ss, hmacRes.tgUserId, hmacRes.tgUsername || '');
      if (!tgStaff) {
        throw new Error('TG_STAFF_NOT_FOUND: Сотрудник с этим Telegram ID или @username не найден или отключён');
      }
      staffName = tgStaff.name;
      matchedTgId = String(hmacRes.tgUserId || extractNumericTgId_(tgStaff.tgId) || '');
      autoLoggedIn = true;
    } else {
      if (!staffName) {
        throw new Error('VALIDATION_FAILED: Выберите сотрудника из списка');
      }
      if (!staffExistsInSheet_(ss, staffName)) {
        throw new Error('AUTH_INVALID_PIN: Неверный PIN-код сотрудника');
      }
      staffName = canonicalStaffName_(ss, staffName);
      var actorKey = 'staff_' + staffName.toLowerCase();
      var pinCandidate = String(body.pin || '').trim();
      if (!pinCandidate) {
        throw new Error('PIN_REQUIRED: Введите персональный PIN-код сотрудника');
      }
      checkRateLimit_(actorKey);
      var spAuth = PropertiesService.getScriptProperties();
      var stMatchRow = (getStaffList_(ss) || []).filter(function(x) {
        return x && String(x.name || '').trim().toLowerCase() === staffName.toLowerCase();
      })[0];
      if (!stMatchRow || !isStaffActiveVal_(stMatchRow.active)) {
        throw new Error('STAFF_DISABLED: Сотрудник «' + staffName + '» отключён');
      }
      if (spAuth.getProperty('PIN_CHANGE_REQUIRED_' + staffName) === '1') {
        throw new Error('PIN_CHANGE_REQUIRED: Сотруднику «' + staffName + '» необходимо сменить временный PIN-код');
      }
      var expectedStaffHash = getStaffPinHash_(ss, staffName);
      var pinMatched = !!(expectedStaffHash && pinCandidate && verifyPinStored_(expectedStaffHash, pinCandidate));
      if (!pinMatched) {
        var left = recordFailedAttempt_(ss, actorKey);
        throw new Error('PIN_INVALID: Неверный PIN или сотрудник не найден (осталось попыток: ' + left + ')');
      }
      clearFailedAttempts_(actorKey);
      if (expectedStaffHash && String(expectedStaffHash).indexOf('v2$') !== 0 && /^\d{4,12}$/.test(pinCandidate)) {
        try { spAuth.setProperty('STAFF_PIN_HASH_' + staffName, hashPinV2_(pinCandidate)); } catch (swErr) { swallow_('handleAuthLogin_', swErr); }
      }
      // Обычный вход по PIN не записывает чужой TG ID устройства в профиль смены
      matchedTgId = extractNumericTgId_(stMatchRow.tgId);
    }
  }

  var token = 'st_' + Utilities.getUuid().replace(/-/g, '') + '_' + sha256Hex_(Utilities.getUuid()).slice(0, 16);
  var expiresAt = Date.now() + SESSION_PERSIST_MS;
  var sessionObj = {
    token: token,
    role: role,
    staffName: staffName,
    tgUserId: autoLoggedIn ? extractNumericTgId_(matchedTgId) : '',
    issuedAt: Date.now(),
    expiresAt: expiresAt
  };
  saveServerSession_(sessionObj);
  if (autoLoggedIn && matchedTgId) {
    var adHash = sha256Hex_(String(body.initData || body.tgInitData || matchedTgId)).slice(0, 10);
    appendAudit_(ss, staffName, '📱 Telegram авто-вход', 'tgId: ' + extractNumericTgId_(matchedTgId) + ', пакет #' + adHash);
  }
  var presence = null;
  if (role !== 'admin' && staffName) {
    presence = markStaffOnShift_(ss, staffName, matchedTgId, autoLoggedIn ? 'Telegram Auto-Login' : 'PIN Login');
  }
  appendAudit_(ss, staffName, autoLoggedIn ? 'Авто-вход сотрудника (Telegram)' : 'Вход в систему по защищённой сессии', 'Роль: ' + role);
  var checkedAt = (presence && presence.checkedInAt) || Utilities.formatDate(new Date(), getAppTimeZone_(), 'HH:mm');
  return {
    ok: true,
    autoLoggedIn: autoLoggedIn,
    sessionToken: token,
    role: role,
    staffName: staffName,
    tgId: matchedTgId,
    onShift: role !== 'admin',
    checkedInAt: checkedAt,
    welcomeMessage: role !== 'admin'
      ? ('Добро пожаловать на смену, ' + staffName + '! Вы отмечены на работе с ' + checkedAt + '.')
      : ('Добро пожаловать, ' + staffName + '!'),
    expiresAt: expiresAt,
    pinChangeRequired: (role === 'admin' && PropertiesService.getScriptProperties().getProperty('ADMIN_PIN_CHANGE_REQUIRED') === '1')
  };
}

function saveServerSession_(sessionObj) {
  if (!sessionObj || !sessionObj.token) return;
  var props = PropertiesService.getScriptProperties();
  var epoch = getSessionEpoch_(sessionObj.staffName || '');
  var stored = {
    role: sessionObj.role,
    staffName: sessionObj.staffName,
    tgUserId: sessionObj.tgUserId || '',
    issuedAt: sessionObj.issuedAt,
    expiresAt: sessionObj.expiresAt,
    epoch: epoch
  };
  var tokHash = sha256Hex_(sessionObj.token);
  try {
    CacheService.getScriptCache().put('sess_' + sessionObj.token, JSON.stringify(stored), SESSION_TTL_SECONDS);
  } catch (_) { /* cache is best-effort */ } // cache is best-effort
  props.setProperty('SESS_' + tokHash, JSON.stringify(stored));
  // P1-3: Ограничиваем число одновременных сессий на один tgUserId (максимум 5, старые вытесняются)
  if (stored.tgUserId) {
    var listKey = 'TG_SESS_LIST_' + normTgNumericId_(stored.tgUserId);
    var curList = [];
    try { curList = JSON.parse(props.getProperty(listKey) || '[]'); } catch (_) { curList = []; }
    if (!Array.isArray(curList)) curList = [];
    curList.push(sessionObj.token);
    var MAX_TG_SESSIONS = 5;
    while (curList.length > MAX_TG_SESSIONS) {
      var evictedTok = curList.shift();
      if (evictedTok) removeServerSession_(evictedTok);
    }
    props.setProperty(listKey, JSON.stringify(curList));
  }
}

function getServerSession_(token) {
  var tok = String(token || '').trim();
  if (!tok || tok.indexOf('st_') !== 0 || tok.indexOf('st_local_') === 0) return null;
  var props = PropertiesService.getScriptProperties();
  var rec = null;
  try {
    var raw = CacheService.getScriptCache().get('sess_' + tok);
    if (raw) rec = JSON.parse(raw);
  } catch (_) { /* cache is best-effort */ }
  if (!rec) {
    try {
      var rawP = props.getProperty('SESS_' + sha256Hex_(tok));
      if (rawP) {
        rec = JSON.parse(rawP);
        if (rec && rec.expiresAt > Date.now()) {
          var ttlLeft = Math.max(60, Math.floor((rec.expiresAt - Date.now()) / 1000));
          CacheService.getScriptCache().put('sess_' + tok, JSON.stringify(rec), Math.min(SESSION_TTL_SECONDS, ttlLeft));
        }
      }
    } catch (_) { /* cache is best-effort */ }
  }
  if (!rec || rec.expiresAt <= Date.now()) return null;
  var curEpoch = getSessionEpoch_(rec.staffName || '');
  if ((Number(rec.epoch) || 0) < curEpoch) return null;
  return rec;
}

function removeServerSession_(token) {
  var tok = String(token || '').trim();
  if (!tok) return;
  try { CacheService.getScriptCache().remove('sess_' + tok); } catch (_) { /* cache is best-effort */ }
  try { PropertiesService.getScriptProperties().deleteProperty('SESS_' + sha256Hex_(tok)); } catch (_) { /* cache is best-effort */ }
}

function handleAuthLogout_(body) {
  var tok = String(body.sessionToken || '').trim();
  if (tok) removeServerSession_(tok);
  return { ok: true };
}

function requireAuth_(ss, paramsOrBody, requiredRole) {
  var p = paramsOrBody || {};
  var tok = String(p.sessionToken || '').trim();
  var sess = getServerSession_(tok);
  if (sess) {
    if (requiredRole === 'admin' && sess.role !== 'admin') {
      throw new Error('FORBIDDEN: Требуются права владельца или администратора');
    }
    return sess;
  }
  if (!getConfiguredOwnerPinHash_(ss)) {
    throw new Error('SETUP_REQUIRED: Первичная настройка — задайте PIN владельца (6–12 цифр)');
  }
  // P0-2: Сырой PIN вне auth_login запрещён (исключает обход блокировки перебора)
  throw new Error('PIN_REQUIRED: Сессия недействительна или истекла. Пожалуйста, войдите по коду доступа.');
}

function getStaffPinHash_(ss, staffName) {
  var cleanName = String(staffName || '').trim();
  if (!cleanName) return null;
  var props = PropertiesService.getScriptProperties();
  var sh = ss ? ss.getSheetByName('Сотрудники') : null;
  var rowFound = false;
  var sheetPin = '';
  var rowIndex = -1;
  if (sh && sh.getLastRow() > 1) {
    var rows = sh.getDataRange().getValues();
    for (var i = 1; i < rows.length; i++) {
      var rName = String(rows[i][1] || '').trim();
      var rActive = String(rows[i][4] || 'да').trim().toLowerCase();
      if (rName.toLowerCase() === cleanName.toLowerCase()) {
        rowFound = true;
        rowIndex = i + 1;
        if (rActive === 'нет' || rActive === 'false' || rActive === '0') return null;
        sheetPin = String(rows[i][5] != null ? rows[i][5] : '').trim();
        break;
      }
    }
  }
  var custom = props.getProperty('STAFF_PIN_HASH_' + cleanName);
  if (custom) return custom;
  if (rowFound && sheetPin && sheetPin.indexOf('••') === -1) {
    var norm = normalizePinHash_(sheetPin);
    props.setProperty('STAFF_PIN_HASH_' + cleanName, norm);
    try { sh.getRange(rowIndex, 6).setValue('••'); } catch (swErr) { swallow_('getStaffPinHash_', swErr); }
    return norm;
  }
  return null;
}

/* =========================================================================
   СЕРВЕРНАЯ ИНТЕГРАЦИЯ TELEGRAM (ТОКЕН ХРАНИТСЯ В PROPERTIESSERVICE)
   ========================================================================= */

function saveTelegramCredentials_(ss, body) {
  var props = PropertiesService.getScriptProperties();
  var tok = String(body.tgToken || '').trim();
  var chat = String(body.tgChat || '').trim();
  if (tok && tok.indexOf('••') === -1) {
    props.setProperty('TG_BOT_TOKEN_SECRET', tok);
  }
  if (chat) {
    props.setProperty('TG_CHAT_ID_SECRET', chat);
    saveSetting_(ss, { id: 'TG_CHAT', value: chat });
  }
  // В листе «Настройки» храним только маску, чтобы токен не светился в таблице и браузере
  saveSetting_(ss, { id: 'TG_TOKEN', value: tok ? '•••••••• (хранится на сервере)' : '' });
  appendAudit_(ss, 'Администратор', 'Обновление серверных ключей Telegram', 'Токен сохранён в защищённом хранилище сервера');
  return { ok: true, tgConfigured: !!(props.getProperty('TG_BOT_TOKEN_SECRET')) };
}

function sendTelegramServerAlert_(ss, payload) {
  try {
    var props = PropertiesService.getScriptProperties();
    var map = getSettingsMap_(ss);
    var token = props.getProperty('TG_BOT_TOKEN_SECRET') || '';
    if (!token && map.TG_TOKEN && map.TG_TOKEN.indexOf('••') === -1 && map.TG_TOKEN.indexOf(':') > 0) {
      token = String(map.TG_TOKEN).trim();
      props.setProperty('TG_BOT_TOKEN_SECRET', token);
      saveSetting_(ss, { id: 'TG_TOKEN', value: '•••••••• (хранится на сервере)' });
    }
    var chatRaw = props.getProperty('TG_CHAT_ID_SECRET') || map.TG_CHAT || '';
    if (!token) {
      return { ok: false, skipped: true, reason: 'Telegram-бот не настроен на сервере (нет токена)' };
    }
    var chats = [];
    var targetStaffName = String(payload.targetStaffName || payload.staffName || '').trim();
    if (Array.isArray(payload.chatIds) && payload.chatIds.length) {
      chats = payload.chatIds.map(function(x) { return normTgNumericId_(x) || String(x || '').trim(); }).filter(Boolean);
    } else if (payload.chatId) {
      var singleCid = normTgNumericId_(payload.chatId) || String(payload.chatId || '').trim();
      if (singleCid) chats = [singleCid];
    } else if (targetStaffName) {
      var resolvedStaffChat = resolveStaffTelegramChatId_(ss, targetStaffName);
      if (!resolvedStaffChat) {
        return { ok: false, skipped: true, reason: 'У сотрудника «' + targetStaffName + '» не привязан Telegram ID' };
      }
      chats = [resolvedStaffChat];
    } else if (String(payload.target || '').toLowerCase() === 'all_baristas') {
      chats = (getStaffList_(ss) || [])
        .filter(function(s) { return s && s.active !== false && String(s.active || 'да').toLowerCase() !== 'нет'; })
        .map(function(s) { return normTgNumericId_(s.tgId); })
        .filter(Boolean);
      if (!chats.length) {
        return { ok: false, skipped: true, reason: 'Нет активных бариста с привязанным Telegram ID' };
      }
    } else {
      if (!chatRaw) {
        return { ok: false, skipped: true, reason: 'Не указан Chat ID администратора в настройках Telegram' };
      }
      chats = String(chatRaw).split(/[,;\s]+/).map(function(x) { return x.trim(); }).filter(Boolean);
    }
    var text = String(payload.text || payload.message || '').trim();
    if (!text) return { ok: false, reason: 'Пустой текст уведомления' };

    // Анти-спам дедупликация одинаковых уведомлений (30 мин) без зависимости от Utilities.base64EncodeWebSafe
    if (!payload.force && !payload.skipDedup && payload.dedup !== false) {
      try {
        var rawSig = String(payload.type || 'alert') + '|' + String(payload.block || '') + '|' + text.slice(0, 80);
        var h = 5381;
        for (var hi = 0; hi < rawSig.length; hi++) { h = ((h << 5) + h + rawSig.charCodeAt(hi)) & 0x7fffffff; }
        var dedupKey = 'tg_dedup_' + h.toString(36);
        var cache = CacheService.getScriptCache();
        if (cache && cache.get(dedupKey)) {
          return { ok: true, deduplicated: true, sentTo: 0, totalChats: chats.length };
        }
        if (cache) cache.put(dedupKey, '1', 1800);
      } catch (_) { /* cache is best-effort */ }
    }

    // Автоматически добавляем inline-кнопку перехода в нужный чек-лист или дашборд, если задан WEBAPP_URL (v93.0)
    var sendOpts = Object.assign({}, payload);
    var baseAppUrl = String(payload.webappUrl || map.WEBAPP_URL || '').trim();
    if (baseAppUrl && !sendOpts.reply_markup && !sendOpts.entityId) {
      var rootBase = baseAppUrl.replace(/\/(index|dashboard|owner|admin|barista)\.html(\?.*)?$/i, '').replace(/\/+$/, '');
      var targetUrl = rootBase + '/index.html';
      if (payload.targetPage) {
        targetUrl = rootBase + '/' + String(payload.targetPage).replace(/^\/+/, '');
      } else if (payload.block && targetUrl.indexOf('block=') === -1) {
        targetUrl = rootBase + '/index.html?block=' + encodeURIComponent(String(payload.block));
      }
      var btnObj = { text: payload.buttonText || ('📋 Открыть ' + (payload.block || 'чек-лист')) };
      if (payload.buttonType === 'web_app' && /^https:\/\//i.test(targetUrl)) {
        btnObj.web_app = { url: targetUrl };
      } else {
        btnObj.url = targetUrl;
      }
      sendOpts.reply_markup = { inline_keyboard: [[btnObj]] };
    }

    var sentCount = 0;
    var deliveries = [];
    chats.forEach(function(chatId) {
      var dRes = sendTelegramVerifiedV82_(chatId, text, sendOpts);
      deliveries.push(dRes);
      if (dRes && dRes.ok) sentCount++;
    });
    return { ok: sentCount > 0, sentTo: sentCount, totalChats: chats.length, deliveries: deliveries };
  } catch (e) {
    return { ok: false, error: String(e && e.message || e) };
  }
}

function saveSettingSecure_(ss, body) {
  var nk = normSetKey_(body.id || body.key);
  var val = String(body.value != null ? body.value : '').trim();
  var props = PropertiesService.getScriptProperties();
  if (nk === 'TG_TOKEN') {
    if (val && val.indexOf('••') === -1) {
      props.setProperty('TG_BOT_TOKEN_SECRET', val);
    }
    return saveSetting_(ss, { id: 'TG_TOKEN', value: val ? '•••••••• (хранится на сервере)' : '' });
  }
  if (nk === 'ADMIN_PIN') {
    if (val && val.indexOf('••') === -1) {
      var chkPin = validateNewPin_(val, 'admin');
      if (!chkPin.ok) throw new Error(chkPin.error);
      var pHash = hashPinV2_(val);
      props.setProperty('ADMIN_PIN_HASH', pHash);
      props.setProperty('ADMIN_PIN_CHANGE_REQUIRED', '0');
      bumpSessionEpoch_('Администратор');
      return saveSetting_(ss, { id: 'ADMIN_PIN', value: '••' });
    }
    return { ok: true };
  }
  // Валидация значений параметров по здоровой логике (v90.0)
  var enumLimits = {
    SYNC_MODE: ['realtime', 'balanced', 'economy'],
    THEME_DEFAULT: ['auto', 'light', 'dark'],
    CURRENCY: ['₽', 'MDL', '€', '$'],
    PIN_POLICY: ['personal', 'pin_only', 'tg_strict'],
    TG_ALERTS_MODE: ['all', 'critical', 'off']
  };
  if (enumLimits[nk] && val !== '') {
    if (enumLimits[nk].indexOf(val) === -1) {
      throw new Error('INVALID_SETTING_VALUE: Недопустимое значение для ' + nk + ' (' + val + ')');
    }
  }
  var numLimits = {
    PLAN: [0, 10000000],
    MIN_AVG_CHECK: [0, 100000],
    PLAN_CHECKS: [0, 100000],
    WO_NORM: [0, 100],
    INIT_COUNTER: [0, 10000000],
    CASH_FLOAT: [0, 100000],
    MEDIA_RETENTION_DAYS: [7, 365]
  };
  if (numLimits[nk] && val !== '') {
    var numVal = Number(val.replace(',', '.'));
    if (!isFinite(numVal) || numVal < numLimits[nk][0] || numVal > numLimits[nk][1]) {
      throw new Error('INVALID_SETTING_VALUE: Некорректное значение для ' + nk + ' (' + val + ')');
    }
    body = Object.assign({}, body, { id: nk, value: String(numVal) });
  } else if (/^(OPEN_START|DEADLINE|LC1_START|LC1_DEADLINE|LC2_START|LC2_DEADLINE|DAY_START|DAY_DEADLINE|CLOSE_START|CLOSE_DEADLINE|CASH_START|CASH_DEADLINE)$/.test(nk) && val !== '') {
    if (!/^([01]?\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(val)) {
      throw new Error('INVALID_TIME_FORMAT: Ожидается формат ЧЧ:ММ для ' + nk);
    }
  } else if (/^[=+\-@]/.test(val) && !/^https?:\/\//i.test(val)) {
    body = Object.assign({}, body, { id: nk, value: "'" + val });
  }
  var resSet = saveSetting_(ss, body);
  bumpDataRev_();
  return Object.assign({}, resSet, { rev: getDataRev_() });
}

function validateSettingItem_(item) {
  if (!item || typeof item !== 'object') throw new Error('INVALID_SETTING_ITEM: Пустой элемент настройки');
  var nk = normSetKey_(item.id || item.key);
  if (!nk) throw new Error('INVALID_SETTING_KEY: Не указан ключ настройки');
  var val = String(item.value != null ? item.value : '').trim();
  var enumLimits = {
    SYNC_MODE: ['realtime', 'balanced', 'economy'],
    THEME_DEFAULT: ['auto', 'light', 'dark'],
    CURRENCY: ['₽', 'MDL', '€', '$'],
    PIN_POLICY: ['personal', 'pin_only', 'tg_strict'],
    TG_ALERTS_MODE: ['all', 'critical', 'off']
  };
  if (enumLimits[nk] && val !== '' && enumLimits[nk].indexOf(val) === -1) {
    throw new Error('INVALID_SETTING_VALUE: Недопустимое значение для ' + nk + ' (' + val + ')');
  }
  var numLimits = {
    PLAN: [0, 10000000],
    MIN_AVG_CHECK: [0, 100000],
    PLAN_CHECKS: [0, 100000],
    WO_NORM: [0, 100],
    INIT_COUNTER: [0, 10000000],
    CASH_FLOAT: [0, 100000],
    MEDIA_RETENTION_DAYS: [7, 365]
  };
  if (numLimits[nk] && val !== '') {
    var numVal = Number(val.replace(',', '.'));
    if (!isFinite(numVal) || numVal < numLimits[nk][0] || numVal > numLimits[nk][1]) {
      throw new Error('INVALID_SETTING_VALUE: Некорректное значение для ' + nk + ' (' + val + ')');
    }
  } else if (/^(OPEN_START|DEADLINE|LC1_START|LC1_DEADLINE|LC2_START|LC2_DEADLINE|DAY_START|DAY_DEADLINE|CLOSE_START|CLOSE_DEADLINE|CASH_START|CASH_DEADLINE)$/.test(nk) && val !== '') {
    if (!/^([01]?\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(val)) {
      throw new Error('INVALID_TIME_FORMAT: Ожидается формат ЧЧ:ММ для ' + nk);
    }
  }
  return true;
}

function saveAllSettings_(ss, items) {
  if (!Array.isArray(items)) throw new Error('VALIDATION_FAILED: Ожидается массив items');
  // 1. Предварительная валидация ВСЕХ настроек до начала записи (исключает частичную запись)
  for (var i = 0; i < items.length; i++) {
    validateSettingItem_(items[i]);
  }
  // 2. Снапшот предыдущего состояния листа «Настройки» и секретных свойств для отката при сбое
  var sh = ss.getSheetByName('Настройки');
  var prevRows = sh ? sh.getDataRange().getValues() : null;
  var props = PropertiesService.getScriptProperties();
  var prevTg = props.getProperty('TG_BOT_TOKEN_SECRET');
  var prevPin = props.getProperty('ADMIN_PIN_HASH');
  try {
    for (var j = 0; j < items.length; j++) {
      saveSettingSecure_(ss, items[j]);
    }
    var rev = bumpDataRev_();
    return { ok: true, count: items.length, rev: rev };
  } catch (err) {
    // 3. Откат при неожиданной ошибке записи
    try {
      if (sh && prevRows && prevRows.length) {
        var curLast = sh.getLastRow();
        sh.getRange(1, 1, prevRows.length, prevRows[0].length).setValues(prevRows);
        if (curLast > prevRows.length) {
          sh.getRange(prevRows.length + 1, 1, curLast - prevRows.length, prevRows[0].length).clearContent();
        }
      }
      if (prevTg != null) props.setProperty('TG_BOT_TOKEN_SECRET', prevTg);
      if (prevPin != null) props.setProperty('ADMIN_PIN_HASH', prevPin);
    } catch (rbErr) {
      swallow_('saveAllSettings_.rollback', rbErr);
      throw new Error('SETTINGS_SAVE_AND_ROLLBACK_FAILED: ' + String(err && err.message || err) + ' | rollback: ' + String(rbErr && rbErr.message || rbErr));
    }
    throw err;
  }
}


function sanitizePublicChecklists_(res, ss, sinceTs) {
  // Публичный pre-login ответ (v4.0): строго минимальный набор нефинансовых и неперсональных данных для экрана входа
  var safeStaff = Array.isArray(res.staff) ? res.staff.filter(function(s) {
    if (!s || !String(s.name || '').trim()) return false;
    var act = String(s.active == null || s.active === '' ? 'да' : s.active).trim().toLowerCase();
    return s.active !== false && act !== 'нет' && act !== 'false' && act !== '0' && act !== 'no' && act !== 'off';
  }).map(function(s) {
    return { name: String(s.name).trim(), role: String(s.role || 'Бариста').trim(), active: true };
  }) : [];
  return {
    ok: true,
    v: res.v || 55,
    serverVersion: SERVER_VERSION, specVersion: SPEC_VERSION_V97,
    location: res.location || 'ILLY',
    staff: safeStaff,
    serverTime: res.serverTime,
    serverDate: res.serverDate,
    serverTs: Date.now(),
    requiresAuthForDetails: true
  };
}

function sanitizeLegacyInlinePhoto_(val, maxLen) {
  var s = String(val || '');
  var lim = Math.max(1024, Number(maxLen) || 8192);
  if (s.indexOf('data:image/') === 0 && s.length > lim) return '';
  return s;
}

function sanitizeChecklistPhotosArray_(photosArr, maxLen) {
  if (!Array.isArray(photosArr) || !photosArr.length) return [];
  var lim = Math.max(1024, Number(maxLen) || 8192);
  return photosArr.map(function(ph) {
    if (typeof ph === 'string') {
      if (ph.indexOf('data:image/') === 0 && ph.length > lim) {
        return { step: 'Фото', url: '', legacyInlineOmitted: true };
      }
      return ph;
    }
    if (!ph || typeof ph !== 'object') return ph;
    var u = String(ph.url || ph.dataUrl || ph.src || '');
    if (u.indexOf('data:image/') === 0 && u.length > lim) {
      var copy = Object.assign({}, ph, { url: '', legacyInlineOmitted: true });
      if (copy.dataUrl) copy.dataUrl = '';
      if (copy.src) copy.src = '';
      return copy;
    }
    return ph;
  });
}

function getIncidentsForBootstrap_(ss) {
  var shI = ss ? ss.getSheetByName('Поломки') : null;
  if (!shI || shI.getLastRow() <= 1) return [];
  var rows = shI.getDataRange().getValues();
  var cutoffMs = Date.now() - 30 * 86400000;
  var cutoffIso = isoDate_(new Date(cutoffMs));
  var out = [];
  for (var m = rows.length - 1; m >= 1 && out.length < 150; m--) {
    var ri = rows[m];
    if (!ri[0]) continue;
    var dtStr = fmtIso_(ri[1]);
    var statusStr = String(ri[6] || 'Новая проблема');
    var isClosed = statusStr.toLowerCase().indexOf('реш') >= 0 || statusStr.toLowerCase().indexOf('закр') >= 0;
    if (isClosed && dtStr && dtStr < cutoffIso) continue;
    var hist = [];
    try { hist = JSON.parse(String(ri[11] || '[]')); } catch (swErr) { swallow_('getIncidentsForBootstrap_', swErr); }
    out.push({
      id: String(ri[0]),
      date: dtStr,
      time: fmtTime_(ri[2]),
      step: String(ri[3] || 'Проблема'),
      text: String(ri[4] || ''),
      priority: String(ri[5] || 'Терпит'),
      status: statusStr,
      who: String(ri[7] || 'Бариста'),
      owner: String(ri[8] || 'Администратор'),
      photo: isClosed ? sanitizeLegacyInlinePhoto_(String(ri[9] || ''), 8192) : String(ri[9] || ''),
      incType: String(ri[10] || 'Поломка оборудования'),
      history: hist
    });
  }
  return out;
}

function buildStaffBootstrapDto_(ss, sess, sinceTs, reqBody) {
  var rev = getDataRev_();
  var nocache = !!(reqBody && (reqBody.nocache === true || reqBody.nocache === '1'));
  var cacheKey = 'boot_base_' + SERVER_VERSION + '_' + (typeof ACTIVE_SHOP_ID_ !== 'undefined' ? ACTIVE_SHOP_ID_ : 'illy_main') + '_' + rev;
  var full = (!nocache && rev && rev !== '0') ? cacheGetJsonChunked_(cacheKey) : null;
  if (!full || !Array.isArray(full.tasks)) {
    full = getChecklists_(ss);
    full.incidents = getIncidentsForBootstrap_(ss);
    if (rev && rev !== '0') {
      cachePutJsonChunked_(cacheKey, full, 600);
    }
  }
  var isAdmin = (sess && sess.role === 'admin');
  var staffName = String((sess && sess.staffName) || '').trim();
  var safeStaff = Array.isArray(full.staff) ? full.staff.map(function(s) {
    return {
      id: s.id,
      name: s.name,
      role: s.role,
      shop: s.shop || s.location || 'ILLY',
      location: s.shop || s.location || 'ILLY',
      active: s.active,
      tgId: isAdmin ? (s.tgId || '') : (s.name === staffName ? (s.tgId || '') : '')
    };
  }) : [];

  var filteredDrafts = {};
  var rawDrafts = getJsonProp_('COFFEE_USER_DRAFTS_JSON', full.userDrafts || {});
  Object.keys(rawDrafts).forEach(function(k) {
    var d = rawDrafts[k];
    if (isAdmin || (d && String(d.userName || '').trim() === staffName) || k.indexOf(':' + staffName + ':') >= 0) {
      filteredDrafts[k] = d;
    }
  });

  var filteredActive = {};
  var rawActive = getJsonProp_('COFFEE_USER_ACTIVE_STATE_JSON', full.userActiveState || {});
  Object.keys(rawActive).forEach(function(k) {
    if (isAdmin || k === staffName || k.indexOf(staffName + ':') === 0 || k.indexOf(':' + staffName) >= 0) {
      filteredActive[k] = rawActive[k];
    }
  });

  var filteredPersonal = {};
  var rawPersonal = full.personalTasksDone || {};
  Object.keys(rawPersonal).forEach(function(k) {
    if (isAdmin || k === staffName || k.indexOf(staffName + ':') === 0) {
      filteredPersonal[k] = rawPersonal[k];
    }
  });

  var todayIso = isoDate_();
  var sevenDaysAgoIso = isoDate_(new Date(Date.now() - 7 * 86400000));
  var filteredChecklists = Array.isArray(full.checklists) ? full.checklists.filter(function(c) {
    if (!c) return false;
    return isAdmin || String(c.date || '').slice(0, 10) === todayIso || String(c.who || '').trim() === staffName;
  }).map(function(c) {
    var cDt = String(c.date || '').slice(0, 10);
    if (cDt && cDt < sevenDaysAgoIso && Array.isArray(c.photos) && c.photos.length) {
      return Object.assign({}, c, { photos: sanitizeChecklistPhotosArray_(c.photos, 8192) });
    }
    return c;
  }) : [];

  var safeTtk = Array.isArray(full.ttk) ? full.ttk.map(function(t) {
    return {
      id: t.id,
      category: t.category,
      name: t.name,
      volume: t.volume,
      price: Number(t.price) || 0,
      avgPrice: Number(t.avgPrice != null ? t.avgPrice : t.price) || 0,
      ingredients: t.ingredients,
      recipe: t.recipe,
      serving: t.serving || ''
    };
  }) : [];

  var safeTasks = Array.isArray(full.tasks) ? full.tasks.filter(function(t) {
    return t && String(t.id || '') !== '__SYS_CONFIG_V19__' && String(t.title || '') !== '__SYS_SYNC__';
  }) : [];

  var todayIsoBoot = isoDate_();
  var todayWdBoot = getWeekdayRuV93_(new Date(), getAppTimeZone_());
  var mapBoot = getSettingsMap_(ss);
  var prBoot = getDailyPlansAndRosterFromSheet_(ss, mapBoot) || { dailyPlans: {}, shiftRoster: {} };
  var resolvedShiftBoot = resolveTargetBaristasForDay_(ss, todayWdBoot, prBoot, todayIsoBoot);
  var todayOvBoot = getDailyOverrideForDate_(todayIsoBoot);
  var completedByBlockAndWho = {};
  (Array.isArray(full.checklists) ? full.checklists : []).forEach(function(c) {
    if (!c || String(c.date || '').slice(0, 10) !== todayIsoBoot) return;
    var bNormC = normBlockKey_(c.block);
    var whoC = String(c.who || '').trim();
    if (!bNormC || !whoC) return;
    completedByBlockAndWho[bNormC + '|' + whoC.toLowerCase()] = { date: todayIsoBoot, time: String(c.time || ''), who: whoC, status: String(c.status || 'Выполнено'), isLate: !!c.isLate };
  });
  try {
    Object.keys(rawDrafts || {}).forEach(function(dk) {
      var d = rawDrafts[dk];
      if (!d || d.completed !== true || String(d.date || '').slice(0, 10) !== todayIsoBoot) return;
      var bNormD = normBlockKey_(d.block);
      var whoD = String(d.userName || '').trim();
      if (!bNormD || !whoD) return;
      var ck = bNormD + '|' + whoD.toLowerCase();
      if (!completedByBlockAndWho[ck]) {
        completedByBlockAndWho[ck] = { date: todayIsoBoot, time: '', who: whoD, status: 'Выполнено', isLate: false };
      }
    });
  } catch (swErr) { swallow_('buildStaffBootstrapDto_byWho', swErr); }

  return {
    ok: true,
    v: full.v || 55,
    rev: rev,
    serverVersion: SERVER_VERSION, specVersion: SPEC_VERSION_V97,
    profile: { displayName: staffName, role: sess ? sess.role : 'staff', location: full.location || 'ILLY' },
    location: full.location || 'ILLY',
    photoAll: full.photoAll || 'нет',
    openStart: full.openStart,
    deadline: full.deadline,
    dayStart: full.dayStart,
    dayDeadline: full.dayDeadline,
    closeStart: full.closeStart,
    closeDeadline: full.closeDeadline,
    checklistBlocks: full.checklistBlocks || [],
    deadlineExtensions: full.deadlineExtensions || {},
    dailyOverrides: (function() { var o = {}; o[todayIsoBoot] = todayOvBoot; return o; })(),
    todayShiftStaff: (resolvedShiftBoot.staff || []).map(function(s) { return s.name; }),
    todayDayOff: !!resolvedShiftBoot.dayOff,
    completedByBlockAndWho: completedByBlockAndWho,
    shiftCompletedBlocksToday: (function() {
      var mapDone = {};
      var todayStr = isoDate_();
      (Array.isArray(full.checklists) ? full.checklists : []).forEach(function(c) {
        if (!c || String(c.date || '').slice(0, 10) !== todayStr) return;
        var bName = String(c.block || '').trim();
        if (!bName) return;
        if (bName.toLowerCase() === 'день') bName = 'Лайн Чек 1';
        mapDone[bName] = { date: todayStr, time: String(c.time || ''), who: String(c.who || ''), status: String(c.status || 'Выполнено'), isLate: !!c.isLate };
      });
      try {
        Object.keys(rawDrafts || {}).forEach(function(dk) {
          var d = rawDrafts[dk];
          if (!d || d.completed !== true || String(d.date || '').slice(0, 10) !== todayStr) return;
          var bName = String(d.block || '').trim();
          if (!bName || mapDone[bName]) return;
          mapDone[bName] = { date: todayStr, time: '', who: String(d.userName || ''), status: 'Выполнено', isLate: false };
        });
      } catch (swErr) { swallow_('buildStaffBootstrapDto_', swErr); }
      return mapDone;
    })(),
    globalNotifPrefs: getTgNotifPrefs_(getSettingsMap_(ss)),
    myNotifPrefs: getEffectiveStaffNotifPrefs_(getTgNotifPrefs_(getSettingsMap_(ss)), staffName, getStaffNotifPrefsMap_()),
    announcements: full.announcements || [],
    incidents: Array.isArray(full.incidents) ? full.incidents : getIncidentsForBootstrap_(ss),
    expiryItems: getJsonProp_('COFFEE_EXPIRY_ITEMS_JSON', []),
    staff: safeStaff,
    ttk: safeTtk,
    goodDeeds: full.goodDeeds || [],
    goodDeedsLog: getJsonProp_('COFFEE_GOOD_DEEDS_LOG_JSON', {}),
    standardFlags002: getStandardFlags002_(getSettingsMap_(ss)),
    tasks: safeTasks,
    checklists: filteredChecklists,
    userDrafts: filteredDrafts,
    userActiveState: filteredActive,
    personalTasksDone: filteredPersonal,
    deltas: getDeltasSince_(ss, Number(sinceTs) || 0, sess ? sess.role : 'staff', null, sess),
    staffPresence: getStaffPresenceToday_(ss),
    serverTime: Utilities.formatDate(new Date(), getAppTimeZone_(), 'HH:mm'),
    serverDate: isoDate_(),
    serverTs: Date.now()
  };
}

function maskSensitiveSettingsInResponse_(res, ss) {
  var props = PropertiesService.getScriptProperties();
  var hasTg = !!(props.getProperty('TG_BOT_TOKEN_SECRET'));
  res.tgConfiguredOnServer = hasTg;
  if (Array.isArray(res.settings)) {
    res.settings = res.settings
      .filter(function(s) { return s.id !== 'CLOUD_SYNC_V17'; })
      .map(function(s) {
        if (s.id === 'TG_TOKEN') {
          return { id: 'TG_TOKEN', label: s.label, value: hasTg ? '•••••••• (хранится на сервере)' : '' };
        }
        if (s.id === 'ADMIN_PIN') {
          return { id: 'ADMIN_PIN', label: s.label, value: '' };
        }
        return s;
      });
  }
  return res;
}

/* =========================================================================
   ПОЭЛЕМЕНТНАЯ ДЕЛЬТА-СИНХРОНИЗАЦИЯ (DELTA_SYNC ПО ID И UPDATED_AT)
   ========================================================================= */

var STAFF_DELTA_WHITELIST_ = {
  incidents: true,
  announcements: true,
  checklists: true,
  userDrafts: true
};

var DELTA_TOMBSTONE_TTL_MS_ = 30 * 24 * 60 * 60 * 1000; // 30 дней
var DELTA_MAX_ROWS_ = 20000;

function filterDeltaRecordForRole_(col, rec, actor, sess) {
  if (!rec || typeof rec !== 'object') return {};
  if (sess && sess.role === 'admin') return rec;
  var staffName = String((sess && sess.staffName) || '').trim();
  if (col === 'incidents') {
    return {
      id: rec.id,
      date: rec.date,
      time: rec.time,
      step: rec.step,
      block: rec.block,
      text: rec.text,
      comment: rec.comment,
      responsible: rec.responsible,
      status: rec.status,
      urgency: rec.urgency,
      photoUrl: rec.photoUrl,
      mediaId: rec.mediaId,
      userName: rec.userName || actor,
      updatedAt: rec.updatedAt,
      deleted: !!rec.deleted
    };
  }
  if (col === 'announcements') {
    return {
      id: rec.id,
      title: rec.title,
      text: rec.text,
      date: rec.date,
      active: rec.active,
      readBy: Array.isArray(rec.readBy) ? rec.readBy : [],
      acks: Array.isArray(rec.acks) ? rec.acks : [],
      updatedAt: rec.updatedAt,
      deleted: !!rec.deleted
    };
  }
  if (col === 'checklists') {
    var owner = String(rec.who || rec.userName || actor || '').trim();
    if (staffName && (!owner || owner !== staffName)) return null;
    return {
      id: rec.id,
      date: rec.date,
      time: rec.time,
      block: rec.block,
      who: owner,
      status: rec.status,
      isLate: !!rec.isLate,
      items: Array.isArray(rec.items) ? rec.items : [],
      updatedAt: rec.updatedAt,
      deleted: !!rec.deleted
    };
  }
  if (col === 'userDrafts') {
    var dOwner = String(rec.userName || actor || '').trim();
    if (staffName && dOwner && dOwner !== staffName) return null;
    return {
      id: rec.id,
      date: rec.date,
      userName: dOwner,
      block: rec.block,
      idx: rec.idx,
      startedAt: rec.startedAt,
      answers: Array.isArray(rec.answers) ? rec.answers : [],
      updatedAt: rec.updatedAt,
      deleted: !!rec.deleted
    };
  }
  return null;
}

function handleDeltaSync_(ss, body, sessOpt) {
  var sess = sessOpt || requireVerifiedStaffSession_(ss, body);
  var sh = ss.getSheetByName('ДельтаСинхр');
  if (!sh) {
    sh = ss.insertSheet('ДельтаСинхр');
    sh.appendRow(safeRow_(['Collection', 'RecordID', 'UpdatedAt', 'Deleted', 'Actor', 'PayloadJSON']));
  }
  var incoming = Array.isArray(body.deltas) ? body.deltas : [];
  var rawRows = sh.getDataRange().getValues();
  var headerRow = (rawRows.length > 0 && rawRows[0].length >= 6)
    ? rawRows[0]
    : ['Collection', 'RecordID', 'UpdatedAt', 'Deleted', 'Actor', 'PayloadJSON'];

  var nowMs = Date.now();
  var tombstoneCutoff = nowMs - DELTA_TOMBSTONE_TTL_MS_;
  var dataRows = [];
  var indexMap = {};
  var prunedCount = 0;

  for (var i = 1; i < rawRows.length; i++) {
    var r = rawRows[i];
    if (!r || (!r[0] && !r[1])) continue;
    var rTs = Number(r[2]) || 0;
    var rDel = String(r[3] || '') === '1';
    if (rDel && rTs > 0 && rTs < tombstoneCutoff) {
      prunedCount++;
      continue;
    }
    var rowCopy = [r[0], r[1], rTs, rDel ? '1' : '0', r[4] || '', r[5] || '{}'];
    var key = String(rowCopy[0] || '') + '::' + String(rowCopy[1] || '');
    indexMap[key] = { idx: dataRows.length, updatedAt: rTs, payload: rowCopy[5] };
    dataRows.push(rowCopy);
  }

  var applied = 0;
  incoming.forEach(function(d) {
    if (!d || !d.collection || !d.id) return;
    var colName = String(d.collection || '');
    if (!STAFF_DELTA_WHITELIST_[colName]) {
      if (!sess || sess.role !== 'admin') {
        requireAuth_(ss, body, 'admin');
      }
    }
    if (sess && sess.role !== 'admin') {
      var filteredIn = filterDeltaRecordForRole_(colName, d.record || {}, sess.staffName, sess);
      if (filteredIn === null) {
        throw new Error('FORBIDDEN: Доступ к чужой записи в delta_sync запрещён');
      }
      d.record = filteredIn;
      d.actor = sess.staffName;
    }
    var k = colName + '::' + String(d.id);
    var incTs = Number(d.updatedAt) || nowMs;
    var existing = indexMap[k];

    if (!existing || incTs >= existing.updatedAt) {
      var mergedRecord = d.record || {};
      if (existing && existing.payload) {
        try {
          var prevRec = JSON.parse(String(existing.payload));
          if (Array.isArray(prevRec.readBy) || Array.isArray(mergedRecord.readBy)) {
            var setR = {};
            (prevRec.readBy || []).concat(mergedRecord.readBy || []).forEach(function(n) { if (n) setR[n] = true; });
            mergedRecord.readBy = Object.keys(setR);
          }
          if (Array.isArray(prevRec.acks) || Array.isArray(mergedRecord.acks)) {
            var mapA = {};
            (prevRec.acks || []).concat(mergedRecord.acks || []).forEach(function(a) {
              if (a && a.staff) mapA[a.staff] = a;
            });
            mergedRecord.acks = Object.keys(mapA).map(function(ak) { return mapA[ak]; });
          }
        } catch (swErr) { swallow_('handleDeltaSync_', swErr); }
      }
      var rowVals = [
        colName,
        String(d.id),
        incTs,
        d.deleted ? '1' : '0',
        String(d.actor || body.userName || 'Система'),
        JSON.stringify(mergedRecord)
      ];
      if (existing) {
        dataRows[existing.idx] = rowVals;
        existing.updatedAt = incTs;
        existing.payload = rowVals[5];
      } else {
        indexMap[k] = { idx: dataRows.length, updatedAt: incTs, payload: rowVals[5] };
        dataRows.push(rowVals);
      }
      applied++;
    }
  });

  if (dataRows.length > DELTA_MAX_ROWS_) {
    dataRows = dataRows.slice(dataRows.length - DELTA_MAX_ROWS_);
    prunedCount++;
  }

  var finalSheetRows = [headerRow].concat(dataRows);
  if (applied > 0 || prunedCount > 0) {
    sh.getRange(1, 1, finalSheetRows.length, 6).setValues(finalSheetRows);
    if (rawRows.length > finalSheetRows.length && typeof sh.deleteRows === 'function') {
      try { sh.deleteRows(finalSheetRows.length + 1, rawRows.length - finalSheetRows.length); } catch (swErr) { swallow_('handleDeltaSync_', swErr); }
    }
  }

  var sinceTs = Number(body.sinceTs) || 0;
  return {
    ok: true,
    applied: applied,
    serverTs: Date.now(),
    deltas: getDeltasSince_(ss, sinceTs, sess ? sess.role : 'staff', finalSheetRows, sess)
  };
}

function getDeltasSince_(ss, sinceTs, roleOpt, preloadedRowsOpt, sessOpt) {
  var isAdmin = (roleOpt === 'admin');
  var rows = preloadedRowsOpt;
  if (!rows) {
    var sh = ss.getSheetByName('ДельтаСинхр');
    if (!sh) return [];
    rows = sh.getDataRange().getValues();
  }
  var out = [];
  for (var i = 1; i < rows.length; i++) {
    var col = String(rows[i][0] || '');
    if (!isAdmin && !STAFF_DELTA_WHITELIST_[col]) continue;
    var ts = Number(rows[i][2]) || 0;
    if (ts >= sinceTs) {
      var rec = null;
      try { rec = JSON.parse(String(rows[i][5] || '{}')); } catch (swErr) { swallow_('getDeltasSince_', swErr); }
      var actor = String(rows[i][4] || '');
      if (!isAdmin) {
        rec = filterDeltaRecordForRole_(col, rec || {}, actor, sessOpt || { role: 'staff', staffName: '' });
        if (rec === null) continue;
      }
      out.push({
        collection: col,
        id: String(rows[i][1] || ''),
        updatedAt: ts,
        deleted: String(rows[i][3] || '') === '1',
        actor: actor,
        record: rec
      });
    }
  }
  return out;
}


/** Возвращает сохранённый результат операции, если клиент повторил запрос после таймаута. */
function getIdempotentResult_(ss, body, actorSess) {
  var id = String(body && body.operationId || '').trim();
  if (!/^[a-zA-Z0-9_-]{12,80}$/.test(id)) return null;
  var act = String(body && body.action || '');
  if (act === 'save_checklist_draft' || act === 'toggle_personal_task' || (act === 'save_task' && String(body && body.id || '') === '__SYS_CONFIG_V19__')) {
    return null;
  }
  var actorId = String((actorSess && actorSess.staffName) || '');
  var actorRole = String((actorSess && actorSess.role) || '');
  var cacheKey = 'op_' + actorRole + '_' + actorId + '_' + id;
  var cache = CacheService.getScriptCache();
  try {
    var cached = cache.get(cacheKey);
    if (cached) {
      var env = JSON.parse(cached);
      if (env && env.actorId === actorId && env.role === actorRole && env.action === act && env.result) {
        return env.result;
      }
    }
  } catch (swErr) { swallow_('getIdempotentResult_', swErr); }
  try {
    var sh = ss.getSheetByName('API_OPERATIONS');
    if (!sh) {
      sh = ss.insertSheet('API_OPERATIONS');
      sh.appendRow(safeRow_(['OperationID', 'CreatedAt', 'ResultJSON', 'ActorID', 'Role', 'Action']));
    }
    var last = sh.getLastRow();
    if (last >= 2) {
      var firstRow = Math.max(2, last - 1499);
      var found = sh.getRange(firstRow, 1, last - firstRow + 1, 1).createTextFinder(id).matchEntireCell(true).findNext();
      if (found) {
        var rIdx = found.getRow();
        var rowVals = sh.getRange(rIdx, 1, 1, Math.max(6, sh.getLastColumn())).getValues()[0];
        var raw = String(rowVals[2] || '');
        var recActor = String(rowVals[3] || '');
        var recRole = String(rowVals[4] || '');
        var recAct = String(rowVals[5] || '');
        if (recActor && recActor !== actorId) {
          throw new Error('FORBIDDEN: Чужой operationId не может быть повторён другим пользователем');
        }
        if (recRole && recRole !== actorRole) {
          throw new Error('FORBIDDEN: operationId другой роли не может быть повторён');
        }
        if (recAct && recAct !== act) {
          throw new Error('CONFLICT: operationId уже использован для другого действия');
        }
        if (raw) {
          var result = JSON.parse(raw);
          try { cache.put(cacheKey, JSON.stringify({ actorId: actorId, role: actorRole, action: act, result: result }), 21600); } catch (_) { /* cache is best-effort */ }
          return result;
        }
      }
    }
  } catch (err) {
    if (err && /FORBIDDEN|CONFLICT/.test(String(err.message || err))) throw err;
  }
  return null;
}

function idempotentJsonOut_(ss, body, result, actorSess) {
  if (result && result.ok === true) {
    var actName = String(body && body.action || '');
    if (actName !== 'auth_login' && actName !== 'auth_logout') result.rev = bumpDataRev_();
    var id = String(body && body.operationId || '').trim();
    var isFastSyncAct = (actName === 'save_checklist_draft' || actName === 'toggle_personal_task' || (actName === 'save_task' && String(body && body.id || '') === '__SYS_CONFIG_V19__'));
    if (!result.sessionToken && /^[a-zA-Z0-9_-]{12,80}$/.test(id)) {
      var actorId = String((actorSess && actorSess.staffName) || '');
      var actorRole = String((actorSess && actorSess.role) || '');
      var safeResult = Object.assign({}, result);
      ['generatedPin', 'resetCode', 'pin', 'newPin', 'oldPin', 'sessionToken', 'staffPinHash', 'pinHash'].forEach(function(sk) {
        if (Object.prototype.hasOwnProperty.call(safeResult, sk)) delete safeResult[sk];
      });
      var raw = JSON.stringify(safeResult);
      var cacheKey = 'op_' + actorRole + '_' + actorId + '_' + id;
      try {
        var sc = CacheService.getScriptCache();
        sc.put(cacheKey, JSON.stringify({ actorId: actorId, role: actorRole, action: actName, result: safeResult }), 21600);
        if (actName === 'upload_photo' && (result.url || result.viewUrl)) {
          sc.put('phurl_' + id, String(result.url || result.viewUrl), 21600);
        }
      } catch (_) { /* cache is best-effort */ }
      if (!isFastSyncAct) try {
        var sh = ss.getSheetByName('API_OPERATIONS');
        if (!sh) {
          sh = ss.insertSheet('API_OPERATIONS');
          sh.appendRow(safeRow_(['OperationID', 'CreatedAt', 'ResultJSON', 'ActorID', 'Role', 'Action']));
        }
        sh.appendRow(safeRow_([id, Date.now(), raw, actorId, actorRole, actName]));
        var last = sh.getLastRow();
        if (last > 2001) sh.deleteRows(2, last - 1501);
      } catch (swErr) { swallow_('idempotentJsonOut_', swErr); }
    }
  }
  return jsonOut_(result);
}


function createServerBackup_(ss) {
  return createSpreadsheetBackup_(ss);
}

function safeCell_(v) {
  if (typeof v !== 'string') return v;
  return /^[\s\u0000-\u001F\uFEFF]*[=+\-@]/.test(v) ? ("'" + v) : v;
}
function safeRow_(arr) {
  return Array.isArray(arr) ? arr.map(safeCell_) : arr;
}
function escapeTgHtml_(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function isoDate_(d) {
  return Utilities.formatDate(d || new Date(), getAppTimeZone_(), 'yyyy-MM-dd');
}

function fmtTime_(v) {
  if (!v) return '';
  if (Object.prototype.toString.call(v) === '[object Date]' && !isNaN(v.getTime())) {
    return Utilities.formatDate(v, getAppTimeZone_(), 'HH:mm');
  }
  var s = String(v).trim();
  var m = /(\d{1,2}:\d{2})(?::\d{2})?/.exec(s);
  if (m && (s.indexOf('1899') >= 0 || s.indexOf('GMT') >= 0 || /^\d{1,2}:\d{2}(:\d{2})?$/.test(s))) {
    var parts = m[1].split(':');
    return ('0' + parts[0]).slice(-2) + ':' + parts[1];
  }
  return s;
}

function fmtIso_(v) {
  if (!v) return '';
  if (v instanceof Date) return isoDate_(v);
  var s = String(v || '').trim();
  var m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})/.exec(s);
  if (m) return m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
  return s.slice(0, 10);
}

function parseRubNum_(v) {
  if (typeof v === 'number') return isFinite(v) ? v : 0;
  var s = String(v == null ? '' : v).replace(/[₽a-zA-Zа-яА-ЯёЁ\s ]/g, '').replace(',', '.');
  var n = Number(s);
  return isFinite(n) ? n : 0;
}

function ensureSheets_(ss) {
  /* Проверка 16 листов на каждый запрос стоила секунды: делаем её не чаще раза в 10 минут. */
  var _sheetsCache = null;
  try { _sheetsCache = CacheService.getScriptCache(); if (_sheetsCache.get('SHEETS_OK_V54')) return; } catch (_) { /* cache is best-effort */ }
  var defs = [
    ['Настройки', ['Параметр', 'Значение', 'Описание (можно редактировать столбец «Значение» прямо в таблице)']],
    ['Таймлайн', ['ID', 'Название чек-листа', 'Открытие (ЧЧ:ММ)', 'Дедлайн (ЧЧ:ММ)', 'Касса (да/нет)', 'Активен (да/нет)', 'Сотрудник', 'Периодичность', 'Дни / Дата']],
    ['Планы', ['День недели', 'План выручки, руб.', 'План ср. чека, руб.', 'План чеков', 'График смен (Бариста)']],
    ['Задачи', ['Код', 'Блок', 'Подгруппа', 'Название', 'Инструкция', 'Нужно фото', 'Ответственный', 'Активна']],
    ['Карта добрых дел', ['ID', 'Название задачи', 'Периодичность', 'Окно времени', 'Исполнитель', 'Проверяющий', 'Инструкция']],
    ['Сотрудники', ['ID', 'Имя', 'Роль', 'Кофейня', 'Активен', 'Код входа (PIN)', 'Telegram ID']],
    ['Техкарты', ['ID', 'Название', 'Объём', 'Категория', 'Цена, руб.', 'Зерно, руб.', 'Молоко, руб.', 'Сироп, руб.', 'Тара, руб.', 'Рецептура', 'Подача']],
    ['Информирование', ['ID', 'Заголовок', 'Категория', 'Описание', 'Дата публикации', 'Актуально до', 'Дата календаря', 'Событие календаря', 'Кому назначено', 'Ознакомились JSON']],
    ['Касса', ['Дата', 'Наличные', 'Безнал', 'Чеков', 'Списания', 'Хиты', 'Бариста', 'Счётчик начало', 'Счётчик конец', 'Списания порций', 'Кофе шт', 'Не кофе шт', 'На проверку шт', 'Необъясн. разница', 'Хэши CSV', 'Смены JSON']],
    ['Продажи', ['Дата', 'Смена', 'Бариста', 'Номенклатура', 'Категория', 'Цена', 'Количество', 'Сумма', 'Хэш CSV']],
    ['Расходы', ['ID', 'Дата', 'Статья', 'Сумма', 'Комментарий']],
    ['Поломки', ['ID', 'Дата', 'Время', 'Шаг', 'Описание', 'Срочность', 'Статус', 'Кто', 'Ответственный', 'Фото', 'Тип', 'История JSON']],
    ['Аудит сервиса', ['ID', 'Дата', 'Бариста', 'Проверяющий', 'Приветствие %', 'Уточнение %', 'Upsell %', 'Прощание %', 'Итог %', 'Комментарий']],
    ['Чек-листы', ['Дата', 'Время', 'Блок', 'Бариста', 'Проблем', 'Фото JSON', 'Дедлайн', 'Статус срока']],
    ['Движения_склада', ['ID операции', 'Дата', 'Время', 'ID товара', 'Товар', 'Тип', 'Дельта', 'Остаток после', 'Ед. изм.', 'Сотрудник', 'Примечание']],
    ['Журнал', ['Дата', 'Время', 'Пользователь', 'Действие', 'Детали']],
    ['ДельтаСинхр', ['Collection', 'RecordID', 'UpdatedAt', 'Deleted', 'Actor', 'PayloadJSON']]
  ];
  var existing = {};
  ss.getSheets().forEach(function(x) { existing[x.getName()] = x; });
  defs.forEach(function(d) {
    var sh = existing[d[0]];
    if (!sh) {
      sh = ss.insertSheet(d[0]);
      sh.appendRow(safeRow_(d[1]));
      seedDefaultSheetRows_(ss, sh, d[0]);
    } else if (sh.getLastRow() <= 1) {
      seedDefaultSheetRows_(ss, sh, d[0]);
    }
  });
  try { autoMigrateSchemaIfNeeded_(ss, false); } catch (swErr) { swallow_('ensureSheets_', swErr); }
  try { if (_sheetsCache) _sheetsCache.put('SHEETS_OK_V54', '1', 600); } catch (swErr) { swallow_('ensureSheets_', swErr); }
}

/**
 * Автоматическая бесконфликтная миграция схемы при обновлении кода (Zero-Data-Loss).
 * Сохраняет все ранее введённые пользователем данные (сотрудники, PIN, TG, планы, блоки, задачи, касса, склад, фото),
 * безопасно расширяет заголовки новых столбцов и открывает доступ читателя к существующим фото Drive.
 */
function autoMigrateSchemaIfNeeded_(ss, forceOpt) {
  if (!ss) return { ok: false, skipped: true };
  var props = null;
  try { props = PropertiesService.getScriptProperties(); } catch (swErr) { swallow_('autoMigrateSchemaIfNeeded_', swErr); }
  var prevVer = props ? String(props.getProperty('SCHEMA_MIGRATED_VERSION') || '') : '';
  if (!forceOpt && prevVer === SERVER_VERSION) {
    return { ok: true, skipped: true, version: SERVER_VERSION };
  }

  var migratedItems = [];

  // 0. P0-2: Не создаём дефолтный PIN 1234 автоматически на непроинициализированной установке.
  // Первичная настройка выполняется явно через INITIAL_SETUP_WITH_RANDOM_PIN() или setup_initial_credentials.

  // 1. Безопасное расширение заголовков «Таймлайн» (6 -> 9 столбцов) без удаления строк пользователя
  try {
    var shTl = ss.getSheetByName('Таймлайн');
    if (shTl && shTl.getLastRow() >= 1) {
      var tlHeaders = ['ID', 'Название чек-листа', 'Открытие (ЧЧ:ММ)', 'Дедлайн (ЧЧ:ММ)', 'Касса (да/нет)', 'Активен (да/нет)', 'Сотрудник', 'Периодичность', 'Дни / Дата'];
      var curRow1 = shTl.getRange(1, 1, 1, tlHeaders.length).getValues()[0];
      var needHdrUpdate = false;
      for (var hi = 0; hi < tlHeaders.length; hi++) {
        if (!String(curRow1[hi] || '').trim()) {
          curRow1[hi] = tlHeaders[hi];
          needHdrUpdate = true;
        }
      }
      if (needHdrUpdate) {
        shTl.getRange(1, 1, 1, tlHeaders.length).setValues([curRow1.slice(0, tlHeaders.length)]);
        migratedItems.push('Таймлайн (9 колонок)');
      }
    }
  } catch (swErr) { swallow_('autoMigrateSchemaIfNeeded_', swErr); }

  // 2. Безопасное расширение заголовков «Сотрудники» (6 -> 7 столбцов: Telegram ID)
  try {
    var shSt = ss.getSheetByName('Сотрудники');
    if (shSt && shSt.getLastRow() >= 1) {
      var stHeaders = ['ID', 'Имя', 'Роль', 'Кофейня', 'Активен', 'Код входа (PIN)', 'Telegram ID'];
      var stRow1 = shSt.getRange(1, 1, 1, stHeaders.length).getValues()[0];
      if (!String(stRow1[6] || '').trim()) {
        stRow1[6] = stHeaders[6];
        shSt.getRange(1, 1, 1, stHeaders.length).setValues([stRow1.slice(0, stHeaders.length)]);
        migratedItems.push('Сотрудники (+Telegram ID)');
      }
    }
  } catch (swErr) { swallow_('autoMigrateSchemaIfNeeded_', swErr); }

  // 3. Нормализация существующих чек-листов (сохраняет все пользовательские названия/дедлайны, добавляет assignee/schedule)
  try {
    var map = getSettingsMap_(ss);
    var existingBlocks = getChecklistBlocksFromSheet_(ss, map);
    if (Array.isArray(existingBlocks) && existingBlocks.length) {
      var normBlocks = [];
      existingBlocks.forEach(function(b, idx) {
        var nb = normalizeChecklistBlock_(b, idx);
        if (nb) normBlocks.push(nb);
      });
      if (normBlocks.length) {
        saveSetting_(ss, { id: 'CHECKLIST_BLOCKS_JSON', value: JSON.stringify(normBlocks) });
        migratedItems.push('Блоки чек-листов (' + normBlocks.length + ')');
      }
    }
  } catch (swErr) { swallow_('autoMigrateSchemaIfNeeded_', swErr); }

  // 4. Синхронизация и сохранение планов по дням (лист «Планы» <-> DAILY_PLANS_JSON)
  try {
    var shPl = ss.getSheetByName('Планы');
    var map2 = getSettingsMap_(ss);
    if (shPl && shPl.getLastRow() > 1) {
      var pRows = shPl.getDataRange().getValues();
      var plansObj = {};
      var rosterObj = {};
      var hasAnyPlan = false;
      for (var pi = 1; pi < pRows.length; pi++) {
        var dKey = String(pRows[pi][0] || '').trim();
        if (!dKey) continue;
        hasAnyPlan = true;
        plansObj[dKey] = {
          revenue: Number(pRows[pi][1]) || 2200,
          avgCheck: Number(pRows[pi][2]) || 35,
          checks: Number(pRows[pi][3]) || 75
        };
        rosterObj[dKey] = String(pRows[pi][4] || '').trim();
      }
      if (hasAnyPlan) {
        if (!map2.DAILY_PLANS_JSON) saveSetting_(ss, { id: 'DAILY_PLANS_JSON', value: JSON.stringify(plansObj) });
        if (!map2.SHIFT_ROSTER_JSON) saveSetting_(ss, { id: 'SHIFT_ROSTER_JSON', value: JSON.stringify(rosterObj) });
        migratedItems.push('Планы по дням');
      }
    }
  } catch (swErr) { swallow_('autoMigrateSchemaIfNeeded_', swErr); }

  // 5. Миграция PIN-кодов сотрудников в хеши ScriptProperties без потери текущих записей
  try {
    var stList = getStaffList_(ss);
    if (stList && stList.length) {
      stList.forEach(function(st) { if (st && st.name) getStaffPinHash_(ss, st.name); });
      migratedItems.push('Сотрудники (' + stList.length + ')');
    }
  } catch (swErr) { swallow_('autoMigrateSchemaIfNeeded_', swErr); }

  // 6. v99.12.9 P1 Privacy: Автомиграция НЕ открывает старые фото по публичной ссылке — медиа остаются приватными до явного разрешения владельца.

  if (props) {
    try { props.setProperty('SCHEMA_MIGRATED_VERSION', SERVER_VERSION); } catch (swErr) { swallow_('autoMigrateSchemaIfNeeded_', swErr); }
  }
  try { bumpDataRev_(); } catch (swErr) { swallow_('autoMigrateSchemaIfNeeded_', swErr); }
  try {
    appendAudit_(ss, 'Система', 'Автомиграция на ' + SERVER_VERSION + ' (данные сохранены)', migratedItems.join(', ') || 'Схема актуальна');
  } catch (swErr) { swallow_('autoMigrateSchemaIfNeeded_', swErr); }
  return { ok: true, migrated: true, from: prevVer || 'legacy', to: SERVER_VERSION, items: migratedItems };
}

function МИГРАЦИЯ_БЕЗ_ПОТЕРИ_ДАННЫХ() {
  var ss = getTargetSpreadsheet_();
  ensureSheets_(ss);
  return autoMigrateSchemaIfNeeded_(ss, true);
}

function seedDefaultSheetRows_(ss, sh, name) {
  if (name === 'Настройки') {
    var defSettings = [
      ['LOCATION', 'ILLY', 'Название точки (отображается в шапке и на фото)'],
      ['PLAN', '2200', 'Базовый план выручки на день, руб.'],
      ['OPEN_START', '07:30', 'Начало окна «Открытие» (ЧЧ:ММ)'],
      ['DEADLINE', '08:30', 'Дедлайн закрытия «Открытие» (ЧЧ:ММ)'],
      ['LC1_START', '08:30', 'Начало окна «Лайн Чек 1» (ЧЧ:ММ)'],
      ['LC1_DEADLINE', '09:30', 'Дедлайн закрытия «Лайн Чек 1» (ЧЧ:ММ)'],
      ['LC2_START', '14:00', 'Начало окна «Лайн Чек 2» (ЧЧ:ММ)'],
      ['LC2_DEADLINE', '16:00', 'Дедлайн закрытия «Лайн Чек 2» (ЧЧ:ММ)'],
      ['DAY_START', '11:00', 'Начало дневного окна (ЧЧ:ММ)'],
      ['DAY_DEADLINE', '18:30', 'Дедлайн дневного окна (ЧЧ:ММ)'],
      ['CLOSE_START', '21:30', 'Начало окна «Закрытие» (ЧЧ:ММ)'],
      ['CLOSE_DEADLINE', '22:30', 'Дедлайн закрытия «Закрытие» (ЧЧ:ММ)'],
      ['CASH_START', '22:00', 'Начало окна «Касса» (ЧЧ:ММ)'],
      ['CASH_DEADLINE', '23:59', 'Дедлайн закрытия «Касса» (ЧЧ:ММ)'],
      ['WO_NORM', '15', 'Норма списаний в день, руб.'],
      ['MIN_AVG_CHECK', '35', 'Норматив среднего чека, руб.'],
      ['PLAN_CHECKS', '75', 'Плановое количество чеков в день'],
      ['PHOTO_ALL', 'нет', 'Фото на каждом шаге (да/нет)'],
      ['INIT_COUNTER', '600', 'Начальный счётчик кофемашины'],
      ['CATEGORIES', 'Закупка продуктов, Аренда, Зарплата, Коммунальные, Реклама, Ремонт и оборудование, Прочее', 'Статьи расходов через запятую'],
      ['TG_TOKEN', '', 'Токен Telegram-бота (от @BotFather)'],
      ['TG_CHAT', '', 'ID чата администратора в Telegram'],
      ['ADMIN_PIN', '••', 'Код доступа владельца / администратора']
    ];
    defSettings.forEach(function(r) { sh.appendRow(safeRow_(r)); });
  } else if (name === 'Таймлайн') {
    var defBlocks = [
      ['blk_open', 'Открытие', '07:30', '08:30', 'нет', 'да'],
      ['blk_lc1', 'Лайн Чек 1', '08:30', '09:30', 'нет', 'да'],
      ['blk_lc2', 'Лайн Чек 2', '14:00', '16:00', 'нет', 'да'],
      ['blk_close', 'Закрытие', '21:30', '22:30', 'нет', 'да'],
      ['blk_cash', 'Касса', '22:00', '23:59', 'да', 'да'],
      ['blk_good_deeds', 'Карта добрых дел', '11:00', '22:00', 'нет', 'да']
    ];
    defBlocks.forEach(function(r) { sh.appendRow(safeRow_(r)); });
  } else if (name === 'Планы') {
    var defPlans = [
      ['Пн', 2200, 32, 70, 'Соня (07:30–22:30)'],
      ['Вт', 2200, 32, 70, 'Алина (07:30–22:30)'],
      ['Ср', 2300, 33, 72, 'Алина + Соня (2 смены)'],
      ['Чт', 2400, 34, 75, 'Настя (07:30–22:30)'],
      ['Пт', 2800, 36, 85, 'Алина + Соня (2 смены, пик)'],
      ['Сб', 3000, 38, 90, 'Настя + Соня (2 смены, пик)'],
      ['Вс', 2500, 35, 75, 'Соня (07:30–22:30)']
    ];
    defPlans.forEach(function(r) { sh.appendRow(safeRow_(r)); });
  } else if (name === 'Сотрудники') {
    var defStaff = [
      ['st1', 'Соня', 'Бариста', 'ILLY', 'да', '••'],
      ['st2', 'Алина', 'Бариста', 'ILLY', 'да', '••'],
      ['st3', 'Настя', 'Бариста', 'ILLY', 'да', '••'],
      ['st4', 'Максим', 'Шеф-бариста', 'ILLY', 'да', '••'],
      ['st5', 'Администратор', 'Администратор', 'ILLY', 'да', '••']
    ];
    defStaff.forEach(function(r) { sh.appendRow(safeRow_(r)); });
  } else if (name === 'Карта добрых дел') {
    var defGd = [
      ['gd1', '🧊 Разморозка и генеральная мойка холодильника', 'Раз в 2 недели (Вторник 14:00–18:00 — тихий день)', '14:00 – 18:00', 'Бариста', 'Управляющий / Шеф-бариста', 'Выполняется в самый тихий день (вторник с 14:00 до 18:00): отключить холодильник, полностью разморозить, промыть полки и уплотнители и сделать фото с камеры.'],
      ['gd2', '🧂 Регенерация водоумягчителя (фильтра воды) — 2 пачки соли', 'Раз в 4 недели (При закрытии — регенерация водоумягчителя)', '21:30 – 22:30 (при закрытии)', 'Бариста', 'Техник / Управляющий', 'Строго при закрытии смены: скрутить крышку водоумягчителя, засыпать 2 пачки таблетированной соли, запустить цикл промывки.'],
      ['gd3', '🪑 Подготовка второго зала к открытию (Пт–Сб)', 'Только Пт и Сб (2-й зал / пик)', '07:30 – 08:30', 'Бариста', 'Администратор', 'В пятницу и субботу открывается 2-й зал: включить освещение, проверить посадку, протереть столы.'],
      ['gd4', '🧽 Глубокая замочка холдеров, сеток и питчеров в химии', '2 раза в неделю (Чт, Вс)', '21:30 – 22:30', 'Бариста', 'Шеф-бариста', 'Снять рассекатели и корзины холдеров, замочить в растворе Cafiza на 20 минут, промыть чистой водой и сфотографировать.']
    ];
    defGd.forEach(function(r) { sh.appendRow(safeRow_(r)); });
  } else if (name === 'Техкарты') {
    var defTtk = [
      ['ttk1', '☕ Капучино ILLY', '250 мл (M)', 'Классика', 19, 4.2, 2.5, 0, 1.3, 'Эспрессо ILLY 18 г зерна → выход 36 г за 25–27 сек. Молоко 3.2% (ТМК) — 180 мл, взбивание до 62 °C.', 'Керамическая чашка 250 мл или крафт-стакан навынос. Доп. сироп 15 мл (+5 руб.).'],
      ['ttk2', '🖤 Американо ILLY', '250 мл (M)', 'Классика', 12, 4.2, 0, 0, 1.3, 'Горячая вода 92 °C (160 мл) в стакан, сверху аккуратно влить эспрессо ILLY (36 г) с сохранением крема.', 'Предложить гостю молоко 50 мл (+5 руб.), доп. шот эспрессо ILLY (+7 руб.) или чизкейк (40 руб.).'],
      ['ttk3', '🥛 Латте (малый)', '250 мл (M)', 'Классика', 20, 4.2, 2.6, 0, 1.2, 'Эспрессо ILLY (1 шот 30 мл) + молоко 200 мл, температура 63 °C, тонкая шелковистая пена 0.5 см.', 'Стакан 250 мл. На безлактозном молоке (+5 руб.), на альтернативном молоке (+10 руб.).'],
      ['ttk4', '🥛 Латте (большой)', '350 мл (L)', 'Классика', 25, 4.2, 3.8, 0, 1.5, 'Эспрессо ILLY (36 г) + молоко 270 мл, температура 63 °C, нежная молочная шапка.', 'Высокий бокал или стакан 350 мл. Подача с салфеткой.'],
      ['ttk5', '⚡ Flat White (Флэт Уайт)', '200 мл (S)', 'Классика', 25, 7.5, 2.2, 0, 1.3, 'Двойной ристретто ILLY (36 г) + 130 мл молока с минимальной микропеной (58–60 °C).', 'Стакан 200 мл, обязателен чёткий латте-арт (сердце / тюльпан).'],
      ['ttk6', '🍊 Ванильно-апельсиновый Латте / Раф', '350 мл (L)', 'Авторский / Хит', 30, 4.2, 4.5, 2.0, 1.5, 'Эспрессо ILLY 36 г + молоко со сливками 10% (220 мл) + ванильно-апельсиновый сироп 15 мл. Взбить вместе стимером до 65 °C.', 'Высокая маржинальность (Upsell №1 в ПМР — 30 руб.).'],
      ['ttk7', '🍫 Какао «Баунти» / Горячий шоколад', '300 мл (M)', 'Авторский / Десертный', 30, 5.0, 3.5, 1.8, 1.4, 'Натуральное какао 22 г + молоко 230 мл + кокосовый сироп 15 мл. Взбить стимером до 65 °C без комочков.', 'По желанию гостя добавить маршмеллоу (+8 руб.).'],
      ['ttk8', '🍰 Чизкейк классический', '120 г (порция)', 'Десерты / Витрина', 40, 22.0, 0, 0, 1.5, 'Проверить срок маркировки на витрине (температура витрины +2…+6 °C). Подавать охлаждённым.', 'Керамическая тарелка с десертной вилкой или крафт-бокс навынос.']
    ];
    defTtk.forEach(function(r) { sh.appendRow(safeRow_(r)); });
  }
}

function normSetKey_(raw) {
  var k = String(raw || '').trim(), low = k.toLowerCase();
  if (k === 'LOCATION' || /назван|точк|кофейн|локац/.test(low)) return 'LOCATION';
  if (k === 'PLAN' || /^план$|план выручк|цель/.test(low)) return 'PLAN';
  if (k === 'OPEN_START' || /начал.*открыт/.test(low)) return 'OPEN_START';
  if (k === 'DEADLINE' || /дедлайн.*открыт|дедлайн смен/.test(low)) return 'DEADLINE';
  if (k === 'LC1_START' || /начал.*лайн\s*чек\s*1/.test(low)) return 'LC1_START';
  if (k === 'LC1_DEADLINE' || /дедлайн.*лайн\s*чек\s*1/.test(low)) return 'LC1_DEADLINE';
  if (k === 'LC2_START' || /начал.*лайн\s*чек\s*2/.test(low)) return 'LC2_START';
  if (k === 'LC2_DEADLINE' || /дедлайн.*лайн\s*чек\s*2/.test(low)) return 'LC2_DEADLINE';
  if (k === 'DAY_START' || /начал.*дн/.test(low)) return 'DAY_START';
  if (k === 'DAY_DEADLINE' || /дедлайн.*дн/.test(low)) return 'DAY_DEADLINE';
  if (k === 'CLOSE_START' || /начал.*закрыт/.test(low)) return 'CLOSE_START';
  if (k === 'CLOSE_DEADLINE' || /дедлайн.*закрыт/.test(low)) return 'CLOSE_DEADLINE';
  if (k === 'CASH_START' || /начал.*касс/.test(low)) return 'CASH_START';
  if (k === 'CASH_DEADLINE' || /дедлайн.*касс/.test(low)) return 'CASH_DEADLINE';
  if (k === 'WO_NORM' || /норм.*списан/.test(low)) return 'WO_NORM';
  if (k === 'MIN_AVG_CHECK' || /средн.*чек/.test(low)) return 'MIN_AVG_CHECK';
  if (k === 'PLAN_CHECKS' || /план.*чек/.test(low)) return 'PLAN_CHECKS';
  if (k === 'PHOTO_ALL' || /фото.*шаг|обязат.*фото/.test(low)) return 'PHOTO_ALL';
  if (k === 'INIT_COUNTER' || /счетчик|счётчик/.test(low)) return 'INIT_COUNTER';
  if (k === 'CATEGORIES' || /статьи|категор/.test(low)) return 'CATEGORIES';
  if (k === 'TG_TOKEN' || /tg.*token|токен.*бот/.test(low)) return 'TG_TOKEN';
  if (k === 'TG_CHAT' || /tg.*chat|чат.*админ/.test(low)) return 'TG_CHAT';
  if (k === 'ADMIN_PIN' || /код доступ|пин|pin|парол/.test(low)) return 'ADMIN_PIN';
  if (k === 'DEADLINE_EXTENSIONS_JSON') return 'DEADLINE_EXTENSIONS_JSON';
  if (k === 'SHIFT_ROSTER_JSON') return 'SHIFT_ROSTER_JSON';
  if (k === 'CHECKLIST_BLOCKS_JSON') return 'CHECKLIST_BLOCKS_JSON';
  if (k === 'DAILY_PLANS_JSON') return 'DAILY_PLANS_JSON';
  if (k === 'CLOUD_SYNC_V17') return 'CLOUD_SYNC_V17';
  return k;
}

function getSettingsMap_(ss) {
  var sh = ss.getSheetByName('Настройки');
  var rows = sh ? sh.getDataRange().getValues() : [];
  var map = {
    LOCATION: 'ILLY',
    PLAN: '2200',
    OPEN_START: '07:30',
    DEADLINE: '08:30',
    LC1_START: '08:30',
    LC1_DEADLINE: '09:30',
    LC2_START: '14:00',
    LC2_DEADLINE: '16:00',
    DAY_START: '11:00',
    DAY_DEADLINE: '18:30',
    CLOSE_START: '21:30',
    CLOSE_DEADLINE: '22:30',
    CASH_START: '22:00',
    CASH_DEADLINE: '23:59',
    WO_NORM: '15',
    MIN_AVG_CHECK: '35',
    PLAN_CHECKS: '75',
    PHOTO_ALL: 'нет',
    INIT_COUNTER: '600',
    CATEGORIES: 'Закупка продуктов, Аренда, Зарплата, Коммунальные, Реклама, Ремонт и оборудование, Прочее',
    TG_TOKEN: '',
    TG_CHAT: '',
    ADMIN_PIN: '',
    DEADLINE_EXTENSIONS_JSON: '{}',
    SHIFT_ROSTER_JSON: '{}',
    CHECKLIST_BLOCKS_JSON: '',
    DAILY_PLANS_JSON: ''
  };
  for (var i = 1; i < rows.length; i++) {
    var rawK = String(rows[i][0] || '').trim();
    if (!rawK) continue;
    var nk = normSetKey_(rawK);
    if (nk === 'CLOUD_SYNC_V17') continue;
    var cellVal = rows[i][1];
    var v = (cellVal instanceof Date)
      ? Utilities.formatDate(cellVal, getAppTimeZone_(), 'HH:mm')
      : String(cellVal != null ? cellVal : '').trim();
    if (v !== '') map[nk] = v;
  }
  return map;
}

function getSettingsArray_(map) {
  return [
    { id: 'LOCATION', label: 'Название точки', hint: 'Отображается в шапке всех разделов (лист «Настройки» → LOCATION)', value: map.LOCATION, secret: false },
    { id: 'PLAN', label: 'План выручки на день, руб.', hint: 'Сразу пересчитывает цель и % выполнения (лист «Настройки» → PLAN)', value: map.PLAN, secret: false },
    { id: 'OPEN_START', label: 'Начало окна «Открытие» (ЧЧ:ММ)', hint: 'Время открытия доступа к «Открытию» в Терминале', value: map.OPEN_START, secret: false },
    { id: 'DEADLINE', label: 'Дедлайн закрытия «Открытие» (ЧЧ:ММ)', hint: 'После этого времени доступ закрывается и создаётся инцидент', value: map.DEADLINE, secret: false },
    { id: 'DAY_START', label: 'Начало окна «День» (ЧЧ:ММ)', hint: 'Время открытия доступа к дневному обходу', value: map.DAY_START, secret: false },
    { id: 'DAY_DEADLINE', label: 'Дедлайн закрытия «День» (ЧЧ:ММ)', hint: 'После этого времени доступ закрывается', value: map.DAY_DEADLINE, secret: false },
    { id: 'CLOSE_START', label: 'Начало окна «Закрытие» (ЧЧ:ММ)', hint: 'Время открытия доступа к «Закрытию» в Терминале', value: map.CLOSE_START, secret: false },
    { id: 'CLOSE_DEADLINE', label: 'Дедлайн закрытия «Закрытие» (ЧЧ:ММ)', hint: 'После этого времени доступ к «Закрытию» закрывается', value: map.CLOSE_DEADLINE, secret: false },
    { id: 'WO_NORM', label: 'Норма списаний в день, руб.', hint: 'Порог списаний (лист «Настройки» → WO_NORM)', value: map.WO_NORM, secret: false },
    { id: 'MIN_AVG_CHECK', label: 'Норматив среднего чека, руб.', hint: 'Плановый средний чек в руб. ПМР', value: map.MIN_AVG_CHECK, secret: false },
    { id: 'PLAN_CHECKS', label: 'Плановое кол-во чеков в день', hint: 'Целевое кол-во чеков за смену', value: map.PLAN_CHECKS, secret: false },
    { id: 'PHOTO_ALL', label: 'Фото на каждом шаге (да/нет)', hint: 'Обязательное фото для открытия и закрытия', value: map.PHOTO_ALL, secret: false },
    { id: 'INIT_COUNTER', label: 'Текущий счётчик кофемашины', hint: 'Начальный счётчик в Кассе', value: map.INIT_COUNTER, secret: false },
    { id: 'TG_TOKEN', label: 'Токен Telegram-бота (от @BotFather)', hint: 'Для отправки фото поломок', value: map.TG_TOKEN, secret: false },
    { id: 'TG_CHAT', label: 'ID чата администратора в Telegram', hint: 'Chat ID для уведомлений', value: map.TG_CHAT, secret: false },
    { id: 'CATEGORIES', label: 'Статьи расходов (через запятую)', hint: 'Список статей расходов', value: map.CATEGORIES, secret: false },
    { id: 'ADMIN_PIN', label: 'Код доступа к дашборду и отчётам', hint: 'Код администратора (можно также изменить в листе «Настройки» → ADMIN_PIN)', value: '', secret: true, set: !!map.ADMIN_PIN }
  ];
}

function fmtHmCell_(v, fallback) {
  if (v instanceof Date) {
    return Utilities.formatDate(v, getAppTimeZone_(), 'HH:mm');
  }
  var s = String(v != null ? v : '').trim();
  if (/^\d:\d{2}$/.test(s)) return '0' + s;
  if (/^\d{2}:\d{2}$/.test(s)) return s;
  return fallback || '08:00';
}

function getChecklistBlocksFromSheet_(ss, map) {
  if (map && map.CHECKLIST_BLOCKS_JSON) {
    try {
      var parsed = JSON.parse(map.CHECKLIST_BLOCKS_JSON);
      if (Array.isArray(parsed) && parsed.length) return parsed;
    } catch (swErr) { swallow_('getChecklistBlocksFromSheet_', swErr); }
  }
  var sh = ss.getSheetByName('Таймлайн');
  if (sh && sh.getLastRow() > 1) {
    var rows = sh.getDataRange().getValues();
    var list = [];
    for (var i = 1; i < rows.length; i++) {
      var r = rows[i];
      var nm = String(r[1] || '').trim();
      if (!nm) continue;
      var actStr = String(r[5] || 'да').trim().toLowerCase();
      var isActive = !(actStr === 'нет' || actStr === 'false' || actStr === '0');
      var isCashStr = String(r[4] || 'нет').trim().toLowerCase();
      var schedType = String(r[7] || 'daily').trim().toLowerCase();
      if (schedType !== 'weekly' && schedType !== 'date') schedType = 'daily';
      var schedRaw = String(r[8] || '').trim();
      list.push({
        id: String(r[0] || ('blk_' + i)).trim(),
        name: nm,
        openTime: fmtHmCell_(r[2], '07:30'),
        deadline: fmtHmCell_(r[3], '08:30'),
        isCash: isCashStr === 'да' || isCashStr === 'true' || nm === 'Касса',
        active: isActive,
        assignee: String(r[6] || '').trim(),
        scheduleType: schedType,
        scheduleDays: schedType === 'weekly' && schedRaw ? schedRaw.split(/[,;\s]+/).filter(Boolean) : [],
        scheduleDate: schedType === 'date' ? schedRaw.slice(0, 10) : ''
      });
    }
    if (list.length) return list;
  }
  return [
    { id: 'blk_open', name: 'Открытие', openTime: (map && map.OPEN_START) || '07:30', deadline: (map && map.DEADLINE) || '08:30', isCash: false, active: true },
    { id: 'blk_lc1', name: 'Лайн Чек 1', openTime: (map && map.LC1_START) || '08:30', deadline: (map && map.LC1_DEADLINE) || '09:30', isCash: false, active: true },
    { id: 'blk_lc2', name: 'Лайн Чек 2', openTime: (map && map.LC2_START) || '14:00', deadline: (map && map.LC2_DEADLINE) || '16:00', isCash: false, active: true },
    { id: 'blk_close', name: 'Закрытие', openTime: (map && map.CLOSE_START) || '21:30', deadline: (map && map.CLOSE_DEADLINE) || '22:30', isCash: false, active: true },
    { id: 'blk_cash', name: 'Касса', openTime: (map && map.CASH_START) || '22:00', deadline: (map && map.CASH_DEADLINE) || '23:59', isCash: true, active: true }
  ];
}

function getDailyPlansAndRosterFromSheet_(ss, map) {
  var plans = {
    'Пн': { revenue: 2200, avgCheck: 32, checks: 70 },
    'Вт': { revenue: 2200, avgCheck: 32, checks: 70 },
    'Ср': { revenue: 2300, avgCheck: 33, checks: 72 },
    'Чт': { revenue: 2400, avgCheck: 34, checks: 75 },
    'Пт': { revenue: 2800, avgCheck: 36, checks: 85 },
    'Сб': { revenue: 3000, avgCheck: 38, checks: 90 },
    'Вс': { revenue: 2500, avgCheck: 35, checks: 75 }
  };
  var roster = {
    'Пн': 'Соня (07:30–22:30)',
    'Вт': 'Алина (07:30–22:30)',
    'Ср': 'Алина + Соня (2 смены)',
    'Чт': 'Настя (07:30–22:30)',
    'Пт': 'Алина + Соня (2 смены, пик)',
    'Сб': 'Настя + Соня (2 смены, пик)',
    'Вс': 'Соня (07:30–22:30)'
  };
  if (map && map.DAILY_PLANS_JSON) {
    try { Object.assign(plans, JSON.parse(map.DAILY_PLANS_JSON)); } catch (swErr) { swallow_('getDailyPlansAndRosterFromSheet_', swErr); }
  }
  if (map && map.SHIFT_ROSTER_JSON) {
    try { Object.assign(roster, JSON.parse(map.SHIFT_ROSTER_JSON)); } catch (swErr) { swallow_('getDailyPlansAndRosterFromSheet_', swErr); }
  }
  var sh = ss.getSheetByName('Планы');
  if (sh && sh.getLastRow() > 1) {
    var rows = sh.getDataRange().getValues();
    for (var i = 1; i < rows.length; i++) {
      var r = rows[i];
      var d = String(r[0] || '').trim();
      if (!plans[d]) continue;
      if (r[1] !== '' && r[1] !== null && r[1] !== undefined && !isNaN(Number(r[1])) && Number(r[1]) >= 0) plans[d].revenue = Number(r[1]);
      if (r[2] !== '' && r[2] !== null && r[2] !== undefined && !isNaN(Number(r[2])) && Number(r[2]) >= 0) plans[d].avgCheck = Number(r[2]);
      if (r[3] !== '' && r[3] !== null && r[3] !== undefined && !isNaN(Number(r[3])) && Number(r[3]) >= 0) plans[d].checks = Number(r[3]);
      if (r[4] != null && String(r[4]).trim() !== '') roster[d] = String(r[4]).trim();
    }
  }
  return { dailyPlans: plans, shiftRoster: roster };
}

function getGoodDeedsFromSheet_(ss) {
  var sh = ss.getSheetByName('Карта добрых дел');
  if (!sh) return [];
  var rows = sh.getDataRange().getValues();
  var list = [];
  for (var i = 1; i < rows.length; i++) {
    var r = rows[i];
    if (!r[0] && !r[1]) continue;
    list.push({
      id: String(r[0] || ('gd_' + i)).trim(),
      title: String(r[1] || '').trim(),
      frequency: String(r[2] || '1 раз в неделю').trim(),
      window: String(r[3] || '14:00 – 18:00').trim(),
      responsible: String(r[4] || 'Бариста').trim(),
      reviewer: String(r[5] || 'Управляющий / Шеф-бариста').trim(),
      instruction: String(r[6] || '').trim()
    });
  }
  return list;
}

function getServiceAuditsFromSheet_(ss) {
  var sh = ss.getSheetByName('Аудит сервиса');
  if (!sh) return [];
  var rows = sh.getDataRange().getValues();
  var list = [];
  for (var i = 1; i < rows.length; i++) {
    var r = rows[i];
    if (!r[0] && !r[2]) continue;
    var g = Number(r[4]) || 0, cl = Number(r[5]) || 0, up = Number(r[6]) || 0, fw = Number(r[7]) || 0;
    var sc = Number(r[8]) || Math.round((g + cl + up + fw) / 4);
    list.push({
      id: String(r[0] || ('AUD-' + i)).trim(),
      date: fmtIso_(r[1]) || isoDate_(),
      barista: String(r[2] || 'Соня').trim(),
      auditor: String(r[3] || 'Шеф-бариста').trim(),
      greet: g, clarify: cl, upsell: up, farewell: fw, score: sc,
      comment: String(r[9] || '').trim()
    });
  }
  return list.reverse();
}

function getAnnouncements_(ss) {
  var sh = ss.getSheetByName('Информирование');
  if (!sh) return [];
  var rows = sh.getDataRange().getValues();
  var list = [];
  for (var i = 1; i < rows.length; i++) {
    var r = rows[i];
    if (!r[0] && !r[1]) continue;
    var acks = [];
    try { acks = JSON.parse(String(r[9] || '[]')); } catch (swErr) { swallow_('getAnnouncements_', swErr); }
    var targets = [];
    var rawTargets = String(r[8] || '').trim();
    if (rawTargets) targets = rawTargets.split(',').map(function(s){ return s.trim(); }).filter(Boolean);
    list.push({
      id: String(r[0] || ('INFO-' + i)),
      title: String(r[1] || ''),
      category: String(r[2] || 'Внутренние объявления'),
      text: String(r[3] || ''),
      publishedAt: fmtIso_(r[4]) || isoDate_(),
      validTo: fmtIso_(r[5]) || '',
      calendarDate: fmtIso_(r[6]) || '',
      calendarEventTitle: String(r[7] || ''),
      targetStaff: targets.length ? targets : ['Соня', 'Алина', 'Настя'],
      acks: Array.isArray(acks) ? acks : []
    });
  }
  return list;
}

function getStaffList_(ss) {
  var sh = ss.getSheetByName('Сотрудники');
  if (!sh) return [];
  var rows = sh.getDataRange().getValues();
  // Читаем карту привязок Telegram ОДИН РАЗ до цикла (исключает N+1 чтений PropertiesService, pinHash не отдаётся)
  var tgBinds = getJsonProp_('COFFEE_TG_USER_BINDINGS_JSON', {}) || {};
  var tgByStaffLower = {};
  Object.keys(tgBinds).forEach(function(bk) {
    var bv = tgBinds[bk];
    if (bv && typeof bv === 'object' && bv.staffName) {
      tgByStaffLower[String(bv.staffName).trim().toLowerCase()] = bv.tgUsername ? ('@' + String(bv.tgUsername).replace(/^@+/, '') + (bv.tgId ? ' (' + bv.tgId + ')' : '')) : String(bv.tgId || bv.id || '');
    } else {
      tgByStaffLower[String(bk).trim().toLowerCase()] = (bv && typeof bv === 'object') ? String(bv.tgId || bv.id || '') : String(bv || '');
    }
  });
  var list = [];
  for (var i = 1; i < rows.length; i++) {
    var r = rows[i];
    if (!r[1]) continue;
    var sName = String(r[1] || '').trim();
    var bindTg = tgByStaffLower[sName.toLowerCase()] || '';
    var tgVal = String(r[6] || bindTg || '').trim();
    list.push({
      id: String(r[0] || ('st_' + i)),
      name: sName,
      role: String(r[2] || 'Бариста'),
      shop: String(r[3] || 'ILLY'),
      active: String(r[4] == null || r[4] === '' ? 'да' : r[4]).trim().toLowerCase(),
      tgId: tgVal
    });
  }
  return list;
}

function getTtkList_(ss) {
  var sh = ss.getSheetByName('Техкарты');
  if (!sh) return [];
  var rows = sh.getDataRange().getValues();
  var list = [];
  for (var i = 1; i < rows.length; i++) {
    var r = rows[i];
    if (!r[1]) continue;
    var cb = Number(r[5]) || 0;
    var cm = Number(r[6]) || 0;
    var cs = Number(r[7]) || 0;
    var cc = Number(r[8]) || 0;
    var totalCost = Math.round((cb + cm + cs + cc) * 100) / 100;
    list.push({
      id: String(r[0] || ('ttk_' + i)),
      name: String(r[1] || ''),
      volume: String(r[2] || '250 мл'),
      category: String(r[3] || 'Классика'),
      price: Number(r[4]) || 20,
      cost: totalCost,
      costBeans: cb,
      costMilk: cm,
      costSyrup: cs,
      costCup: cc,
      recipe: String(r[9] || ''),
      serving: String(r[10] || ''),
      avgPrice: (r[11] !== undefined && r[11] !== '' && !isNaN(Number(r[11]))) ? Number(r[11]) : (parseRubNum_(r[4]) || 0)
    });
  }
  return list;
}

function appendAudit_(ss, actor, action, details) {
  try {
    var sh = ss.getSheetByName('Журнал');
    if (!sh) return;
    var tm = Utilities.formatDate(new Date(), getAppTimeZone_(), 'HH:mm');
    sh.appendRow(safeRow_([isoDate_(), tm, actor || 'Система', action || '', details || '']));
  } catch (swErr) { swallow_('appendAudit_', swErr); }
}

function getChecklists_(ss) {
  var map = getSettingsMap_(ss);
  var sh = ss.getSheetByName('Задачи');
  var rows = sh ? sh.getDataRange().getValues() : [];
  var tasks = [];
  for (var i = 1; i < rows.length; i++) {
    var r = rows[i];
    var codeStr = String(r[0] || '').trim();
    var titleStr = String(r[3] || '').trim();
    /* __SYS_CONFIG_V19__ передаётся клиенту для синхронизации конверта состояния и скрывается клиентом */
    if (!titleStr && !r[1]) continue;
    var active = String(r[7] || 'да').toLowerCase();
    if (active === 'нет' && codeStr !== '__SYS_CONFIG_V19__' && titleStr !== '__SYS_SYNC__') continue;
    tasks.push({
      row: i + 1,
      id: codeStr || ('r' + (i + 1)),
      block: String(r[1] || 'Открытие'),
      groupName: String(r[2] || ''),
      title: titleStr,
      instruction: String(r[4] || ''),
      photo: String(r[5] || 'нет').toLowerCase(),
      photoMode: String(r[5] || 'нет').toLowerCase(),
      mediaRequired: String(r[5] || 'нет').toLowerCase() === 'да' || (map.PHOTO_ALL === 'да' && (r[1] === 'Открытие' || r[1] === 'Закрытие')),
      responsible: String(r[6] || 'Администратор'),
      active: 'да'
    });
  }

  var extMap = {};
  try { extMap = JSON.parse(map.DEADLINE_EXTENSIONS_JSON || '{}'); } catch (swErr) { swallow_('getChecklists_', swErr); }
  var cBlocks = getChecklistBlocksFromSheet_(ss, map);
  var pr = getDailyPlansAndRosterFromSheet_(ss, map);
  var annList = getAnnouncements_(ss);
  var staffList = getStaffList_(ss);
  var ttkList = getTtkList_(ss);
  var gdList = getGoodDeedsFromSheet_(ss);
  var serverTime = Utilities.formatDate(new Date(), getAppTimeZone_(), 'HH:mm');
  var serverDate = isoDate_();
  var chkLog = getChecklistsLogFromSheet_(ss);
  var userDraftsMap = getJsonProp_('COFFEE_USER_DRAFTS_JSON', null);
  if (!userDraftsMap || typeof userDraftsMap !== 'object') {
    try { userDraftsMap = JSON.parse(map.USER_DRAFTS_JSON || '{}'); } catch (swErr) { userDraftsMap = {}; swallow_('getChecklists_', swErr); }
  }
  var userActiveMap = getJsonProp_('COFFEE_USER_ACTIVE_STATE_JSON', null);
  if (!userActiveMap || typeof userActiveMap !== 'object') {
    try { userActiveMap = JSON.parse(map.USER_ACTIVE_STATE_JSON || '{}'); } catch (swErr) { userActiveMap = {}; swallow_('getChecklists_', swErr); }
  }
  var personalTasksMap = getJsonProp_('COFFEE_PERSONAL_TASKS_DONE_JSON', null);
  if (!personalTasksMap || typeof personalTasksMap !== 'object') {
    try { personalTasksMap = JSON.parse(map.PERSONAL_TASKS_DONE_JSON || '{}'); } catch (swErr) { personalTasksMap = {}; swallow_('getChecklists_', swErr); }
  }

  return {
    ok: true,
    v: 55,
    checklists: chkLog,
    userDrafts: userDraftsMap,
    userActiveState: userActiveMap,
    personalTasksDone: personalTasksMap,
    rows: tasks.length,
    sheet: 'Задачи',
    location: (!map.LOCATION || map.LOCATION === 'Кофейня №1') ? 'ILLY' : map.LOCATION,
    plan: Number(map.PLAN) || 2200,
    woNorm: Number(map.WO_NORM) || 15,
    minAvgCheck: Number(map.MIN_AVG_CHECK) || 35,
    planChecks: Number(map.PLAN_CHECKS) || 75,
    photoAll: map.PHOTO_ALL || 'нет',
    initCounter: Number(map.INIT_COUNTER) || 600,
    openStart: map.OPEN_START || '07:30',
    deadline: map.DEADLINE || '08:30',
    dayStart: map.DAY_START || '11:00',
    dayDeadline: map.DAY_DEADLINE || '18:30',
    closeStart: map.CLOSE_START || '21:30',
    closeDeadline: map.CLOSE_DEADLINE || '22:30',
    checklistBlocks: cBlocks,
    dailyPlans: pr.dailyPlans,
    shiftRoster: pr.shiftRoster,
    deadlineExtensions: extMap,
    settings: getSettingsArray_(map),
    announcements: annList,
    staff: staffList,
    ttk: ttkList,
    goodDeeds: gdList,
    tasks: dedupeTasksV94_(tasks),
    staffPresence: getStaffPresenceToday_(ss),
    serverTime: serverTime,
    serverDate: serverDate
  };
}

function getAdminCachedRo_(ss, bodyOpt) {
  var rev = getDataRev_();
  var histDays = (bodyOpt && bodyOpt.historyDays != null) ? Math.max(0, Number(bodyOpt.historyDays) || 0) : 180;
  var cacheKey = 'admin_dto_' + SERVER_VERSION + '_' + ACTIVE_SHOP_ID_ + '_' + rev + '_' + histDays;
  if (rev && rev !== '0') {
    var cached = cacheGetJsonChunked_(cacheKey);
    if (cached && cached.ok) {
      return Object.assign({}, cached, {
        serverTime: Utilities.formatDate(new Date(), getAppTimeZone_(), 'HH:mm')
      });
    }
  }
  var dto = maskSensitiveSettingsInResponse_(getAdmin_(ss, { historyDays: histDays, compactAdmin: true }), ss);
  if (rev && rev !== '0') {
    cachePutJsonChunked_(cacheKey, dto, 600);
  }
  return dto;
}

function computeTxAnalytics_(ss) {
  try {
    var rev = (typeof getDataRev_ === 'function') ? getDataRev_() : '0';
    var txCacheKey = 'tx_analytics_v101_' + (typeof ACTIVE_SHOP_ID_ !== 'undefined' ? ACTIVE_SHOP_ID_ : 'illy_main') + '_' + rev;
    if (rev && rev !== '0' && typeof cacheGetJsonChunked_ === 'function') {
      var cachedTx = cacheGetJsonChunked_(txCacheKey);
      if (cachedTx && cachedTx.totalChecks > 0) return cachedTx;
    }
    var sh = ss.getSheetByName('Транзакции');
    if (!sh || sh.getLastRow() <= 1) return null;
    var rows = sh.getDataRange().getValues();
    var hourly = {};
    var buckets = { lt20: 0, b20_35: 0, b36_60: 0, gt60: 0 };
    var daysMap = {};
    var totalChecks = 0;
    var totalRev = 0;
    for (var i = 1; i < rows.length; i++) {
      var r = rows[i];
      if (!r[0]) continue;
      var dt = fmtIso_(r[0]);
      var amt = parseRubNum_(r[4]);
      if (!dt || !isFinite(amt) || amt <= 0) continue;
      daysMap[dt] = true;
      totalChecks++;
      totalRev += amt;
      if (amt < 20) buckets.lt20++;
      else if (amt <= 35) buckets.b20_35++;
      else if (amt <= 60) buckets.b36_60++;
      else buckets.gt60++;
      var tm = fmtTime_(r[1]);
      var hr = tm ? String(tm).split(':')[0] : '';
      if (hr.length === 1) hr = '0' + hr;
      if (/^\d{2}$/.test(hr)) {
        if (!hourly[hr]) hourly[hr] = { c: 0, s: 0 };
        hourly[hr].c++;
        hourly[hr].s += amt;
      }
    }
    if (!totalChecks) return null;
    Object.keys(hourly).forEach(function(k) {
      hourly[k].s = Math.round(hourly[k].s * 100) / 100;
    });
    var txOut = {
      totalChecks: totalChecks,
      totalRev: Math.round(totalRev * 100) / 100,
      daysCount: Object.keys(daysMap).length,
      hourly: hourly,
      buckets: buckets
    };
    if (rev && rev !== '0' && typeof cachePutJsonChunked_ === 'function') {
      cachePutJsonChunked_(txCacheKey, txOut, 600);
    }
    return txOut;
  } catch (swErr) {
    swallow_('computeTxAnalytics_', swErr);
    return null;
  }
}

function getAdmin_(ss, opts) {
  var historyDays = (opts && opts.historyDays != null) ? Math.max(0, Number(opts.historyDays) || 0) : 180;
  var salesCutoffIso = historyDays > 0
    ? Utilities.formatDate(new Date(Date.now() - historyDays * 86400000), getAppTimeZone_(), 'yyyy-MM-dd')
    : '';
  var map = getSettingsMap_(ss);
  var shT = ss.getSheetByName('Задачи').getDataRange().getValues();
  var tasks = [];
  for (var i = 1; i < shT.length; i++) {
    var r = shT[i];
    var codeStr = String(r[0] || '').trim();
    var titleStr = String(r[3] || '').trim();
    /* __SYS_CONFIG_V19__ передаётся клиенту для синхронизации конверта состояния и скрывается клиентом */
    if (!titleStr && !r[1]) continue;
    tasks.push({
      row: i + 1,
      id: codeStr || ('r' + (i + 1)),
      block: String(r[1] || 'Открытие'),
      groupName: String(r[2] || ''),
      title: titleStr,
      instruction: String(r[4] || ''),
      photo: String(r[5] || 'нет').toLowerCase(),
      photoMode: String(r[5] || 'нет').toLowerCase(),
      mediaRequired: String(r[5] || 'нет').toLowerCase() === 'да',
      responsible: String(r[6] || 'Администратор'),
      active: String(r[7] || 'да').toLowerCase()
    });
  }

  var shSales = ss.getSheetByName('Продажи');
  var salesRows = shSales ? shSales.getDataRange().getValues() : [];
  var productsByDateMap = {};
  var salesLog = [];
  var salesLogTotalRows = 0;
  for (var sIdx = 1; sIdx < salesRows.length; sIdx++) {
    var sr = salesRows[sIdx];
    if (!sr[0] || !sr[3]) continue;
    var sDate = fmtIso_(sr[0]);
    var sShift = String(sr[1] || '');
    var sBarista = String(sr[2] || '');
    var sName = String(sr[3] || '');
    var sKind = String(sr[4] || classifyCoffeeServer_(sName));
    var sPrice = Number(sr[5]) || 0;
    var sQty = Number(sr[6]) || 0;
    var sSum = Number(sr[7]) || 0;
    var sHash = String(sr[8] || '');
    if (sQty <= 0) continue;
    salesLogTotalRows++;
    if (!productsByDateMap[sDate]) productsByDateMap[sDate] = {};
    var pm = productsByDateMap[sDate][sName] || (productsByDateMap[sDate][sName] = {
      name: sName, kind: sKind, price: sPrice, qty: 0, sum: 0, date: sDate, barista: sBarista
    });
    pm.qty += sQty;
    pm.sum += sSum;
    if (salesCutoffIso && sDate < salesCutoffIso) continue;
    var kindRu = (sKind === 'coffee' || sKind.toLowerCase() === 'кофе') ? 'Кофе' : ((sKind === 'non_coffee' || sKind.toLowerCase() === 'не-кофе') ? 'Не-кофе' : (sKind || 'Прочее'));
    salesLog.push({
      date: sDate, shift: sShift, barista: sBarista, name: sName,
      kind: kindRu, rawKind: sKind, price: sPrice, qty: sQty, sum: sSum, csvHash: sHash
    });
  }
  var productsByDate = {};
  Object.keys(productsByDateMap).forEach(function(dKey) {
    productsByDate[dKey] = Object.keys(productsByDateMap[dKey]).map(function(nKey) {
      return productsByDateMap[dKey][nKey];
    }).sort(function(a, b) { return b.qty - a.qty; });
  });

  var shC = ss.getSheetByName('Касса').getDataRange().getValues();
  var cash = [];
  for (var j = 1; j < shC.length; j++) {
    var rc = shC[j]; if (!rc[0]) continue;
    var cDate = fmtIso_(rc[0]);
    var dayProds = productsByDate[cDate] || [];
    var calcCof = dayProds.filter(function(p){ return p.kind === 'coffee'; }).reduce(function(a, p){ return a + p.qty; }, 0);
    var calcNonCof = dayProds.filter(function(p){ return p.kind === 'non_coffee'; }).reduce(function(a, p){ return a + p.qty; }, 0);
    var calcRevw = dayProds.filter(function(p){ return p.kind === 'review'; }).reduce(function(a, p){ return a + p.qty; }, 0);
    var cStart = (rc[7] !== undefined && rc[7] !== '') ? Number(rc[7]) : null;
    var cEnd = (rc[8] !== undefined && rc[8] !== '') ? Number(rc[8]) : null;
    var woShots = (rc[9] !== undefined && rc[9] !== '') ? Number(rc[9]) : 0;
    var cofQty = (rc[10] !== undefined && rc[10] !== '') ? Number(rc[10]) : calcCof;
    var nonCofQty = (rc[11] !== undefined && rc[11] !== '') ? Number(rc[11]) : calcNonCof;
    var revwQty = (rc[12] !== undefined && rc[12] !== '') ? Number(rc[12]) : calcRevw;
    var unaccShots = (rc[13] !== undefined && rc[13] !== '') ? Number(rc[13]) : 0;
    var hashesArr = [];
    if (rc[14]) {
      try { hashesArr = JSON.parse(String(rc[14])); } catch (_) { hashesArr = String(rc[14]).split(',').filter(Boolean); }
    }
    var shiftsArr = [];
    if (rc[15]) {
      try { shiftsArr = JSON.parse(String(rc[15])); } catch (_) { shiftsArr = []; }
    }
    var cCashNum = parseRubNum_(rc[1]);
    var cCardNum = parseRubNum_(rc[2]);
    cash.push({
      date: cDate,
      cash: cCashNum,
      card: cCardNum,
      revenue: cCashNum + cCardNum,
      total: cCashNum + cCardNum,
      checks: parseRubNum_(rc[3]),
      writeoff: parseRubNum_(rc[4]),
      topItems: String(rc[5] || ''),
      barista: String(rc[6] || ''),
      counterStart: cStart,
      counterEnd: cEnd,
      writeoffShots: woShots,
      coffeeQty: cofQty,
      nonCoffeeQty: nonCofQty,
      reviewQty: revwQty,
      unaccountedShots: unaccShots,
      csvHashes: Array.isArray(hashesArr) ? hashesArr : [],
      shifts: Array.isArray(shiftsArr) ? shiftsArr : [],
      products: dayProds
    });
  }

  // Автоматическое подключение и миграция ранее загруженных финансовых данных из листа «Coffee_illy_Cash»
  var shLegacyCash = ss.getSheetByName('Coffee_illy_Cash');
  if (shLegacyCash) {
    try {
      var legRowsForSales = shLegacyCash.getDataRange().getValues();
      var datesWithSales = {};
      salesLog.forEach(function(sl) { if (sl && sl.date) datesWithSales[sl.date] = true; });
      for (var lsi = 1; lsi < legRowsForSales.length; lsi++) {
        var lsr = legRowsForSales[lsi];
        var lsDate = fmtIso_(lsr[0]);
        if (!lsDate || datesWithSales[lsDate] || !lsr[10]) continue;
        var lsBar = String(lsr[2] || 'Бариста');
        var lsArr = [];
        try { lsArr = JSON.parse(String(lsr[10])); } catch (_) { lsArr = []; }
        if (Array.isArray(lsArr)) {
          lsArr.forEach(function(it) {
            if (!it || !it.name) return;
            var q = Number(it.qty || 0);
            var s = Number(it.sum || 0);
            if (q <= 0) return;
            var rk = classifyCoffeeServer_(it.name);
            var kr = rk === 'coffee' ? 'Кофе' : 'Не-кофе';
            salesLog.push({
              date: lsDate, shift: lsBar, barista: lsBar, name: String(it.name),
              kind: kr, rawKind: rk, price: q > 0 ? Math.round((s / q) * 100) / 100 : 0,
              qty: q, sum: s, csvHash: 'legacy_cash'
            });
          });
        }
      }
    } catch (swErr) { swallow_('getAdmin_', swErr); }
  }
  if (shLegacyCash) {
    var legCashRows = shLegacyCash.getDataRange().getValues();
    var existingCashDates = {};
    cash.forEach(function(cItem) { existingCashDates[cItem.date] = true; });
    for (var lc = 1; lc < legCashRows.length; lc++) {
      var lrc = legCashRows[lc];
      if (!lrc[0]) continue;
      var lDate = fmtIso_(lrc[0]);
      if (!lDate || existingCashDates[lDate]) continue;
      var lWho = String(lrc[2] || 'Бариста');
      var lCashVal = parseRubNum_(lrc[3]);
      var lCardVal = parseRubNum_(lrc[4]);
      var lChecksVal = parseRubNum_(lrc[6]);
      var lWoVal = parseRubNum_(lrc[8]);
      var lHits = String(lrc[9] || '');
      var lProds = [];
      if (lrc[10]) {
        try { lProds = JSON.parse(String(lrc[10])); } catch (_) { lProds = []; }
      }
      if (!Array.isArray(lProds)) lProds = [];
      lProds = lProds.map(function(p) {
        var pName = String((p && p.name) || '');
        var pQty = parseRubNum_(p && p.qty);
        var pSum = parseRubNum_(p && p.sum);
        return {
          name: pName,
          kind: (p && p.kind) || classifyCoffeeServer_(pName),
          price: pQty > 0 ? Math.round(pSum / pQty) : 0,
          qty: pQty,
          sum: pSum,
          date: lDate,
          barista: lWho
        };
      }).filter(function(p) { return p.name && p.qty > 0; });
      if (lProds.length && (!productsByDate[lDate] || !productsByDate[lDate].length)) {
        productsByDate[lDate] = lProds;
      }
      var lCof = lProds.filter(function(p){ return p.kind === 'coffee'; }).reduce(function(a, p){ return a + p.qty; }, 0);
      var lNonCof = lProds.filter(function(p){ return p.kind === 'non_coffee'; }).reduce(function(a, p){ return a + p.qty; }, 0);
      var lRevw = lProds.filter(function(p){ return p.kind === 'review'; }).reduce(function(a, p){ return a + p.qty; }, 0);
      var legShift = [{
        name: lWho,
        cash: lCashVal,
        card: lCardVal,
        checks: lChecksVal,
        writeoff: lWoVal,
        writeoffShots: 0,
        prevCounter: null,
        counter: null,
        cups: lCof || lChecksVal,
        coffeeQty: lCof
      }];
      cash.push({
        date: lDate,
        cash: lCashVal,
        card: lCardVal,
        checks: lChecksVal,
        writeoff: lWoVal,
        topItems: lHits,
        barista: lWho,
        counterStart: null,
        counterEnd: null,
        writeoffShots: 0,
        coffeeQty: lCof,
        nonCoffeeQty: lNonCof,
        reviewQty: lRevw,
        unaccountedShots: 0,
        csvHashes: [],
        shifts: legShift,
        products: productsByDate[lDate] || lProds
      });
      existingCashDates[lDate] = true;
    }
  }
  cash.sort(function(a, b) { return String(a.date || '').localeCompare(String(b.date || '')); });

  var shE = ss.getSheetByName('Расходы').getDataRange().getValues();
  var expenses = [];
  for (var k = 1; k < shE.length; k++) {
    var re = shE[k]; if (!re[0]) continue;
    expenses.push({
      id: String(re[0]),
      date: fmtIso_(re[1]),
      category: String(re[2] || 'Прочее'),
      amount: parseRubNum_(re[3]),
      comment: String(re[4] || '')
    });
  }
  var shLegacyExp = ss.getSheetByName('Coffee_illy_Expenses');
  if (shLegacyExp) {
    var legExpRows = shLegacyExp.getDataRange().getValues();
    var existingExpKeys = {};
    expenses.forEach(function(eItem) { existingExpKeys[eItem.date + ':' + eItem.category + ':' + eItem.amount] = true; });
    for (var le = 1; le < legExpRows.length; le++) {
      var lre = legExpRows[le];
      if (!lre[0] && !lre[1]) continue;
      var leDate = fmtIso_(lre[1]);
      var leCat = String(lre[2] || 'Прочее');
      var leAmt = parseRubNum_(lre[3]);
      var leCom = String(lre[4] || '');
      if (!leDate || leAmt <= 0) continue;
      var eKey = leDate + ':' + leCat + ':' + leAmt;
      if (existingExpKeys[eKey]) continue;
      var leId = String(lre[0] || ('EXP-LEG-' + le));
      expenses.push({ id: leId, date: leDate, category: leCat, amount: leAmt, comment: leCom });
      existingExpKeys[eKey] = true;
    }
  }
  expenses.sort(function(a, b) { return String(a.date || '').localeCompare(String(b.date || '')); });

  var shI = ss.getSheetByName('Поломки').getDataRange().getValues();
  var incidents = [];
  for (var m = 1; m < shI.length; m++) {
    var ri = shI[m]; if (!ri[0]) continue;
    var hist = [];
    try { hist = JSON.parse(String(ri[11] || '[]')); } catch (swErr) { swallow_('getAdmin_', swErr); }
    incidents.push({
      id: String(ri[0]),
      date: fmtIso_(ri[1]),
      time: fmtTime_(ri[2]),
      step: String(ri[3] || 'Проблема'),
      text: String(ri[4] || ''),
      priority: String(ri[5] || 'Терпит'),
      status: String(ri[6] || 'Новая проблема'),
      who: String(ri[7] || 'Бариста'),
      owner: String(ri[8] || 'Администратор'),
      photo: String(ri[9] || ''),
      incType: String(ri[10] || 'Поломка оборудования'),
      history: hist
    });
  }
  var shLegacyInc = ss.getSheetByName('Coffee_illy_Incidents');
  if (shLegacyInc) {
    var legIncRows = shLegacyInc.getDataRange().getValues();
    var existingIncIds = {};
    incidents.forEach(function(iItem) { existingIncIds[iItem.id] = true; });
    for (var li = 1; li < legIncRows.length; li++) {
      var lri = legIncRows[li];
      if (!lri[0] && !lri[1]) continue;
      var liId = 'INC-LEG-' + String(lri[0] || li).replace(/[^0-9a-zA-Z_-]/g, '');
      if (existingIncIds[liId]) continue;
      var liDate = fmtIso_(lri[1]);
      if (!liDate) continue;
      incidents.push({
        id: liId,
        date: liDate,
        time: fmtTime_(lri[2]),
        step: String(lri[5] || 'Проблема'),
        text: String(lri[6] || ''),
        priority: String(lri[7] || 'Терпит'),
        status: String(lri[9] || '').toLowerCase() === 'resolved' ? 'Решена' : (String(lri[9] || '') || 'Новая проблема'),
        who: String(lri[4] || 'Бариста'),
        owner: String(lri[10] || 'Администратор'),
        photo: String(lri[8] || ''),
        incType: 'Поломка оборудования',
        history: []
      });
      existingIncIds[liId] = true;
    }
  }

  var extMap = {};
  try { extMap = JSON.parse(map.DEADLINE_EXTENSIONS_JSON || '{}'); } catch (swErr) { swallow_('getAdmin_', swErr); }
  var cBlocks = getChecklistBlocksFromSheet_(ss, map);
  var pr = getDailyPlansAndRosterFromSheet_(ss, map);
  var rawCats = String(map.CATEGORIES || '').split(',').map(function(c){ return c.trim(); }).filter(Boolean);
  var compactMode = !!(opts && opts.compactAdmin);
  var normLoc = String(map.LOCATION || '').trim();
  if (!normLoc || normLoc === 'Кофейня №1') normLoc = 'ILLY';
  var outTasks = dedupeTasksV94_(tasks);
  if (compactMode) {
    outTasks = outTasks.filter(function(t) {
      return t && String(t.id || '') !== '__SYS_CONFIG_V19__' && String(t.title || '') !== '__SYS_SYNC__';
    });
  }
  var outCash = cash.reverse().map(function(c) {
    if (!c) return c;
    var hasPr = Array.isArray(c.products) && c.products.length > 0;
    if (compactMode && salesLog.length > 0 && hasPr) {
      return Object.assign({}, c, { hasProducts: true, products: [] });
    }
    return hasPr ? Object.assign({}, c, { hasProducts: true }) : c;
  });
  var cutoff14Iso = isoDate_(new Date(Date.now() - 14 * 86400000));
  var outIncidents = incidents.reverse().map(function(inc) {
    if (!compactMode || !inc) return inc;
    var stLow = String(inc.status || '').toLowerCase();
    var isCl = stLow.indexOf('реш') >= 0 || stLow.indexOf('закр') >= 0;
    var isOld = inc.date && String(inc.date).slice(0, 10) < cutoff14Iso;
    if ((isCl || isOld) && typeof inc.photo === 'string' && inc.photo.indexOf('data:image/') === 0 && inc.photo.length > 12288) {
      return Object.assign({}, inc, { photo: '', inlinePhotoOmitted: true });
    }
    return inc;
  });
  var rawChecklists = getChecklistsLogFromSheet_(ss);
  var outChecklists = compactMode ? rawChecklists.map(function(cl) {
    if (!cl || !Array.isArray(cl.photos) || !cl.photos.length) return cl;
    var cDt = String(cl.date || '').slice(0, 10);
    if (cDt && cDt < cutoff14Iso) {
      return Object.assign({}, cl, { photos: sanitizeChecklistPhotosArray_(cl.photos, 12288) });
    }
    return cl;
  }) : rawChecklists;

  return {
    ok: true,
    v: 97,
    serverVersion: SERVER_VERSION,
    rev: getDataRev_(),
    today: isoDate_(),
    location: normLoc,
    plan: Number(map.PLAN) || 2200,
    woNorm: Number(map.WO_NORM) || 15,
    minAvgCheck: Number(map.MIN_AVG_CHECK) || 35,
    planChecks: Number(map.PLAN_CHECKS) || 75,
    photoAll: map.PHOTO_ALL || 'нет',
    initCounter: Number(map.INIT_COUNTER) || 600,
    openStart: map.OPEN_START || '07:30',
    deadline: map.DEADLINE || '08:30',
    dayStart: map.DAY_START || '11:00',
    dayDeadline: map.DAY_DEADLINE || '18:30',
    closeStart: map.CLOSE_START || '21:30',
    closeDeadline: map.CLOSE_DEADLINE || '22:30',
    checklistBlocks: cBlocks,
    dailyPlans: pr.dailyPlans,
    shiftRoster: pr.shiftRoster,
    deadlineExtensions: extMap,
    blocks: cBlocks.filter(function(b){ return !b.isCash && b.name !== 'Касса'; }).map(function(b){ return b.name; }),
    categories: rawCats.length ? rawCats : ['Закупка продуктов', 'Аренда', 'Зарплата', 'Коммунальные', 'Реклама', 'Ремонт и оборудование', 'Прочее'],
    tasks: outTasks,
    cash: outCash,
    productsByDate: compactMode ? {} : productsByDate,
    salesLog: salesLog,
    txAnalytics: computeTxAnalytics_(ss),
    expenses: expenses.reverse(),
    incidents: outIncidents,
    announcements: getAnnouncements_(ss),
    staff: getStaffList_(ss),
    ttk: getTtkList_(ss),
    goodDeeds: getGoodDeedsFromSheet_(ss),
    goodDeedsLog: getJsonProp_('COFFEE_GOOD_DEEDS_LOG_JSON', {}),
    standardFlags002: getStandardFlags002_(map),
    disciplineOtch02: computeDisciplineOtch02Server_(ss, { date: isoDate_(), map: map }),
    serviceAudits: getServiceAuditsFromSheet_(ss),
    checklists: outChecklists,
    userDrafts: getJsonProp_('COFFEE_USER_DRAFTS_JSON', {}),
    userActiveState: getJsonProp_('COFFEE_USER_ACTIVE_STATE_JSON', {}),
    personalTasksDone: getJsonProp_('COFFEE_PERSONAL_TASKS_DONE_JSON', {}),
    tgUserBindings: getJsonProp_('COFFEE_TG_USER_BINDINGS_JSON', {}),
    customNomenclatureRules: getJsonProp_('COFFEE_CUSTOM_NOMENCLATURE_JSON', null) || getJsonProp_('COFFEE_NOMENCLATURE_RULES_JSON', {}),
    inventory: getSeededInventory_(ss),
    inventoryMoves: getInventoryMovesRecent_(ss),
    expiryItems: getJsonProp_('COFFEE_EXPIRY_ITEMS_JSON', []),
    auditLog: (function() {
      var shA = ss.getSheetByName('Журнал') || ss.getSheetByName('Аудит');
      if (!shA || shA.getLastRow() <= 1) return [];
      var aRows = shA.getDataRange().getValues();
      var outA = [];
      for (var ai = aRows.length - 1; ai >= 1 && outA.length < 250; ai--) {
        var ar = aRows[ai];
        if (!ar[0] && !ar[2] && !ar[3]) continue;
        outA.push({
          date: fmtIso_(ar[0]),
          time: fmtTime_(ar[1]),
          actor: String(ar[2] || 'Система'),
          action: String(ar[3] || ''),
          text: String(ar[3] || '') + (ar[4] ? (' · ' + String(ar[4])) : '')
        });
      }
      return outA;
    })(),
    shopId: ACTIVE_SHOP_ID_,
    salesLogWindowDays: historyDays,
    salesLogTotalRows: salesLogTotalRows,
    shops: getShopsList_(map),
    staffPresence: getStaffPresenceToday_(ss),
    staffNotifPrefs: getStaffNotifPrefsMap_(),
    payrollRates: getPayrollRatesMap_(),
    cashMeta: getCashMetaMap_(),
    photoReviews: getPhotoReviewsMap_(),
    foodCostMeta: getFoodCostMetaMap_(),
    inventoryAudits: getInventoryAuditsList_(),
    lastBackup: getJsonProp_('COFFEE_BACKUP_META_JSON', null),
    tgChat: PropertiesService.getScriptProperties().getProperty('TG_CHAT_ID_SECRET') || map.TG_CHAT || '',
    webappUrl: map.WEBAPP_URL || '',
    autopilotEnabled: PropertiesService.getScriptProperties().getProperty('AUTOPILOT_ENABLED') === '1',
    dailyOverrides: getDailyOverridesMap_(),
    todayShiftStaff: (function() {
      var dtA = isoDate_();
      var wdA = getWeekdayRuV93_(new Date(), getAppTimeZone_());
      var prA = getDailyPlansAndRosterFromSheet_(ss, map) || { dailyPlans: {}, shiftRoster: {} };
      return (resolveTargetBaristasForDay_(ss, wdA, prA, dtA).staff || []).map(function(s) { return s.name; });
    })(),
    todayDayOff: (function() {
      var dtA = isoDate_();
      var wdA = getWeekdayRuV93_(new Date(), getAppTimeZone_());
      var prA = getDailyPlansAndRosterFromSheet_(ss, map) || { dailyPlans: {}, shiftRoster: {} };
      return !!resolveTargetBaristasForDay_(ss, wdA, prA, dtA).dayOff;
    })(),
    serverTime: Utilities.formatDate(new Date(), getAppTimeZone_(), 'HH:mm'),
    settings: getSettingsArray_(map)
  };
}

function getDashboard_(ss, dateStr) {
  var adm = getAdmin_(ss);
  var day = dateStr || adm.today;
  var c = null;
  for (var i = 0; i < adm.cash.length; i++) {
    if (adm.cash[i].date === day) { c = adm.cash[i]; break; }
  }
  var rev = c ? (c.cash + c.card) : 0;
  var chks = c ? c.checks : 0;

  var shChk = ss.getSheetByName('Чек-листы');
  var chkRows = shChk ? shChk.getDataRange().getValues() : [];
  var openedAt = '';
  var photoReports = [];
  for (var j = 1; j < chkRows.length; j++) {
    var r = chkRows[j];
    if (fmtIso_(r[0]) === day) {
      var tm = fmtTime_(r[1]);
      var blk = String(r[2] || '');
      if (blk === 'Открытие' && (!openedAt || tm < openedAt)) openedAt = tm;
      var phs = [];
      try { phs = JSON.parse(String(r[5] || '[]')); } catch (swErr) { swallow_('getDashboard_', swErr); }
      if (phs.length) photoReports.push({ time: tm, block: blk, who: String(r[3] || ''), photos: phs });
    }
  }

  var days14 = [];
  var baseD = new Date(day + 'T12:00:00');
  for (var d = 13; d >= 0; d--) {
    var curD = new Date(baseD.getTime() - d * 86400000);
    var ds = isoDate_(curD);
    var fc = null;
    for (var k = 0; k < adm.cash.length; k++) { if (adm.cash[k].date === ds) { fc = adm.cash[k]; break; } }
    var dExp = 0;
    for (var e = 0; e < adm.expenses.length; e++) { if (adm.expenses[e].date === ds) dExp += adm.expenses[e].amount; }
    var dWo = fc ? fc.writeoff : 0;
    days14.push({ date: ds, revenue: fc ? (fc.cash + fc.card) : 0, writeoff: dWo, expenses: dExp, outflow: dWo + dExp, barista: fc ? fc.barista : '' });
  }

  return {
    ok: true,
    date: day,
    isToday: day === adm.today,
    location: adm.location,
    plan: adm.plan,
    woNorm: adm.woNorm,
    minAvgCheck: adm.minAvgCheck,
    planChecks: adm.planChecks,
    deadline: adm.deadline,
    checklistBlocks: adm.checklistBlocks,
    dailyPlans: adm.dailyPlans,
    hasData: !!c,
    revenue: rev,
    cash: c ? c.cash : 0,
    card: c ? c.card : 0,
    checks: chks,
    avg: chks > 0 ? Math.round(rev / chks) : 0,
    writeoff: c ? c.writeoff : 0,
    writeoffShots: c ? (c.writeoffShots || 0) : 0,
    counterStart: c ? c.counterStart : null,
    counterEnd: c ? c.counterEnd : null,
    coffeeQty: c ? (c.coffeeQty || 0) : 0,
    nonCoffeeQty: c ? (c.nonCoffeeQty || 0) : 0,
    reviewQty: c ? (c.reviewQty || 0) : 0,
    unaccountedShots: c ? (c.unaccountedShots || 0) : 0,
    shifts: c ? (c.shifts || []) : [],
    products: c ? (c.products || []) : ((adm.productsByDate && adm.productsByDate[day]) || []),
    productsByDate: adm.productsByDate || {},
    barista: c ? c.barista : '',
    openedAt: openedAt,
    kpi: {
      revenue: { value: c ? rev : null, currency: 'RUB_PMR', dataQuality: c ? 'verified' : 'missing', source: 'Касса' },
      checks: { value: c ? chks : null, dataQuality: c ? 'verified' : 'missing', source: 'Касса' },
      averageTicket: { value: (c && chks > 0) ? Math.round(rev / chks) : null, currency: 'RUB_PMR', dataQuality: (c && chks > 0) ? 'verified' : 'missing', source: 'Касса' },
      cogs: { value: null, currency: 'RUB_PMR', dataQuality: 'missing', reason: 'Отсутствуют утверждённые рецептуры ТТК с закупочными ценами' },
      netProfit: { value: null, currency: 'RUB_PMR', dataQuality: 'missing', reason: 'Себестоимость (COGS) не рассчитана' }
    },
    days: days14,
    incidents: adm.incidents,
    announcements: adm.announcements,
    staff: adm.staff,
    photoReports: photoReports
  };
}

function getReport_(ss, fromStr, toStr) {
  var adm = getAdmin_(ss);
  var from = fromStr || adm.today;
  var to = toStr || adm.today;
  var prodMap = {};
  var pbd = adm.productsByDate || {};
  Object.keys(pbd).forEach(function(dKey) {
    if (dKey >= from && dKey <= to) {
      (pbd[dKey] || []).forEach(function(p) {
        var m = prodMap[p.name] || (prodMap[p.name] = { name: p.name, kind: p.kind || classifyCoffeeServer_(p.name), price: p.price || 0, qty: 0, sum: 0 });
        m.qty += Number(p.qty) || 0;
        m.sum += Number(p.sum) || 0;
      });
    }
  });
  var products = Object.keys(prodMap).map(function(k) { return prodMap[k]; }).sort(function(a, b) { return b.qty - a.qty; });

  var cashInPeriod = (adm.cash || []).filter(function(c) { return c.date >= from && c.date <= to; }).slice().sort(function(a, b) { return a.date.localeCompare(b.date); });
  var expInPeriod = (adm.expenses || []).filter(function(e) { return e.date >= from && e.date <= to; });
  var revTotal = 0, cashTotal = 0, cardTotal = 0, chkTotal = 0, woTotal = 0, woShotsTotal = 0;
  var reconciliationWarnings = [];
  var series = cashInPeriod.map(function(c) {
    var r = (Number(c.cash) || 0) + (Number(c.card) || 0);
    var dExp = expInPeriod.filter(function(e) { return e.date === c.date; }).reduce(function(a, x) { return a + (Number(x.amount) || 0); }, 0);
    revTotal += r;
    cashTotal += Number(c.cash) || 0;
    cardTotal += Number(c.card) || 0;
    chkTotal += Number(c.checks) || 0;
    woTotal += Number(c.writeoff) || 0;
    woShotsTotal += Number(c.writeoffShots) || 0;
    var cDelta = counterDeltaServer_(c.counterStart, c.counterEnd);
    if (c.unaccountedShots > 0) {
      reconciliationWarnings.push(c.date + ' (' + (c.barista || 'Бариста') + '): необъяснённая разница счётчика ' + c.unaccountedShots + ' порц.');
    }
    if (c.reviewQty > 0) {
      reconciliationWarnings.push(c.date + ': неопределённая номенклатура ' + c.reviewQty + ' шт.');
    }
    return {
      date: c.date,
      revenue: r,
      expenses: dExp,
      profit: r - dExp,
      checks: c.checks || 0,
      avg: c.checks > 0 ? Math.round(r / c.checks) : 0,
      cash: c.cash || 0,
      card: c.card || 0,
      writeoff: c.writeoff || 0,
      writeoffShots: c.writeoffShots || 0,
      counterStart: c.counterStart,
      counterEnd: c.counterEnd,
      counterDelta: cDelta,
      coffeeQty: c.coffeeQty || 0,
      nonCoffeeQty: c.nonCoffeeQty || 0,
      reviewQty: c.reviewQty || 0,
      unaccountedShots: c.unaccountedShots || 0,
      barista: c.barista || '',
      shifts: c.shifts || []
    };
  });
  var expTotal = expInPeriod.reduce(function(a, x) { return a + (Number(x.amount) || 0); }, 0);
  var catMap = {};
  expInPeriod.forEach(function(e) { catMap[e.category] = (catMap[e.category] || 0) + (Number(e.amount) || 0); });
  var byCategory = Object.keys(catMap).map(function(k) { return { category: k, sum: catMap[k] }; }).sort(function(a, b) { return b.sum - a.sum; });

  return {
    ok: true,
    from: from,
    to: to,
    days: Math.max(1, series.length || 7),
    categories: adm.categories,
    plan: adm.plan * Math.max(1, series.length || 7),
    pct: (adm.plan * Math.max(1, series.length || 1)) > 0 ? Math.round((revTotal / (adm.plan * Math.max(1, series.length || 1))) * 100) : 0,
    delta: null,
    finance: { revenue: revTotal, expenses: expTotal, profit: revTotal - expTotal, prevProfit: 0, margin: revTotal > 0 ? Math.round(((revTotal - expTotal) / revTotal) * 100) : 0, writeoff: woTotal, writeoffShots: woShotsTotal, byCategory: byCategory, list: expInPeriod },
    totals: { days: series.length, revenue: revTotal, checks: chkTotal, avg: chkTotal > 0 ? Math.round(revTotal / chkTotal) : 0, cash: cashTotal, card: cardTotal, writeoff: woTotal, writeoffShots: woShotsTotal },
    series: series,
    products: products,
    productsByDate: adm.productsByDate || {},
    salesLog: adm.salesLog || [],
    reconciliationWarnings: reconciliationWarnings,
    tasks: [],
    incidentList: adm.incidents,
    announcements: adm.announcements,
    staff: adm.staff,
    discipline: { openings: 0, late: 0, missed: 0, checklists: 0, problemSteps: 0 },
    incidents: { total: adm.incidents.length, open: 0, resolved: 0, critical: 0 }
  };
}

function saveSetting_(ss, b) {
  if (b && String(b.id || '').trim() === 'ADMIN_PIN') {
    var rawPin = String(b.value != null ? b.value : '').trim();
    if (rawPin && rawPin.indexOf('••') === -1 && rawPin.indexOf('sha256:') !== 0) {
      var propsPin = PropertiesService.getScriptProperties();
      propsPin.setProperty('ADMIN_PIN_HASH', hashPinV2_(rawPin));
      try {
        var scPin = CacheService.getScriptCache();
        scPin.remove('rl_v21_admin');
        scPin.remove('rl_v21_admin_api');
      } catch (_) { /* cache is best-effort */ }
      b = { id: 'ADMIN_PIN', value: '••' };
    }
  }
  var sh = ss.getSheetByName('Настройки');
  var rows = sh.getDataRange().getValues();
  var k = normSetKey_(b.id || b.key || '');
  if (!k) return { ok: true };
  var matchRows = [];
  for (var i = 1; i < rows.length; i++) {
    if (normSetKey_(rows[i][0]) === k) matchRows.push(i + 1);
  }
  if (matchRows.length) {
    sh.getRange(matchRows[0], 2).setValue(b.value);
    for (var dup = matchRows.length - 1; dup >= 1; dup--) {
      try { sh.deleteRow(matchRows[dup]); } catch (_) {
        try { sh.getRange(matchRows[dup], 1, 1, 2).clearContent(); } catch (swErr) { swallow_('saveSetting_', swErr); }
      }
    }
    return { ok: true };
  }
  sh.appendRow(safeRow_([k, b.value]));
  return { ok: true };
}

function normalizeChecklistBlock_(b, idx) {
  if (!b || !b.name) return null;
  var nm = String(b.name).trim();
  var st = String(b.scheduleType || 'daily').trim().toLowerCase();
  if (st !== 'weekly' && st !== 'date') st = 'daily';
  var sDays = Array.isArray(b.scheduleDays)
    ? b.scheduleDays.map(function(d) { return String(d || '').trim(); }).filter(Boolean)
    : [];
  var sDate = String(b.scheduleDate || '').trim().slice(0, 10);
  return {
    id: String(b.id || ('blk_' + idx)).trim(),
    name: nm,
    openTime: String(b.openTime || '07:30').trim(),
    deadline: String(b.deadline || '08:30').trim(),
    isCash: !!(b.isCash || nm === 'Касса'),
    active: (b.active !== false && b.active !== 0 && String(b.active == null ? 'да' : b.active).trim().toLowerCase() !== 'нет' && String(b.active == null ? 'да' : b.active).trim().toLowerCase() !== 'false' && String(b.active == null ? 'да' : b.active).trim() !== '0'),
    assignee: String(b.assignee || '').trim(),
    scheduleType: st,
    scheduleDays: sDays,
    scheduleDate: sDate
  };
}

function syncChecklistBlocksSheet_(ss, blocks) {
  var sh = ss.getSheetByName('Таймлайн');
  if (!sh) sh = ss.insertSheet('Таймлайн');
  var normalized = [];
  (Array.isArray(blocks) ? blocks : []).forEach(function(b, idx) {
    var nb = normalizeChecklistBlock_(b, idx);
    if (nb) normalized.push(nb);
  });
  // Сохраняем JSON первым — гарантирует сохранность даже при ограничениях листа
  saveSetting_(ss, { id: 'CHECKLIST_BLOCKS_JSON', value: JSON.stringify(normalized) });

  var headers = ['ID', 'Название чек-листа', 'Открытие (ЧЧ:ММ)', 'Дедлайн (ЧЧ:ММ)', 'Касса (да/нет)', 'Активен (да/нет)', 'Сотрудник', 'Периодичность', 'Дни / Дата'];
  if (sh.getLastRow() === 0) {
    sh.appendRow(safeRow_(headers));
  } else if (typeof sh.getRange === 'function') {
    try { sh.getRange(1, 1, 1, headers.length).setValues([headers]); } catch (swErr) { swallow_('syncChecklistBlocksSheet_', swErr); }
  }

  var rows = normalized.map(function(b) {
    var schedInfo = b.scheduleType === 'weekly' ? b.scheduleDays.join(',') : (b.scheduleType === 'date' ? b.scheduleDate : '');
    return [
      b.id,
      b.name,
      b.openTime,
      b.deadline,
      b.isCash ? 'да' : 'нет',
      b.active === false ? 'нет' : 'да',
      b.assignee || '',
      b.scheduleType || 'daily',
      schedInfo
    ];
  });

  // Атомарная перезапись без deleteRows (исключает краш Google Sheets «Cannot delete all non-frozen rows»)
  if (rows.length && typeof sh.getRange === 'function') {
    sh.getRange(2, 1, rows.length, headers.length).setValues(rows);
    var last = sh.getLastRow();
    if (last > rows.length + 1) {
      try { sh.getRange(rows.length + 2, 1, last - (rows.length + 1), headers.length).clearContent(); } catch (swErr) { swallow_('syncChecklistBlocksSheet_', swErr); }
    }
  } else if (!rows.length && sh.getLastRow() > 1 && typeof sh.getRange === 'function') {
    try { sh.getRange(2, 1, sh.getLastRow() - 1, headers.length).clearContent(); } catch (swErr) { swallow_('syncChecklistBlocksSheet_', swErr); }
  }

  normalized.forEach(function(b) {
    if (b.name === 'Открытие') {
      saveSetting_(ss, { id: 'OPEN_START', value: b.openTime || '07:30' });
      saveSetting_(ss, { id: 'DEADLINE', value: b.deadline || '08:30' });
    } else if (b.name === 'Лайн Чек 1') {
      saveSetting_(ss, { id: 'LC1_START', value: b.openTime || '08:30' });
      saveSetting_(ss, { id: 'LC1_DEADLINE', value: b.deadline || '09:30' });
    } else if (b.name === 'Лайн Чек 2') {
      saveSetting_(ss, { id: 'LC2_START', value: b.openTime || '14:00' });
      saveSetting_(ss, { id: 'LC2_DEADLINE', value: b.deadline || '16:00' });
    } else if (b.name === 'Закрытие') {
      saveSetting_(ss, { id: 'CLOSE_START', value: b.openTime || '21:30' });
      saveSetting_(ss, { id: 'CLOSE_DEADLINE', value: b.deadline || '22:30' });
    } else if (b.isCash || b.name === 'Касса') {
      saveSetting_(ss, { id: 'CASH_START', value: b.openTime || '22:00' });
      saveSetting_(ss, { id: 'CASH_DEADLINE', value: b.deadline || '23:59' });
    }
  });
  return normalized;
}

function saveChecklistBlocks_(ss, b) {
  var blocks = Array.isArray(b.blocks) ? b.blocks : [];
  blocks = syncChecklistBlocksSheet_(ss, blocks);
  // Если блок переименован — переносим привязку всех его задач в листе «Задачи»
  if (b && b.renamedBlocks && typeof b.renamedBlocks === 'object') {
    var shT = ss.getSheetByName('Задачи');
    if (shT && shT.getLastRow() > 1) {
      var tRows = shT.getDataRange().getValues();
      var dirtyTasks = false;
      for (var ti = 1; ti < tRows.length; ti++) {
        var curBlk = String(tRows[ti][1] || '').trim();
        if (curBlk && b.renamedBlocks[curBlk]) {
          tRows[ti][1] = String(b.renamedBlocks[curBlk]).trim();
          dirtyTasks = true;
        }
      }
      if (dirtyTasks) {
        shT.getRange(2, 1, tRows.length - 1, tRows[0].length).setValues(tRows.slice(1));
      }
    }
  }
  // Сохраняем активные сегодняшние разблокировки (forceOpen) для существующих блоков вместо обнуления
  var map = getSettingsMap_(ss);
  var extMap = {};
  try { extMap = JSON.parse(map.DEADLINE_EXTENSIONS_JSON || '{}'); } catch (swErr) { swallow_('saveChecklistBlocks_', swErr); }
  var todayStr = isoDate_();
  var validNames = {};
  blocks.forEach(function(x) { if (x && x.name) validNames[String(x.name).trim()] = true; });
  var keptExt = {};
  Object.keys(extMap).forEach(function(k) {
    var ext = extMap[k];
    if (!ext || !ext.forceOpen) return;
    var idxC = k.indexOf(':');
    if (idxC < 0) return;
    var dtPart = k.slice(0, idxC);
    var blkPart = k.slice(idxC + 1);
    if (dtPart >= todayStr && validNames[blkPart]) keptExt[k] = ext;
  });
  saveSetting_(ss, { id: 'DEADLINE_EXTENSIONS_JSON', value: JSON.stringify(keptExt) });
  try { SpreadsheetApp.flush(); } catch (swErr) { swallow_('saveChecklistBlocks_', swErr); }
  bumpDataRev_();
  appendAudit_(ss, 'Администратор', 'Сохранение таймлайна чек-листов в таблицу', 'Блоков: ' + blocks.length);
  return { ok: true, checklistBlocks: blocks, deadlineExtensions: keptExt, rev: getDataRev_() };
}

function addChecklistBlock_(ss, b) {
  var map = getSettingsMap_(ss);
  var blocks = getChecklistBlocksFromSheet_(ss, map);
  var nm = String(b.name || '').trim();
  if (nm && !blocks.some(function(x){ return x.name === nm; })) {
    var newBlk = {
      id: 'blk_' + Date.now().toString(36),
      name: nm,
      openTime: String(b.openTime || '10:00').trim(),
      deadline: String(b.deadline || '12:00').trim(),
      isCash: false,
      active: true
    };
    var cashIdx = -1;
    for (var i = 0; i < blocks.length; i++) {
      if (blocks[i].isCash || blocks[i].name === 'Касса') { cashIdx = i; break; }
    }
    if (cashIdx >= 0) blocks.splice(cashIdx, 0, newBlk);
    else blocks.push(newBlk);
    syncChecklistBlocksSheet_(ss, blocks);
    bumpDataRev_();
  }
  return { ok: true, checklistBlocks: blocks, rev: getDataRev_() };
}

function deleteChecklistBlock_(ss, b) {
  var map = getSettingsMap_(ss);
  var target = String(b.name || '').trim();
  var blocks = getChecklistBlocksFromSheet_(ss, map).filter(function(x){
    return x.name !== target && x.id !== b.id;
  });
  syncChecklistBlocksSheet_(ss, blocks);
  return { ok: true, checklistBlocks: blocks };
}

function writeDailyPlansSheet_(ss, plans, roster) {
  var sh = ss.getSheetByName('Планы');
  if (!sh) return;
  var days = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
  var rows = days.map(function(d) {
    var dp = (plans && plans[d]) || { revenue: 2200, avgCheck: 35, checks: 75 };
    var rRev = (dp.revenue !== undefined && dp.revenue !== '') ? Number(dp.revenue) : ((dp.rev !== undefined && dp.rev !== '') ? Number(dp.rev) : 2200);
    var rAvg = (dp.avgCheck !== undefined && dp.avgCheck !== '') ? Number(dp.avgCheck) : ((dp.avg !== undefined && dp.avg !== '') ? Number(dp.avg) : 35);
    var rChk = (dp.checks !== undefined && dp.checks !== '') ? Number(dp.checks) : 75;
    return [
      d,
      isNaN(rRev) ? 2200 : Math.max(0, rRev),
      isNaN(rAvg) ? 35 : Math.max(0, rAvg),
      isNaN(rChk) ? 75 : Math.max(0, rChk),
      String((roster && roster[d] != null) ? roster[d] : '')
    ];
  });
  // Атомарная перезапись строк 2..8 без deleteRows (исключает ошибку Google Sheets «Cannot delete all non-frozen rows»)
  if (typeof sh.getRange === 'function') {
    var rng = sh.getRange(2, 1, rows.length, 5);
    if (rng && typeof rng.setValues === 'function') {
      rng.setValues(rows);
      var last = sh.getLastRow();
      if (last > rows.length + 1) {
        var extraRng = sh.getRange(rows.length + 2, 1, last - (rows.length + 1), 5);
        if (extraRng && typeof extraRng.clearContent === 'function') extraRng.clearContent();
      }
      return;
    }
  }
  // Фолбэк для упрощённых моков без setValues
  var lastRow = sh.getLastRow();
  if (lastRow > 1 && typeof sh.deleteRows === 'function') {
    try { sh.deleteRows(2, lastRow - 1); } catch (swErr) { swallow_('writeDailyPlansSheet_', swErr); }
  }
  rows.forEach(function(r) { sh.appendRow(safeRow_(r)); });
}

function namesMatchStaff_(a, b) {
  var sa = String(a || '').trim().toLowerCase().replace(/[«»"'()]/g, '');
  var sb = String(b || '').trim().toLowerCase().replace(/[«»"'()]/g, '');
  if (!sa || !sb) return false;
  if (sa === sb || sa.indexOf(sb) >= 0 || sb.indexOf(sa) >= 0) return true;
  var fa = sa.split(/\s+/)[0];
  var fb = sb.split(/\s+/)[0];
  return !!(fa && fb && fa === fb);
}

function getDailyOverridesMap_() {
  var m = getJsonProp_('COFFEE_DAILY_OVERRIDES_JSON', {});
  return (m && typeof m === 'object' && !Array.isArray(m)) ? m : {};
}

function getDailyOverrideForDate_(isoDate) {
  var dt = String(isoDate || isoDate_()).slice(0, 10);
  var all = getDailyOverridesMap_();
  var rec = all[dt];
  if (!rec || typeof rec !== 'object') return { roster: null, assignees: {} };
  return {
    roster: Array.isArray(rec.roster) ? rec.roster.slice() : null,
    assignees: (rec.assignees && typeof rec.assignees === 'object' && !Array.isArray(rec.assignees)) ? rec.assignees : {}
  };
}

function getEffectiveBlockAssignee_(block, dayOverride) {
  var bName = String((block && block.name) || '').trim();
  var bNorm = normBlockKey_(bName);
  var ovMap = (dayOverride && dayOverride.assignees && typeof dayOverride.assignees === 'object') ? dayOverride.assignees : {};
  var ovKeys = Object.keys(ovMap);
  for (var i = 0; i < ovKeys.length; i++) {
    if (normBlockKey_(ovKeys[i]) === bNorm) {
      var val = String(ovMap[ovKeys[i]] || '').trim();
      if (val === '__SHIFT__') return '';
      if (val) return val;
    }
  }
  return String((block && block.assignee) || '').trim();
}

function getBlockTaskCountsMap_(ss) {
  var counts = {};
  var sh = ss ? ss.getSheetByName('Задачи') : null;
  if (!sh || sh.getLastRow() <= 1) return counts;
  var rows = sh.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    var r = rows[i];
    var id = String(r[0] || '').trim();
    var title = String(r[3] || '').trim();
    if (!title || id === '__SYS_CONFIG_V19__' || title === '__SYS_SYNC__') continue;
    var actRaw = String(r[7] == null ? 'да' : r[7]).trim().toLowerCase();
    if (actRaw === 'нет' || actRaw === 'false' || actRaw === '0') continue;
    var bk = normBlockKey_(r[1] || 'Открытие');
    if (bk) counts[bk] = (counts[bk] || 0) + 1;
  }
  return counts;
}

function saveDailyOverrides_(ss, b) {
  var dt = String((b && b.date) || isoDate_()).trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dt)) dt = isoDate_();
  var all = getDailyOverridesMap_();
  var prev = (all[dt] && typeof all[dt] === 'object') ? all[dt] : { roster: null, assignees: {} };
  var nextRoster = prev.roster || null;
  if (b && b.roster !== undefined) {
    if (b.roster === null) {
      nextRoster = null;
    } else if (Array.isArray(b.roster)) {
      nextRoster = b.roster.map(function(x) { return String(x || '').trim(); }).filter(Boolean);
    }
  }
  var nextAssignees = Object.assign({}, prev.assignees || {});
  if (b && b.assignees && typeof b.assignees === 'object') {
    Object.keys(b.assignees).forEach(function(k) {
      var cleanK = String(k || '').trim();
      if (!cleanK) return;
      var val = String(b.assignees[k] == null ? '' : b.assignees[k]).trim();
      if (!val) {
        delete nextAssignees[cleanK];
      } else {
        nextAssignees[cleanK] = val;
      }
    });
  }
  if ((!nextRoster || !nextRoster.length) && !Object.keys(nextAssignees).length) {
    delete all[dt];
  } else {
    all[dt] = { roster: (nextRoster && nextRoster.length) ? nextRoster : null, assignees: nextAssignees, updatedAt: Date.now() };
  }
  var cutoffMs = Date.now() - 3 * 86400000;
  Object.keys(all).forEach(function(k) {
    var kMs = new Date(k + 'T23:59:59Z').getTime();
    if (!isNaN(kMs) && kMs < cutoffMs) delete all[k];
  });
  setJsonProp_('COFFEE_DAILY_OVERRIDES_JSON', all);
  var rev = bumpDataRev_();
  return { ok: true, date: dt, dailyOverrides: all[dt] || { roster: null, assignees: {} }, rev: rev };
}

function saveDailyPlans_(ss, b) {
  var map = getSettingsMap_(ss);
  var pr = getDailyPlansAndRosterFromSheet_(ss, map);
  var incomingPlans = (b && b.plans && typeof b.plans === 'object') ? b.plans : {};
  var plans = Object.assign({}, pr.dailyPlans);
  ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].forEach(function(d) {
    if (incomingPlans[d] && typeof incomingPlans[d] === 'object') {
      var dp = incomingPlans[d];
      var rawRev = (dp.revenue !== undefined && dp.revenue !== '') ? Number(dp.revenue) : ((dp.rev !== undefined && dp.rev !== '') ? Number(dp.rev) : Number((plans[d] && plans[d].revenue) || 2200));
      var rawAvg = (dp.avgCheck !== undefined && dp.avgCheck !== '') ? Number(dp.avgCheck) : ((dp.avg !== undefined && dp.avg !== '') ? Number(dp.avg) : Number((plans[d] && plans[d].avgCheck) || 35));
      var rawChk = (dp.checks !== undefined && dp.checks !== '') ? Number(dp.checks) : Number((plans[d] && plans[d].checks) || 75);
      plans[d] = {
        revenue: isNaN(rawRev) ? 2200 : Math.max(0, rawRev),
        avgCheck: isNaN(rawAvg) ? 35 : Math.max(0, rawAvg),
        checks: isNaN(rawChk) ? 75 : Math.max(0, rawChk)
      };
    }
  });
  var roster = Object.assign({}, pr.shiftRoster);
  if (b && b.roster && typeof b.roster === 'object') {
    ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].forEach(function(d) {
      if (b.roster[d] !== undefined) roster[d] = String(b.roster[d] || '').trim();
    });
    saveSetting_(ss, { id: 'SHIFT_ROSTER_JSON', value: JSON.stringify(roster) });
  }
  var newRev = '';
  saveSetting_(ss, { id: 'DAILY_PLANS_JSON', value: JSON.stringify(plans) });
  writeDailyPlansSheet_(ss, plans, roster);
  try { SpreadsheetApp.flush(); } catch (swErr) { swallow_('saveDailyPlans_', swErr); }
  newRev = String(bumpDataRev_() || '');
  appendAudit_(ss, 'Администратор', 'Сохранены планы и график на неделю (Пн–Вс)', 'Лист «Планы» и настройки обновлены');
  return { ok: true, rev: newRev, dailyPlans: plans, shiftRoster: roster };
}

function saveShiftRoster_(ss, b) {
  var map = getSettingsMap_(ss);
  var pr = getDailyPlansAndRosterFromSheet_(ss, map);
  var roster = Object.assign({}, pr.shiftRoster);
  if (b && b.roster && typeof b.roster === 'object') {
    ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].forEach(function(d) {
      if (b.roster[d] !== undefined) roster[d] = String(b.roster[d] || '').trim();
    });
  }
  var plans = pr.dailyPlans;
  saveSetting_(ss, { id: 'SHIFT_ROSTER_JSON', value: JSON.stringify(roster) });
  writeDailyPlansSheet_(ss, plans, roster);
  bumpDataRev_();
  return { ok: true, shiftRoster: roster, dailyPlans: plans };
}

function saveStaffPins_(ss, b) {
  var props = PropertiesService.getScriptProperties();
  var sh = ss.getSheetByName('Сотрудники');
  var rows = sh ? sh.getDataRange().getValues() : [];
  (Array.isArray(b.pins) ? b.pins : []).forEach(function(p) {
    if (!p || !p.name || !p.pin) return;
    var chkP = validateNewPin_(String(p.pin), 'staff');
    if (!chkP.ok) throw new Error(chkP.error);
    var pHash = hashPinV2_(String(p.pin));
    props.setProperty('STAFF_PIN_HASH_' + p.name, pHash);
    bumpSessionEpoch_(String(p.name).trim());
    for (var i = 1; i < rows.length; i++) {
      if (String(rows[i][1] || '').trim().toLowerCase() === String(p.name).trim().toLowerCase()) {
        PropertiesService.getScriptProperties().setProperty('STAFF_PIN_HASH_' + String(rows[i][1] || '').trim(), pHash);
          bumpSessionEpoch_(String(rows[i][1] || '').trim());
          sh.getRange(i + 1, 6).setValue('••');
        break;
      }
    }
  });
  return { ok: true };
}

function saveGoodDeed_(ss, b) {
  var sh = ss.getSheetByName('Карта добрых дел');
  var rows = sh.getDataRange().getValues();
  var id = String(b.id || ('gd_' + Date.now().toString(36))).trim();
  var rowVals = safeRow_([id, b.title || '', b.frequency || '', b.window || '', b.responsible || 'Бариста', b.reviewer || 'Управляющий', b.instruction || '']);
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0]).trim() === id) {
      sh.getRange(i + 1, 1, 1, 7).setValues([rowVals]);
      bumpDataRev_();
      return { ok: true, id: id, rev: getDataRev_() };
    }
  }
  sh.appendRow(safeRow_(rowVals));
  return { ok: true, id: id };
}

function deleteGoodDeed_(ss, b) {
  var sh = ss.getSheetByName('Карта добрых дел');
  var rows = sh.getDataRange().getValues();
  for (var i = rows.length - 1; i >= 1; i--) {
    if (String(rows[i][0]).trim() === String(b.id).trim() || (b.title && String(rows[i][1]).trim() === String(b.title).trim())) {
      sh.deleteRow(i + 1);
      break;
    }
  }
  return { ok: true };
}

function saveServiceAudit_(ss, b) {
  var sh = ss.getSheetByName('Аудит сервиса');
  var rows = sh.getDataRange().getValues();
  var id = String(b.id || newId_('AUD')).trim();
  var g = Number(b.greet != null ? b.greet : 100);
  var cl = Number(b.clarify != null ? b.clarify : 100);
  var up = Number(b.upsell != null ? b.upsell : 90);
  var fw = Number(b.farewell != null ? b.farewell : 100);
  var sc = Math.round((g + cl + up + fw) / 4);
  var rowVals = safeRow_([id, b.date || isoDate_(), b.barista || 'Соня', b.auditor || 'Шеф-бариста', g, cl, up, fw, sc, b.comment || '']);
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0]).trim() === id) {
      sh.getRange(i + 1, 1, 1, 10).setValues([rowVals]);
      bumpDataRev_();
      return { ok: true, id: id, rev: getDataRev_() };
    }
  }
  sh.appendRow(safeRow_(rowVals));
  return { ok: true, id: id };
}

function deleteServiceAudit_(ss, b) {
  var sh = ss.getSheetByName('Аудит сервиса');
  var rows = sh.getDataRange().getValues();
  for (var i = rows.length - 1; i >= 1; i--) {
    if (String(rows[i][0]).trim() === String(b.id).trim()) {
      sh.deleteRow(i + 1);
      break;
    }
  }
  return { ok: true };
}

function extendDeadline_(ss, b) {
  var dt = b.date || isoDate_();
  var blk = b.block || 'Открытие';
  var extKey = dt + ':' + blk;
  var map = getSettingsMap_(ss);
  var extMap = {};
  try { extMap = JSON.parse(map.DEADLINE_EXTENSIONS_JSON || '{}'); } catch (swErr) { swallow_('extendDeadline_', swErr); }
  var tm = Utilities.formatDate(new Date(), getAppTimeZone_(), 'HH:mm');
  if (b.clear) {
    delete extMap[extKey];
    Object.keys(extMap).forEach(function(k) {
      if (k === blk || k.slice(-(':' + blk).length) === (':' + blk)) delete extMap[k];
    });
    saveSetting_(ss, { id: 'DEADLINE_EXTENSIONS_JSON', value: JSON.stringify(extMap) });
    bumpDataRev_();
    appendAudit_(ss, 'Администратор', 'Возврат окна чек-листа в расписание', blk);
  } else {
    extMap[extKey] = {
      openFrom: b.openFrom || '00:00',
      until: b.until || '23:59',
      forceOpen: true,
      reason: b.reason || 'Разблокировано администратором онлайн',
      at: tm
    };
    saveSetting_(ss, { id: 'DEADLINE_EXTENSIONS_JSON', value: JSON.stringify(extMap) });
    bumpDataRev_();
    appendAudit_(ss, 'Администратор', 'Разблокировка чек-листа онлайн', blk + ' открыт до ' + (b.until || '23:59') + ' (' + (b.reason || '') + ')');
  }
  return { ok: true, deadlineExtensions: extMap, rev: getDataRev_() };
}

function saveBlockWindows_(ss, b) {
  var pairs = [
    ['OPEN_START', b.openStart],
    ['DEADLINE', b.openDeadline],
    ['DAY_START', b.dayStart],
    ['DAY_DEADLINE', b.dayDeadline],
    ['CLOSE_START', b.closeStart],
    ['CLOSE_DEADLINE', b.closeDeadline]
  ];
  pairs.forEach(function(p){
    if (p[1]) saveSetting_(ss, { id: p[0], value: String(p[1]).trim() });
  });
  saveSetting_(ss, { id: 'DEADLINE_EXTENSIONS_JSON', value: '{}' });
  appendAudit_(ss, 'Администратор', 'Изменение окон времени', 'Открытие: ' + b.openStart + '–' + b.openDeadline);
  return { ok: true };
}

function saveAnnouncement_(ss, b) {
  var sh = ss.getSheetByName('Информирование');
  var rows = sh.getDataRange().getValues();
  var id = String(b.id || newId_('INFO')).trim();
  var targets = Array.isArray(b.targetStaff) ? b.targetStaff.join(', ') : String(b.targetStaff || 'Соня, Алина, Настя');
  var acksJson = JSON.stringify(Array.isArray(b.acks) ? b.acks : []);
  var rowVals = [
    id,
    b.title || '',
    b.category || 'Внутренние объявления',
    b.text || '',
    fmtIso_(b.publishedAt) || isoDate_(),
    fmtIso_(b.validTo) || '',
    fmtIso_(b.calendarDate) || '',
    b.calendarEventTitle || '',
    targets,
    acksJson
  ];
  var safeAnnRow = safeRow_(rowVals);
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0]).trim() === id) {
      sh.getRange(i + 1, 1, 1, 10).setValues([safeAnnRow]);
      bumpDataRev_();
      appendAudit_(ss, 'Администратор', 'Обновление объявления', b.title);
      return { ok: true, id: id, rev: getDataRev_() };
    }
  }
  sh.appendRow(safeRow_(rowVals));
  appendAudit_(ss, 'Администратор', 'Публикация объявления', b.title);
  return { ok: true, id: id };
}

function deleteAnnouncement_(ss, b) {
  var sh = ss.getSheetByName('Информирование');
  var rows = sh.getDataRange().getValues();
  for (var i = rows.length - 1; i >= 1; i--) {
    if (String(rows[i][0]).trim() === String(b.id).trim()) {
      sh.deleteRow(i + 1);
      appendAudit_(ss, 'Администратор', 'Удаление объявления', String(b.id));
      break;
    }
  }
  return { ok: true };
}

function ackAnnouncement_(ss, b) {
  requireVerifiedStaffSession_(ss, b);
  var sh = ss.getSheetByName('Информирование');
  var rows = sh.getDataRange().getValues();
  var id = String(b.id || '').trim();
  var who = String(b.userName || 'Бариста').trim();
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0]).trim() === id) {
      var acks = [];
      try { acks = JSON.parse(String(rows[i][9] || '[]')); } catch (swErr) { swallow_('ackAnnouncement_', swErr); }
      if (!acks.some(function(k){ return String(k.name || '').toLowerCase() === who.toLowerCase(); })) {
        var tm = Utilities.formatDate(new Date(), getAppTimeZone_(), 'HH:mm');
        var stamp = fmtIso_(new Date()).split('-').reverse().join('.') + ' ' + tm;
        acks.push({ name: who, at: stamp });
        sh.getRange(i + 1, 10).setValue(JSON.stringify(acks));
        appendAudit_(ss, who, 'Ознакомление с объявлением', 'Ознакомлен с «' + String(rows[i][1]) + '»');
      }
      return { ok: true, acks: acks };
    }
  }
  return { ok: true };
}

function saveStaff_(ss, b) {
  var sh = ss.getSheetByName('Сотрудники');
  if (!sh) sh = ss.insertSheet('Сотрудники');
  var rows = sh.getDataRange().getValues();
  var reqId = String((b && b.id) || '').trim();
  var oldName = String((b && b.oldName) || '').trim();
  var staffName = String((b && b.name) || '').trim();
  if (!staffName) return { ok: false, error: 'Не указано имя сотрудника' };

  // Сначала ищем существующую строку по ID, затем по oldName, затем по текущему name
  var matchRowIdx = -1;
  for (var i = 1; i < rows.length; i++) {
    var rowId = String(rows[i][0] || '').trim();
    var rowNm = String(rows[i][1] || '').trim();
    if (reqId && rowId === reqId) { matchRowIdx = i; break; }
    if (oldName && rowNm.toLowerCase() === oldName.toLowerCase()) { matchRowIdx = i; break; }
    if (!oldName && rowNm.toLowerCase() === staffName.toLowerCase()) { matchRowIdx = i; break; }
  }

  var existingOldName = matchRowIdx >= 1 ? String(rows[matchRowIdx][1] || '').trim() : oldName;
  var id = matchRowIdx >= 1
    ? (String(rows[matchRowIdx][0] || '').trim() || reqId || ('st_' + Date.now().toString(36)))
    : (reqId || ('st_' + Date.now().toString(36)));

  var pinStr = String((b && b.pin) || '').trim();
  var rawTgInput = (b && (b.tgId != null ? b.tgId : b.telegramId));
  var rawTgStr = String(rawTgInput != null ? rawTgInput : '').trim();
  var tgNumId = extractNumericTgId_(rawTgStr);
  var tgUname = normTgUsername_(rawTgStr);
  var tgSheetVal = tgUname && tgNumId ? ('@' + tgUname + ' (' + tgNumId + ')') : (tgUname ? ('@' + tgUname) : tgNumId);
  var props = PropertiesService.getScriptProperties();

  // Миграция хеша PIN при переименовании сотрудника
  if (existingOldName && existingOldName !== staffName) {
    var prevHash = props.getProperty('STAFF_PIN_HASH_' + existingOldName);
    if (prevHash && !props.getProperty('STAFF_PIN_HASH_' + staffName)) {
      props.setProperty('STAFF_PIN_HASH_' + staffName, prevHash);
    }
    try { props.deleteProperty('STAFF_PIN_HASH_' + existingOldName); } catch (swErr) { swallow_('saveStaff_', swErr); }
  }

  var generatedPin = '';
  var pinUpdated = false;
  if (pinStr && pinStr.indexOf('••') === -1) {
    var pinChk = validateNewPin_(pinStr, 'staff');
    if (!pinChk.ok) {
      return { ok: false, error: pinChk.error };
    }
    props.setProperty('STAFF_PIN_HASH_' + staffName, hashPinV2_(pinStr));
    props.setProperty('PIN_CHANGE_REQUIRED_' + staffName, '0');
    pinUpdated = true;
    bumpSessionEpoch_(staffName);
  } else if (!props.getProperty('STAFF_PIN_HASH_' + staffName)) {
    generatedPin = String(100000 + (parseInt(sha256Hex_(Utilities.getUuid() + Date.now()).slice(0, 8), 16) % 900000));
    props.setProperty('STAFF_PIN_HASH_' + staffName, hashPinV2_(generatedPin));
    props.setProperty('PIN_CHANGE_REQUIRED_' + staffName, '1');
  }

  var tgBinds = getJsonProp_('COFFEE_TG_USER_BINDINGS_JSON', {});
  var tgClearRequested = !!(b && (b.tgId === '' || b.telegramId === ''));
  Object.keys(tgBinds).forEach(function(bk) {
    var bv = tgBinds[bk];
    var bOwner = (bv && typeof bv === 'object' && bv.staffName) ? String(bv.staffName).trim() : String(bk).trim();
    var matchesOldOrNew = (existingOldName && bOwner.toLowerCase() === existingOldName.toLowerCase()) ||
      (bOwner.toLowerCase() === staffName.toLowerCase());
    if (matchesOldOrNew) {
      if (!tgClearRequested && !tgSheetVal && bv && typeof bv === 'object') {
        tgNumId = tgNumId || extractNumericTgId_(bv.tgId || bv.id || bk);
        tgUname = tgUname || normTgUsername_(bv.tgUsername || bv.username || '');
        tgSheetVal = tgUname && tgNumId ? ('@' + tgUname + ' (' + tgNumId + ')') : (tgUname ? ('@' + tgUname) : tgNumId);
      }
      if (tgClearRequested || tgSheetVal || (existingOldName && existingOldName !== staffName)) {
        delete tgBinds[bk];
      }
    } else if (tgNumId && extractNumericTgId_((bv && bv.tgId) || bk) === tgNumId) {
      delete tgBinds[bk];
    }
  });
  if (!tgClearRequested && (tgNumId || tgUname)) {
    var bindKeyCanonical = tgNumId || ('u_' + tgUname);
    tgBinds[bindKeyCanonical] = {
      tgId: tgNumId,
      tgUsername: tgUname,
      staffName: staffName,
      updatedAt: new Date().toISOString()
    };
  }
  setJsonProp_('COFFEE_TG_USER_BINDINGS_JSON', tgBinds);

  var roleVal = String((b && b.role) || 'Бариста').trim();
  var shopVal = String((b && b.shop) || 'ILLY').trim();
  var activeVal = (b && (b.active === false || String(b.active || 'да').toLowerCase() === 'нет')) ? 'нет' : 'да';
  if (activeVal === 'нет') {
    bumpSessionEpoch_(staffName);
    if (existingOldName && existingOldName !== staffName) bumpSessionEpoch_(existingOldName);
  }

  if (matchRowIdx >= 1) {
    sh.getRange(matchRowIdx + 1, 1, 1, 7).setValues([safeRow_([id, staffName, roleVal, shopVal, activeVal, '••', tgSheetVal])]);
  } else {
    sh.appendRow(safeRow_([id, staffName, roleVal, shopVal, activeVal, '••', tgSheetVal]));
  }
  bumpDataRev_();
  try {
    appendAudit_(ss, 'Администратор', (matchRowIdx >= 1 ? 'Обновлён сотрудник: ' : 'Добавлен сотрудник: ') + staffName, 'Роль: ' + roleVal + ' · Активен: ' + activeVal + (pinUpdated ? ' · PIN обновлён' : ''));
  } catch (swErr) { swallow_('saveStaff_', swErr); }

  var resOut = { ok: true, id: id, name: staffName, active: activeVal, tgId: tgSheetVal, pinUpdated: pinUpdated, updated: matchRowIdx >= 1, rev: getDataRev_() };
  if (generatedPin) resOut.generatedPin = generatedPin;
  return resOut;
}

function deleteStaff_(ss, b) {
  var sh = ss.getSheetByName('Сотрудники');
  var rows = sh.getDataRange().getValues();
  var removedName = String((b && b.name) || '').trim();
  for (var i = rows.length - 1; i >= 1; i--) {
    if ((b.id && String(rows[i][0]).trim() === String(b.id).trim()) || (removedName && String(rows[i][1]).trim() === removedName)) {
      if (!removedName) removedName = String(rows[i][1] || '').trim();
      sh.deleteRow(i + 1);
      break;
    }
  }
  if (removedName) {
    bumpSessionEpoch_(removedName);
    try {
      var sp = PropertiesService.getScriptProperties();
      sp.deleteProperty('STAFF_PIN_HASH_' + removedName);
      sp.deleteProperty('PIN_CHANGE_REQUIRED_' + removedName);
    } catch (swErr) { swallow_('deleteStaff_', swErr); }
    try {
      var tgBinds = getJsonProp_('COFFEE_TG_USER_BINDINGS_JSON', {});
      var changed = false;
      Object.keys(tgBinds).forEach(function(bk) {
        var bv = tgBinds[bk];
        var bOwner = (bv && typeof bv === 'object' && bv.staffName) ? String(bv.staffName).trim() : String(bk).trim();
        if (bOwner.toLowerCase() === removedName.toLowerCase()) {
          delete tgBinds[bk];
          changed = true;
        }
      });
      if (changed) setJsonProp_('COFFEE_TG_USER_BINDINGS_JSON', tgBinds);
    } catch (swErr) { swallow_('deleteStaff_.binds', swErr); }
  }
  var newRev = String(bumpDataRev_() || '');
  return { ok: true, rev: newRev };
}

function saveTtk_(ss, b) {
  var sh = ss.getSheetByName('Техкарты');
  var rows = sh.getDataRange().getValues();
  var id = String(b.id || ('ttk_' + Date.now().toString(36))).trim();
  var avgPVal = (b.avgPrice !== undefined && b.avgPrice !== null && b.avgPrice !== '') ? Number(b.avgPrice) : (Number(b.price) || 0);
  var cb = Number(b.costBeans) || 0;
  var cm = Number(b.costMilk) || 0;
  var cs = Number(b.costSyrup) || 0;
  var cc = Number(b.costCup) || 0;
  if ((cb + cm + cs + cc) === 0 && b.cost !== undefined && b.cost !== null && b.cost !== '') {
    cb = Math.max(0, Number(b.cost) || 0);
  }
  var rowVals = safeRow_([id, b.name || '', b.volume || b.vol || '', b.category || b.cat || '', Number(b.price) || 0, cb, cm, cs, cc, b.recipe || '', b.serving || b.serve || '', avgPVal]);
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0]).trim() === id) {
      sh.getRange(i + 1, 1, 1, 12).setValues([rowVals]);
      bumpDataRev_();
      return { ok: true, id: id, rev: getDataRev_() };
    }
  }
  sh.appendRow(safeRow_(rowVals));
  bumpDataRev_();
  return { ok: true, id: id, rev: getDataRev_() };
}

function deleteTtk_(ss, b) {
  var sh = ss.getSheetByName('Техкарты');
  var rows = sh.getDataRange().getValues();
  for (var i = rows.length - 1; i >= 1; i--) {
    if (String(rows[i][0]).trim() === String(b.id).trim() || (b.name && String(rows[i][1]).trim() === String(b.name).trim())) {
      sh.deleteRow(i + 1);
      break;
    }
  }
  var newRev = bumpDataRev_();
  return { ok: true, rev: newRev };
}

function saveTask_(ss, b, sessOpt) {
  if (b && (String(b.id || '') === '__SYS_CONFIG_V19__' || String(b.title || '') === '__SYS_SYNC__')) {
    var sess = sessOpt || requireVerifiedStaffSession_(ss, b);
    var isAdmin = !!(sess && sess.role === 'admin');
    var staffOwner = String((sess && sess.staffName) || '').trim();
    if (b.instruction) {
      // P1-4 & P2-3: Очистка тяжёлых ключей без тихой обрезки JSON; при превышении 48000 — явная ошибка
      if (String(b.instruction).length > 48000) {
        try {
          var parsedEnv = JSON.parse(String(b.instruction));
          parsedEnv.productsByDate = {};
          parsedEnv.auditLog = [];
          parsedEnv.serviceAudits = [];
          b.instruction = JSON.stringify(parsedEnv);
        } catch (parseErr) {
          logError_(ss, 'saveTask_.parseEnv', parseErr);
        }
        if (String(b.instruction).length > 48000) {
          logError_(ss, 'saveTask_.payloadTooLarge', new Error('Length=' + String(b.instruction).length));
          return { ok: false, error: 'PAYLOAD_TOO_LARGE: Размер данных превышает лимит 48000 символов', retryable: false };
        }
      }
      try {
        var env = JSON.parse(String(b.instruction));
        if (isAdmin && env && Array.isArray(env.checklistBlocks) && env.checklistBlocks.length) {
          saveChecklistBlocks_(ss, { blocks: env.checklistBlocks });
        }
        if (env && env.userDrafts && typeof env.userDrafts === 'object') {
          try {
            var curDrafts = getJsonProp_('COFFEE_USER_DRAFTS_JSON', {});
            Object.keys(env.userDrafts).forEach(function(dk) {
              var rd = env.userDrafts[dk];
              if (!isAdmin) {
                var partsD = String(dk).split(':');
                var keyOwner = partsD.length >= 2 ? partsD[1] : String((rd && rd.userName) || '');
                if (String(keyOwner).trim().toLowerCase() !== staffOwner.toLowerCase()) return;
              }
              if (rd && (!curDrafts[dk] || Number(rd.updatedAt || 0) >= Number(curDrafts[dk].updatedAt || 0))) curDrafts[dk] = rd;
            });
            setJsonProp_('COFFEE_USER_DRAFTS_JSON', curDrafts);
          } catch (swErr) { swallow_('saveTask_', swErr); }
        }
        if (env && env.userActiveState && typeof env.userActiveState === 'object') {
          try {
            var curAct = getJsonProp_('COFFEE_USER_ACTIVE_STATE_JSON', {});
            Object.keys(env.userActiveState).forEach(function(uk) {
              if (!isAdmin && String(uk).trim().toLowerCase() !== staffOwner.toLowerCase()) return;
              var ra = env.userActiveState[uk];
              if (ra && (!curAct[uk] || Number(ra.updatedAt || 0) >= Number(curAct[uk].updatedAt || 0))) curAct[uk] = ra;
            });
            setJsonProp_('COFFEE_USER_ACTIVE_STATE_JSON', curAct);
          } catch (swErr) { swallow_('saveTask_', swErr); }
        }
        if (env && env.personalTasksDone && typeof env.personalTasksDone === 'object') {
          try {
            var curPt = getJsonProp_('COFFEE_PERSONAL_TASKS_DONE_JSON', {});
            Object.keys(env.personalTasksDone).forEach(function(pk) {
              if (!isAdmin) {
                var partsP = String(pk).split(':');
                var pOwner = partsP.length >= 2 ? partsP[1] : '';
                if (String(pOwner).trim().toLowerCase() !== staffOwner.toLowerCase()) return;
              }
              var rp = env.personalTasksDone[pk];
              if (rp && (!curPt[pk] || Number(rp.updatedAt || 0) >= Number(curPt[pk].updatedAt || 0))) curPt[pk] = rp;
            });
            setJsonProp_('COFFEE_PERSONAL_TASKS_DONE_JSON', curPt);
          } catch (swErr) { swallow_('saveTask_', swErr); }
        }
      } catch (swErr) { swallow_('saveTask_', swErr); }
    }
    if (!isAdmin) {
      return { ok: true, id: '__SYS_CONFIG_V19__', staffScoped: true };
    }
  }
  var sh = ss.getSheetByName('Задачи');
  var rows = sh.getDataRange().getValues();
  // v84 (фикс BUG-09): если лист «Задачи» на сервере был пуст (только шапка / __SYS_CONFIG_V19__)
  // и клиент передал полный базовый список b.seedTasks при редактировании задачи — засеваем все задачи,
  // чтобы в таблице не оставалась всего 1 строка из «Лайн Чек 1»!
  if (rows.length <= 3 && b && Array.isArray(b.seedTasks) && b.seedTasks.length > 5 && String(b.id || '') !== '__SYS_CONFIG_V19__') {
    var existingIds = {};
    for (var rIdx = 1; rIdx < rows.length; rIdx++) {
      var exCode = String(rows[rIdx][0] || '').trim();
      if (exCode) existingIds[exCode] = true;
    }
    var seedAppend = [];
    b.seedTasks.forEach(function(st) {
      if (!st || !st.id || existingIds[st.id] || st.id === '__SYS_CONFIG_V19__') return;
      seedAppend.push(safeRow_([
        String(st.id).trim(),
        st.block || 'Открытие',
        st.groupName || '',
        st.title || '',
        st.instruction || '',
        st.photoMode || st.photo || 'нет',
        st.responsible || 'Администратор',
        st.active || 'да'
      ]));
      existingIds[st.id] = true;
    });
    if (seedAppend.length) {
      sh.getRange(rows.length + 1, 1, seedAppend.length, 8).setValues(seedAppend);
    }
    rows = sh.getDataRange().getValues();
  }
  var id = String(b.id || ('t_' + Date.now().toString(36))).trim();
  var resp = b.responsible || 'Администратор';
  var rowVals = safeRow_([id, b.block || 'Открытие', b.groupName || '', b.title || '', b.instruction || '', b.photoMode || b.mediaRequired || b.photo || 'нет', resp, b.active || 'да']);
  for (var i = 1; i < rows.length; i++) {
    if ((b.id && String(rows[i][0]).trim() === String(b.id).trim()) || (b.expect && String(rows[i][3]).trim() === String(b.expect).trim())) {
      sh.getRange(i + 1, 1, 1, 8).setValues([rowVals]);
      bumpDataRev_();
      return { ok: true, id: id, row: i + 1, rev: getDataRev_() };
    }
  }
  if (b.row && Number(b.row) >= 2 && Number(b.row) <= rows.length) {
    sh.getRange(Number(b.row), 1, 1, 8).setValues([rowVals]);
    bumpDataRev_();
    return { ok: true, id: id, row: Number(b.row), rev: getDataRev_() };
  }
  sh.appendRow(safeRow_(rowVals));
  bumpDataRev_();
  return { ok: true, id: id };
}

function deleteTask_(ss, b) {
  var sh = ss.getSheetByName('Задачи');
  var rows = sh.getDataRange().getValues();
  for (var i = rows.length - 1; i >= 1; i--) {
    var rId = String(rows[i][0] || '').trim();
    var rTitle = String(rows[i][3] || '').trim();
    if (rId === '__SYS_CONFIG_V19__' || rTitle === '__SYS_SYNC__') continue;
    if ((b.id && rId === String(b.id).trim()) || (b.expect && rTitle === String(b.expect).trim())) {
      sh.deleteRow(i + 1);
      bumpDataRev_();
      try { appendAudit_(ss, 'Администратор', 'Удалена задача чек-листа', rTitle || rId); } catch (swErr) { swallow_('deleteTask_', swErr); }
      return { ok: true, deletedId: rId, rev: getDataRev_() };
    }
  }
  if (b.row && Number(b.row) >= 2 && Number(b.row) <= sh.getLastRow()) {
    sh.deleteRow(Number(b.row));
    bumpDataRev_();
  }
  return { ok: true, rev: getDataRev_() };
}

function reorderTasks_(ss, b) {
  var blk = String((b && b.block) || '').trim();
  var orderedIds = Array.isArray(b && b.orderedIds) ? b.orderedIds.map(function(x) { return String(x || '').trim(); }).filter(Boolean) : [];
  if (!blk || !orderedIds.length) return { ok: false, error: 'INVALID_REORDER_PAYLOAD' };
  var sh = ss.getSheetByName('Задачи');
  if (!sh) return { ok: false, error: 'TASKS_SHEET_MISSING' };
  var rows = sh.getDataRange().getValues();
  if (rows.length <= 2) return { ok: true, block: blk, count: 0, rev: getDataRev_() };

  var dataRows = rows.slice(1).map(function(r) {
    var copy = r.slice(0, 8);
    while (copy.length < 8) copy.push('');
    return copy;
  });

  var blockPositions = [];
  var blockRows = [];
  for (var i = 0; i < dataRows.length; i++) {
    var rId = String(dataRows[i][0] || '').trim();
    var rBlk = String(dataRows[i][1] || '').trim();
    if (rId === '__SYS_CONFIG_V19__' || String(dataRows[i][3] || '').trim() === '__SYS_SYNC__') continue;
    if (rBlk === blk) {
      blockPositions.push(i);
      blockRows.push(dataRows[i]);
    }
  }
  if (blockRows.length <= 1) return { ok: true, block: blk, count: blockRows.length, rev: getDataRev_() };

  var byId = {};
  blockRows.forEach(function(r) { byId[String(r[0] || '').trim()] = r; });
  var reordered = [];
  var used = {};
  orderedIds.forEach(function(id) {
    if (byId[id] && !used[id]) {
      reordered.push(byId[id]);
      used[id] = true;
    }
  });
  blockRows.forEach(function(r) {
    var id = String(r[0] || '').trim();
    if (!used[id]) reordered.push(r);
  });

  for (var j = 0; j < blockPositions.length; j++) {
    dataRows[blockPositions[j]] = reordered[j];
  }
  sh.getRange(2, 1, dataRows.length, 8).setValues(dataRows);
  bumpDataRev_();
  try { appendAudit_(ss, 'Администратор', 'Изменён порядок задач в блоке «' + blk + '»', 'Задач: ' + reordered.length); } catch (swErr) { swallow_('reorderTasks_', swErr); }
  return { ok: true, block: blk, count: reordered.length, rev: getDataRev_() };
}

function saveTasksBatch_(ss, b) {
  var blk = String((b && b.block) || '').trim();
  var incoming = Array.isArray(b && b.tasks) ? b.tasks : [];
  var delList = Array.isArray(b && b.deleteIds) ? b.deleteIds.map(function(x) { return String(x || '').trim(); }).filter(Boolean) : [];
  if (!blk) return { ok: false, error: 'VALIDATION_FAILED: Не указан блок чек-листа' };
  if (incoming.length > 200) return { ok: false, error: 'VALIDATION_FAILED: Слишком много задач в пакете (макс. 200)' };
  var sh = ss.getSheetByName('Задачи');
  if (!sh) return { ok: false, error: 'TASKS_SHEET_MISSING' };
  var rows = sh.getDataRange().getValues();
  var delSet = {};
  delList.forEach(function(id) { delSet[id] = true; });
  var kept = [];
  for (var i = 1; i < rows.length; i++) {
    var r = rows[i].slice(0, 8);
    while (r.length < 8) r.push('');
    var rId = String(r[0] || '').trim();
    var rBlk = String(r[1] || '').trim();
    var rTitle = String(r[3] || '').trim();
    if (rId === '__SYS_CONFIG_V19__' || rTitle === '__SYS_SYNC__') {
      kept.push(r);
      continue;
    }
    if (delSet[rId]) continue;
    if (rBlk === blk) continue;
    kept.push(r);
  }
  var savedCount = 0;
  var nowBase = Date.now();
  incoming.forEach(function(t, idx) {
    if (!t || typeof t !== 'object') return;
    var title = String(t.title || '').trim();
    if (!title) return;
    var tid = String(t.id || ('t_' + (nowBase + idx).toString(36))).trim();
    if (tid === '__SYS_CONFIG_V19__' || title === '__SYS_SYNC__') return;
    var photoVal = (t.photo === true || t.photo === 'да' || t.photoMode === 'да' || t.photoMode === 'фото') ? 'да' : (t.photoMode && t.photoMode !== 'нет' ? String(t.photoMode) : 'нет');
    var activeVal = (t.active === false || t.active === 'нет') ? 'нет' : 'да';
    kept.push(safeRow_([
      tid,
      blk,
      String(t.groupName || t.group || blk),
      title,
      String(t.instruction || 'По стандарту Coffee Illy.'),
      photoVal,
      String(t.responsible || t.owner || 'Бариста'),
      activeVal
    ]));
    savedCount++;
  });
  var oldDataRows = Math.max(0, rows.length - 1);
  if (kept.length > 0) {
    sh.getRange(2, 1, kept.length, 8).setValues(kept);
  }
  if (oldDataRows > kept.length) {
    sh.getRange(2 + kept.length, 1, oldDataRows - kept.length, 8).clearContent();
  }
  try { SpreadsheetApp.flush(); } catch (swErr) { swallow_('saveTasksBatch_', swErr); }
  var rev = bumpDataRev_();
  try { appendAudit_(ss, 'Администратор', 'Пакетное обновление задач', blk + ' (' + savedCount + ' задач, удалено ' + delList.length + ')'); } catch (swErr) { swallow_('saveTasksBatch_', swErr); }
  return { ok: true, block: blk, count: savedCount, deleted: delList.length, rev: rev };
}

function reorderTask_(ss, b) {
  var sh = ss.getSheetByName('Задачи');
  var rows = sh.getDataRange().getValues();
  var idx = -1;
  for (var i = 1; i < rows.length; i++) {
    if (b.id && String(rows[i][0]).trim() === String(b.id).trim()) { idx = i; break; }
  }
  if (idx < 1 && b.row && Number(b.row) >= 2 && Number(b.row) <= rows.length) idx = Number(b.row) - 1;
  if (idx < 1) return { ok: true };
  var dir = b.dir === 'up' ? -1 : 1;
  var blk = String(rows[idx][1] || '');
  var swapIdx = idx + dir;
  while (swapIdx >= 1 && swapIdx < rows.length && String(rows[swapIdx][1] || '') !== blk) {
    swapIdx += dir;
  }
  if (swapIdx >= 1 && swapIdx < rows.length) {
    var rowA = rows[idx].slice(0, 8);
    var rowB = rows[swapIdx].slice(0, 8);
    sh.getRange(idx + 1, 1, 1, 8).setValues([rowB]);
    sh.getRange(swapIdx + 1, 1, 1, 8).setValues([rowA]);
  }
  return { ok: true };
}

function syncAllToSheet_(ss, b) {
  if (Array.isArray(b.settings)) {
    b.settings.forEach(function(it) { saveSettingSecure_(ss, it); });
  }
  if (Array.isArray(b.checklistBlocks)) {
    syncChecklistBlocksSheet_(ss, b.checklistBlocks);
  }
  if (b.dailyPlans) {
    saveDailyPlans_(ss, { plans: b.dailyPlans });
  }
  if (b.shiftRoster) {
    saveShiftRoster_(ss, { roster: b.shiftRoster });
  }
  if (Array.isArray(b.tasks) && b.tasks.length) {
    var shT = ss.getSheetByName('Задачи');
    var lastT = shT.getLastRow();
    if (lastT > 1) shT.deleteRows(2, lastT - 1);
    b.tasks.forEach(function(t) {
      if (!t || t.id === '__SYS_CONFIG_V19__' || t.title === '__SYS_SYNC__') return;
      shT.appendRow(safeRow_([t.id || '', t.block || 'Открытие', t.groupName || '', t.title || '', t.instruction || '', t.photoMode || t.photo || 'нет', t.responsible || 'Администратор', t.active || 'да']));
    });
  }
  if (Array.isArray(b.goodDeeds)) {
    var shG = ss.getSheetByName('Карта добрых дел');
    var lastG = shG.getLastRow();
    if (lastG > 1) shG.deleteRows(2, lastG - 1);
    b.goodDeeds.forEach(function(g) {
      if (!g) return;
      shG.appendRow(safeRow_([g.id || '', g.title || '', g.frequency || '', g.window || '', g.responsible || 'Бариста', g.reviewer || 'Управляющий', g.instruction || '']));
    });
  }
  if (Array.isArray(b.ttk)) {
    var shK = ss.getSheetByName('Техкарты');
    var lastK = shK.getLastRow();
    if (lastK > 1) shK.deleteRows(2, lastK - 1);
    b.ttk.forEach(function(k) {
      if (!k) return;
      shK.appendRow(safeRow_([k.id || '', k.name || '', k.volume || '', k.category || '', Number(k.price) || 0, Number(k.costBeans) || 0, Number(k.costMilk) || 0, Number(k.costSyrup) || 0, Number(k.costCup) || 0, k.recipe || '', k.serving || '']));
    });
  }
  if (Array.isArray(b.staff)) {
    var shS = ss.getSheetByName('Сотрудники');
    var lastS = shS.getLastRow();
    if (lastS > 1) shS.deleteRows(2, lastS - 1);
    b.staff.forEach(function(s) {
      if (!s) return;
      shS.appendRow(safeRow_([s.id || '', s.name || '', s.role || 'Бариста', s.shop || 'ILLY', s.active || 'да', '••']));
    });
  }
  appendAudit_(ss, 'Администратор', 'Полная выгрузка конфигурации в Google Таблицу', 'Настройки, Таймлайн, Планы, Задачи, Карта добрых дел, Техкарты и Штат синхронизированы');
  return { ok: true, synced: true };
}

function submitCash_(ss, b, pendingAlertsOpt) {
  var sh = ss.getSheetByName('Касса');
  var shSales = ss.getSheetByName('Продажи');
  if (!shSales) {
    shSales = ss.insertSheet('Продажи');
    shSales.appendRow(safeRow_(['Дата', 'Смена', 'Бариста', 'Номенклатура', 'Категория', 'Цена', 'Количество', 'Сумма', 'Хэш CSV']));
  }
  var dt = fmtIso_(b.date) || isoDate_();
  var mode = b.mergeMode || (b.action === 'admin_cash' ? 'replace' : 'sum');
  var baristaName = String(b.barista || b.userName || '').trim() || 'Бариста';
  var woRub = Number(b.writeoff != null ? b.writeoff : b.writeOffs) || 0;
  var woBreakdown = (b.writeoffShotsBreakdown && typeof b.writeoffShotsBreakdown === 'object') ? {
    staff: Math.max(0, Math.round(Number(b.writeoffShotsBreakdown.staff) || 0)),
    promo: Math.max(0, Math.round(Number(b.writeoffShotsBreakdown.promo) || 0)),
    check: Math.max(0, Math.round(Number(b.writeoffShotsBreakdown.check) || 0)),
    other: Math.max(0, Math.round(Number(b.writeoffShotsBreakdown.other) || 0))
  } : null;
  var woShotsRaw = b.writeoffShots != null ? b.writeoffShots : b.writeOffShots;
  var woShots = (woShotsRaw != null && woShotsRaw !== '') ? (Number(woShotsRaw) || 0) : (woBreakdown ? (woBreakdown.staff + woBreakdown.promo + woBreakdown.check + woBreakdown.other) : 0);
  var cStart = (b.counterStart != null && b.counterStart !== '') ? Number(b.counterStart) : ((b.prevCounter != null && b.prevCounter !== '') ? Number(b.prevCounter) : null);
  var cEnd = (b.counterEnd != null && b.counterEnd !== '') ? Number(b.counterEnd) : ((b.endCounter != null && b.endCounter !== '') ? Number(b.endCounter) : ((b.grinderHouseCounter != null && b.grinderHouseCounter !== '') ? Number(b.grinderHouseCounter) : null));
  if (cStart === null && cEnd !== null && sh && sh.getLastRow() > 1) {
    var prevRowsCnt = sh.getDataRange().getValues();
    var bestPrevDt = '';
    for (var pi = prevRowsCnt.length - 1; pi >= 1; pi--) {
      var pDt = fmtIso_(prevRowsCnt[pi][0]);
      var pEnd = prevRowsCnt[pi][8];
      if (pDt && pDt < dt && pEnd !== '' && pEnd !== null && pEnd !== undefined && !isNaN(Number(pEnd))) {
        if (!bestPrevDt || pDt > bestPrevDt) {
          bestPrevDt = pDt;
          cStart = Number(pEnd);
        }
      }
    }
  }

  var incomingHashes = Array.isArray(b.csvHashes) ? b.csvHashes.filter(Boolean) : (b.csvHash ? [String(b.csvHash)] : []);
  var salesRows = shSales.getDataRange().getValues();
  if (mode === 'replace') {
    for (var sDel = salesRows.length - 1; sDel >= 1; sDel--) {
      if (fmtIso_(salesRows[sDel][0]) === dt) shSales.deleteRow(sDel + 1);
    }
    salesRows = shSales.getDataRange().getValues();
  }

  var existingHashesForDate = {};
  for (var sIdx = 1; sIdx < salesRows.length; sIdx++) {
    if (fmtIso_(salesRows[sIdx][0]) === dt && salesRows[sIdx][8]) {
      existingHashesForDate[String(salesRows[sIdx][8])] = true;
    }
  }

  var rawProducts = Array.isArray(b.products) ? b.products : [];
  var duplicateCsvSkipped = false;
  var calcCoffee = 0, calcNonCoffee = 0, calcReview = 0;
  var salesToInsert = [];

  rawProducts.forEach(function(p) {
    if (!p || !p.name) return;
    var pQty = Number(p.qty) || 0;
    if (pQty <= 0) return;
    var pPrice = Number(p.price) || (p.sum ? Math.round((Number(p.sum) / pQty) * 100) / 100 : 0);
    var pSum = Number(p.sum) || Math.round(pPrice * pQty);
    var pKind = p.kind || classifyCoffeeServer_(p.name);
    var pBarista = p.barista || baristaName;
    var pHash = p.csvHash || b.csvHash || (incomingHashes[0] || '');
    if (pKind === 'coffee') calcCoffee += pQty;
    else if (pKind === 'review') calcReview += pQty;
    else calcNonCoffee += pQty;
    if (mode !== 'replace' && pHash && existingHashesForDate[pHash]) {
      duplicateCsvSkipped = true;
      return;
    }
    salesToInsert.push(safeRow_([dt, pBarista, pBarista, String(p.name).trim(), pKind, pPrice, pQty, pSum, pHash]));
  });
  if (salesToInsert.length) {
    var salesStartRow = shSales.getLastRow() + 1;
    shSales.getRange(salesStartRow, 1, salesToInsert.length, 9).setValues(salesToInsert);
  }

  // v93.1: Запись детализированных чеков в лист «Транзакции» с дедупликацией по номеру чека
  var rawTx = Array.isArray(b.transactions) ? b.transactions : [];
  var txAdded = 0, txSkipped = 0;
  if (rawTx.length) {
    var shTx = ss.getSheetByName('Транзакции');
    if (!shTx) {
      shTx = ss.insertSheet('Транзакции');
      shTx.appendRow(safeRow_(['Дата', 'Время', 'Номер чека', 'Способ оплаты', 'Сумма', 'Пользователь POS', 'Бариста', 'Хэш CSV']));
    }
    var shopKey = String((getSettingsMap_(ss).LOCATION) || 'default').trim().toLowerCase();
    var txRows = shTx.getDataRange().getValues();
    var existingReceipts = {};
    for (var tIdx = 1; tIdx < txRows.length; tIdx++) {
      var rDt = fmtIso_(txRows[tIdx][0]) || '';
      var rNo = String(txRows[tIdx][2] || '').trim();
      var rCashier = String(txRows[tIdx][5] || txRows[tIdx][6] || '').trim().toLowerCase();
      if (rNo) {
        existingReceipts[shopKey + '|' + rDt + '|' + rNo + '|' + rCashier] = true;
      }
    }
    var toAppendTx = [];
    rawTx.forEach(function(tx) {
      if (!tx) return;
      var txDt = fmtIso_(tx.date) || dt;
      var no = String(tx.txId || tx.id || tx.receiptNo || tx.number || '').trim();
      var txCashier = String(tx.userRaw || tx.barista || baristaName || '').trim().toLowerCase();
      var amt = Number(tx.amount) || 0;
      if (amt <= 0) return;
      var txCompKey = no ? (shopKey + '|' + txDt + '|' + no + '|' + txCashier) : '';
      if (txCompKey && existingReceipts[txCompKey]) {
        txSkipped++;
        return;
      }
      if (txCompKey) existingReceipts[txCompKey] = true;
      toAppendTx.push([
        fmtIso_(tx.date) || dt,
        String(tx.time || ''),
        no,
        String(tx.paymentRaw || (tx.paymentType === 'card' ? 'Мобильный платеж' : 'Наличный')),
        amt,
        String(tx.userRaw || ''),
        String(tx.barista || baristaName),
        String(tx.csvHash || b.csvHash || (incomingHashes[0] || ''))
      ]);
      txAdded++;
    });
    if (toAppendTx.length) {
      var startRowTx = shTx.getLastRow() + 1;
      shTx.getRange(startRowTx, 1, toAppendTx.length, 8).setValues(toAppendTx);
    }
  }

  var coffeeQty = b.coffeeQty != null ? Number(b.coffeeQty) : (b.coffeeCups != null ? Number(b.coffeeCups) : calcCoffee);
  var nonCoffeeQty = b.nonCoffeeQty != null ? Number(b.nonCoffeeQty) : calcNonCoffee;
  var reviewQty = b.reviewQty != null ? Number(b.reviewQty) : calcReview;

  var shiftsArr = Array.isArray(b.shifts) && b.shifts.length ? b.shifts : [{
    name: baristaName,
    cash: Number(b.cash) || 0,
    card: Number(b.card) || 0,
    checks: Number(b.checks) || 0,
    writeoff: woRub,
    writeoffShots: woShots,
    prevCounter: cStart,
    counter: cEnd,
    coffeeQty: coffeeQty,
    nonCoffeeQty: nonCoffeeQty,
    reviewQty: reviewQty
  }];

  if (cStart === null && shiftsArr[0] && shiftsArr[0].prevCounter != null) cStart = Number(shiftsArr[0].prevCounter);
  if (cEnd === null && shiftsArr[shiftsArr.length - 1] && shiftsArr[shiftsArr.length - 1].counter != null) cEnd = Number(shiftsArr[shiftsArr.length - 1].counter);

  var totalDelta = 0, hasCnt = false;
  shiftsArr.forEach(function(s) {
    var d = counterDeltaServer_(s.prevCounter != null ? s.prevCounter : s.counterStart, s.counter != null ? s.counter : s.counterEnd);
    if (d !== null) { hasCnt = true; totalDelta += d; }
  });
  if (!hasCnt && cStart !== null && cEnd !== null) {
    var d0 = counterDeltaServer_(cStart, cEnd);
    if (d0 !== null) { hasCnt = true; totalDelta = d0; }
  }
  var unaccountedShots = b.unaccountedShots != null
    ? Number(b.unaccountedShots)
    : (hasCnt ? Math.max(0, totalDelta - (coffeeQty + woShots)) : 0);

  var rows = sh.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (fmtIso_(rows[i][0]) === dt) {
      var prevRow = rows[i];
      if (mode === 'sum' && b.action !== 'admin_cash' && !Array.isArray(b.days)) {
        var prevShifts = [];
        if (prevRow[15]) { try { prevShifts = JSON.parse(String(prevRow[15])); } catch (swErr) { swallow_('submitCash_', swErr); } }
        if (!prevShifts.length && (Number(prevRow[1]) || Number(prevRow[2]))) {
          prevShifts = [{
            name: String(prevRow[6] || 'Смена 1'),
            cash: Number(prevRow[1]) || 0,
            card: Number(prevRow[2]) || 0,
            checks: Number(prevRow[3]) || 0,
            writeoff: Number(prevRow[4]) || 0,
            writeoffShots: Number(prevRow[9]) || 0,
            prevCounter: prevRow[7] !== '' && prevRow[7] != null ? Number(prevRow[7]) : null,
            counter: prevRow[8] !== '' && prevRow[8] != null ? Number(prevRow[8]) : null,
            coffeeQty: Number(prevRow[10]) || 0,
            nonCoffeeQty: Number(prevRow[11]) || 0,
            reviewQty: Number(prevRow[12]) || 0
          }];
        }
        shiftsArr.forEach(function(incS) {
          var sIdx2 = -1;
          for (var k = 0; k < prevShifts.length; k++) {
            if (prevShifts[k].name && incS.name && String(prevShifts[k].name).toLowerCase() === String(incS.name).toLowerCase()) { sIdx2 = k; break; }
          }
          if (sIdx2 >= 0) {
            prevShifts[sIdx2] = Object.assign({}, prevShifts[sIdx2], incS);
          } else {
            prevShifts.push(incS);
          }
        });
        var sumCash = prevShifts.reduce(function(a, x){ return a + (Number(x.cash) || 0); }, 0);
        var sumCard = prevShifts.reduce(function(a, x){ return a + (Number(x.card) || 0); }, 0);
        var sumChecks = prevShifts.reduce(function(a, x){ return a + (Number(x.checks) || 0); }, 0);
        var sumWoRub = prevShifts.reduce(function(a, x){ return a + (Number(x.writeoff) || 0); }, 0);
        var sumWoShots = prevShifts.reduce(function(a, x){ return a + (Number(x.writeoffShots) || 0); }, 0);
        var sumCoffee = prevShifts.reduce(function(a, x){ return a + (Number(x.coffeeQty) || 0); }, 0) || ((Number(prevRow[10]) || 0) + (duplicateCsvSkipped ? 0 : coffeeQty));
        var sumNonCoffee = prevShifts.reduce(function(a, x){ return a + (Number(x.nonCoffeeQty) || 0); }, 0) || ((Number(prevRow[11]) || 0) + (duplicateCsvSkipped ? 0 : nonCoffeeQty));
        var sumReview = prevShifts.reduce(function(a, x){ return a + (Number(x.reviewQty) || 0); }, 0) || ((Number(prevRow[12]) || 0) + (duplicateCsvSkipped ? 0 : reviewQty));
        var mergedBaristas = [];
        prevShifts.forEach(function(x){ if (x.name && mergedBaristas.indexOf(x.name) < 0) mergedBaristas.push(x.name); });
        var prevHashes = [];
        if (prevRow[14]) { try { prevHashes = JSON.parse(String(prevRow[14])); } catch (swErr) { swallow_('submitCash_', swErr); } }
        incomingHashes.forEach(function(h){ if (prevHashes.indexOf(h) < 0) prevHashes.push(h); });
        var firstStart = cStart != null ? cStart : (prevRow[7] !== '' && prevRow[7] != null ? Number(prevRow[7]) : null);
        var lastEnd = cEnd != null ? cEnd : (prevRow[8] !== '' && prevRow[8] != null ? Number(prevRow[8]) : null);
        var sumDelta = 0, sumHasCnt = false;
        prevShifts.forEach(function(s) {
          var d = counterDeltaServer_(s.prevCounter, s.counter);
          if (d !== null) { sumHasCnt = true; sumDelta += d; }
        });
        if (!sumHasCnt && firstStart !== null && lastEnd !== null) {
          var dDay = counterDeltaServer_(firstStart, lastEnd);
          if (dDay !== null) { sumHasCnt = true; sumDelta = dDay; }
        }
        var sumUnacc = sumHasCnt ? Math.max(0, sumDelta - (sumCoffee + sumWoShots)) : 0;
        var mergedTop = b.topItems ? (prevRow[5] && String(prevRow[5]).indexOf(b.topItems) < 0 ? (prevRow[5] + ' · ' + b.topItems) : b.topItems) : (prevRow[5] || '');
        sh.getRange(i + 1, 1, 1, 16).setValues([safeRow_([
          dt, sumCash, sumCard, sumChecks, sumWoRub, mergedTop, mergedBaristas.join(', ') || baristaName,
          firstStart != null ? firstStart : '', lastEnd != null ? lastEnd : '',
          sumWoShots, sumCoffee, sumNonCoffee, sumReview, sumUnacc,
          JSON.stringify(prevHashes), JSON.stringify(prevShifts)
        ])]);
        if (!duplicateCsvSkipped && Array.isArray(b.products) && b.products.length) { try { var _dk = incomingHashes.length ? (dt + '|' + incomingHashes.slice().sort().join(',')) : (b.operationId || ''); autoDeductInventoryFromSalesV97_(ss, b.products, _dk, dt, pendingAlertsOpt); } catch (invErr) { logError_(ss, 'autoDeductInventory', invErr); } }
        bumpDataRev_();
        saveCashMetaAndAlert_(ss, dt, baristaName, b, pendingAlertsOpt);
        return { ok: true, duplicateCsvSkipped: duplicateCsvSkipped, txAdded: txAdded, txSkipped: txSkipped };
      }

      sh.getRange(i + 1, 1, 1, 16).setValues([safeRow_([
        dt, Number(b.cash) || 0, Number(b.card) || 0, Number(b.checks) || 0, woRub,
        b.topItems || prevRow[5] || '', baristaName || prevRow[6] || '',
        cStart != null ? cStart : (prevRow[7] || ''), cEnd != null ? cEnd : (prevRow[8] || ''),
        woShots, coffeeQty, nonCoffeeQty, reviewQty, unaccountedShots,
        JSON.stringify(incomingHashes), JSON.stringify(shiftsArr)
      ])]);
      if (!duplicateCsvSkipped && Array.isArray(b.products) && b.products.length) { try { var _dk = incomingHashes.length ? (dt + '|' + incomingHashes.slice().sort().join(',')) : (b.operationId || ''); autoDeductInventoryFromSalesV97_(ss, b.products, _dk, dt, pendingAlertsOpt); } catch (invErr) { logError_(ss, 'autoDeductInventory', invErr); } }
      bumpDataRev_();
      saveCashMetaAndAlert_(ss, dt, baristaName, b, pendingAlertsOpt);
      return { ok: true, duplicateCsvSkipped: duplicateCsvSkipped, txAdded: txAdded, txSkipped: txSkipped };
    }
  }

  sh.appendRow(safeRow_([
    dt, Number(b.cash) || 0, Number(b.card) || 0, Number(b.checks) || 0, woRub,
    b.topItems || '', baristaName,
    cStart != null ? cStart : '', cEnd != null ? cEnd : '',
    woShots, coffeeQty, nonCoffeeQty, reviewQty, unaccountedShots,
    JSON.stringify(incomingHashes), JSON.stringify(shiftsArr)
  ]));
  if (!duplicateCsvSkipped && Array.isArray(b.products) && b.products.length) { try { var _dk = incomingHashes.length ? (dt + '|' + incomingHashes.slice().sort().join(',')) : (b.operationId || ''); autoDeductInventoryFromSalesV97_(ss, b.products, _dk, dt, pendingAlertsOpt); } catch (invErr) { logError_(ss, 'autoDeductInventory', invErr); } }
  bumpDataRev_();
  saveCashMetaAndAlert_(ss, dt, baristaName, b, pendingAlertsOpt);
  if (Array.isArray(pendingAlertsOpt) && b.action !== 'admin_cash' && !Array.isArray(b.days)) {
    try {
      var dayDigProps = PropertiesService.getScriptProperties();
      var dayDigKey = 'CRON_DAY_DISCIPLINE_DIGEST_' + dt;
      if (!dayDigProps.getProperty(dayDigKey)) {
        dayDigProps.setProperty(dayDigKey, '1');
        var daySummary = buildDisciplineSummaryText_(ss, 'day', { date: dt });
        if (daySummary) pendingAlertsOpt.push({ type: 'discipline_day', targetPage: 'dashboard.html', skipDedup: true, force: true, text: daySummary });
      }
    } catch (swDayErr) { swallow_('submitCash_.dayDiscipline', swDayErr); }
  }
  return { ok: true, duplicateCsvSkipped: duplicateCsvSkipped, txAdded: txAdded, txSkipped: txSkipped };
}
function batchSubmitCash_(ss, b, pendingAlertsOpt) {
  var sess = requireAdminOrStaffSession_(ss, b);
  var isAdmin = (sess && sess.role === 'admin');
  var days = Array.isArray(b && b.days) ? b.days : [];
  if (!days.length) {
    throw new Error('VALIDATION_FAILED: Пакет кассовых отчётов пуст (days должен быть непустым массивом)');
  }
  if (!isAdmin) {
    if (days.length > 2) {
      throw new Error('FORBIDDEN: Сотрудник может отправлять кассу только за сегодня и вчера');
    }
    if (String(b && b.mergeMode || 'sum').toLowerCase() === 'replace') {
      throw new Error('FORBIDDEN: Режим перезаписи (replace) доступен только владельцу');
    }
    var todayStr = isoDate_();
    var yestStr = isoDate_(new Date(Date.now() - 86400000));
    for (var si = 0; si < days.length; si++) {
      var dtChk = String((days[si] && days[si].date) || '').slice(0, 10);
      if (dtChk !== todayStr && dtChk !== yestStr) {
        throw new Error('FORBIDDEN: Сотрудник может вносить кассу только за сегодня (' + todayStr + ') или вчера (' + yestStr + ')');
      }
    }
  }
  if (days.length > 62) {
    throw new Error('VALIDATION_FAILED: Превышен максимальный размер пакета (не более 62 дней за запрос)');
  }
  // Фаза 1 (Атомарная предвалидация): проверяем каждый день ДО записи хотя бы одной строки в таблицу
  for (var i = 0; i < days.length; i++) {
    var dItem = days[i];
    if (!dItem || typeof dItem !== 'object') {
      throw new Error('VALIDATION_FAILED: Некорректный объект дня в пакете (индекс ' + i + ')');
    }
    var checkItem = Object.assign({}, dItem, {
      sessionToken: b.sessionToken,
      staffPinHash: b.staffPinHash,
      pinHash: b.pinHash,
      pin: b.pin,
      userName: dItem.barista || dItem.userName || sess.staffName,
      _ownerBatchAuthorized: (sess && sess.role === 'admin')
    });
    validateCashPayload_(ss, checkItem);
  }
  // Фаза 2 (Запись): все элементы пакета валидны — применяем изменения
  var mode = b.mergeMode || 'sum';
  var savedDates = [];
  var totalTxAdded = 0, totalTxSkipped = 0;
  days.forEach(function(d) {
    var dayPayload = Object.assign({}, d, {
      mergeMode: d.mergeMode || mode,
      sessionToken: b.sessionToken,
      staffPinHash: b.staffPinHash,
      pinHash: b.pinHash,
      pin: b.pin,
      userName: d.barista || d.userName || sess.staffName,
      _ownerBatchAuthorized: (sess && sess.role === 'admin')
    });
    var rDay = submitCash_(ss, dayPayload, pendingAlertsOpt);
    if (rDay) {
      totalTxAdded += Number(rDay.txAdded || 0);
      totalTxSkipped += Number(rDay.txSkipped || 0);
    }
    savedDates.push(fmtIso_(d.date) || isoDate_());
  });
  bumpDataRev_();
  return { ok: true, count: savedDates.length, savedDays: savedDates.length, savedDates: savedDates, dates: savedDates, txAdded: totalTxAdded, txSkipped: totalTxSkipped };
}

function deleteCash_(ss, b) {
  var sh = ss.getSheetByName('Касса');
  var rows = sh.getDataRange().getValues();
  for (var i = rows.length - 1; i >= 1; i--) {
    if (fmtIso_(rows[i][0]) === b.date) sh.deleteRow(i + 1);
  }
  var shSales = ss.getSheetByName('Продажи');
  if (shSales) {
    var sRows = shSales.getDataRange().getValues();
    for (var j = sRows.length - 1; j >= 1; j--) {
      if (fmtIso_(sRows[j][0]) === b.date) shSales.deleteRow(j + 1);
    }
  }
  var shTx = ss.getSheetByName('Транзакции');
  if (shTx) {
    var txRows = shTx.getDataRange().getValues();
    for (var k = txRows.length - 1; k >= 1; k--) {
      if (fmtIso_(txRows[k][0]) === b.date) shTx.deleteRow(k + 1);
    }
  }
  // v100.0.0: Сторно автосписания склада за удалённую дату + единый массив ключей дедупликации
  var stornoCount = 0;
  try {
    var targetDt = String(b.date || '').trim();
    if (targetDt) {
      var invList = getJsonProp_('COFFEE_INVENTORY_JSON', []);
      var invMoves = getInventoryMovesRecent_(ss);
      if (Array.isArray(invList) && Array.isArray(invMoves)) {
        var restoreMap = {};
        invMoves.forEach(function(m) {
          if (m && String(m.date || '') === targetDt && (m.type === 'sale' || m.type === 'pos_sale' || m.type === 'auto_deduct') && Number(m.delta) < 0) {
            restoreMap[m.itemId] = (restoreMap[m.itemId] || 0) + Math.abs(Number(m.delta) || 0);
          }
        });
        var restoredIds = Object.keys(restoreMap);
        if (restoredIds.length) {
          var newStornoMoves = [];
          invList.forEach(function(it) {
            if (it && restoreMap[it.id]) {
              it.stock = Math.round(((Number(it.stock) || 0) + restoreMap[it.id]) * 100) / 100;
              it.updatedAt = isoDate_();
              stornoCount++;
              newStornoMoves.push({
                id: 'STN_' + Date.now() + '_' + stornoCount,
                date: isoDate_(),
                time: Utilities.formatDate(new Date(), getAppTimeZone_(), 'HH:mm'),
                itemId: it.id,
                name: it.name,
                type: 'storno',
                delta: restoreMap[it.id],
                stockAfter: it.stock,
                unit: it.unit || 'шт',
                actor: 'Система',
                note: 'Сторно при удалении кассы за ' + targetDt
              });
            }
          });
          setJsonProp_('COFFEE_INVENTORY_JSON', invList);
          appendInventoryMoves_(ss, newStornoMoves, invMoves);
          syncInventoryToSheetV97_(ss, invList);
        }
      }
      var dKeys = getJsonProp_('COFFEE_INVENTORY_DEDUCT_KEYS_JSON', []);
      if (Array.isArray(dKeys)) {
        dKeys = dKeys.filter(function(dk) { return String(dk || '').indexOf(targetDt) === -1; });
        setJsonProp_('COFFEE_INVENTORY_DEDUCT_KEYS_JSON', dKeys);
      } else if (dKeys && typeof dKeys === 'object') {
        Object.keys(dKeys).forEach(function(dk) { if (dk.indexOf(targetDt) >= 0) delete dKeys[dk]; });
        setJsonProp_('COFFEE_INVENTORY_DEDUCT_KEYS_JSON', Object.keys(dKeys));
      }
    }
  } catch (stErr) {
    try { logError_(ss, 'deleteCash_:storno', stErr, { date: b.date }); } catch (swErr) { swallow_('deleteCash_', swErr); }
  }
  bumpDataRev_();
  return { ok: true, stornoCount: stornoCount };
}

function addExpense_(ss, b) {
  var sh = ss.getSheetByName('Расходы');
  var id = String(b.id || newId_('EXP')).trim();
  sh.appendRow(safeRow_([id, b.date || isoDate_(), b.category || 'Прочее', Number(b.amount) || 0, b.comment || '']));
  bumpDataRev_();
  return { ok: true, id: id };
}

function updateExpense_(ss, b) {
  var dt = String((b && b.date) || '').trim();
  var amt = Number(b && b.amount);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dt)) throw new Error('VALIDATION_FAILED: Некорректная дата расхода');
  if (!isFinite(amt) || amt <= 0 || amt > 10000000) throw new Error('VALIDATION_FAILED: Некорректная сумма расхода');
  var sh = ss.getSheetByName('Расходы');
  var rows = sh.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === String(b.id)) {
      sh.getRange(i + 1, 2, 1, 4).setValues([safeRow_([dt, String(b.category || 'Прочее').trim(), amt, String(b.comment || '').trim()])]);
      break;
    }
  }
  return { ok: true };
}

function deleteExpense_(ss, b) {
  var sh = ss.getSheetByName('Расходы');
  var rows = sh.getDataRange().getValues();
  for (var i = rows.length - 1; i >= 1; i--) {
    if (String(rows[i][0]) === String(b.id)) sh.deleteRow(i + 1);
  }
  bumpDataRev_();
  return { ok: true };
}

/**
 * При фиксации поломки в чек-листе автоматически назначаем ответственного (Техник, Шеф-бариста или Администратор),
 * указанного для этого шага регламента.
 */
function getChecklistsLogFromSheet_(ss) {
  var sh = ss.getSheetByName('Чек-листы');
  if (!sh) return [];
  var rows = sh.getDataRange().getValues();
  var list = [];
  var seenLogKeys = {};
  for (var i = Math.max(1, rows.length - 1000); i < rows.length; i++) {
    var r = rows[i];
    if (!r[0] || !r[2]) continue;
    var phs = [];
    try { phs = JSON.parse(String(r[5] || '[]')); } catch (swErr) { swallow_('getChecklistsLogFromSheet_', swErr); }
    var statusStr = String(r[7] || 'В срок');
    var rDate = fmtIso_(r[0]);
    var rTime = fmtTime_(r[1]);
    var rBlk = String(r[2] || 'Открытие');
    var rWho = String(r[3] || 'Бариста');
    seenLogKeys[rDate + '|' + rTime + '|' + rBlk + '|' + rWho.toLowerCase()] = true;
    list.push({
      date: rDate,
      time: rTime,
      block: rBlk,
      who: rWho,
      problems: Number(r[4]) || 0,
      photos: Array.isArray(phs) ? phs : [],
      deadline: fmtTime_(r[6]) || '08:30',
      isLate: statusStr === 'Просрочено',
      status: statusStr === 'Просрочено' ? 'Просрочено' : 'Выполнено'
    });
  }
  var shLegLogs = ss.getSheetByName('Coffee_illy_Logs');
  if (shLegLogs) {
    var lRows = shLegLogs.getDataRange().getValues();
    for (var j = 1; j < lRows.length; j++) {
      var lr = lRows[j];
      if (!lr[1] || !lr[5]) continue;
      var lDate = fmtIso_(lr[1]);
      var lTime = fmtTime_(lr[2]);
      var lBlk = String(lr[5] || 'Открытие');
      var lWho = String(lr[4] || 'Бариста');
      var legKey = lDate + '|' + lTime + '|' + lBlk + '|' + lWho.toLowerCase();
      if (seenLogKeys[legKey]) continue;
      seenLogKeys[legKey] = true;
      var lPhs = [];
      try { lPhs = JSON.parse(String(lr[8] || '[]')); } catch (swErr) { swallow_('getChecklistsLogFromSheet_', swErr); }
      list.push({
        date: lDate,
        time: fmtTime_(lr[2]),
        block: lBlk,
        who: lWho,
        problems: Number(lr[7]) || 0,
        photos: Array.isArray(lPhs) ? lPhs : [],
        deadline: '08:30',
        isLate: false,
        status: 'Выполнено'
      });
    }
  }
  list.sort(function(a, b) {
    var da = String((a && a.date) || '');
    var db = String((b && b.date) || '');
    if (da !== db) return da < db ? 1 : -1;
    var ta = String((a && a.time) || '').padStart(5, '0');
    var tb = String((b && b.time) || '').padStart(5, '0');
    if (ta !== tb) return ta < tb ? 1 : -1;
    return 0;
  });
  return list;
}

function pruneOldDraftStateMap_(mapObj, maxAgeMs) {
  if (!mapObj || typeof mapObj !== 'object') return {};
  var cutoff = Date.now() - (maxAgeMs || 3 * 86400000);
  var out = {};
  Object.keys(mapObj).forEach(function(k) {
    var rec = mapObj[k];
    if (!rec || typeof rec !== 'object') return;
    var ts = Number(rec.updatedAt || 0);
    if (!ts || ts >= cutoff) out[k] = rec;
  });
  return out;
}

function saveChecklistDraft_(ss, b) {
  var sess = requireVerifiedStaffSession_(ss, b);
  var drafts = getJsonProp_('COFFEE_USER_DRAFTS_JSON', null);
  var activeStates = getJsonProp_('COFFEE_USER_ACTIVE_STATE_JSON', null);
  if (!drafts || typeof drafts !== 'object') {
    var map = getSettingsMap_(ss);
    try { drafts = JSON.parse(map.USER_DRAFTS_JSON || '{}'); } catch (_) { drafts = {}; }
  }
  if (!activeStates || typeof activeStates !== 'object') {
    var map2 = getSettingsMap_(ss);
    try { activeStates = JSON.parse(map2.USER_ACTIVE_STATE_JSON || '{}'); } catch (_) { activeStates = {}; }
  }
  drafts = pruneOldDraftStateMap_(drafts, 3 * 86400000);
  activeStates = pruneOldDraftStateMap_(activeStates, 3 * 86400000);

  var dt = fmtIso_(b.date) || isoDate_();
  var who = String((sess && sess.staffName) || b.userName || 'Бариста').trim();
  var blk = String(b.block || 'Открытие').trim();
  var dKey = dt + ':' + who + ':' + blk;
  var tsNow = Number(b.updatedAt) || Date.now();
  if (b.cleared || b.completed) {
    drafts[dKey] = { date: dt, userName: who, block: blk, idx: 0, answers: [], cleared: !!b.cleared, completed: !!b.completed, updatedAt: tsNow };
  } else if (b.draft && typeof b.draft === 'object') {
    drafts[dKey] = Object.assign({}, b.draft, { date: dt, userName: who, block: blk, updatedAt: Number(b.draft.updatedAt) || tsNow });
  } else if (b.done !== undefined || b.total !== undefined) {
    var prevDr = (drafts[dKey] && typeof drafts[dKey] === 'object') ? drafts[dKey] : {};
    drafts[dKey] = Object.assign({}, prevDr, {
      date: dt,
      userName: who,
      block: blk,
      done: Number(b.done) || 0,
      total: Number(b.total) || 0,
      updatedAt: tsNow
    });
  }
  if (b.activeState && typeof b.activeState === 'object') {
    activeStates[who] = Object.assign({}, b.activeState, { updatedAt: Number(b.activeState.updatedAt) || tsNow });
  } else if (b.done !== undefined && b.total !== undefined && !b.completed && !b.cleared) {
    activeStates[who] = { block: blk, done: Number(b.done) || 0, total: Number(b.total) || 0, date: dt, updatedAt: tsNow };
  }
  setJsonProp_('COFFEE_USER_DRAFTS_JSON', drafts);
  setJsonProp_('COFFEE_USER_ACTIVE_STATE_JSON', activeStates);
  return { ok: true, updatedAt: tsNow };
}

function bindTelegramUser_(ss, b) {
  var authCheck = verifySafeTelegramBindingV83_(ss, b);
  if (!authCheck || !authCheck.ok) {
    throw new Error((authCheck && authCheck.error) || 'TELEGRAM_BIND_AUTH_REQUIRED: Отказ в привязке Telegram ID');
  }
  var tgId = extractNumericTgId_((b && b.tgId) || '');
  var tgUname = normTgUsername_((b && b.tgUsername) || '');
  var staffName = String((b && (b.staffName || b.name)) || '').trim();
  if ((!tgId && !tgUname) || !staffName) return { ok: false, error: 'VALIDATION_FAILED: Не указан tgId или staffName' };
  var bindings = getJsonProp_('COFFEE_TG_USER_BINDINGS_JSON', {});
  Object.keys(bindings).forEach(function(bk) {
    var bv = bindings[bk];
    var owner = (bv && typeof bv === 'object' && bv.staffName) ? String(bv.staffName).trim() : String(bk).trim();
    if (owner.toLowerCase() === staffName.toLowerCase() || (tgId && extractNumericTgId_((bv && bv.tgId) || bk) === tgId)) {
      delete bindings[bk];
    }
  });
  var bindKey = tgId || ('u_' + tgUname);
  bindings[bindKey] = {
    tgId: tgId,
    tgUsername: tgUname,
    tgFirstName: String((b && b.tgFirstName) || '').trim(),
    staffName: staffName,
    updatedAt: Number(b && b.updatedAt) || Date.now()
  };
  setJsonProp_('COFFEE_TG_USER_BINDINGS_JSON', bindings);
  var sheetVal = tgUname && tgId ? ('@' + tgUname + ' (' + tgId + ')') : (tgUname ? ('@' + tgUname) : tgId);
  try {
    var sh = ss.getSheetByName('Сотрудники');
    if (sh) {
      var rows = sh.getDataRange().getValues();
      for (var i = 1; i < rows.length; i++) {
        if (String(rows[i][1] || '').trim().toLowerCase() === staffName.toLowerCase()) {
          sh.getRange(i + 1, 7).setValue(sheetVal);
          break;
        }
      }
    }
  } catch (swErr) { swallow_('bindTelegramUser_', swErr); }
  bumpDataRev_();
  return { ok: true, tgId: tgId || sheetVal, staffName: staffName };
}

function togglePersonalTask_(ss, b) {
  requireVerifiedStaffSession_(ss, b);
  var map = getSettingsMap_(ss);
  var pMap = {};
  try { pMap = JSON.parse(map.PERSONAL_TASKS_DONE_JSON || '{}'); } catch (swErr) { swallow_('togglePersonalTask_', swErr); }
  var dt = fmtIso_(b.date) || isoDate_();
  var who = String(b.userName || 'Бариста').trim();
  var tId = String(b.taskId || '').trim();
  var tsNow = Number(b.updatedAt) || Date.now();
  if (tId) {
    pMap[dt + ':' + who + ':' + tId] = { done: !!b.done, updatedAt: tsNow };
    saveSetting_(ss, { id: 'PERSONAL_TASKS_DONE_JSON', value: JSON.stringify(pMap) });
  }
  return { ok: true, updatedAt: tsNow };
}

function prepareChecklistMediaOutsideLock_(ss, b) {
  var items = (b && Array.isArray(b.items)) ? b.items : [];
  items.forEach(function(it) {
    if (!it) return;
    var finalUrl = String(it.photo_url || it.photoUrl || '').trim();
    var rawB64 = it.photo_base64 || (/^data:(image|video)\//i.test(finalUrl) ? finalUrl : '');
    if (rawB64 && (!finalUrl || /^data:/i.test(finalUrl))) {
      var upRes = uploadPhotoToDrive_(ss, {
        sessionToken: b.sessionToken,
        staffPinHash: b.staffPinHash,
        pinHash: b.pinHash,
        pin: b.pin,
        userName: b.userName || 'Бариста',
        block: b.block || 'Открытие',
        dataUri: rawB64
      }, null);
      if (upRes && upRes.ok && upRes.url) {
        it.photo_url = upRes.url;
        it.photoUrl = upRes.url;
        delete it.photo_base64;
      }
    }
  });
}

function resolveUploadedPhotoUrlByOpId_(ss, opId) {
  var id = String(opId || '').trim();
  if (!/^[a-zA-Z0-9_-]{12,80}$/.test(id)) return '';
  try {
    var cached = CacheService.getScriptCache().get('phurl_' + id);
    if (cached) return String(cached);
  } catch (swErr) { swallow_('resolveUploadedPhotoUrlByOpId_.cacheGet', swErr); }
  try {
    if (!ss) return '';
    var sh = ss.getSheetByName('API_OPERATIONS');
    if (!sh) return '';
    var last = sh.getLastRow();
    if (last < 2) return '';
    var firstRow = Math.max(2, last - 499);
    var found = sh.getRange(firstRow, 1, last - firstRow + 1, 1).createTextFinder(id).matchEntireCell(true).findNext();
    if (found) {
      var rIdx = found.getRow();
      var raw = String(sh.getRange(rIdx, 3).getValue() || '');
      if (raw) {
        var parsed = JSON.parse(raw);
        var url = String((parsed && (parsed.url || parsed.viewUrl)) || '').trim();
        if (url) {
          try { CacheService.getScriptCache().put('phurl_' + id, url, 21600); } catch (swPutErr) { swallow_('resolveUploadedPhotoUrlByOpId_.cachePut', swPutErr); }
          return url;
        }
      }
    }
  } catch (swSheetErr) { swallow_('resolveUploadedPhotoUrlByOpId_.sheet', swSheetErr); }
  return '';
}

function submitChecklist_(ss, b) {
  var sh = ss.getSheetByName('Чек-листы');
  var srvDt = isoDate_();
  var reqDt = fmtIso_(b && b.date);
  var dt = srvDt;
  if (reqDt) {
    try {
      var diffMs = Math.abs(new Date(reqDt + 'T12:00:00Z').getTime() - new Date(srvDt + 'T12:00:00Z').getTime());
      if (diffMs <= 2 * 86400000) dt = reqDt;
    } catch (swDtErr) { swallow_('submitChecklist_.dateParse', swDtErr); }
  }
  var tm = Utilities.formatDate(new Date(), getAppTimeZone_(), 'HH:mm');
  var blkName = String((b && b.block) || 'Открытие').trim();
  var mapChk = getSettingsMap_(ss);
  var blkListChk = getChecklistBlocksFromSheet_(ss, mapChk) || [];
  var blkObjChk = null;
  for (var bi = 0; bi < blkListChk.length; bi++) {
    if (blkListChk[bi] && normBlockKey_(blkListChk[bi].name) === normBlockKey_(blkName)) {
      blkObjChk = blkListChk[bi];
      break;
    }
  }
  var effAssigneeChk = getEffectiveBlockAssignee_(blkObjChk || { name: blkName }, getDailyOverrideForDate_(dt));
  if (effAssigneeChk && !namesMatchStaff_(b.userName, effAssigneeChk)) {
    return { ok: false, error: 'FORBIDDEN: Чек-лист «' + blkName + '» назначен на ' + effAssigneeChk };
  }
  var items = b.items || [];
  var probs = items.filter(function(x) { return x && x.isIncident; });
  var phs = [];
  items.forEach(function(it) {
    if (!it) return;
    var finalUrl = String(it.photo_url || it.photoUrl || '').trim();
    if ((!finalUrl || /^data:/i.test(finalUrl)) && (it.photoOpId || it.photo_op_id)) {
      var recoveredUrl = resolveUploadedPhotoUrlByOpId_(ss, it.photoOpId || it.photo_op_id);
      if (recoveredUrl) {
        finalUrl = recoveredUrl;
        it.photo_url = recoveredUrl;
        it.photoUrl = recoveredUrl;
      }
    }
    if (finalUrl && !/^data:/i.test(finalUrl)) {
      phs.push({ step: it.title || '', url: finalUrl, isIncident: !!it.isIncident, comment: it.comment || '' });
    }
  });

  sh.appendRow(safeRow_([dt, tm, b.block || 'Открытие', b.userName || 'Бариста', probs.length, JSON.stringify(phs), b.deadline || '08:30', b.isLate ? 'Просрочено' : 'В срок']));
  try {
    saveChecklistDraft_(ss, { sessionToken: b.sessionToken, staffPinHash: b.staffPinHash, pinHash: b.pinHash, pin: b.pin, date: dt, userName: b.userName || 'Бариста', block: b.block || 'Открытие', completed: true, updatedAt: Date.now() });
  } catch (swErr) { swallow_('submitChecklist_', swErr); }

  var shI = ss.getSheetByName('Поломки');
  var existingIncIds = {};
  var existingIncSigs = {};
  if (shI && shI.getLastRow() > 1) {
    var curIRows = shI.getDataRange().getValues();
    for (var ei = 1; ei < curIRows.length; ei++) {
      var exId = String(curIRows[ei][0] || '').trim();
      var exDt = fmtIso_(curIRows[ei][1]);
      var exStep = String(curIRows[ei][3] || '').trim().toLowerCase();
      var exTxt = String(curIRows[ei][4] || '').trim().toLowerCase();
      var exWho = String(curIRows[ei][7] || '').trim().toLowerCase();
      if (exId) existingIncIds[exId] = true;
      if (exDt === dt && exStep) existingIncSigs[exDt + '|' + exStep + '|' + exWho + '|' + exTxt.slice(0, 80)] = true;
    }
  }
  var createdIncidents = [];
  probs.forEach(function(p) {
    var incIdCand = String(p.incidentId || '').trim();
    var pTitle = String(p.title || 'Шаг чек-листа').trim();
    var pCom = String(p.comment || '').trim();
    var pWho = String(b.userName || 'Бариста').trim();
    var sig = dt + '|' + pTitle.toLowerCase() + '|' + pWho.toLowerCase() + '|' + pCom.toLowerCase().slice(0, 80);
    if ((incIdCand && existingIncIds[incIdCand]) || existingIncSigs[sig] || p.incidentReported) {
      return;
    }
    var assignedOwner = p.responsible || p.owner || 'Администратор';
    var hist = [{ time: dt + ' ' + tm, actor: pWho, status: 'Новая проблема', note: 'Зафиксировано при прохождении чек-листа' }];
    var newIncId = incIdCand || newId_('INC');
    existingIncIds[newIncId] = true;
    existingIncSigs[sig] = true;
    shI.appendRow(safeRow_([
      newIncId,
      dt,
      tm,
      pTitle,
      pCom,
      p.priority || 'Терпит',
      'Новая проблема',
      pWho,
      assignedOwner,
      p.photo_url || p.photoUrl || '',
      p.incType || 'Поломка оборудования',
      JSON.stringify(hist)
    ]));
    createdIncidents.push(p);
  });

  try {
    var map = getSettingsMap_(ss);
    var extMap = JSON.parse(map.DEADLINE_EXTENSIONS_JSON || '{}');
    var extKey = dt + ':' + (b.block || 'Открытие');
    if (extMap[extKey]) {
      delete extMap[extKey];
      saveSetting_(ss, { id: 'DEADLINE_EXTENSIONS_JSON', value: JSON.stringify(extMap) });
    }
  } catch (swErr) { swallow_('submitChecklist_', swErr); }
  try {
    if (shI && shI.getLastRow() > 1) {
      var iRows = shI.getDataRange().getValues();
      var subBlkLow = String(b.block || 'Открытие').trim().toLowerCase();
      for (var ri = 1; ri < iRows.length; ri++) {
        var rId = String(iRows[ri][0] || '');
        var rDt = String(iRows[ri][1] || '').slice(0, 10);
        var rStep = String(iRows[ri][3] || '').toLowerCase();
        var rSt = String(iRows[ri][6] || '');
        if (rId.indexOf('INC-LATE-') === 0 && rDt === dt && rSt !== 'Решена' && rStep.indexOf(subBlkLow) >= 0) {
          shI.getRange(ri + 1, 7).setValue('Решена');
        }
      }
    }
  } catch (swErr) { swallow_('submitChecklist_', swErr); }
  bumpDataRev_();
  appendAudit_(ss, b.userName || 'Бариста', 'Сдан чек-лист «' + (b.block || 'Открытие') + '»', 'Проблем: ' + probs.length + (b.isLate ? ' (ПРОСРОЧЕНО)' : ' (в срок)'));
  var weeklyDigestAlert = null;
  try {
    if (normBlockKey_(b.block || '') === 'большая воскресная уборка') {
      var wProps = PropertiesService.getScriptProperties();
      var wKey = 'CRON_WEEK_DISCIPLINE_DIGEST_' + dt;
      if (!wProps.getProperty(wKey)) {
        wProps.setProperty(wKey, '1');
        var wText = buildDisciplineSummaryText_(ss, 'week', { date: dt });
        if (wText) weeklyDigestAlert = { type: 'discipline_week', targetPage: 'dashboard.html', skipDedup: true, force: true, text: wText };
      }
    }
  } catch (swWkErr) { swallow_('submitChecklist_.weekDiscipline', swWkErr); }
  return { ok: true, rev: getDataRev_(), createdIncidents: createdIncidents, weeklyDigestAlert: weeklyDigestAlert };
}

function reportIncident_(ss, b) {
  requireVerifiedStaffSession_(ss, b);
  var shI = ss.getSheetByName('Поломки');
  var dt = isoDate_();
  var tm = Utilities.formatDate(new Date(), getAppTimeZone_(), 'HH:mm');
  var assignedOwner = b.responsible || 'Техник';
  var hist = [{ time: dt + ' ' + tm, actor: b.userName || 'Бариста', status: 'Новая проблема', note: 'Внеплановая проблема' }];
  var existingRows = (shI && shI.getLastRow() > 1) ? shI.getDataRange().getValues() : [];
  var existingIds = {};
  for (var i = 1; i < existingRows.length; i++) {
    var exId = String(existingRows[i][0] || '').trim();
    if (exId) existingIds[exId] = true;
  }
  var id = String((b && b.id) || '').trim();
  if (!id || existingIds[id]) {
    do {
      id = newId_('INC');
    } while (existingIds[id]);
  }
  var incPhoto = String(b.photo || b.photoUrl || b.photo_url || '').trim();
  if (!incPhoto && (b.photoOpId || b.photo_op_id)) {
    incPhoto = resolveUploadedPhotoUrlByOpId_(ss, b.photoOpId || b.photo_op_id);
  }
  if (incPhoto && !b.photoUrl) b.photoUrl = incPhoto;
  shI.appendRow(safeRow_([
    id,
    dt,
    tm,
    b.step || b.incType || 'Внеплановый инцидент',
    b.text || b.comment || '',
    b.priority || 'Критично',
    'Новая проблема',
    b.userName || 'Бариста',
    assignedOwner,
    incPhoto,
    b.incType || 'Поломка оборудования',
    JSON.stringify(hist)
  ]));
  appendAudit_(ss, b.userName || 'Бариста', 'Инцидент ' + id, b.step + ': ' + b.text);
  return { ok: true, id: id };
}

function updateIncident_(ss, b) {
  var targetId = String((b && b.id) || '').trim();
  var sh = ss.getSheetByName('Поломки');
  var rows = sh ? sh.getDataRange().getValues() : [];
  var tm = Utilities.formatDate(new Date(), getAppTimeZone_(), 'HH:mm');
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0]).trim() === targetId) {
      var hist = [];
      try { hist = JSON.parse(String(rows[i][11] || '[]')); } catch (swErr) { swallow_('updateIncident_', swErr); }
      if (b.status) sh.getRange(i + 1, 7).setValue(b.status);
      if (b.comment != null) sh.getRange(i + 1, 5).setValue(b.comment);
      if (b.priority != null) sh.getRange(i + 1, 6).setValue(b.priority);
      if (b.responsible != null) sh.getRange(i + 1, 9).setValue(b.responsible);
      if (b.incType != null) sh.getRange(i + 1, 11).setValue(b.incType);
      hist.push({ time: isoDate_() + ' ' + tm, actor: b.actor || 'Администратор', status: b.status || rows[i][6], note: b.statusNote || 'Обновление' });
      sh.getRange(i + 1, 12).setValue(JSON.stringify(hist));
      appendAudit_(ss, b.actor || 'Администратор', 'Обновление инцидента ' + targetId, 'Статус: ' + (b.status || rows[i][6]));
    }
  }
  var shLegacyInc = ss.getSheetByName('Coffee_illy_Incidents');
  if (shLegacyInc && targetId) {
    var legRows = shLegacyInc.getDataRange().getValues();
    for (var li = 1; li < legRows.length; li++) {
      var rawLeg = String(legRows[li][0] || '').trim();
      var legId = 'INC-LEG-' + String(legRows[li][0] || li).replace(/[^0-9a-zA-Z_-]/g, '');
      if (rawLeg === targetId || legId === targetId) {
        if (b.status) {
          var legSt = (String(b.status) === 'Решена') ? 'resolved' : String(b.status);
          shLegacyInc.getRange(li + 1, 10).setValue(legSt);
        }
      }
    }
  }
  var rev = bumpDataRev_();
  return { ok: true, rev: rev };
}

function deleteIncident_(ss, b) {
  var targetId = String((b && b.id) || '').trim();
  var sh = ss.getSheetByName('Поломки');
  if (sh && targetId) {
    var rows = sh.getDataRange().getValues();
    for (var i = rows.length - 1; i >= 1; i--) {
      if (String(rows[i][0]).trim() === targetId) sh.deleteRow(i + 1);
    }
  }
  var shLegacyInc = ss.getSheetByName('Coffee_illy_Incidents');
  if (shLegacyInc && targetId) {
    var legRows = shLegacyInc.getDataRange().getValues();
    for (var li = legRows.length - 1; li >= 1; li--) {
      var rawLeg = String(legRows[li][0] || '').trim();
      var legId = 'INC-LEG-' + String(legRows[li][0] || li).replace(/[^0-9a-zA-Z_-]/g, '');
      if (rawLeg === targetId || legId === targetId) shLegacyInc.deleteRow(li + 1);
    }
  }
  var rev = bumpDataRev_();
  appendAudit_(ss, (b && b.actor) || 'Администратор', 'Удалён инцидент ' + targetId, '');
  return { ok: true, rev: rev };
}

/* =========================================================================
   v61 ERP СЕРВЕРНЫЕ МОДУЛИ:
   1. Обучаемый классификатор CSV (saveNomenclatureRule_)
   2. Складской учёт (saveInventory_)
   3. Маркировки сроков годности (addExpiryItem_, disposeExpiryItem_)
   4. Мульти-точка (saveShopLocation_)
   5. Серверный Автопилот 24/7: триггеры просрочки 08:31 и Вечерняя сводка 23:00 (cronCheckDeadlinesAndDigest)
   ========================================================================= */

function saveNomenclatureRule_(ss, b) {
  requireVerifiedStaffSession_(ss, b);
  var rules = getJsonProp_('COFFEE_CUSTOM_NOMENCLATURE_JSON', null);
  if (!rules || typeof rules !== 'object') {
    rules = getJsonProp_('COFFEE_NOMENCLATURE_RULES_JSON', {});
  }
  var rawName = String((b && (b.itemName || b.name)) || '').toLowerCase().replace(/ё/g, 'е').replace(/[«»"'`]/g, '').replace(/\s+/g, ' ').trim();
  var kind = String((b && b.kind) || 'coffee');
  if (rawName) {
    rules[rawName] = kind;
    setJsonProp_('COFFEE_CUSTOM_NOMENCLATURE_JSON', rules);
  }
  return { ok: true, rules: rules };
}

function getInventoryMovesRecent_(ss) {
  var moves = [];
  try {
    var shM = ss ? ss.getSheetByName('Движения_склада') : null;
    if (shM && shM.getLastRow() > 1) {
      var rows = shM.getDataRange().getValues();
      for (var i = rows.length - 1; i >= 1 && moves.length < 150; i--) {
        var r = rows[i];
        if (!r[3] && !r[4]) continue;
        moves.push({
          id: String(r[0] || ('mv_' + i)),
          date: fmtIso_(r[1]),
          time: fmtTime_(r[2]),
          itemId: String(r[3] || ''),
          name: String(r[4] || ''),
          type: String(r[5] || 'edit'),
          delta: Number(r[6]) || 0,
          stockAfter: Number(r[7]) || 0,
          unit: String(r[8] || 'шт'),
          actor: String(r[9] || 'Система'),
          note: String(r[10] || '')
        });
      }
      if (moves.length) return moves;
    }
  } catch (swErr) { swallow_('getInventoryMovesRecent_', swErr); }
  var raw = getJsonProp_('COFFEE_INVENTORY_MOVES_JSON', []);
  return Array.isArray(raw) ? raw : [];
}

function appendInventoryMoves_(ss, newMoves, existingCached) {
  if (!Array.isArray(newMoves) || !newMoves.length) return existingCached || [];
  try {
    var shM = ss ? ss.getSheetByName('Движения_склада') : null;
    if (!shM && ss) {
      shM = ss.insertSheet('Движения_склада');
      shM.appendRow(safeRow_(['ID операции', 'Дата', 'Время', 'ID товара', 'Товар', 'Тип', 'Дельта', 'Остаток после', 'Ед. изм.', 'Сотрудник', 'Примечание']));
    }
    if (shM) {
      var rowsToWrite = newMoves.map(function(m) {
        return safeRow_([
          String(m.id || ''),
          String(m.date || isoDate_()),
          String(m.time || ''),
          String(m.itemId || ''),
          String(m.name || m.itemName || ''),
          String(m.type || 'edit'),
          Number(m.delta) || 0,
          Number(m.stockAfter) || 0,
          String(m.unit || 'шт'),
          String(m.actor || 'Система'),
          String(m.note || '').slice(0, 120)
        ]);
      });
      var startR = shM.getLastRow() + 1;
      shM.getRange(startR, 1, rowsToWrite.length, 11).setValues(rowsToWrite);
    }
  } catch (swErr) { swallow_('appendInventoryMoves_', swErr); }
  var cur = Array.isArray(existingCached) ? existingCached.slice() : getJsonProp_('COFFEE_INVENTORY_MOVES_JSON', []);
  if (!Array.isArray(cur)) cur = [];
  for (var i = newMoves.length - 1; i >= 0; i--) {
    var m = Object.assign({}, newMoves[i]);
    if (!m.name && m.itemName) m.name = m.itemName;
    delete m.itemName;
    cur.unshift(m);
  }
  if (cur.length > 60) cur = cur.slice(0, 60);
  setJsonPropCapped_('COFFEE_INVENTORY_MOVES_JSON', cur, 28000);
  return cur;
}

function saveInventory_(ss, b, pendingAlertsOpt) {
  var list = getJsonProp_('COFFEE_INVENTORY_JSON', []);
  if (!Array.isArray(list)) list = [];
  var moves = getJsonProp_('COFFEE_INVENTORY_MOVES_JSON', []);
  if (!Array.isArray(moves)) moves = [];
  var tz = getAppTimeZone_();
  var now = new Date();
  var today = Utilities.formatDate(now, tz, 'yyyy-MM-dd');
  var hm = Utilities.formatDate(now, tz, 'HH:mm');
  var id = String((b && b.id) || ('inv_' + Date.now().toString(36))).trim();
  var idx = -1;
  for (var i = 0; i < list.length; i++) {
    if (list[i] && String(list[i].id) === id) { idx = i; break; }
  }
  var moveType = 'edit';
  var moveDelta = 0;
  var targetItem = null;
  if (idx >= 0) {
    var prevStock = Number(list[idx].stock) || 0;
    if (b.action === 'restock_inventory' && b.delta != null) {
      moveDelta = Math.abs(Math.round(Number(b.delta) || 0));
      list[idx].stock = Math.max(0, prevStock + moveDelta);
      moveType = 'restock';
    } else if (b.action === 'writeoff_inventory' && b.delta != null) {
      moveDelta = -Math.abs(Math.round(Number(b.delta) || 0));
      list[idx].stock = Math.max(0, prevStock + moveDelta);
      moveType = 'writeoff';
    } else {
      if (b.name) list[idx].name = String(b.name);
      if (b.category) list[idx].category = String(b.category);
      if (b.unit) list[idx].unit = String(b.unit);
      if (b.stock != null) {
        var ns = Math.max(0, Math.round(Number(b.stock) || 0));
        moveDelta = ns - prevStock;
        list[idx].stock = ns;
      }
      if (b.minStock != null) list[idx].minStock = Math.max(0, Math.round(Number(b.minStock) || 0));
    }
    list[idx].updatedAt = today;
    targetItem = list[idx];
  } else if (b && b.name) {
    var initStock = Math.max(0, Math.round(Number(b.stock) || 0));
    targetItem = {
      id: id,
      name: String(b.name),
      category: String(b.category || 'Сырьё'),
      unit: String(b.unit || 'г'),
      stock: initStock,
      minStock: Math.max(0, Math.round(Number(b.minStock) || 0)),
      updatedAt: today
    };
    list.push(targetItem);
    moveType = 'restock';
    moveDelta = initStock;
  }
  if (targetItem) {
    moves = appendInventoryMoves_(ss, [{
      id: 'mv_' + Date.now().toString(36) + '_' + Math.floor(Math.random() * 1000),
      itemId: targetItem.id,
      name: targetItem.name,
      category: targetItem.category || 'Сырьё',
      type: moveType,
      delta: moveDelta,
      stockAfter: targetItem.stock,
      unit: targetItem.unit || 'шт',
      date: today,
      time: hm,
      actor: String((b && (b.actor || b.userName)) || 'Администратор'),
      note: String((b && b.note) || '')
    }], moves);
  }
  setJsonProp_('COFFEE_INVENTORY_JSON', list);
  try { PropertiesService.getScriptProperties().setProperty('INVENTORY_SEEDED', '1'); } catch (swErr) { swallow_('saveInventory_', swErr); }
  syncInventoryToSheetV97_(ss, list);
  if (targetItem) checkLowStockAlertV97_(ss, targetItem, pendingAlertsOpt);
  bumpDataRev_();
  return { ok: true, inventory: list, inventoryMoves: moves };
}

function addExpiryItem_(ss, b) {
  requireVerifiedStaffSession_(ss, b);
  var list = getJsonProp_('COFFEE_EXPIRY_ITEMS_JSON', []);
  if (!Array.isArray(list)) list = [];
  var nowMs = Number(b && b.openedAtMs) || Date.now();
  var hours = Math.max(1, Number(b && (b.shelfLifeHours || b.hours)) || 24);
  var expMs = nowMs + hours * 3600000;
  var tz = getAppTimeZone_();
  var item = {
    id: String((b && b.id) || ('EXPIR-' + Date.now().toString(36))),
    title: String((b && b.title) || 'Вскрытая позиция'),
    category: String((b && b.category) || 'Бар'),
    shelfLifeHours: hours,
    openedAtMs: nowMs,
    expiresAtMs: expMs,
    openedAtStr: Utilities.formatDate(new Date(nowMs), tz, 'dd.MM HH:mm'),
    expiresAtStr: Utilities.formatDate(new Date(expMs), tz, 'dd.MM HH:mm'),
    who: String((b && (b.userName || b.who)) || 'Бариста'),
    location: String((b && b.location) || 'ILLY'),
    disposed: false,
    updatedAt: nowMs
  };
  list.unshift(item);
  if (list.length > 60) list.length = 60;
  setJsonProp_('COFFEE_EXPIRY_ITEMS_JSON', list);
  try { pruneEphemeralProps_(nowMs); } catch (swErr) { swallow_('addExpiryItem_prune', swErr); }
  return { ok: true, item: item };
}

function pruneEphemeralProps_(nowMs) {
  var now = Number(nowMs) || Date.now();
  var maxAgeMs = 48 * 3600000;
  var expGraceMs = 14 * 86400000;
  var prunedDrafts = 0;
  var prunedActive = 0;
  var prunedExpiry = 0;

  try {
    var drafts = getJsonProp_('COFFEE_USER_DRAFTS_JSON', {});
    if (drafts && typeof drafts === 'object' && !Array.isArray(drafts)) {
      var dKeys = Object.keys(drafts);
      for (var i = 0; i < dKeys.length; i++) {
        var dk = dKeys[i];
        var d = drafts[dk];
        var ts = d && d.updatedAt ? new Date(d.updatedAt).getTime() : (d && d.date ? new Date(String(d.date).slice(0, 10) + 'T23:59:59Z').getTime() : 0);
        if (!ts || isNaN(ts) || (now - ts) > maxAgeMs) {
          delete drafts[dk];
          prunedDrafts++;
        }
      }
      if (prunedDrafts > 0) setJsonProp_('COFFEE_USER_DRAFTS_JSON', drafts);
    }
  } catch (e1) { swallow_('pruneEphemeralProps_drafts', e1); }

  try {
    var act = getJsonProp_('COFFEE_USER_ACTIVE_STATE_JSON', {});
    if (act && typeof act === 'object' && !Array.isArray(act)) {
      var aKeys = Object.keys(act);
      for (var j = 0; j < aKeys.length; j++) {
        var ak = aKeys[j];
        var a = act[ak];
        var ats = a && a.updatedAt ? new Date(a.updatedAt).getTime() : 0;
        if (!ats || isNaN(ats) || (now - ats) > maxAgeMs) {
          delete act[ak];
          prunedActive++;
        }
      }
      if (prunedActive > 0) setJsonProp_('COFFEE_USER_ACTIVE_STATE_JSON', act);
    }
  } catch (e2) { swallow_('pruneEphemeralProps_active', e2); }

  try {
    var expList = getJsonProp_('COFFEE_EXPIRY_ITEMS_JSON', []);
    if (Array.isArray(expList) && expList.length) {
      var kept = [];
      for (var m = 0; m < expList.length; m++) {
        var it = expList[m];
        if (!it) { prunedExpiry++; continue; }
        var isDisposed = (it.disposed === true || it.status === 'disposed');
        var expAt = Number(it.expiresAtMs || 0);
        var isOldExpired = (expAt > 0 && (now - expAt) > expGraceMs);
        if (isDisposed || isOldExpired) {
          prunedExpiry++;
          continue;
        }
        kept.push(it);
      }
      if (kept.length > 200) {
        prunedExpiry += (kept.length - 200);
        kept = kept.slice(0, 200);
      }
      if (prunedExpiry > 0) setJsonProp_('COFFEE_EXPIRY_ITEMS_JSON', kept);
    }
  } catch (e3) { swallow_('pruneEphemeralProps_expiry', e3); }

  try {
    var ovAll = getDailyOverridesMap_();
    var ovKeys = Object.keys(ovAll);
    var ovCut = now - 3 * 86400000;
    var ovChanged = false;
    for (var okIdx = 0; okIdx < ovKeys.length; okIdx++) {
      var okDt = ovKeys[okIdx];
      var okMs = new Date(okDt + 'T23:59:59Z').getTime();
      if (!isNaN(okMs) && okMs < ovCut) {
        delete ovAll[okDt];
        ovChanged = true;
      }
    }
    if (ovChanged) setJsonProp_('COFFEE_DAILY_OVERRIDES_JSON', ovAll);
  } catch (e4) { swallow_('pruneEphemeralProps_overrides', e4); }

  return { prunedDrafts: prunedDrafts, prunedActive: prunedActive, prunedExpiry: prunedExpiry };
}

function disposeExpiryItem_(ss, b) {
  requireVerifiedStaffSession_(ss, b);
  var list = getJsonProp_('COFFEE_EXPIRY_ITEMS_JSON', []);
  if (!Array.isArray(list)) list = [];
  var id = String((b && b.id) || '');
  for (var i = 0; i < list.length; i++) {
    if (list[i] && String(list[i].id) === id) {
      list[i].disposed = true;
      list[i].disposedAt = Date.now();
      list[i].disposedBy = String((b && (b.userName || b.who)) || 'Бариста');
      list[i].updatedAt = Date.now();
      break;
    }
  }
  setJsonProp_('COFFEE_EXPIRY_ITEMS_JSON', list);
  return { ok: true };
}

function saveShopLocation_(ss, b) {
  var shops = getJsonProp_('COFFEE_SHOPS_JSON', []);
  if (!Array.isArray(shops)) shops = [];
  if (b && b.shop && b.shop.name) {
    var shName = String(b.shop.name).trim();
    var found = false;
    for (var i = 0; i < shops.length; i++) {
      if (shops[i] && String(shops[i].name).toLowerCase() === shName.toLowerCase()) {
        shops[i].plan = Math.max(100, Number(b.shop.plan) || 2500);
        shops[i].initCounter = Math.max(0, Number(b.shop.initCounter) || 0);
        found = true;
        break;
      }
    }
    if (!found) {
      shops.push({
        id: 'shop_' + Date.now().toString(36),
        name: shName,
        plan: Math.max(100, Number(b.shop.plan) || 2500),
        initCounter: Math.max(0, Number(b.shop.initCounter) || 0),
        active: true
      });
    }
    setJsonProp_('COFFEE_SHOPS_JSON', shops);
  }
  if (b && b.location) {
    saveSetting_(ss, { id: 'LOCATION', value: String(b.location).trim() });
  }
  return { ok: true, shops: shops };
}

function setupAutonomousTriggers_(ss) {
  try {
    if (typeof ScriptApp !== 'undefined' && ScriptApp.getProjectTriggers) {
      var triggers = ScriptApp.getProjectTriggers();
      for (var i = 0; i < triggers.length; i++) {
        if (triggers[i].getHandlerFunction() === 'cronCheckDeadlinesAndDigest') {
          ScriptApp.deleteTrigger(triggers[i]);
        }
      }
      ScriptApp.newTrigger('cronCheckDeadlinesAndDigest').timeBased().everyMinutes(5).create();
    }
    PropertiesService.getScriptProperties().setProperty('AUTOPILOT_ENABLED', '1');
    appendAudit_(ss || getTargetSpreadsheet_(), 'Администратор', 'Включён Автопилот триггеров 24/7 (каждые 5 мин)', 'Уведомления сотрудникам об открытии чек-листов + контроль дедлайнов + сводка в Telegram');
    return { ok: true, autopilot: true };
  } catch (e) {
    return { ok: true, autopilot: true, note: String((e && e.message) || e) };
  }
}

function sendDailyDigestNow_(ss, b) {
  ss = ss || getTargetSpreadsheet_();
  var day = (b && b.date) || isoDate_();
  var map = getSettingsMap_(ss);
  var loc = map.LOCATION || 'ILLY';
  var prDig = getDailyPlansAndRosterFromSheet_(ss, map);
  var digWeekday = getWeekdayRuV93_(new Date(day + 'T12:00:00Z'), getAppTimeZone_());
  var dayPlanObj = (prDig && prDig.dailyPlans && prDig.dailyPlans[digWeekday]) || {};
  var plan = Number(dayPlanObj.revenue || map.PLAN || 2200) || 2200;
  var planChecksDay = Number(dayPlanObj.checks || map.PLAN_CHECKS || 75) || 75;
  var minAvgDay = Number(dayPlanObj.avgCheck || map.MIN_AVG_CHECK || 35) || 35;
  var shC = ss.getSheetByName('Касса');
  var cash = 0, card = 0, checks = 0, coffeeQty = 0, unacc = 0, barista = '';
  if (shC) {
    var rows = shC.getDataRange().getValues();
    for (var i = 1; i < rows.length; i++) {
      if (fmtIso_(rows[i][0]) === day) {
        cash += Number(rows[i][1]) || 0;
        card += Number(rows[i][2]) || 0;
        checks += Number(rows[i][3]) || 0;
        barista = String(rows[i][6] || barista);
        coffeeQty += Number(rows[i][10]) || 0;
        unacc += Number(rows[i][13]) || 0;
      }
    }
  }
  var rev = cash + card;
  var pct = plan > 0 ? Math.round((rev / plan) * 100) : 0;
  var chksToday = getChecklistsLogFromSheet_(ss).filter(function(c) { return c.date === day; });
  var lines = [
    '📊 ИТОГОВАЯ СВОДКА ДНЯ (' + day + ' · ' + loc + ')',
    '👤 Смена: ' + (barista || 'Бариста'),
    '💰 Выручка: ' + rev + ' руб. (План: ' + plan + ' руб. · ' + pct + '%)',
    '💵 Нал: ' + cash + ' руб. · Безнал: ' + card + ' руб. · Чеков: ' + checks + ' / план ' + planChecksDay + ' · Ср. чек: ' + (checks > 0 ? Math.round(rev / checks) : 0) + ' ₽ (мин. ' + minAvgDay + ' ₽)'
  ];
  if (coffeeQty) {
    lines.push('☕ Кофе по номенклатуре: ' + coffeeQty + ' шт.' + (unacc > 0 ? (' · ⚠️ Расхождение счётчика: +' + unacc) : ' · ✓ Счётчик сошёлся'));
  }
  lines.push('📋 Сдано чек-листов за день: ' + chksToday.length);
  try {
    var otchDay = computeDisciplineOtch02Server_(ss, { date: day, map: map });
    if (otchDay && otchDay.day) {
      lines.push('🎯 Дисциплина (ОТЧ-02): ' + otchDay.day.disciplinePct + '% (' + otchDay.day.onTimeCount + '/' + otchDay.day.plannedCount + ' вовремя · цель ' + otchDay.day.targetPct + '%)');
      lines.push('✨ Добрые дела: ' + otchDay.dayDeeds.pct + '% (' + otchDay.dayDeeds.done + '/' + otchDay.dayDeeds.planned + (otchDay.dayDeeds.deferred ? (', перенос: ' + otchDay.dayDeeds.deferred) : '') + ')');
    }
  } catch (swDigErr) { swallow_('sendDailyDigestNow_.otch02', swDigErr); }
  var text = lines.join('\n');
  var tgRes = sendTelegramServerAlert_(ss, { type: 'digest', text: text });
  return { ok: true, summary: text, telegram: tgRes };
}

function normBlockKey_(name) {
  return String(name || '').trim().toLowerCase().replace(/[\s\-–—]+/g, ' ');
}

function getStandardFlags002_(map) {
  var m = map || {};
  var target = Number(m.DISCIPLINE_TARGET_PCT);
  if (!isFinite(target) || target < 50 || target > 100) target = 90;
  var grinderMode = String(m.GRINDER_COUNTERS_MODE || 'house_only').trim().toLowerCase();
  if (grinderMode !== 'both') grinderMode = 'house_only';
  var wcMedia = String(m.WC_LINECHECK_MEDIA || 'photo').trim().toLowerCase();
  if (wcMedia !== 'video_3s') wcMedia = 'photo';
  var satRaw = m.GOOD_DEEDS_SATURDAY_ENABLED;
  var satEnabled = true;
  if (satRaw !== undefined && satRaw !== null && satRaw !== '') {
    var sr = String(satRaw).trim().toLowerCase();
    satEnabled = !(sr === 'false' || sr === '0' || sr === 'нет' || sr === 'no');
  }
  return {
    DISCIPLINE_TARGET_PCT: Math.round(target),
    GRINDER_COUNTERS_MODE: grinderMode,
    WC_LINECHECK_MEDIA: wcMedia,
    GOOD_DEEDS_SATURDAY_ENABLED: satEnabled
  };
}

function getEffectiveBlockWindowForDate_(b, weekday) {
  if (!b) return { openTime: '07:00', deadline: '23:59' };
  var openTime = String(b.openTime || '07:00');
  var deadline = String(b.deadline || '23:59');
  if (weekday === 'Вс') {
    var nb = normBlockKey_(b.name);
    if (b.sundayOpenTime) openTime = String(b.sundayOpenTime);
    else if (nb === 'открытие') openTime = '08:00';
    else if (nb === 'лайн чек 1') openTime = '10:00';
    if (b.sundayDeadline) deadline = String(b.sundayDeadline);
    else if (nb === 'открытие') deadline = '09:15';
    else if (nb === 'лайн чек 1') deadline = '11:00';
  }
  return { openTime: openTime, deadline: deadline };
}

function isCashSubmittedToday_(ss, today) {
  var shC = ss.getSheetByName('Касса');
  if (!shC || shC.getLastRow() <= 1) return false;
  var rows = shC.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (fmtIso_(rows[i][0]) === today) return true;
  }
  return false;
}

function logGoodDeedStatus_(ss, b, actorSess) {
  requireVerifiedStaffSession_(ss, b);
  var deedId = String((b && (b.deedId || b.id)) || '').trim();
  if (!deedId) return { ok: false, error: 'VALIDATION_FAILED: Не указан ID доброго дела' };
  var status = String((b && b.status) || 'done').trim().toLowerCase();
  if (status !== 'done' && status !== 'deferred') status = 'done';
  var dt = fmtIso_(b && b.date) || isoDate_();
  var who = String((actorSess && actorSess.staffName) || (b && b.userName) || 'Бариста').trim();
  var hm = Utilities.formatDate(new Date(), getAppTimeZone_(), 'HH:mm');
  var logMap = getJsonProp_('COFFEE_GOOD_DEEDS_LOG_JSON', {}) || {};
  var cutoffMs = Date.now() - 60 * 86400000;
  Object.keys(logMap).forEach(function(k) {
    var ent = logMap[k];
    if (ent && ent.ts && Number(ent.ts) < cutoffMs) delete logMap[k];
  });
  var entry = {
    deedId: deedId,
    date: dt,
    status: status,
    who: who,
    at: hm,
    note: String((b && b.note) || '').slice(0, 300),
    photoUrl: String((b && b.photoUrl) || '').slice(0, 500),
    ts: Date.now()
  };
  logMap[dt + ':' + deedId] = entry;
  setJsonProp_('COFFEE_GOOD_DEEDS_LOG_JSON', logMap);
  bumpDataRev_();
  appendAudit_(ss, who, (status === 'done' ? 'Выполнено доброе дело: ' : 'Перенесено доброе дело: ') + deedId, dt);
  return { ok: true, entry: entry, goodDeedsLog: logMap };
}

function computeDisciplineOtch02Server_(ss, opts) {
  opts = opts || {};
  var map = opts.map || getSettingsMap_(ss);
  var flags = getStandardFlags002_(map);
  var tz = getAppTimeZone_();
  var today = String(opts.date || isoDate_()).slice(0, 10);
  var blocks = getChecklistBlocksFromSheet_(ss, map) || [];
  var chks = getChecklistsLogFromSheet_(ss);
  var shC = ss.getSheetByName('Касса');
  var cashRows = [];
  if (shC && shC.getLastRow() > 1) {
    var cVals = shC.getDataRange().getValues();
    for (var ci = 1; ci < cVals.length; ci++) {
      var cDt = fmtIso_(cVals[ci][0]);
      if (cDt) cashRows.push({ date: cDt, barista: String(cVals[ci][6] || '') });
    }
  }
  var goodDeeds = getGoodDeedsFromSheet_(ss);
  var goodDeedsLog = getJsonProp_('COFFEE_GOOD_DEEDS_LOG_JSON', {}) || {};
  var nowHm = Utilities.formatDate(new Date(), tz, 'HH:mm');

  function calcDay(dtStr) {
    var dObj = new Date(dtStr + 'T12:00:00Z');
    var wd = getWeekdayRuV93_(dObj, tz);
    var planned = [];
    blocks.forEach(function(b) {
      if (!b || b.active === false) return;
      var nb = normBlockKey_(b.name);
      if (nb === 'большая воскресная уборка' || nb === 'карта добрых дел' || nb === 'лайн чек демо') return;
      if (wd === 'Вс' && nb === 'лайн чек 2') return;
      if (!isBlockScheduledForDate_(b, dtStr, wd)) return;
      var win = getEffectiveBlockWindowForDate_(b, wd);
      planned.push({ name: b.name, isCash: !!(b.isCash || nb === 'касса'), openTime: win.openTime, deadline: win.deadline });
    });
    var dayChks = chks.filter(function(c) { return c && String(c.date || '').slice(0, 10) === dtStr; });
    var dayCash = null;
    for (var k = 0; k < cashRows.length; k++) { if (cashRows[k].date === dtStr) { dayCash = cashRows[k]; break; } }
    var onTime = 0, late = 0, missed = 0, pending = 0;
    var items = [];
    var nowMin = hhmmToMinV93_(nowHm);
    planned.forEach(function(blk) {
      var nb = normBlockKey_(blk.name);
      var status = 'missed', who = '', tm = '';
      var deadMin = hhmmToMinV93_(blk.deadline);
      if (blk.isCash) {
        if (dayCash) {
          who = dayCash.barista;
          status = 'on_time';
        } else if (dtStr === today && nowMin >= 0 && nowMin < deadMin) {
          status = 'pending';
        }
      } else {
        var matched = dayChks.filter(function(c) { return normBlockKey_(c.block) === nb; });
        if (matched.length) {
          var best = matched[0];
          for (var mi = 0; mi < matched.length; mi++) {
            if (!matched[mi].isLate) { best = matched[mi]; break; }
          }
          who = String(best.who || '');
          tm = String(best.time || '');
          var isL = !!best.isLate;
          var recDeadMin = best.deadline ? hhmmToMinV93_(best.deadline) : -1;
          var cmpDeadMin = recDeadMin >= 0 ? recDeadMin : deadMin;
          if (!isL && tm && cmpDeadMin >= 0 && hhmmToMinV93_(tm) > cmpDeadMin) isL = true;
          status = isL ? 'late' : 'on_time';
        } else if (dtStr === today && nowMin >= 0 && nowMin < deadMin) {
          status = 'pending';
        }
      }
      if (status === 'on_time') onTime++;
      else if (status === 'late') late++;
      else if (status === 'missed') missed++;
      else pending++;
      items.push({ name: blk.name, deadline: blk.deadline, status: status, who: who, time: tm });
    });
    var pct = planned.length > 0 ? Math.round((onTime / planned.length) * 1000) / 10 : 0;
    return { date: dtStr, weekday: wd, plannedCount: planned.length, onTimeCount: onTime, lateCount: late, missedCount: missed, pendingCount: pending, disciplinePct: pct, targetPct: flags.DISCIPLINE_TARGET_PCT, items: items };
  }

  function calcDeedsDay(dtStr) {
    var wd = getWeekdayRuV93_(new Date(dtStr + 'T12:00:00Z'), tz);
    var sch = goodDeeds.filter(function(gd) {
      if (!gd) return false;
      if (wd === 'Сб' && !flags.GOOD_DEEDS_SATURDAY_ENABLED) return false;
      var fq = String(gd.frequency || '').toLowerCase();
      if (/каждый день|ежеднев/.test(fq)) return true;
      if (fq.indexOf('(') >= 0) return fq.indexOf(wd.toLowerCase()) >= 0;
      return wd !== 'Вс';
    });
    var done = 0, deferred = 0;
    sch.forEach(function(gd) {
      var ent = goodDeedsLog[dtStr + ':' + gd.id];
      if (ent && ent.status === 'done') done++;
      else if (ent && ent.status === 'deferred') deferred++;
    });
    var pct = sch.length > 0 ? Math.round((done / sch.length) * 1000) / 10 : (wd === 'Сб' && !flags.GOOD_DEEDS_SATURDAY_ENABLED ? 100 : 0);
    return { date: dtStr, weekday: wd, planned: sch.length, done: done, deferred: deferred, pct: pct };
  }

  var baseDate = new Date(today + 'T12:00:00Z');
  var weekDates = [];
  for (var wi = 6; wi >= 0; wi--) {
    var dW = new Date(baseDate.getTime() - wi * 86400000);
    weekDates.push(Utilities.formatDate(dW, tz, 'yyyy-MM-dd'));
  }
  var weekDays = weekDates.map(function(d) { return { disc: calcDay(d), deeds: calcDeedsDay(d) }; });
  var wPlanned = 0, wOnTime = 0, wGdPl = 0, wGdDone = 0, wGdDef = 0;
  var wBar = {};
  weekDays.forEach(function(entry) {
    wPlanned += entry.disc.plannedCount;
    wOnTime += entry.disc.onTimeCount;
    wGdPl += entry.deeds.planned;
    wGdDone += entry.deeds.done;
    wGdDef += entry.deeds.deferred;
    entry.disc.items.forEach(function(it) {
      if (!it.who) return;
      if (!wBar[it.who]) wBar[it.who] = { name: it.who, onTime: 0, total: 0, pct: 0 };
      wBar[it.who].total++;
      if (it.status === 'on_time') wBar[it.who].onTime++;
    });
  });
  var wBarList = Object.keys(wBar).map(function(k) { var b = wBar[k]; b.pct = b.total > 0 ? Math.round((b.onTime / b.total) * 1000) / 10 : 0; return b; });

  var ym = today.slice(0, 7);
  var dayNum = parseInt(today.slice(8, 10), 10) || 1;
  var mBar = {};
  var mWeeks = {};
  for (var di = 1; di <= dayNum; di++) {
    var mDt = ym + '-' + (di < 10 ? '0' + di : String(di));
    var mD = calcDay(mDt);
    var wkKey = 'Нед ' + (Math.floor((di - 1) / 7) + 1);
    if (!mWeeks[wkKey]) mWeeks[wkKey] = { label: wkKey, planned: 0, onTime: 0, pct: 0 };
    mWeeks[wkKey].planned += mD.plannedCount;
    mWeeks[wkKey].onTime += mD.onTimeCount;
    mD.items.forEach(function(it) {
      if (!it.who) return;
      if (!mBar[it.who]) mBar[it.who] = { name: it.who, onTime: 0, total: 0, pct: 0 };
      mBar[it.who].total++;
      if (it.status === 'on_time') mBar[it.who].onTime++;
    });
  }
  var mBarList = Object.keys(mBar).map(function(k) { var b = mBar[k]; b.pct = b.total > 0 ? Math.round((b.onTime / b.total) * 1000) / 10 : 0; return b; });
  var mWeekList = Object.keys(mWeeks).map(function(wk) { var w = mWeeks[wk]; w.pct = w.planned > 0 ? Math.round((w.onTime / w.planned) * 1000) / 10 : 0; return w; });

  return {
    day: calcDay(today),
    dayDeeds: calcDeedsDay(today),
    week: {
      avgPct: wPlanned > 0 ? Math.round((wOnTime / wPlanned) * 1000) / 10 : 0,
      deedsPct: wGdPl > 0 ? Math.round((wGdDone / wGdPl) * 1000) / 10 : 0,
      deedsDeferred: wGdDef,
      baristas: wBarList,
      days: weekDays
    },
    month: {
      month: ym,
      baristas: mBarList,
      weeks: mWeekList
    }
  };
}

function buildDisciplineSummaryText_(ss, scope, opts) {
  var o = opts || {};
  var map = getSettingsMap_(ss);
  var loc = map.LOCATION || 'ILLY';
  var res = computeDisciplineOtch02Server_(ss, { date: o.date || isoDate_(), map: map });
  var stIcon = function(st) { return st === 'on_time' ? '✅' : (st === 'late' ? '⚠️' : (st === 'pending' ? '⏳' : '❌')); };
  if (scope === 'week') {
    var wLines = [
      '📅 <b>СВОДКА НЕДЕЛИ · ДИСЦИПЛИНА ОТЧ-02 (' + escapeTgHtml_(loc) + ')</b>',
      '🎯 Средняя дисциплина за 7 дн.: <b>' + res.week.avgPct + '%</b> (цель ' + res.day.targetPct + '%)',
      '✨ Добрые дела: <b>' + res.week.deedsPct + '%</b>' + (res.week.deedsDeferred ? (' (перенесено: ' + res.week.deedsDeferred + ')') : '')
    ];
    if (res.week.baristas.length) {
      wLines.push('\n👤 <b>По бариста:</b>');
      res.week.baristas.forEach(function(b) { wLines.push('• ' + escapeTgHtml_(b.name) + ': <b>' + b.pct + '%</b> (' + b.onTime + '/' + b.total + ')'); });
    }
    return wLines.join('\n');
  }
  if (scope === 'month') {
    var mLines = ['📆 <b>СВОДКА МЕСЯЦА · ДИСЦИПЛИНА ОТЧ-02 (' + escapeTgHtml_(res.month.month) + ' · ' + escapeTgHtml_(loc) + ')</b>'];
    if (res.month.baristas.length) {
      mLines.push('\n👤 <b>Средний % по бариста:</b>');
      res.month.baristas.forEach(function(b) { mLines.push('• ' + escapeTgHtml_(b.name) + ': <b>' + b.pct + '%</b>'); });
    }
    if (res.month.weeks.length) {
      mLines.push('\n📈 <b>Динамика по неделям:</b>');
      res.month.weeks.forEach(function(w) { mLines.push('• ' + escapeTgHtml_(w.label) + ': <b>' + w.pct + '%</b>'); });
    }
    return mLines.join('\n');
  }
  var dLines = [
    '🎯 <b>СВОДКА ДНЯ · ДИСЦИПЛИНА ОТЧ-02 (' + escapeTgHtml_(res.day.date) + ' · ' + escapeTgHtml_(loc) + ')</b>',
    '📊 Итог по сроку: <b>' + res.day.disciplinePct + '%</b> (' + res.day.onTimeCount + '/' + res.day.plannedCount + ' вовремя · цель ' + res.day.targetPct + '%)',
    '✨ Добрые дела: <b>' + res.dayDeeds.pct + '%</b> (' + res.dayDeeds.done + '/' + res.dayDeeds.planned + (res.dayDeeds.deferred ? (', перенос: ' + res.dayDeeds.deferred) : '') + ')',
    ''
  ];
  res.day.items.forEach(function(it) {
    dLines.push(stIcon(it.status) + ' ' + escapeTgHtml_(it.name) + ' (до ' + escapeTgHtml_(it.deadline) + ')' + (it.who ? (' — ' + escapeTgHtml_(it.who)) : ''));
  });
  return dLines.join('\n');
}

function sendDisciplineSummary_(ss, scope, opts) {
  ss = ss || getTargetSpreadsheet_();
  var sc = String(scope || 'day').toLowerCase();
  var txt = buildDisciplineSummaryText_(ss, sc, opts);
  var tgRes = sendTelegramServerAlert_(ss, { type: 'discipline_' + sc, targetPage: 'dashboard.html', skipDedup: true, force: true, text: txt });
  return { ok: true, scope: sc, summary: txt, telegram: tgRes };
}

function getExtForBlock_(extMap, today, blockName) {
  if (!extMap || typeof extMap !== 'object') return null;
  var flatKey = today + ':' + blockName;
  if (extMap[flatKey]) return extMap[flatKey];
  if (extMap[today] && extMap[today][blockName]) return extMap[today][blockName];
  var target = normBlockKey_(blockName);
  var keys = Object.keys(extMap);
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i];
    if (k.indexOf(today + ':') === 0 && normBlockKey_(k.slice(today.length + 1)) === target) {
      return extMap[k];
    }
  }
  return null;
}

function isBlockCompletedToday_(ss, chksToday, today, blockName, requiredAssignee) {
  var target = normBlockKey_(blockName);
  if (!target) return false;
  var reqA = String(requiredAssignee || '').trim();
  if (Array.isArray(chksToday) && chksToday.some(function(c) {
    if (!c || normBlockKey_(c.block) !== target) return false;
    return !reqA || namesMatchStaff_(c.who, reqA);
  })) {
    return true;
  }
  // Резервная проверка по завершённым черновикам (исключает ложную просрочку при задержке чтения листа)
  try {
    var drafts = getJsonProp_('COFFEE_USER_DRAFTS_JSON', {}) || {};
    var dKeys = Object.keys(drafts);
    for (var i = 0; i < dKeys.length; i++) {
      var d = drafts[dKeys[i]];
      if (d && d.completed === true && String(d.date || '').slice(0, 10) === today && normBlockKey_(d.block) === target) {
        if (!reqA || namesMatchStaff_(d.userName, reqA)) return true;
      }
    }
  } catch (swErr) { swallow_('isBlockCompletedToday_', swErr); }
  return false;
}

function getTgNotifPrefs_(map) {
  map = map || {};
  var cool = parseInt(map.TG_NOTIFY_COOLDOWN_MIN, 10);
  if (isNaN(cool) || cool < 0) cool = 30;
  if (cool > 180) cool = 180;
  return {
    preStart: String(map.TG_NOTIFY_PRE_START || 'нет').toLowerCase() === 'да',
    onOpen: String(map.TG_NOTIFY_OPEN || 'да').toLowerCase() !== 'нет',
    preDeadline: String(map.TG_NOTIFY_PRE_DEADLINE || 'да').toLowerCase() !== 'нет',
    overdue: String(map.TG_NOTIFY_OVERDUE || 'да').toLowerCase() !== 'нет',
    quietEnd: String(map.TG_QUIET_END || '06:00').trim() || '06:00',
    quietStart: String(map.TG_QUIET_START || '23:30').trim() || '23:30',
    cooldownMin: cool
  };
}

function getStaffNotifPrefsMap_() {
  var raw = getJsonProp_('COFFEE_STAFF_NOTIF_PREFS_JSON', {}) || {};
  return (raw && typeof raw === 'object') ? raw : {};
}

function getEffectiveStaffNotifPrefs_(globalPrefs, staffName, staffMap) {
  var g = globalPrefs || getTgNotifPrefs_({});
  var key = String(staffName || '').trim().toLowerCase();
  var p = (staffMap && key && staffMap[key]) ? staffMap[key] : null;
  var cool = (p && p.cooldownMin !== undefined && p.cooldownMin !== null) ? parseInt(p.cooldownMin, 10) : g.cooldownMin;
  if (isNaN(cool) || cool < 0) cool = g.cooldownMin;
  if (cool > 180) cool = 180;
  return {
    enabled: p ? (p.enabled !== false) : true,
    preStart: (p && p.preStart !== undefined) ? !!p.preStart : !!g.preStart,
    onOpen: (p && p.onOpen !== undefined) ? !!p.onOpen : !!g.onOpen,
    preDeadline: (p && p.preDeadline !== undefined) ? !!p.preDeadline : !!g.preDeadline,
    overdue: (p && p.overdue !== undefined) ? !!p.overdue : !!g.overdue,
    quietEnd: (p && p.quietEnd) ? String(p.quietEnd).trim() : g.quietEnd,
    quietStart: (p && p.quietStart) ? String(p.quietStart).trim() : g.quietStart,
    cooldownMin: cool,
    customized: !!p
  };
}

function saveStaffNotifPrefs_(ss, body, actorSess) {
  body = body || {};
  var isAdmin = !!(actorSess && actorSess.role === 'admin');
  var targetName = isAdmin
    ? String(body.staffName || body.userName || (actorSess && actorSess.staffName) || '').trim()
    : String((actorSess && actorSess.staffName) || body.staffName || body.userName || '').trim();
  if (!targetName) {
    return { ok: false, error: 'VALIDATION_FAILED: Не указано имя сотрудника для сохранения настроек уведомлений' };
  }
  var key = targetName.toLowerCase();
  var all = getStaffNotifPrefsMap_();
  var cool = parseInt(body.cooldownMin, 10);
  if (isNaN(cool) || cool < 0) cool = 30;
  if (cool > 180) cool = 180;
  var qEnd = String(body.quietEnd || '06:00').trim();
  var qStart = String(body.quietStart || '23:30').trim();
  if (!/^\d{2}:\d{2}$/.test(qEnd)) qEnd = '07:30';
  if (!/^\d{2}:\d{2}$/.test(qStart)) qStart = '23:30';
  var rec = {
    staffName: targetName,
    enabled: body.enabled !== false,
    preStart: !!body.preStart,
    onOpen: body.onOpen !== false,
    preDeadline: body.preDeadline !== false,
    overdue: body.overdue !== false,
    quietEnd: qEnd,
    quietStart: qStart,
    cooldownMin: cool,
    updatedAt: Date.now()
  };
  all[key] = rec;
  setJsonProp_('COFFEE_STAFF_NOTIF_PREFS_JSON', all);
  bumpDataRev_();
  appendAudit_(ss, targetName, 'Обновлены личные настройки уведомлений Telegram', (rec.enabled ? 'ВКЛ' : 'ВЫКЛ') + ' · Тихие часы: ' + qEnd + '–' + qStart + ' · Пауза: ' + cool + ' мин');
  return { ok: true, staffName: targetName, prefs: rec };
}

function isQuietTimeNow_(nowMin, prefs) {
  var qEnd = hhmmToMinV93_(prefs.quietEnd);
  var qStart = hhmmToMinV93_(prefs.quietStart);
  if (qEnd < 0 || qStart < 0 || qEnd === qStart) return false;
  if (qStart > qEnd) {
    return nowMin < qEnd || nowMin >= qStart;
  }
  return nowMin >= qStart && nowMin < qEnd;
}

function cleanupOldNotifProps_(todayIso) {
  try {
    var props = PropertiesService.getScriptProperties();
    var all = props.getProperties() || {};
    var keys = Object.keys(all);
    var d2 = new Date(todayIso + 'T00:00:00Z').getTime();
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      var m = k.match(/^(?:TG_NOTIFIED_BLOCKS_|CRON_OVERDUE_|CRON_DIGEST_|LOW_STOCK_ALERT_)(\d{4}-\d{2}-\d{2})/);
      if (m && m[1] < todayIso) {
        var d1 = new Date(m[1] + 'T00:00:00Z').getTime();
        if (!isNaN(d1) && !isNaN(d2) && (d2 - d1) > 2 * 86400000) {
          props.deleteProperty(k);
        }
      }
    }
    var drafts = getJsonProp_('COFFEE_USER_DRAFTS_JSON', null);
    if (drafts && typeof drafts === 'object') {
      setJsonProp_('COFFEE_USER_DRAFTS_JSON', pruneOldDraftStateMap_(drafts, 3 * 86400000));
    }
  } catch (swErr) { swallow_('cleanupOldNotifProps_', swErr); }
}

function cleanupExpiredDriveMedia_(ss) {
  var removed = 0;
  try {
    if (!ss || typeof DriveApp === 'undefined' || !DriveApp.getFileById) return 0;
    var shM = ss.getSheetByName('Медиафайлы');
    if (!shM || shM.getLastRow() <= 1) return 0;
    var today = isoDate_();
    var rows = shM.getDataRange().getValues();
    var header = rows[0];
    var keep = [header];
    for (var i = 1; i < rows.length; i++) {
      var r = rows[i];
      var fid = String(r[0] || '').trim();
      var exp = fmtIso_(r[5]);
      if (fid && exp && /^\d{4}-\d{2}-\d{2}$/.test(exp) && exp < today) {
        try {
          var f = DriveApp.getFileById(fid);
          if (f && typeof f.setTrashed === 'function') f.setTrashed(true);
          removed++;
        } catch (swErr) { swallow_('cleanupExpiredDriveMedia_', swErr); }
      } else {
        keep.push(r);
      }
    }
    if (removed > 0) {
      shM.clearContents();
      shM.getRange(1, 1, keep.length, header.length).setValues(keep);
    }
  } catch (swErr) { swallow_('cleanupExpiredDriveMedia_', swErr); }
  return removed;
}

function cronCheckDeadlinesAndDigest(opts) {
  opts = opts || {};
  var result = { ok: true, overdueSent: [], windows: null };
  var lock = null;
  var gotLock = false;
  var ss = null;
  var tz = getAppTimeZone_();
  var now = new Date();
  var today = String(opts.overrideDate || Utilities.formatDate(now, tz, 'yyyy-MM-dd'));
  var hm = String(opts.overrideTime || Utilities.formatDate(now, tz, 'HH:mm'));
  var nowMin = hhmmToMinV93_(hm);
  var weekday = String(opts.overrideWeekday || getWeekdayRuV93_(now, tz));
  var queuedAdminAlerts = [];
  var queuedBaristaAlerts = [];
  var shouldSendDigest = false;
  var shouldCleanupMedia = false;

  // 1. Критическая секция: ТОЛЬКО чтение Sheets и обновление маркеров в PropertiesService (без UrlFetchApp/DriveApp внутри lock!)
  try {
    if (!opts.skipLock && typeof LockService !== 'undefined' && LockService.getScriptLock) {
      lock = LockService.getScriptLock();
      gotLock = lock.tryLock(15000);
      if (!gotLock) {
        return { ok: true, skipped: 'lock_busy', overdueSent: [], windows: null };
      }
    }
    ss = opts.ss || getTargetSpreadsheet_();
    try { cleanupSessions_(); } catch (swErr) { swallow_('cronCheckDeadlinesAndDigest', swErr); }
    var props = PropertiesService.getScriptProperties();
    cleanupOldNotifProps_(today);
    var map = getSettingsMap_(ss);
    var loc = map.LOCATION || 'ILLY';
    var chksToday = getChecklistsLogFromSheet_(ss).filter(function(c) { return String(c.date || '').slice(0, 10) === today; });
    var rawBlocks = getChecklistBlocksFromSheet_(ss, map) || [];
    var extMap = {};
    try { extMap = JSON.parse(map.DEADLINE_EXTENSIONS_JSON || '{}') || {}; } catch (swErr) { swallow_('cronCheckDeadlinesAndDigest', swErr); }
    var pr = getDailyPlansAndRosterFromSheet_(ss, map) || { dailyPlans: {}, shiftRoster: {} };
    var resolved = resolveTargetBaristasForDay_(ss, weekday, pr, today);
    var todayOvCron = getDailyOverrideForDate_(today);
    var taskCountsCron = getBlockTaskCountsMap_(ss);
    var hasTaskCountsCron = Object.keys(taskCountsCron).length > 0;

    var nPrefs = getTgNotifPrefs_(map);
    var staffPrefsMap = getStaffNotifPrefsMap_();
    var adminOverdueItems = [];
    var baristaOverdueBuckets = {};

    rawBlocks.forEach(function(b) {
      if (!nPrefs.overdue) return;
      if (!b || b.active === false) return;
      var isCashBlk = !!(b.isCash || normBlockKey_(b.name) === 'касса');
      if (!isBlockScheduledForDate_(b, today, weekday)) return;
      if (!isCashBlk && hasTaskCountsCron && !(taskCountsCron[normBlockKey_(b.name)] > 0)) return;
      var ext = getExtForBlock_(extMap, today, b.name);
      var effWin = getEffectiveBlockWindowForDate_(b, weekday);
      var effDeadline = (ext && ext.until) ? String(ext.until) : effWin.deadline;
      var deadMin = hhmmToMinV93_(effDeadline);
      if (deadMin < 0 || nowMin <= deadMin) return;

      var effAssignee = getEffectiveBlockAssignee_(b, todayOvCron);
      var done = isCashBlk ? isCashSubmittedToday_(ss, today) : isBlockCompletedToday_(ss, chksToday, today, b.name, effAssignee);
      var alertKey = 'CRON_OVERDUE_' + today + '_' + normBlockKey_(b.name);
      var legacyKey = 'CRON_OVERDUE_' + today + '_' + b.name;
      if (!done && (opts.force || (!props.getProperty(alertKey) && !props.getProperty(legacyKey)))) {
        props.setProperty(alertKey, hm);
        var blkOvStaff = effAssignee ? resolveBlockRecipients_(ss, { assignee: effAssignee }, []) : resolveBlockRecipients_(ss, b, resolved.staff);
        var staffLabel = (effAssignee || (blkOvStaff.length ? blkOvStaff.map(function(s) { return s.name; }).join(', ') : 'не назначен'));
        adminOverdueItems.push({ block: b, effDeadline: effDeadline, staffLabel: staffLabel });

        if ((!resolved.dayOff || effAssignee) && blkOvStaff.length) {
          blkOvStaff.forEach(function(emp) {
            var chatId = extractNumericTgId_(emp.tgId);
            if (!chatId) return;
            var empPrefs = getEffectiveStaffNotifPrefs_(nPrefs, emp.name, staffPrefsMap);
            if (!opts.force && (!empPrefs.enabled || !empPrefs.overdue)) return;
            if (!opts.ignoreQuietHours && !opts.force && (isQuietTimeNow_(nowMin, nPrefs) || isQuietTimeNow_(nowMin, empPrefs))) return;
            var bKey = emp.name + '|' + chatId;
            if (!baristaOverdueBuckets[bKey]) {
              baristaOverdueBuckets[bKey] = { emp: emp, chatId: chatId, items: [] };
            }
            baristaOverdueBuckets[bKey].items.push({ block: b, effDeadline: effDeadline });
          });
        }
      }
    });

    if (adminOverdueItems.length > 0) {
      var admText = adminOverdueItems.length === 1
        ? ('⏰ <b>АВТОПИЛОТ ПРОСРОЧКИ (' + escapeTgHtml_(today) + ')</b>\n' +
            '📋 Чек-лист «<b>' + escapeTgHtml_(adminOverdueItems[0].block.name) + '</b>» не сдан к дедлайну <b>' + escapeTgHtml_(adminOverdueItems[0].effDeadline) + '</b> (сейчас ' + escapeTgHtml_(hm) + ')!\n' +
            '👤 Смена: ' + escapeTgHtml_(adminOverdueItems[0].staffLabel) + ' · 📍 ' + escapeTgHtml_(loc))
        : ('⏰ <b>АВТОПИЛОТ ПРОСРОЧКИ (' + escapeTgHtml_(today) + ' · ' + adminOverdueItems.length + ' блока)</b>\n' +
            '📍 ' + escapeTgHtml_(loc) + ' · сейчас ' + escapeTgHtml_(hm) + '\n\n' +
            adminOverdueItems.map(function(it) {
              return '• <b>' + escapeTgHtml_(it.block.name) + '</b> (дедлайн ' + escapeTgHtml_(it.effDeadline) + ' · ' + escapeTgHtml_(it.staffLabel) + ')';
            }).join('\n'));
      queuedAdminAlerts.push({
        items: adminOverdueItems,
        payload: {
          type: 'overdue',
          block: adminOverdueItems[0].block.name,
          targetPage: 'dashboard.html',
          buttonText: '📊 Открыть дашборд',
          skipDedup: true,
          force: true,
          text: admText
        }
      });
    }

    Object.keys(baristaOverdueBuckets).forEach(function(bk) {
      var grp = baristaOverdueBuckets[bk];
      var emp = grp.emp;
      var items = grp.items;
      if (!items.length) return;
      var bText = items.length === 1
        ? ('🚨 <b>Просрочен чек-лист: «' + escapeTgHtml_(items[0].block.name) + '»</b>\n' +
            '👋 ' + escapeTgHtml_(emp.name) + ', дедлайн был в <b>' + escapeTgHtml_(items[0].effDeadline) + '</b> (сейчас ' + escapeTgHtml_(hm) + ').\n' +
            '📍 ' + escapeTgHtml_(loc) + ' — пожалуйста, завершите чек-лист или свяжитесь с владельцем.')
        : ('🚨 <b>Просрочены чек-листы (' + items.length + ')</b>\n' +
            '👋 ' + escapeTgHtml_(emp.name) + ' · 📍 ' + escapeTgHtml_(loc) + ' (сейчас ' + escapeTgHtml_(hm) + ')\n\n' +
            items.map(function(it) {
              return '• <b>' + escapeTgHtml_(it.block.name) + '</b> (дедлайн был в ' + escapeTgHtml_(it.effDeadline) + ')';
            }).join('\n') + '\n\nПожалуйста, завершите чек-листы или свяжитесь с владельцем.');
      queuedBaristaAlerts.push({
        emp: emp,
        chatId: grp.chatId,
        items: items,
        payload: {
          chatIds: [grp.chatId],
          type: 'overdue_barista',
          block: items[0].block.name,
          buttonText: items.length === 1 ? ('⚡️ Срочно пройти «' + items[0].block.name + '»') : '⚡️ Открыть чек-листы',
          buttonType: 'web_app',
          skipDedup: true,
          force: true,
          text: bText
        }
      });
    });

    if (hm >= '22:45' && hm <= '23:45') {
      var digKey = 'CRON_DIGEST_' + today;
      if (opts.force || !props.getProperty(digKey)) {
        props.setProperty(digKey, '1');
        shouldSendDigest = true;
      }
    }
    var mediaCleanKey = 'CRON_MEDIA_CLEAN_' + today;
    if (!props.getProperty(mediaCleanKey)) {
      props.setProperty(mediaCleanKey, '1');
      shouldCleanupMedia = true;
    }
  } catch (e) {
    result.ok = false;
    result.error = String((e && e.message) || e);
  } finally {
    if (gotLock && lock) {
      try { lock.releaseLock(); } catch (swErr) { swallow_('cronCheckDeadlinesAndDigest', swErr); }
      gotLock = false;
    }
  }

  // 2. Внешние HTTP/Drive вызовы выполняются ПОСЛЕ освобождения ScriptLock
  try {
    if (ss) {
      try { result.windows = checkAndNotifyChecklistWindows_(ss, opts); } catch (swErr) { swallow_('cronCheckDeadlinesAndDigest.win', swErr); }
      queuedAdminAlerts.forEach(function(qa) {
        var adminRes = sendTelegramServerAlert_(ss, qa.payload);
        var admOk = !!(adminRes && adminRes.ok);
        qa.items.forEach(function(it) {
          result.overdueSent.push({ block: it.block.name, recipient: 'admin', grouped: qa.items.length > 1, ok: admOk });
        });
      });
      queuedBaristaAlerts.forEach(function(qb) {
        var empRes = sendTelegramServerAlert_(ss, qb.payload);
        var empOk = !!(empRes && empRes.ok);
        qb.items.forEach(function(it) {
          result.overdueSent.push({ block: it.block.name, recipient: qb.emp.name, chatId: qb.chatId, grouped: qb.items.length > 1, ok: empOk });
        });
      });
      if (shouldSendDigest) {
        sendDailyDigestNow_(ss, { date: today });
      }
      if (weekday === 'Вс' && hm >= '23:15' && hm <= '23:59') {
        var wkDigKey = 'CRON_WEEK_DISCIPLINE_DIGEST_' + today;
        if (!props.getProperty(wkDigKey)) {
          props.setProperty(wkDigKey, '1');
          sendDisciplineSummary_(ss, 'week', { date: today });
        }
      }
      if (today.slice(8, 10) === '01' && hm >= '09:00' && hm <= '12:00') {
        var prevMDate = new Date(new Date(today + 'T12:00:00Z').getTime() - 2 * 86400000);
        var prevMDay = Utilities.formatDate(prevMDate, tz, 'yyyy-MM-dd');
        var mDigKey = 'CRON_MONTH_DISCIPLINE_DIGEST_' + prevMDay.slice(0, 7);
        if (!props.getProperty(mDigKey)) {
          props.setProperty(mDigKey, '1');
          sendDisciplineSummary_(ss, 'month', { date: prevMDay });
        }
      }
      if (shouldCleanupMedia) {
        cleanupExpiredDriveMedia_(ss);
      }
    }
  } catch (e2) {
    swallow_('cronCheckDeadlinesAndDigest.afterLock', e2);
  }
  return result;
}

// === V80 SERVER HANDLERS: Интерактивные кнопки уведомлений Telegram, Возврат задач, Исправления с историей и Передача смены ===
function buildTelegramInteractiveButtonsV80_(entityId, webappUrl) {
  var safeUrl = webappUrl || getConfiguredWebappUrl_(null);
  return {
    inline_keyboard: [
      [
        { text: '✅ Принять в работу', callback_data: 'notif:accept:' + entityId },
        { text: '👤 Назначить ответственного', callback_data: 'notif:assign:' + entityId }
      ],
      [
        { text: '💬 Уточнить', callback_data: 'notif:clarify:' + entityId },
        { text: '📞 Позвонить сотруднику', callback_data: 'notif:call:' + entityId }
      ],
      [
        { text: '📂 Открыть карточку', url: safeUrl },
        { text: '🔒 Закрыть', callback_data: 'notif:close:' + entityId }
      ]
    ]
  };
}

// === V82 SECURITY & AUDIT FIXES (Document 1: P0 Telegram HMAC Auth, P0 Factory PIN Lock, P1 Private Drive Photos, P1 Verified Telegram Delivery) ===
var COFFEE_SERVER_VERSION_V82 = SERVER_VERSION;

function isPublicPhotoLinksAllowed_(props) {
  var p = props || PropertiesService.getScriptProperties();
  if (!p) return false;
  return p.getProperty('ALLOW_PUBLIC_LINK_DRIVE_PHOTOS') === '1' || p.getProperty('ALLOW_PUBLIC_PHOTO_LINKS') === '1';
}
function applySecureDriveFileSharingV82_(file) {
  if (!file) return 'PRIVATE';
  try {
    var props = PropertiesService.getScriptProperties();
    // P1-9: По умолчанию фото и видео на Google Drive приватны (PRIVATE).
    // Публичный доступ по ссылке включается только явным флагом ALLOW_PUBLIC_LINK_DRIVE_PHOTOS=1.
    var allowPublic = isPublicPhotoLinksAllowed_(props);
    if (allowPublic && typeof DriveApp !== 'undefined' && DriveApp.Access && DriveApp.Permission) {
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      return 'ANYONE_WITH_LINK';
    }
    if (typeof DriveApp !== 'undefined' && DriveApp.Access && DriveApp.Permission) {
      file.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
    }
  } catch (swErr) { swallow_('applySecureDriveFileSharingV82_', swErr); }
  return 'PRIVATE';
}

function grantPhotoFolderReaderAccess_(ss, opts) {
  opts = opts || {};
  var updated = 0;
  var remaining = 0;
  var BATCH_LIMIT = Math.max(10, Math.min(100, Number(opts.limit) || 100));
  var foldersCount = 0;
  try {
    // v100.0.0: выполняется БЕЗ ScriptLock и обрабатывает батчами до 100 файлов; сохраняем оба ключа для совместимости
    var props = PropertiesService.getScriptProperties();
    if (props && !opts.preserveDefaultPrivacy) {
      try {
        props.setProperty('ALLOW_PUBLIC_LINK_DRIVE_PHOTOS', '1');
        props.setProperty('ALLOW_PUBLIC_PHOTO_LINKS', '1');
      } catch (swErr) { swallow_('grantPhotoFolderReaderAccess_', swErr); }
    }
    if (typeof DriveApp === 'undefined' || (!DriveApp.getFoldersByName && !DriveApp.getFolderById)) {
      return { ok: true, updated: 0, remaining: 0, allowPublicLinks: true, note: 'Режим доступа читателя включён (DriveApp недоступен в тестовой среде)' };
    }
    var seenIds = {};
    var seenFileIds = {};
    var seenRefs = [];
    var queue = [];
    function enqueueFolder(fl) {
      if (!fl) return;
      if (seenRefs.indexOf(fl) >= 0) return;
      var fid = '';
      try { fid = typeof fl.getId === 'function' ? String(fl.getId() || '') : ''; } catch (swErr) { swallow_('enqueueFolder', swErr); }
      if (fid && seenIds[fid]) return;
      if (fid) seenIds[fid] = true;
      seenRefs.push(fl);
      queue.push(fl);
    }
    try {
      var savedId = props && props.getProperty('DRIVE_MEDIA_FOLDER_ID');
      if (savedId && typeof DriveApp.getFolderById === 'function') {
        try { enqueueFolder(DriveApp.getFolderById(savedId)); } catch (swErr) { swallow_('enqueueFolder', swErr); }
      }
    } catch (swErr) { swallow_('enqueueFolder', swErr); }
    if (typeof DriveApp.getFoldersByName === 'function') {
      try {
        var it1 = DriveApp.getFoldersByName('Coffee_ERP_Photos');
        while (it1 && it1.hasNext()) enqueueFolder(it1.next());
      } catch (swErr) { swallow_('enqueueFolder', swErr); }
      if (!queue.length) {
        try {
          var it2 = DriveApp.getFoldersByName('Кофейня — Медиаархив Смен');
          while (it2 && it2.hasNext()) enqueueFolder(it2.next());
        } catch (swErr) { swallow_('enqueueFolder', swErr); }
      }
    }
    while (queue.length && updated < BATCH_LIMIT) {
      var cur = queue.shift();
      foldersCount++;
      try { cur.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (swErr) { swallow_('enqueueFolder', swErr); }
      try {
        var files = cur.getFiles();
        while (files && files.hasNext()) {
          var f = files.next();
          if (updated >= BATCH_LIMIT) { remaining++; continue; }
          var fileId = '';
          try { fileId = typeof f.getId === 'function' ? String(f.getId() || '') : ''; } catch (swErr) { swallow_('enqueueFolder', swErr); }
          if (fileId) seenFileIds[fileId] = true;
          try { f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); updated++; } catch (swErr) { swallow_('enqueueFolder', swErr); }
        }
      } catch (swErr) { swallow_('enqueueFolder', swErr); }
      try {
        if (typeof cur.getFolders === 'function') {
          var subs = cur.getFolders();
          while (subs && subs.hasNext() && queue.length < 60) enqueueFolder(subs.next());
        }
      } catch (swErr) { swallow_('enqueueFolder', swErr); }
    }
    if (typeof DriveApp.getFileById === 'function' && ss) {
      var extraIds = [];
      try {
        var shM = ss.getSheetByName('Медиафайлы');
        if (shM && shM.getLastRow() > 1) {
          var mRows = shM.getDataRange().getValues();
          for (var mi = Math.max(1, mRows.length - 300); mi < mRows.length; mi++) {
            var mid = String(mRows[mi][0] || '').trim();
            if (mid && !seenFileIds[mid]) { seenFileIds[mid] = true; extraIds.push(mid); }
          }
        }
      } catch (swErr) { swallow_('enqueueFolder', swErr); }
      try {
        var shC = ss.getSheetByName('Чек-листы');
        if (shC && shC.getLastRow() > 1) {
          var cRows = shC.getDataRange().getValues();
          for (var ci = Math.max(1, cRows.length - 120); ci < cRows.length; ci++) {
            var rawPh = String(cRows[ci][5] || '');
            var matches = rawPh.match(/(?:\/d\/|[?&]id=)([a-zA-Z0-9_-]{18,})/g) || [];
            for (var k = 0; k < matches.length; k++) {
              var idClean = matches[k].replace(/^.*(?:\/d\/|[?&]id=)/, '');
              if (idClean && !seenFileIds[idClean]) { seenFileIds[idClean] = true; extraIds.push(idClean); }
            }
          }
        }
      } catch (swErr) { swallow_('enqueueFolder', swErr); }
      for (var ei = 0; ei < extraIds.length; ei++) {
        if (updated >= BATCH_LIMIT) { remaining++; continue; }
        try {
          var ef = DriveApp.getFileById(extraIds[ei]);
          if (ef) { ef.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); updated++; }
        } catch (swErr) { swallow_('enqueueFolder', swErr); }
      }
    }
    try { appendAudit_(ss || getTargetSpreadsheet_(), 'Администратор', 'Открыт доступ читателя к папке фото и новым загрузкам', 'Папок: ' + foldersCount + ', файлов: ' + updated); } catch (swErr) { swallow_('enqueueFolder', swErr); }
    return { ok: true, updated: updated, processed: updated, remaining: remaining, folders: foldersCount, allowPublicLinks: true };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
}

var TG_LOGIN_MAX_AGE_SEC = 86400;
function verifyTelegramInitDataHmac_(initDataRaw, checkReplayOpt, maxAgeSecOpt) {
  if (!initDataRaw || typeof initDataRaw !== 'string') {
    return { ok: false, reason: 'EMPTY_INIT_DATA' };
  }
  var hashMatch = initDataRaw.match(/(?:^|&)hash=([0-9a-fA-F]+)/);
  if (!hashMatch) {
    return { ok: false, reason: 'MISSING_HMAC_HASH' };
  }
  var receivedHash = String(hashMatch[1]).toLowerCase();

  // Проверка срока действия auth_date (по умолчанию до 24 часов / полной смены)
  var authDateMatch = initDataRaw.match(/(?:^|&)auth_date=(\d+)/);
  if (!authDateMatch) {
    return { ok: false, reason: 'MISSING_AUTH_DATE' };
  }
  var authDateSec = Number(authDateMatch[1]);
  var nowSec = Math.floor(Date.now() / 1000);
  var maxAgeSec = (typeof maxAgeSecOpt === 'number' && maxAgeSecOpt > 0) ? maxAgeSecOpt : TG_LOGIN_MAX_AGE_SEC;
  if (!isFinite(authDateSec) || authDateSec <= 0 || (nowSec - authDateSec) > maxAgeSec || authDateSec > (nowSec + 300)) {
    return { ok: false, reason: 'EXPIRED_INIT_DATA' };
  }

  // Защита от повторного использования (replay) одного и того же пакета initData при привязке
  if (checkReplayOpt) {
    try {
      var cache = CacheService.getScriptCache();
      var replayKey = 'tg_replay_' + receivedHash.slice(0, 40);
      if (cache && cache.get(replayKey)) {
        return { ok: false, reason: 'REPLAYED_INIT_DATA' };
      }
    } catch (_) { /* cache is best-effort */ }
  }

  // Секретный токен берётся ИСКЛЮЧИТЕЛЬНО из ScriptProperties / таблицы настроек (без неиспользуемых функций)
  var props = (typeof PropertiesService !== 'undefined') ? PropertiesService.getScriptProperties() : null;
  var botToken = props ? (props.getProperty('TG_BOT_TOKEN_SECRET') || props.getProperty('TELEGRAM_BOT_TOKEN') || '') : '';
  if (!botToken) {
    try {
      var ssMig = getTargetSpreadsheet_();
      var sMapMig = ssMig ? getSettingsMap_(ssMig) : null;
      if (sMapMig && sMapMig.TG_TOKEN && sMapMig.TG_TOKEN.indexOf('••') === -1 && sMapMig.TG_TOKEN.indexOf(':') > 0) {
        botToken = String(sMapMig.TG_TOKEN).trim();
        if (props && botToken) props.setProperty('TG_BOT_TOKEN_SECRET', botToken);
      }
    } catch (swErr) { swallow_('verifyTelegramInitDataHmac_.migrate', swErr); }
  }
  if (!botToken) {
    return { ok: false, reason: 'BOT_TOKEN_NOT_CONFIGURED' };
  }

  try {
    var decodedEntries = [];
    initDataRaw.split('&').forEach(function(kv) {
      if (!kv) return;
      var eq = kv.indexOf('=');
      var rawK = eq < 0 ? kv : kv.slice(0, eq);
      var rawV = eq < 0 ? '' : kv.slice(eq + 1);
      var dk = rawK;
      var dv = rawV;
      try { dk = decodeURIComponent(rawK.replace(/\+/g, ' ')); } catch (swErr) { swallow_('verifyTelegramInitDataHmac_.dk', swErr); }
      try { dv = decodeURIComponent(rawV.replace(/\+/g, ' ')); } catch (swErr) { swallow_('verifyTelegramInitDataHmac_.dv', swErr); }
      if (dk === 'hash') return;
      decodedEntries.push({ k: dk, v: dv });
    });
    decodedEntries.sort(function(a, b) { return a.k < b.k ? -1 : (a.k > b.k ? 1 : 0); });
    var dataCheckString = decodedEntries.map(function(e) { return e.k + '=' + e.v; }).join('\n');

    var computedHex = '';
    if (typeof Utilities !== 'undefined' && Utilities.computeHmacSha256Signature) {
      var toUtf8Bytes = function(strVal) {
        var s = String(strVal || '');
        if (Utilities.newBlob) {
          try {
            var b = Utilities.newBlob(s, 'text/plain;charset=utf-8');
            if (b && typeof b.getBytes === 'function') return b.getBytes();
          } catch (_) {
            try {
              var b2 = Utilities.newBlob(s);
              if (b2 && typeof b2.getBytes === 'function') return b2.getBytes();
            } catch (swErr) { swallow_('verifyTelegramInitDataHmac_.blob', swErr); }
          }
        }
        return s;
      };
      var secretKey = Utilities.computeHmacSha256Signature(toUtf8Bytes(botToken), toUtf8Bytes('WebAppData'));
      var sigBytes = Utilities.computeHmacSha256Signature(toUtf8Bytes(dataCheckString), secretKey);
      computedHex = sigBytes.map(function(b) { return ('0' + (b & 0xFF).toString(16)).slice(-2); }).join('');
    }
    if (!computedHex || !timingSafeEqualStr_(computedHex.toLowerCase(), receivedHash)) {
      return { ok: false, reason: 'INVALID_TELEGRAM_HMAC_SIGNATURE' };
    }

    if (checkReplayOpt) {
      try {
        var cache2 = CacheService.getScriptCache();
        if (cache2) cache2.put('tg_replay_' + receivedHash.slice(0, 40), '1', 21600);
      } catch (_) { /* cache is best-effort */ }
    }

    var tgUserId = '';
    var tgUsername = '';
    var userEntry = decodedEntries.filter(function(e) { return e.k === 'user'; })[0];
    if (userEntry && userEntry.v) {
      try {
        var userJson = JSON.parse(userEntry.v);
        if (userJson && userJson.id != null) tgUserId = String(userJson.id);
        if (userJson && userJson.username) tgUsername = String(userJson.username).replace(/^@+/, '').trim().toLowerCase();
      } catch (swErr) { swallow_('verifyTelegramInitDataHmac_', swErr); }
    }
    return { ok: true, verified: true, tgUserId: tgUserId, tgUsername: tgUsername, authDate: authDateSec };
  } catch (e) {
    return { ok: false, reason: 'HMAC_VERIFY_ERROR' };
  }
}

function verifySafeTelegramBindingV83_(ss, payload) {
  payload = payload || {};
  // Пункт 2.2: Полный запрет передачи секретного botToken через клиентский payload
  if (payload.botToken != null || payload.TG_BOT_TOKEN_SECRET != null || payload.TELEGRAM_BOT_TOKEN != null) {
    return { ok: false, error: 'SECURITY_VIOLATION: Передача секретного botToken от клиента запрещена' };
  }

  var targetStaff = String(payload.staffName || payload.name || '').trim();
  var targetTgId = String(payload.tgId || '').trim();
  if (!targetStaff || !targetTgId) {
    return { ok: false, error: 'VALIDATION_FAILED: Не указан tgId или staffName' };
  }

  // Требуется подтверждённая 24ч-сессия этого сотрудника или администратора (Properties + Cache + Epoch)
  var sess = null;
  try {
    var tok = String(payload.sessionToken || '').trim();
    if (tok && tok.indexOf('st_') === 0) {
      sess = getServerSession_(tok);
    }
    if (!sess && (payload.staffPinHash || payload.pinHash || payload.pin)) {
      var verifyBody = {
        userName: payload.userName || targetStaff,
        staffPinHash: payload.staffPinHash,
        pinHash: payload.pinHash,
        pin: payload.pin
      };
      sess = resolveVerifiedStaffSession_(ss, verifyBody);
    }
  } catch (e) {
    return { ok: false, error: String(e && e.message || e) };
  }

  if (!sess) {
    return { ok: false, error: 'STAFF_AUTH_REQUIRED: Для привязки Telegram требуется активная сессия сотрудника или администратора' };
  }

  if (sess.role !== 'admin' && String(sess.staffName || '').trim().toLowerCase() !== targetStaff.toLowerCase()) {
    return { ok: false, error: 'FORBIDDEN_STAFF_MISMATCH: Нельзя привязать Telegram ID к чужому профилю сотрудника' };
  }

  // Если передан tgInitData или на сервере настроен токен бота (и вызов не от администратора), проверяем подлинность и свежесть initData
  var props = (typeof PropertiesService !== 'undefined') ? PropertiesService.getScriptProperties() : null;
  var serverHasBotToken = Boolean(props && (props.getProperty('TG_BOT_TOKEN_SECRET') || props.getProperty('TELEGRAM_BOT_TOKEN')));

  if (payload.tgInitData || (serverHasBotToken && sess.role !== 'admin')) {
    var hmacRes = verifyTelegramInitDataHmac_(payload.tgInitData || '', true);
    if (!hmacRes.ok) {
      return { ok: false, error: 'TELEGRAM_HMAC_INVALID: ' + (hmacRes.reason || 'Подпись Telegram initData не прошла проверку') };
    }
    if (hmacRes.tgUserId && hmacRes.tgUserId !== targetTgId) {
      return { ok: false, error: 'TELEGRAM_ID_MISMATCH: tgId в запросе не совпадает с подписанным пользователем Telegram initData' };
    }
  }

  return { ok: true, verifiedBy: sess.role === 'admin' ? 'admin_session' : 'staff_session_and_hmac' };
}


function sendTelegramVerifiedV82_(chatId, text, opts) {
  opts = opts || {};
  // Токен берётся ТОЛЬКО из ScriptProperties
  var props = (typeof PropertiesService !== 'undefined') ? PropertiesService.getScriptProperties() : null;
  var token = props ? (props.getProperty('TG_BOT_TOKEN_SECRET') || props.getProperty('TELEGRAM_BOT_TOKEN') || '') : '';
  if (!token || !chatId) {
    return { ok: false, error: 'MISSING_TELEGRAM_CREDENTIALS' };
  }
  var method = opts.photoUrl ? 'sendPhoto' : (opts.videoUrl ? 'sendVideo' : 'sendMessage');
  var apiPayload = { chat_id: String(chatId) };
  if (method === 'sendPhoto') {
    apiPayload.photo = opts.photoUrl;
    apiPayload.caption = String(text || '');
  } else if (method === 'sendVideo') {
    apiPayload.video = opts.videoUrl;
    apiPayload.caption = String(text || '');
  } else {
    apiPayload.text = String(text || '');
    apiPayload.parse_mode = 'HTML';
  }
  if (opts.reply_markup) {
    apiPayload.reply_markup = opts.reply_markup;
  } else if (opts.entityId && typeof buildTelegramInteractiveButtonsV80_ === 'function') {
    apiPayload.reply_markup = buildTelegramInteractiveButtonsV80_(opts.entityId, opts.webappUrl);
  }
  try {
    if (typeof UrlFetchApp !== 'undefined' && UrlFetchApp.fetch) {
      var resp = UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/' + method, {
        method: 'post',
        contentType: 'application/json',
        payload: JSON.stringify(apiPayload),
        muteHttpExceptions: true
      });
      var code = resp && typeof resp.getResponseCode === 'function' ? resp.getResponseCode() : 200;
      var rawText = resp && typeof resp.getContentText === 'function' ? resp.getContentText() : '{"ok":true}';
      var body = {};
      try { body = JSON.parse(rawText || '{"ok":true}'); } catch (_) { body = { ok: code === 200 }; }
      if (code === 200 && body && body.ok !== false) {
        return { ok: true, method: method, messageId: body.result && body.result.message_id };
      }
      return { ok: false, statusCode: code, description: (body && body.description) || 'TELEGRAM_API_ERROR' };
    }
  } catch (err) {
    return { ok: false, error: String(err) };
  }
  return { ok: false, error: 'URLFETCH_UNAVAILABLE' };
}



/* =========================================================================
   COFFEE ILLY v4.1 — ПЕРЕДАЧА СМЕНЫ, СПИСАНИЯ И APPEND-ONLY КОРРЕКТИРОВКИ
   ========================================================================= */
var INCIDENT_STATUSES_V41_ = {
  'Новое': true,
  'Принято в работу': true,
  'Ожидает решения': true,
  'Решено': true,
  'Закрыто': true,
  'Новая': true,
  'В работе': true,
  'Решена': true
};

function handoverShift_(ss, body, sess) {
  var fromStaff = String((sess && sess.staffName) || '').trim();
  var toStaff = String((body && body.toStaff) || '').trim();
  if (!fromStaff) throw new Error('STAFF_AUTH_REQUIRED: Не определён передающий сотрудник');
  if (!toStaff) throw new Error('VALIDATION_FAILED: Не указан принимающий сотрудник');
  if (toStaff === fromStaff) throw new Error('VALIDATION_FAILED: Нельзя передать смену самому себе');
  var sh = ss.getSheetByName('ПередачаСмен');
  if (!sh) {
    sh = ss.insertSheet('ПередачаСмен');
    sh.appendRow(safeRow_(['HandoverID', 'Timestamp', 'BusinessDate', 'FromStaff', 'ToStaff', 'EquipmentState', 'OpenTasksJSON', 'CashStateJSON', 'Notes', 'ConfirmedByBoth']));
  }
  var hid = newId_('HND');
  var ts = new Date().toISOString();
  var bDate = String((body && body.businessDate) || isoDate_()).trim();
  var equip = String((body && body.equipmentState) || 'Исправно').slice(0, 500);
  var openTasks = JSON.stringify(Array.isArray(body && body.openTasks) ? body.openTasks : []);
  var cashState = JSON.stringify((body && body.cashState && typeof body.cashState === 'object') ? body.cashState : {});
  var notes = String((body && body.notes) || '').slice(0, 1000);
  var confirmed = !!(body && body.confirmedByReceiver);
  sh.appendRow(safeRow_([hid, ts, bDate, fromStaff, toStaff, equip, openTasks, cashState, notes, confirmed ? 'да' : 'ожидает']));
  appendAudit_(ss, fromStaff, 'Передача смены', 'ID: ' + hid + ' -> ' + toStaff);
  return { ok: true, handoverId: hid, timestamp: ts, fromStaff: fromStaff, toStaff: toStaff, immutable: true };
}


function submitAdjustment_(ss, body, sess) {
  var actor = String((sess && sess.staffName) || 'Администратор').trim();
  var entityType = String((body && body.entityType) || '').trim();
  var targetId = String((body && body.targetId) || '').trim();
  var reason = String((body && body.reason) || '').trim();
  if (!entityType || !targetId || !reason) {
    throw new Error('VALIDATION_FAILED: Для корректировки обязательны entityType, targetId и reason');
  }
  var sh = ss.getSheetByName('Корректировки');
  if (!sh) {
    sh = ss.insertSheet('Корректировки');
    sh.appendRow(safeRow_(['AdjustmentID', 'Timestamp', 'EntityType', 'TargetID', 'Actor', 'Reason', 'BeforeSummary', 'AfterSummary']));
  }
  var aid = newId_('ADJ');
  var ts = new Date().toISOString();
  sh.appendRow(safeRow_([
    aid, ts, entityType, targetId, actor, reason.slice(0, 500),
    JSON.stringify((body && body.beforeSummary) || {}),
    JSON.stringify((body && body.afterSummary) || {})
  ]));
  appendAudit_(ss, actor, 'Корректировка подтверждённой записи', entityType + ':' + targetId + ' — ' + reason);
  return { ok: true, adjustmentId: aid, appendOnly: true };
}


/* =========================================================================
   COFFEE ILLY v93.0 — АВТО-ОТМЕТКА «НА РАБОТЕ» + TELEGRAM-УВЕДОМЛЕНИЯ ЧЕК-ЛИСТОВ
   ========================================================================= */

function getStaffPresenceToday_(ss) {
  var today = isoDate_();
  var raw = getJsonProp_('COFFEE_STAFF_PRESENCE_JSON', {});
  var out = {};
  Object.keys(raw || {}).forEach(function(nm) {
    var rec = raw[nm];
    if (rec && String(rec.date || '') === today) {
      out[nm] = rec;
    }
  });
  return out;
}

function markStaffOnShift_(ss, staffName, tgId, source) {
  var nm = String(staffName || '').trim();
  if (!nm) return { ok: false, error: 'EMPTY_STAFF_NAME' };
  var tz = getAppTimeZone_();
  var now = new Date();
  var today = Utilities.formatDate(now, tz, 'yyyy-MM-dd');
  var hm = Utilities.formatDate(now, tz, 'HH:mm');
  var map = getJsonProp_('COFFEE_STAFF_PRESENCE_JSON', {});
  var prev = map[nm];
  var isFirstToday = !(prev && prev.date === today && prev.status === 'on_shift');
  var checkedInAt = (prev && prev.date === today && prev.checkedInAt) ? prev.checkedInAt : hm;
  map[nm] = {
    staffName: nm,
    date: today,
    status: 'on_shift',
    checkedInAt: checkedInAt,
    lastSeen: now.toISOString(),
    tgId: String(tgId || (prev && prev.tgId) || ''),
    source: String(source || 'Терминал')
  };
  setJsonProp_('COFFEE_STAFF_PRESENCE_JSON', map);
  if (isFirstToday && ss) {
    try {
      var shP = ss.getSheetByName('Посещаемость');
      if (!shP) {
        shP = ss.insertSheet('Посещаемость');
        shP.appendRow(safeRow_(['Дата', 'Время входа', 'Сотрудник', 'Статус', 'Telegram ID', 'Источник']));
      }
      shP.appendRow(safeRow_([today, checkedInAt, nm, 'На работе', map[nm].tgId, map[nm].source]));
    } catch (swErr) { swallow_('markStaffOnShift_', swErr); }
    try { appendAudit_(ss, nm, 'Отмечен на работе (смена открыта)', 'Время: ' + checkedInAt + ' · ' + map[nm].source); } catch (swErr) { swallow_('markStaffOnShift_', swErr); }
  }
  bumpDataRev_();
  return { ok: true, staffName: nm, status: 'on_shift', checkedInAt: checkedInAt, date: today, presence: map[nm] };
}

function markStaffOffShift_(ss, staffName) {
  var nm = String(staffName || '').trim();
  if (!nm) return { ok: false };
  var tz = getAppTimeZone_();
  var now = new Date();
  var today = Utilities.formatDate(now, tz, 'yyyy-MM-dd');
  var hm = Utilities.formatDate(now, tz, 'HH:mm');
  var map = getJsonProp_('COFFEE_STAFF_PRESENCE_JSON', {});
  if (map[nm] && map[nm].date === today) {
    map[nm].status = 'off_shift';
    map[nm].checkedOutAt = hm;
    map[nm].lastSeen = now.toISOString();
    setJsonProp_('COFFEE_STAFF_PRESENCE_JSON', map);
    try { appendAudit_(ss, nm, 'Выход со смены', 'Время: ' + hm); } catch (swErr) { swallow_('markStaffOffShift_', swErr); }
    bumpDataRev_();
  }
  return { ok: true, staffName: nm, status: 'off_shift', checkedOutAt: hm };
}

function saveTelegramSettingsV93_(ss, body) {
  var props = PropertiesService.getScriptProperties();
  var tok = String(body.tgToken || '').trim();
  var chat = String(body.tgChat || '').trim();
  var webapp = String(body.webappUrl || '').trim();
  if (tok && tok.indexOf('••') === -1) {
    props.setProperty('TG_BOT_TOKEN_SECRET', tok);
    saveSetting_(ss, { id: 'TG_TOKEN', value: '•••••••• (хранится на сервере)' });
  }
  if (chat) {
    props.setProperty('TG_CHAT_ID_SECRET', chat);
    saveSetting_(ss, { id: 'TG_CHAT', value: chat });
  }
  if (webapp) {
    saveSetting_(ss, { id: 'WEBAPP_URL', value: webapp });
  }
  bumpDataRev_();
  appendAudit_(ss, 'Администратор', 'Обновлены настройки Telegram-бота', 'Chat: ' + (chat || 'без изм.') + (webapp ? (' · URL: ' + webapp) : ''));
    if (body && body.tgNotifyPreStart !== undefined) saveSetting_(ss, { id: 'TG_NOTIFY_PRE_START', value: body.tgNotifyPreStart ? 'да' : 'нет' });
  if (body && body.tgNotifyOpen !== undefined) saveSetting_(ss, { id: 'TG_NOTIFY_OPEN', value: body.tgNotifyOpen ? 'да' : 'нет' });
  if (body && body.tgNotifyPreDeadline !== undefined) saveSetting_(ss, { id: 'TG_NOTIFY_PRE_DEADLINE', value: body.tgNotifyPreDeadline ? 'да' : 'нет' });
  if (body && body.tgNotifyOverdue !== undefined) saveSetting_(ss, { id: 'TG_NOTIFY_OVERDUE', value: body.tgNotifyOverdue ? 'да' : 'нет' });
  if (body && body.tgQuietEnd) saveSetting_(ss, { id: 'TG_QUIET_END', value: String(body.tgQuietEnd).trim() });
  if (body && body.tgQuietStart) saveSetting_(ss, { id: 'TG_QUIET_START', value: String(body.tgQuietStart).trim() });
  if (body && body.tgNotifyCooldownMin !== undefined && body.tgNotifyCooldownMin !== null) {
    var cVal = Math.max(0, Math.min(180, parseInt(body.tgNotifyCooldownMin, 10) || 0));
    saveSetting_(ss, { id: 'TG_NOTIFY_COOLDOWN_MIN', value: String(cVal) });
  }
  bumpDataRev_();
  return {
    ok: true,
    tgConfiguredOnServer: !!(props.getProperty('TG_BOT_TOKEN_SECRET')),
    tgChat: props.getProperty('TG_CHAT_ID_SECRET') || chat,
    webappUrl: webapp
  };
}

function resolveStaffTelegramChatId_(ss, staffNameRaw) {
  var needle = String(staffNameRaw || '').trim().toLowerCase();
  if (!needle) return '';
  var list = getStaffList_(ss) || [];
  for (var i = 0; i < list.length; i++) {
    var s = list[i];
    if (!s || s.active === false || String(s.active || 'да').toLowerCase() === 'нет') continue;
    var sn = String(s.name || '').trim().toLowerCase();
    if (sn === needle || sn.indexOf(needle) === 0 || needle.indexOf(sn) === 0) {
      var cid = normTgNumericId_(s.tgId);
      if (cid) return cid;
    }
  }
  var binds = getJsonProp_('COFFEE_TG_USER_BINDINGS_JSON', {});
  var keys = Object.keys(binds || {});
  for (var j = 0; j < keys.length; j++) {
    var bVal = binds[keys[j]];
    var bName = String((bVal && typeof bVal === 'object' && bVal.staffName) ? bVal.staffName : keys[j]).trim().toLowerCase();
    if (bName === needle || bName.indexOf(needle) === 0 || needle.indexOf(bName) === 0) {
      var bCid = normTgNumericId_((bVal && typeof bVal === 'object') ? (bVal.tgId || bVal.id || keys[j]) : bVal);
      if (bCid) return bCid;
    }
  }
  return '';
}

function resolveTargetBaristasForDay_(ss, weekday, pr, todayIso) {
  pr = pr || getDailyPlansAndRosterFromSheet_(ss, getSettingsMap_(ss)) || { dailyPlans: {}, shiftRoster: {} };
  var allStaff = (getStaffList_(ss) || []).filter(function(s) {
    return s && s.active !== false && String(s.active || 'да').toLowerCase() !== 'нет' && normTgNumericId_(s.tgId);
  });
  var presence = getStaffPresenceToday_(ss) || {};
  var ov = getDailyOverrideForDate_(todayIso || isoDate_());
  if (Array.isArray(ov.roster) && ov.roster.length) {
    var ovMatched = allStaff.filter(function(s) {
      return ov.roster.some(function(rn) { return namesMatchStaff_(s.name, rn); });
    });
    return { dayOff: false, staff: ovMatched, rosterRaw: ov.roster.join(' + '), isOverride: true };
  }

  var rRaw = (pr.shiftRoster && pr.shiftRoster[weekday]) || (pr.dailyPlans && pr.dailyPlans[weekday] && pr.dailyPlans[weekday].roster) || '';
  var rStr = Array.isArray(rRaw) ? rRaw.join(', ') : String(rRaw || '').trim();
  if (/^выходной$/i.test(rStr)) {
    return { dayOff: true, staff: [], rosterRaw: rStr };
  }

  // Очищаем скобки с часами/пометками «(07:30–22:30)», «(2 смены, пик)» перед сопоставлением имён
  var cleaned = rStr.replace(/\([^)]*\)/g, ' ');
  var rosterNames = cleaned.split(/[,;/+&]+/).map(function(x) { return x.trim().toLowerCase(); }).filter(Boolean);

  var targetStaff = [];
  if (rosterNames.length) {
    targetStaff = allStaff.filter(function(s) {
      var sn = String(s.name || '').trim().toLowerCase();
      var firstWord = sn.split(/\s+/)[0];
      return rosterNames.some(function(rn) {
        var rnFirst = rn.split(/\s+/)[0];
        return sn === rn || sn.indexOf(rn) >= 0 || rn.indexOf(sn) >= 0 || (firstWord && firstWord === rnFirst);
      });
    });
  }
  if (!targetStaff.length) {
    targetStaff = allStaff.filter(function(s) { return presence[s.name] && presence[s.name].status === 'on_shift'; });
  }
  if (!targetStaff.length) {
    var onlyBaristas = allStaff.filter(function(s) { return String(s.role || '').toLowerCase().indexOf('админ') === -1; });
    targetStaff = onlyBaristas.length ? onlyBaristas : allStaff.slice();
  }
  return { dayOff: false, staff: targetStaff, rosterRaw: rStr };
}

function testTelegramAlertV93_(ss, body) {
  body = body || {};
  var map = getSettingsMap_(ss);
  var loc = map.LOCATION || 'ILLY';
  var targetStaffName = String(body.targetStaffName || body.staffName || '').trim();
  if (targetStaffName) {
    var empText = String(body.text || '').trim() || (
      '✅ <b>Персональный тест Coffee Illy ' + SERVER_VERSION + '</b>\n' +
      '👋 Привет, ' + escapeTgHtml_(targetStaffName) + '!\n' +
      '📍 Точка: ' + escapeTgHtml_(loc) + '\n' +
      '🔔 Уведомления за 15 мин до старта и за 15 мин до дедлайна чек-листов работают корректно.'
    );
    var empRes = sendTelegramServerAlert_(ss, {
      targetStaffName: targetStaffName,
      type: 'test_barista',
      force: true,
      skipDedup: true,
      targetPage: 'index.html',
      buttonText: '▶️ Открыть терминал бариста',
      buttonType: 'web_app',
      text: empText
    });
    return { ok: !!(empRes && empRes.ok), target: targetStaffName, telegram: empRes };
  }
  var text = String(body.text || '').trim() || (
    '✅ <b>Тест связи Coffee Illy ' + SERVER_VERSION + '</b>\n' +
    '📍 Точка: ' + escapeTgHtml_(loc) + '\n' +
    '🔔 Уведомления администратору и автопилот чек-листов работают корректно.'
  );
  var res = sendTelegramServerAlert_(ss, {
    type: 'test',
    force: true,
    skipDedup: true,
    targetPage: 'dashboard.html',
    buttonText: '📊 Открыть дашборд владельца',
    text: text
  });
  return { ok: !!(res && res.ok), target: 'admin', telegram: res };
}

function isBlockScheduledForDate_(block, isoDate, weekdayRu) {
  if (!block || block.active === false) return false;
  var st = String(block.scheduleType || 'daily').trim().toLowerCase();
  if (st === 'weekly') {
    var days = Array.isArray(block.scheduleDays) ? block.scheduleDays : [];
    if (!days.length) return true;
    return days.indexOf(weekdayRu) >= 0;
  }
  if (st === 'date') {
    var sd = String(block.scheduleDate || '').trim().slice(0, 10);
    if (!sd) return true;
    return sd === String(isoDate || '').slice(0, 10);
  }
  return true;
}

function resolveBlockRecipients_(ss, block, defaultStaff) {
  var assignee = String((block && block.assignee) || '').trim();
  if (!assignee) return defaultStaff || [];
  var all = (getStaffList_(ss) || []).filter(function(s) {
    return s && s.active !== false && String(s.active || 'да').toLowerCase() !== 'нет' && normTgNumericId_(s.tgId);
  });
  var needle = assignee.toLowerCase();
  var exact = all.filter(function(s) {
    var sn = String(s.name || '').trim().toLowerCase();
    return sn === needle || sn.indexOf(needle) >= 0 || needle.indexOf(sn) >= 0;
  });
  return exact;
}

function hhmmToMinV93_(hhmm) {
  var m = String(hhmm || '').match(/(\d{1,2}):(\d{2})/);
  return m ? (Number(m[1]) * 60 + Number(m[2])) : -1;
}

function getWeekdayRuV93_(dateObj, tz) {
  var idx = Number(Utilities.formatDate(dateObj, tz, 'u')) || 1; // 1=Mon..7=Sun
  var days = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
  return days[(idx - 1) % 7];
}

function checkAndNotifyChecklistWindows_(ss, opts) {
  ss = ss || getTargetSpreadsheet_();
  opts = opts || {};
  try {
    var sc = CacheService.getScriptCache();
    if (!sc.get('prune_ephem_last_v105')) {
      sc.put('prune_ephem_last_v105', '1', 21600);
      pruneEphemeralProps_(Date.now());
    }
  } catch (swErr) { swallow_('checkAndNotifyChecklistWindows_prune', swErr); }
  var tz = getAppTimeZone_();
  var now = new Date();
  var today = String(opts.overrideDate || Utilities.formatDate(now, tz, 'yyyy-MM-dd'));
  var hm = String(opts.overrideTime || Utilities.formatDate(now, tz, 'HH:mm'));
  var nowMin = hhmmToMinV93_(hm);
  var weekday = String(opts.overrideWeekday || getWeekdayRuV93_(now, tz));

  var map = getSettingsMap_(ss);
  var nPrefs = getTgNotifPrefs_(map);
  var loc = map.LOCATION || 'ILLY';
  var blocks = getChecklistBlocksFromSheet_(ss, map) || [];
  var chksToday = getChecklistsLogFromSheet_(ss).filter(function(c) { return String(c.date || '').slice(0, 10) === today; });
  var pr = getDailyPlansAndRosterFromSheet_(ss, map) || { dailyPlans: {}, shiftRoster: {} };
  var extMap = {};
  try { extMap = JSON.parse(map.DEADLINE_EXTENSIONS_JSON || '{}') || {}; } catch (swErr) { swallow_('checkAndNotifyChecklistWindows_', swErr); }
  var todayOv = getDailyOverrideForDate_(today);
  var taskCounts = getBlockTaskCountsMap_(ss);
  var hasTaskCounts = Object.keys(taskCounts).length > 0;

  var anyScheduledWindowActive = blocks.some(function(b) {
    if (!b || b.active === false) return false;
    var isCashBlk = !!(b.isCash || normBlockKey_(b.name) === 'касса');
    if (!isBlockScheduledForDate_(b, today, weekday)) return false;
    if (!isCashBlk && hasTaskCounts && !(taskCounts[normBlockKey_(b.name)] > 0)) return false;
    var ext = getExtForBlock_(extMap, today, b.name);
    var effWin = getEffectiveBlockWindowForDate_(b, weekday);
    var openMin = hhmmToMinV93_((ext && ext.openFrom) ? String(ext.openFrom) : effWin.openTime);
    var deadMin = hhmmToMinV93_((ext && ext.until) ? String(ext.until) : effWin.deadline);
    return openMin >= 0 && deadMin >= 0 && nowMin >= (openMin - 15) && nowMin <= deadMin;
  });

  if (!opts.ignoreQuietHours && (nowMin < 360 || !anyScheduledWindowActive) && isQuietTimeNow_(nowMin, nPrefs)) {
    return { ok: true, date: today, time: hm, weekday: weekday, quietHours: true, sent: [], skipped: [{ reason: 'quiet_hours', quietEnd: nPrefs.quietEnd, quietStart: nPrefs.quietStart }] };
  }

  var resolved = resolveTargetBaristasForDay_(ss, weekday, pr, today);
  var targetStaff = resolved.staff;

  var props = PropertiesService.getScriptProperties();
  var notifKey = 'TG_NOTIFIED_BLOCKS_' + today;
  var notified = {};
  try { notified = JSON.parse(props.getProperty(notifKey) || '{}') || {}; } catch (_) { notified = {}; }
  if (!notified._lastNonUrgent || typeof notified._lastNonUrgent !== 'object') notified._lastNonUrgent = {};

  var staffPrefsMap = getStaffNotifPrefsMap_();
  var baseAppUrl = String(map.WEBAPP_URL || '').trim();
  var sent = [];
  var skipped = [];
  // Группируем одновременные уведомления по (emp.name + '|' + stage), чтобы не спамить 3–5 сообщениями подряд
  var buckets = {};

  blocks.forEach(function(b) {
    if (!b || b.active === false) return;
    var isCashBlk = !!(b.isCash || normBlockKey_(b.name) === 'касса');
    if (!isBlockScheduledForDate_(b, today, weekday)) {
      skipped.push({ block: b.name, reason: 'not_scheduled_today' });
      return;
    }
    if (!isCashBlk && hasTaskCounts && !(taskCounts[normBlockKey_(b.name)] > 0)) {
      skipped.push({ block: b.name, reason: 'no_tasks' });
      return;
    }
    var effAssignee = getEffectiveBlockAssignee_(b, todayOv);
    if (resolved.dayOff && !effAssignee && !opts.force) {
      skipped.push({ block: b.name, reason: 'day_off' });
      return;
    }
    var ext = getExtForBlock_(extMap, today, b.name);
    var effWin = getEffectiveBlockWindowForDate_(b, weekday);
    var effOpen = (ext && ext.openFrom) ? String(ext.openFrom) : effWin.openTime;
    var effDeadline = (ext && ext.until) ? String(ext.until) : effWin.deadline;
    var openMin = hhmmToMinV93_(effOpen);
    var deadMin = hhmmToMinV93_(effDeadline);
    if (openMin < 0 || deadMin < 0) return;

    var isDoneNow = isCashBlk ? isCashSubmittedToday_(ss, today) : isBlockCompletedToday_(ss, chksToday, today, b.name, effAssignee);
    if (isDoneNow) {
      skipped.push({ block: b.name, reason: 'already_done' });
      return;
    }

    var stage = '';
    var windowLen = deadMin - openMin;
    if (nowMin >= (openMin - 15) && nowMin < openMin) {
      stage = 'pre_start_15';
    } else if (windowLen >= 15 && nowMin >= (deadMin - 15) && nowMin <= deadMin) {
      stage = 'pre_deadline_15';
    } else if (nowMin >= openMin && nowMin <= deadMin) {
      stage = 'open';
    } else {
      return;
    }

    var blkTargets = effAssignee ? resolveBlockRecipients_(ss, { assignee: effAssignee }, []) : targetStaff;
    var bNorm = normBlockKey_(b.name);
    blkTargets.forEach(function(emp) {
      var empPrefs = getEffectiveStaffNotifPrefs_(nPrefs, emp.name, staffPrefsMap);
      var rawStaffPref = staffPrefsMap[emp.name] || staffPrefsMap[String(emp.name || '').trim().toLowerCase()];
      var hasPersonalQuiet = !!(rawStaffPref && (rawStaffPref.quietEnd || rawStaffPref.quietStart));
      if (!opts.force && !empPrefs.enabled) {
        skipped.push({ block: b.name, stage: stage, staff: emp.name, reason: 'muted_by_staff' });
        return;
      }
      if (!opts.ignoreQuietHours && !opts.force && hasPersonalQuiet && isQuietTimeNow_(nowMin, empPrefs)) {
        skipped.push({ block: b.name, stage: stage, staff: emp.name, reason: 'staff_quiet_hours' });
        return;
      }
      if (stage === 'pre_start_15' && !empPrefs.preStart) {
        skipped.push({ block: b.name, stage: stage, staff: emp.name, reason: 'disabled_by_setting' });
        return;
      }
      if (stage === 'pre_deadline_15' && !empPrefs.preDeadline) {
        skipped.push({ block: b.name, stage: stage, staff: emp.name, reason: 'disabled_by_setting' });
        return;
      }
      if (stage === 'open' && !empPrefs.onOpen) {
        skipped.push({ block: b.name, stage: stage, staff: emp.name, reason: 'disabled_by_setting' });
        return;
      }

      var dedupId = stage + '|' + bNorm + '|' + String(emp.name || '').trim().toLowerCase();
      var legacyDedup = stage + '|' + b.name + '|' + emp.name;
      if (!opts.force && (notified[dedupId] || notified[legacyDedup])) {
        skipped.push({ block: b.name, stage: stage, staff: emp.name, reason: 'already_notified' });
        return;
      }
      var chatId = normTgNumericId_(emp.tgId);
      if (!chatId) return;

      // Антиспам-пауза для несрочных этапов (pre_start_15 / open): не слать сообщения подряд чаще cooldownMin
      var isNonUrgent = (stage === 'pre_start_15' || stage === 'open');
      if (!opts.force && !opts.ignoreCooldown && isNonUrgent && empPrefs.cooldownMin > 0) {
        var lastMin = Number(notified._lastNonUrgent[chatId]);
        if (!isNaN(lastMin) && nowMin >= lastMin && (nowMin - lastMin) < empPrefs.cooldownMin) {
          skipped.push({ block: b.name, stage: stage, staff: emp.name, reason: 'cooldown_active', cooldownMin: empPrefs.cooldownMin });
          return;
        }
      }

      var bucketKey = emp.name + '|' + stage;
      if (!buckets[bucketKey]) {
        buckets[bucketKey] = { emp: emp, chatId: chatId, stage: stage, items: [] };
      }
      buckets[bucketKey].items.push({ block: b, effOpen: effOpen, effDeadline: effDeadline, openMin: openMin, deadMin: deadMin, dedupId: dedupId });
    });
  });

  Object.keys(buckets).forEach(function(bk) {
    var grp = buckets[bk];
    var emp = grp.emp;
    var stage = grp.stage;
    var items = grp.items;
    if (!items.length) return;

    var msgText = '';
    var btnText = items.length === 1 ? ('▶️ Пройти «' + items[0].block.name + '»') : '📋 Открыть чек-листы';
    var firstBlkName = items[0].block.name;

    if (items.length === 1) {
      var it = items[0];
      if (stage === 'pre_start_15') {
        var minsToStart = Math.max(1, it.openMin - nowMin);
        msgText = [
          '⏳ <b>Скоро начнётся чек-лист: «' + escapeTgHtml_(it.block.name) + '»</b>',
          '👋 ' + escapeTgHtml_(emp.name) + ', до открытия осталось ~' + minsToStart + ' мин.',
          '⏰ Окно: <b>' + escapeTgHtml_(it.effOpen) + ' – ' + escapeTgHtml_(it.effDeadline) + '</b> · 📍 ' + escapeTgHtml_(loc)
        ].join('\n');
        btnText = '📋 Открыть терминал';
      } else if (stage === 'pre_deadline_15') {
        var minsLeft = Math.max(0, it.deadMin - nowMin);
        msgText = [
          '⚠️ <b>До дедлайна «' + escapeTgHtml_(it.block.name) + '» осталось ' + minsLeft + ' мин!</b>',
          '👋 ' + escapeTgHtml_(emp.name) + ', чек-лист ещё не сдан (дедлайн <b>' + escapeTgHtml_(it.effDeadline) + '</b>).',
          '📍 ' + escapeTgHtml_(loc)
        ].join('\n');
        btnText = '⚡️ Срочно пройти «' + it.block.name + '»';
      } else {
        msgText = [
          '📋 <b>Открылся чек-лист: «' + escapeTgHtml_(it.block.name) + '»</b>',
          '👋 ' + escapeTgHtml_(emp.name) + ', окно выполнения: <b>' + escapeTgHtml_(it.effOpen) + ' – ' + escapeTgHtml_(it.effDeadline) + '</b>.',
          '📍 ' + escapeTgHtml_(loc)
        ].join('\n');
      }
    } else {
      var listLines = items.map(function(it) {
        return '• <b>' + escapeTgHtml_(it.block.name) + '</b> (' + escapeTgHtml_(it.effOpen) + ' – ' + escapeTgHtml_(it.effDeadline) + ')';
      });
      var hdr = stage === 'pre_start_15'
        ? '⏳ <b>Скоро откроются чек-листы (' + items.length + ')</b>'
        : (stage === 'pre_deadline_15'
          ? '⚠️ <b>Скоро дедлайн по чек-листам (' + items.length + ')</b>'
          : '📋 <b>Открыты чек-листы (' + items.length + ')</b>');
      msgText = [hdr, '👋 ' + escapeTgHtml_(emp.name) + ' · 📍 ' + escapeTgHtml_(loc), ''].concat(listLines).join('\n');
    }

    var res = sendTelegramServerAlert_(ss, {
      chatIds: [grp.chatId],
      type: 'barista_' + stage,
      block: firstBlkName,
      buttonText: btnText,
      buttonType: 'web_app',
      webappUrl: baseAppUrl,
      skipDedup: true,
      force: true,
      text: msgText
    });
    var okSent = !!(res && res.ok);
    if (okSent && (stage === 'pre_start_15' || stage === 'open')) {
      notified._lastNonUrgent[grp.chatId] = nowMin;
    }
    items.forEach(function(it) {
      if (okSent) notified[it.dedupId] = hm;
      sent.push({ block: it.block.name, stage: stage, staff: emp.name, chatId: grp.chatId, grouped: items.length > 1, ok: okSent });
    });
  });

  try { props.setProperty(notifKey, JSON.stringify(notified)); } catch (swErr) { swallow_('checkAndNotifyChecklistWindows_', swErr); }
  return { ok: true, date: today, time: hm, weekday: weekday, sent: sent, skipped: skipped };
}
function normTaskTitleKeyV94_(block, title) {
  var b = String(block || '').trim().toLowerCase();
  var t = String(title || '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F]/gu, ' ')
    .replace(/(^|\s)фото(?=\s|$)/gi, ' ')
    .replace(/[+\-—·•:().,!?]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  return b + '|' + t;
}

function dedupeTasksV94_(tasks) {
  if (!Array.isArray(tasks)) return [];
  var seen = {};
  var out = [];
  for (var i = 0; i < tasks.length; i++) {
    var t = tasks[i];
    if (!t) continue;
    if (String(t.id || '') === '__SYS_CONFIG_V19__' || String(t.title || '') === '__SYS_SYNC__') {
      out.push(t);
      continue;
    }
    var key = normTaskTitleKeyV94_(t.block, t.title);
    if (!key || key.endsWith('|')) { out.push(t); continue; }
    if (seen[key] == null) {
      seen[key] = out.length;
      out.push(t);
    } else {
      var prev = out[seen[key]];
      var prevPhoto = String(prev.photo || 'нет').toLowerCase() === 'да' || prev.photo === true;
      var curPhoto = String(t.photo || 'нет').toLowerCase() === 'да' || t.photo === true;
      if ((curPhoto && !prevPhoto) || (String(t.instruction || '').length > String(prev.instruction || '').length + 30 && curPhoto === prevPhoto)) {
        out[seen[key]] = t;
      }
    }
  }
  return out;
}



/* =========================================================================
   v99.12.9: СКЛАД (24 ПОЗИЦИИ ПО УМОЛЧАНИЮ, УДАЛЕНИЕ, АЛЕРТ НИЗКИХ ОСТАТКОВ)
            И ВСТРОЕННЫЕ АВТОТЕСТЫ ДЛЯ РЕДАКТОРА APPS SCRIPT
   ========================================================================= */
function getDefaultWarehouseItemsV97_() {
  var today = isoDate_();
  return [
    { id: 'inv_beans_illy', name: 'Кофе зерновой Illy Classico', category: 'Сырьё', unit: 'г', stock: 3000, minStock: 1000, updatedAt: today },
    { id: 'inv_beans_decaf', name: 'Кофе зерновой Decaf', category: 'Сырьё', unit: 'г', stock: 500, minStock: 200, updatedAt: today },
    { id: 'inv_milk_32', name: 'Молоко 3.2% (бариста)', category: 'Молоко', unit: 'мл', stock: 12000, minStock: 4000, updatedAt: today },
    { id: 'inv_milk_lactose', name: 'Молоко безлактозное', category: 'Молоко', unit: 'мл', stock: 3000, minStock: 1000, updatedAt: today },
    { id: 'inv_milk_oat', name: 'Молоко овсяное (Alpro)', category: 'Молоко', unit: 'мл', stock: 4000, minStock: 1500, updatedAt: today },
    { id: 'inv_milk_coconut', name: 'Молоко кокосовое', category: 'Молоко', unit: 'мл', stock: 3000, minStock: 1000, updatedAt: today },
    { id: 'inv_cream_10', name: 'Сливки 10% (для рафа)', category: 'Молоко', unit: 'мл', stock: 2500, minStock: 1000, updatedAt: today },
    { id: 'inv_syrup_vanilla', name: 'Сироп Ваниль', category: 'Сиропы', unit: 'мл', stock: 1000, minStock: 300, updatedAt: today },
    { id: 'inv_syrup_caramel', name: 'Сироп Солёная карамель', category: 'Сиропы', unit: 'мл', stock: 1000, minStock: 300, updatedAt: today },
    { id: 'inv_syrup_hazelnut', name: 'Сироп Лесной орех', category: 'Сиропы', unit: 'мл', stock: 1000, minStock: 300, updatedAt: today },
    { id: 'inv_syrup_lavender', name: 'Сироп Лаванда', category: 'Сиропы', unit: 'мл', stock: 700, minStock: 250, updatedAt: today },
    { id: 'inv_cocoa', name: 'Какао-порошок натуральный', category: 'Сырьё', unit: 'г', stock: 800, minStock: 250, updatedAt: today },
    { id: 'inv_matcha', name: 'Матча церемониальная', category: 'Сырьё', unit: 'г', stock: 200, minStock: 60, updatedAt: today },
    { id: 'inv_tea_black', name: 'Чай чёрный листовой', category: 'Чай', unit: 'г', stock: 500, minStock: 150, updatedAt: today },
    { id: 'inv_tea_green', name: 'Чай зелёный / травяной', category: 'Чай', unit: 'г', stock: 500, minStock: 150, updatedAt: today },
    { id: 'inv_cup_180', name: 'Стакан 180 мл', category: 'Расходники', unit: 'шт', stock: 250, minStock: 80, updatedAt: today },
    { id: 'inv_cup_250', name: 'Стакан 250 мл', category: 'Расходники', unit: 'шт', stock: 400, minStock: 120, updatedAt: today },
    { id: 'inv_cup_350', name: 'Стакан 350 мл', category: 'Расходники', unit: 'шт', stock: 400, minStock: 120, updatedAt: today },
    { id: 'inv_cup_cold', name: 'Стакан холодный ПЭТ 400 мл', category: 'Расходники', unit: 'шт', stock: 200, minStock: 60, updatedAt: today },
    { id: 'inv_lids', name: 'Крышки для стаканов (80/90 мм)', category: 'Расходники', unit: 'шт', stock: 600, minStock: 200, updatedAt: today },
    { id: 'inv_sugar', name: 'Сахар в стиках', category: 'Расходники', unit: 'шт', stock: 800, minStock: 250, updatedAt: today },
    { id: 'inv_napkins', name: 'Салфетки бумажные', category: 'Расходники', unit: 'уп', stock: 12, minStock: 4, updatedAt: today },
    { id: 'inv_straws', name: 'Трубочки / мешалки', category: 'Расходники', unit: 'шт', stock: 500, minStock: 150, updatedAt: today },
    { id: 'inv_water', name: 'Вода бутилированная 19 л', category: 'Сырьё', unit: 'шт', stock: 6, minStock: 2, updatedAt: today }
  ];
}

function syncInventoryToSheetV97_(ss, list) {
  if (!ss || !Array.isArray(list)) return;
  try {
    var sh = ss.getSheetByName('Склад');
    if (!sh) {
      sh = ss.insertSheet('Склад');
    }
    var rows = [['ID', 'Наименование', 'Категория', 'Остаток', 'Мин. порог', 'Ед. изм.', 'Статус', 'Обновлено']];
    var today = isoDate_();
    list.forEach(function(it) {
      if (!it || !it.name) return;
      var st = Number(it.stock) || 0;
      var mn = Number(it.minStock) || 0;
      var badge = st <= 0 ? '🚨 Нет в наличии' : (mn > 0 && st <= mn ? '⚠️ Заканчивается' : '✓ Норма');
      rows.push([
        String(it.id || ''),
        String(it.name || ''),
        String(it.category || 'Сырьё'),
        st,
        mn,
        String(it.unit || 'шт'),
        badge,
        String(it.updatedAt || today)
      ]);
    });
    sh.clearContents();
    sh.getRange(1, 1, rows.length, 8).setValues(rows);
  } catch (e) {
    logError_(ss, 'syncInventoryToSheetV97_', e);
  }
}

function getSeededInventory_(ss) {
  var props = null;
  try { props = PropertiesService.getScriptProperties(); } catch (swErr) { swallow_('getSeededInventory_.props', swErr); }
  var alreadySeeded = !!(props && props.getProperty('INVENTORY_SEEDED') === '1');
  if (ss) {
    try {
      var sh = ss.getSheetByName('Склад');
      if (sh && sh.getLastRow() > 1) {
        var rows = sh.getDataRange().getValues();
        var fromSheet = [];
        for (var i = 1; i < rows.length; i++) {
          var r = rows[i];
          if (!r[1]) continue;
          fromSheet.push({
            id: String(r[0] || ('inv_' + i)).trim(),
            name: String(r[1] || '').trim(),
            category: String(r[2] || 'Сырьё').trim(),
            stock: Math.max(0, Number(r[3]) || 0),
            minStock: Math.max(0, Number(r[4]) || 0),
            unit: String(r[5] || 'шт').trim(),
            updatedAt: fmtIso_(r[7]) || isoDate_()
          });
        }
        if (fromSheet.length >= 5 || (alreadySeeded && fromSheet.length > 0)) {
          setJsonProp_('COFFEE_INVENTORY_JSON', fromSheet);
          return fromSheet;
        }
      }
    } catch (swErr) { swallow_('getSeededInventory_', swErr); }
  }
  var list = getJsonProp_('COFFEE_INVENTORY_JSON', []);
  if (!alreadySeeded && (!Array.isArray(list) || list.length < 5)) {
    var defaults = getDefaultWarehouseItemsV97_();
    var existingById = {};
    (Array.isArray(list) ? list : []).forEach(function(it) { if (it && it.id) existingById[it.id] = it; });
    var merged = (Array.isArray(list) ? list.slice() : []);
    defaults.forEach(function(d) {
      if (!existingById[d.id]) merged.push(d);
    });
    setJsonProp_('COFFEE_INVENTORY_JSON', merged);
    if (props) try { props.setProperty('INVENTORY_SEEDED', '1'); } catch (swErr) { swallow_('getSeededInventory_.seedFlag', swErr); }
    syncInventoryToSheetV97_(ss, merged);
    return merged;
  }
  return Array.isArray(list) ? list : [];
}

function autoDeductInventoryFromSalesV97_(ss, products, deductKey, targetDateOpt, pendingAlertsOpt) {
  if (!Array.isArray(products) || !products.length) return { deducted: false, skipped: true };
  var dKey = String(deductKey || '').trim();
  if (dKey) {
    var doneKeys = getJsonProp_('COFFEE_INVENTORY_DEDUCT_KEYS_JSON', []);
    if (!Array.isArray(doneKeys)) doneKeys = Object.keys(doneKeys || {});
    if (doneKeys.indexOf(dKey) >= 0) {
      return { deducted: false, skipped: true, duplicateDeductSkipped: true };
    }
  }
  var list = getSeededInventory_(ss);
  if (!list.length) return;
  var byId = {};
  list.forEach(function(it) { if (it && it.id) byId[it.id] = it; });
  var deductedDeltas = {};

  function resolveInvItem(id, aliases) {
    if (byId[id]) return byId[id];
    if (Array.isArray(aliases)) {
      for (var ai = 0; ai < aliases.length; ai++) {
        if (byId[aliases[ai]]) return byId[aliases[ai]];
      }
    }
    return null;
  }

  function dec(id, amount, aliases) {
    var it = resolveInvItem(id, aliases);
    if (!it || !amount) return;
    var amt = Math.round(amount * 100) / 100;
    it.stock = Math.max(0, Math.round((Number(it.stock) || 0) - amt));
    it.updatedAt = isoDate_();
    deductedDeltas[it.id] = (deductedDeltas[it.id] || 0) + amt;
    checkLowStockAlertV97_(ss, it, pendingAlertsOpt);
  }

  products.forEach(function(p) {
    var nm = String((p && p.name) || '').toLowerCase();
    var qty = Math.max(0, Number(p && p.qty) || 0);
    if (!qty) return;
    if (/эспрессо|американо|капучино|латте|раф|flat|флэт|мокко|макиато|длинный|турецк/.test(nm)) {
      var shots = /двойн|flat|флэт/.test(nm) ? 2 : 1;
      dec('inv_beans_illy', 9 * shots * qty);
      dec('inv_lids', qty);
      if (/бол|350|400|раф/.test(nm)) dec('inv_cup_350', qty, ['inv_cup_400']);
      else if (/эспрессо|макиато|flat|флэт/.test(nm)) dec('inv_cup_180', qty, ['inv_cup_200']);
      else dec('inv_cup_250', qty, ['inv_cup_300']);
      if (/капучино|латте|flat|флэт|мокко|раф|макиато/.test(nm)) {
        dec('inv_milk_32', (/бол|350|400/.test(nm) ? 250 : 180) * qty);
      }
    } else if (/какао/.test(nm)) {
      dec('inv_cocoa', 20 * qty);
      dec('inv_milk_32', 220 * qty);
      dec('inv_cup_250', qty, ['inv_cup_300']);
      dec('inv_lids', qty);
    } else if (/матча/.test(nm)) {
      dec('inv_matcha', 3 * qty);
      dec('inv_milk_32', 200 * qty);
      dec('inv_cup_250', qty, ['inv_cup_300']);
      dec('inv_lids', qty);
    } else if (/чай/.test(nm)) {
      dec(/зелен|зелён|трав/.test(nm) ? 'inv_tea_green' : 'inv_tea_black', 5 * qty, ['inv_tea']);
      if (/облепих|малин|ягод|прян|имбир/.test(nm)) dec('inv_berry_base', 40 * qty);
      dec('inv_cup_350', qty, ['inv_cup_400']);
      dec('inv_lids', qty);
    } else if (/сироп/.test(nm)) {
      dec('inv_syrup_vanilla', 15 * qty, ['inv_syrup']);
    } else if (/альтернатив|овсян|кокос/.test(nm)) {
      dec('inv_milk_oat', 50 * qty, ['inv_milk_alt', 'inv_milk_coconut']);
    } else if (/без\s*лактоз/.test(nm)) {
      dec('inv_milk_lactose', 50 * qty, ['inv_milk_lf']);
    } else if (/молоко/.test(nm)) {
      dec('inv_milk_32', 50 * qty);
    } else if (/сливк/.test(nm)) {
      dec('inv_cream_10', 20 * qty);
    } else if (/кола|спрайт|фанта/.test(nm)) {
      dec('inv_soda', qty);
    } else if (/вода|минерал/.test(nm)) {
      dec('inv_water', qty, ['inv_water_btl']);
    } else if (/лимонад|пина\s*колада|айс|ice/.test(nm)) {
      dec('inv_ice', 120 * qty);
      dec('inv_cup_cold', qty, ['inv_cup_400']);
      dec('inv_straws', qty);
    } else if (/маршмеллоу/.test(nm)) {
      dec('inv_marshmallow', 20 * qty);
    }
  });

  var dtMove = fmtIso_(targetDateOpt) || isoDate_();
  var hmMove = Utilities.formatDate(new Date(), getAppTimeZone_(), 'HH:mm');
  var saleMoves = Object.keys(deductedDeltas).map(function(itId, mIdx) {
    var it = byId[itId];
    return {
      id: 'POS_' + Date.now() + '_' + mIdx,
      date: dtMove,
      time: hmMove,
      itemId: itId,
      name: (it && it.name) || itId,
      type: 'auto_deduct',
      delta: -Math.abs(deductedDeltas[itId]),
      stockAfter: it ? it.stock : 0,
      unit: (it && it.unit) || 'шт',
      actor: 'POS Автосписание',
      note: 'Продажи за ' + dtMove
    };
  });
  if (saleMoves.length) {
    appendInventoryMoves_(ss, saleMoves, null);
  }

  setJsonProp_('COFFEE_INVENTORY_JSON', list);
  syncInventoryToSheetV97_(ss, list);
  if (dKey) {
    var doneKeys2 = getJsonProp_('COFFEE_INVENTORY_DEDUCT_KEYS_JSON', []);
    if (!Array.isArray(doneKeys2)) doneKeys2 = Object.keys(doneKeys2 || {});
    doneKeys2.push(dKey);
    if (doneKeys2.length > 200) doneKeys2 = doneKeys2.slice(-200);
    setJsonProp_('COFFEE_INVENTORY_DEDUCT_KEYS_JSON', doneKeys2);
  }
  return { deducted: true, skipped: false };
}

function deleteInventory_(ss, b) {
  var id = String((b && b.id) || '').trim();
  if (!id) return { ok: false, error: 'Не указан id позиции склада' };
  var list = getJsonProp_('COFFEE_INVENTORY_JSON', []);
  if (!Array.isArray(list)) list = [];
  var next = list.filter(function(it) { return it && String(it.id) !== id; });
  setJsonProp_('COFFEE_INVENTORY_JSON', next);
  try { PropertiesService.getScriptProperties().setProperty('INVENTORY_SEEDED', '1'); } catch (swErr) { swallow_('deleteInventory_.seedFlag', swErr); }
  syncInventoryToSheetV97_(ss, next);
  bumpDataRev_();
  return { ok: true, inventory: next };
}

function checkLowStockAlertV97_(ss, item, pendingAlertsOpt) {
  if (!item || Number(item.minStock) <= 0) return;
  if (Number(item.stock) > Number(item.minStock)) return;
  try {
    var today = isoDate_();
    var props = PropertiesService.getScriptProperties();
    var dedupKey = 'LOW_STOCK_ALERT_' + today + '_' + String(item.id || item.name).replace(/[^a-zA-Z0-9_-]/g, '_');
    if (props.getProperty(dedupKey)) return;
    props.setProperty(dedupKey, '1');
    var alertPayload = {
      type: 'warehouse',
      text: '📦 <b>Низкий остаток на складе</b>\nПозиция: ' + escapeTgHtml_(item.name) + '\nОстаток: <b>' + item.stock + ' ' + escapeTgHtml_(item.unit || 'шт') + '</b> (мин. ' + item.minStock + ' ' + escapeTgHtml_(item.unit || 'шт') + ')'
    };
    if (Array.isArray(pendingAlertsOpt)) {
      pendingAlertsOpt.push(alertPayload);
    } else {
      sendTelegramServerAlert_(ss, alertPayload);
    }
  } catch (swErr) { swallow_('checkLowStockAlertV97_', swErr); }
}

/**
 * Встроенные самотесты серверной логики (запускается из редактора Apps Script).
 */
function runSelfTests() {
  var results = [];
  function assertEq(name, actual, expected) {
    var ok = (actual === expected);
    results.push({ name: name, ok: ok, actual: actual, expected: expected });
    if (!ok) throw new Error('TEST FAILED [' + name + ']: expected ' + expected + ', got ' + actual);
  }
  assertEq('normTgNumericId_ strips TG- prefix', normTgNumericId_('TG-123456789'), '123456789');
  assertEq('normTgNumericId_ strips spaces', normTgNumericId_(' 987 654 '), '987654');
  assertEq('extractNumericTgId_ ignores @username digits', extractNumericTgId_('@sonya_2025 (123456)'), '123456');
  assertEq('normTgUsername_ extracts handle cleanly', normTgUsername_('@Sonya_2025 (123456)'), 'sonya_2025');
  assertEq('escapeTgHtml_ escapes tags', escapeTgHtml_('<b>a & b</b>'), '&lt;b&gt;a &amp; b&lt;/b&gt;');
  assertEq('counterDeltaServer_ basic', counterDeltaServer_(100, 145), 45);
  assertEq('hhmmToMinV93_ 08:30', hhmmToMinV93_('08:30'), 510);
  var h = hashPinV2_('482910');
  assertEq('hashPinV2_ prefix', h.indexOf('v2$') === 0, true);
  assertEq('verifyPinStored_ matches v2$', verifyPinStored_(h, '482910'), true);
  assertEq('verifyPinStored_ rejects wrong pin', verifyPinStored_(h, '000000'), false);
  assertEq('maskSensitiveLogText_ redacts token', maskSensitiveLogText_('?sessionToken=abc123&x=1').indexOf('abc123') === -1, true);
  assertEq('validateNewPin_ rejects 1234', validateNewPin_('1234', 'staff').ok, false);
  assertEq('validateNewPin_ rejects 111111 for admin', validateNewPin_('111111', 'admin').ok, false);
  assertEq('validateNewPin_ accepts 839204 for admin', validateNewPin_('839204', 'admin').ok, true);
  assertEq('validateNewPin_ accepts 4829 for staff', validateNewPin_('4829', 'staff').ok, true);
  var testEpochBefore = getSessionEpoch_('__selftest_user__');
  var testEpochAfter = bumpSessionEpoch_('__selftest_user__');
  assertEq('bumpSessionEpoch_ increments epoch', testEpochAfter > testEpochBefore, true);
  var testRem = recordFailedAttempt_(null, '__selftest_rl__');
  assertEq('recordFailedAttempt_ returns finite number', typeof testRem === 'number' && !isNaN(testRem), true);
  try {
    PropertiesService.getScriptProperties().deleteProperty('EPOCH___selftest_user__');
    clearFailedAttempts_('__selftest_rl__');
  } catch (swErr) { swallow_('runSelfTests.cleanup', swErr); }
  Logger.log('ALL ' + results.length + ' SELF-TESTS PASSED');
  return { ok: true, passed: results.length, results: results };
}

// === v98.0: Зарплата и табель (Payroll), Сверка кассы/Z-отчёты и Контроль качества фото (QC/Rework) ===
function getPayrollRatesMap_() {
  var raw = getJsonProp_('COFFEE_PAYROLL_RATES_JSON', {}) || {};
  return (raw && typeof raw === 'object') ? raw : {};
}

function savePayrollRate_(ss, body) {
  body = body || {};
  var staffName = String(body.staffName || body.name || '').trim();
  if (!staffName) return { ok: false, error: 'VALIDATION_FAILED: Не указано имя сотрудника' };
  // Выполняется под единым LockService в doPost
  {
    var key = staffName.toLowerCase();
    var all = getPayrollRatesMap_();
    var rec = {
      staffName: staffName,
      shiftRate: Math.max(0, Number(body.shiftRate) || 0),
      revenuePct: Math.max(0, Math.min(50, Number(body.revenuePct) || 0)),
      planBonus: Math.max(0, Number(body.planBonus) || 0),
      latePenalty: Math.max(0, Number(body.latePenalty) || 0),
      updatedAt: Date.now()
    };
    all[key] = rec;
    setJsonProp_('COFFEE_PAYROLL_RATES_JSON', all);
    bumpDataRev_();
    appendAudit_(ss, 'Администратор', 'Обновлена ставка зарплаты: ' + staffName, 'Смена: ' + rec.shiftRate + ' ₽, %: ' + rec.revenuePct + '%, бонус: ' + rec.planBonus + ' ₽, штраф: ' + rec.latePenalty + ' ₽');
    return { ok: true, staffName: staffName, rate: rec, payrollRates: all };
  }
}

function getCashMetaMap_() {
  var raw = getJsonProp_('COFFEE_CASH_META_JSON', {}) || {};
  return (raw && typeof raw === 'object') ? raw : {};
}

function getPhotoReviewsMap_() {
  var raw = getJsonProp_('COFFEE_PHOTO_REVIEWS_JSON', {}) || {};
  return (raw && typeof raw === 'object') ? raw : {};
}

function extractPhotoReviewKey_(url) {
  var u = String(url || '').trim();
  if (!u) return '';
  var m = u.match(/(?:\/d\/|[?&]id=)([a-zA-Z0-9_-]{12,})/);
  return m ? m[1] : u.slice(-64);
}

function reviewChecklistPhoto_(ss, body, pendingAlertsOpt) {
  body = body || {};
  var photoUrl = String(body.photoUrl || body.url || '').trim();
  var key = extractPhotoReviewKey_(photoUrl);
  if (!key) return { ok: false, error: 'VALIDATION_FAILED: Не указана ссылка на фото' };
  var rawVerdict = String(body.verdict || body.status || '').toLowerCase();
  var verdict = rawVerdict === 'rework' ? 'rework' : 'approved';
  var block = String(body.block || 'Чек-лист').trim();
  var dateStr = String(body.date || isoDate_()).slice(0, 10);
  var staffName = String(body.staffName || body.barista || body.who || '').trim();
  var comment = String(body.comment || '').trim().slice(0, 300);

  var all, rec;
  {
    all = getPhotoReviewsMap_();
    rec = {
      key: key,
      verdict: verdict,
      status: verdict,
      block: block,
      date: dateStr,
      staffName: staffName,
      barista: staffName,
      comment: comment,
      reviewedAt: Utilities.formatDate(new Date(), 'Europe/Chisinau', 'HH:mm'),
      updatedAt: Date.now()
    };
    all[key] = rec;
    var rKeys = Object.keys(all);
    if (rKeys.length > 250) {
      rKeys.sort(function(a, b) { return (Number(all[a].updatedAt || all[a].reviewedAt) || 0) - (Number(all[b].updatedAt || all[b].reviewedAt) || 0); });
      while (rKeys.length > 250) { delete all[rKeys.shift()]; }
    }
    setJsonProp_('COFFEE_PHOTO_REVIEWS_JSON', all);
    bumpDataRev_();
  }

  var tgSent = false;
  if (verdict === 'rework' && staffName) {
    var chatId = resolveStaffTelegramChatId_(ss, staffName);
    if (chatId) {
      var map = getSettingsMap_(ss);
      var loc = map.LOCATION || 'ILLY';
      var rwPayload = {
        chatIds: [chatId],
        type: 'photo_rework',
        block: block,
        buttonText: '🔄 Переделать «' + block + '»',
        buttonType: 'web_app',
        skipDedup: true,
        force: true,
        text: '↩️ <b>Замечание по фото чек-листа «' + escapeTgHtml_(block) + '»</b>\n' +
          '👋 ' + escapeTgHtml_(staffName) + ', владелец просит переснять фото (' + escapeTgHtml_(dateStr) + ').\n' +
          (comment ? ('💬 Комментарий: <b>' + escapeTgHtml_(comment) + '</b>\n') : '') +
          '📍 ' + escapeTgHtml_(loc)
      };
      if (Array.isArray(pendingAlertsOpt)) {
        pendingAlertsOpt.push(rwPayload);
        tgSent = true;
      } else {
        var resTg = sendTelegramServerAlert_(ss, rwPayload);
        tgSent = !!(resTg && resTg.ok);
      }
    }
  }
  appendAudit_(ss, 'Администратор', (verdict === 'rework' ? 'Возврат фото на переделку' : 'Принято фото чек-листа') + ' «' + block + '»', (staffName || '—') + (comment ? (' · ' + comment) : ''));
  return { ok: true, review: rec, tgSent: tgSent, photoReviews: all };
}

function saveCashMetaAndAlert_(ss, dt, baristaName, b, pendingAlertsOpt) {
  try {
    var hasZMeta = !!(b.zPhotoUrl || b.zPhotoOpId || b.z_photo_op_id || b.grinderPhotoUrl || b.grinderPhotoOpId || b.grinder2PhotoUrl || b.grinder2PhotoOpId || b.grinderHouseCounter != null || b.grinderSecondCounter != null || b.writeoffShotsBreakdown || b.secondBarista || b.cashFact !== undefined && b.cashFact !== '' && b.cashFact !== null || b.cashOpening !== undefined && b.cashOpening !== '' || b.cashEncashment !== undefined && b.cashEncashment !== '');
    if (hasZMeta) {
      var cMetaMap = getCashMetaMap_();
      var prevM = cMetaMap[dt] || {};
      var zUrlIn = String(b.zPhotoUrl || '').trim();
      if (!zUrlIn && (b.zPhotoOpId || b.z_photo_op_id)) {
        zUrlIn = resolveUploadedPhotoUrlByOpId_(ss, b.zPhotoOpId || b.z_photo_op_id);
      }
      var zUrl = String(zUrlIn || prevM.zPhotoUrl || '').trim();
      var g1UrlIn = String(b.grinderPhotoUrl || '').trim();
      if (!g1UrlIn && b.grinderPhotoOpId) g1UrlIn = resolveUploadedPhotoUrlByOpId_(ss, b.grinderPhotoOpId);
      var g1Url = String(g1UrlIn || prevM.grinderPhotoUrl || '').trim();
      var g2UrlIn = String(b.grinder2PhotoUrl || '').trim();
      if (!g2UrlIn && b.grinder2PhotoOpId) g2UrlIn = resolveUploadedPhotoUrlByOpId_(ss, b.grinder2PhotoOpId);
      var g2Url = String(g2UrlIn || prevM.grinder2PhotoUrl || '').trim();
      var gHouseCnt = (b.grinderHouseCounter !== undefined && b.grinderHouseCounter !== '' && b.grinderHouseCounter !== null) ? Number(b.grinderHouseCounter) : (prevM.grinderHouseCounter !== undefined ? prevM.grinderHouseCounter : null);
      var g2Cnt = (b.grinderSecondCounter !== undefined && b.grinderSecondCounter !== '' && b.grinderSecondCounter !== null) ? Number(b.grinderSecondCounter) : (prevM.grinderSecondCounter !== undefined ? prevM.grinderSecondCounter : null);
      var woBrk = (b.writeoffShotsBreakdown && typeof b.writeoffShotsBreakdown === 'object') ? {
        staff: Math.max(0, Math.round(Number(b.writeoffShotsBreakdown.staff) || 0)),
        promo: Math.max(0, Math.round(Number(b.writeoffShotsBreakdown.promo) || 0)),
        check: Math.max(0, Math.round(Number(b.writeoffShotsBreakdown.check) || 0)),
        other: Math.max(0, Math.round(Number(b.writeoffShotsBreakdown.other) || 0))
      } : (prevM.writeoffShotsBreakdown || null);
      var cOpen = (b.cashOpening !== undefined && b.cashOpening !== '') ? (Number(b.cashOpening) || 0) : (Number(prevM.cashOpening) || 0);
      var cEnc = (b.cashEncashment !== undefined && b.cashEncashment !== '') ? (Number(b.cashEncashment) || 0) : (Number(prevM.cashEncashment) || 0);
      var hasFact = (b.cashFact !== undefined && b.cashFact !== '' && b.cashFact !== null);
      var cFact = hasFact ? (Number(b.cashFact) || 0) : (prevM.cashFact !== undefined ? Number(prevM.cashFact) : null);
      var expectedCash = cOpen + (Number(b.cash) || 0) - cEnc;
      var cDiff = (cFact !== null && !isNaN(cFact)) ? Math.round((cFact - expectedCash) * 100) / 100 : (prevM.cashDiff !== undefined ? Number(prevM.cashDiff) : null);
      var secBar = String((b.secondBarista !== undefined ? b.secondBarista : (prevM.secondBarista || '')) || '').trim();
      if (secBar.toLowerCase() === String(baristaName || '').trim().toLowerCase()) secBar = '';
      cMetaMap[dt] = { zPhotoUrl: zUrl, grinderPhotoUrl: g1Url, grinder2PhotoUrl: g2Url, grinderHouseCounter: gHouseCnt, grinderSecondCounter: g2Cnt, writeoffShotsBreakdown: woBrk, cashOpening: cOpen, cashEncashment: cEnc, cashFact: cFact, cashDiff: cDiff, secondBarista: secBar, updatedBy: baristaName, updatedAt: Date.now() };
      var mKeys = Object.keys(cMetaMap).sort();
      while (mKeys.length > 120) { delete cMetaMap[mKeys.shift()]; }
      setJsonProp_('COFFEE_CASH_META_JSON', cMetaMap);
      if (hasFact && cDiff !== null && Math.abs(cDiff) >= 50) {
        var signStr = cDiff > 0 ? ('+' + cDiff) : String(cDiff);
        var cashAlert = {
          type: 'cash_discrepancy',
          targetPage: 'dashboard.html',
          buttonText: '💰 Проверить кассу',
          skipDedup: true,
          force: true,
          text: '⚠️ <b>РАСХОЖДЕНИЕ КАССЫ (' + escapeTgHtml_(dt) + ')</b>\n' +
            '👤 Бариста: ' + escapeTgHtml_(baristaName) + '\n' +
            '💵 Ожидалось в ящике: <b>' + expectedCash + ' ₽</b> (размен ' + cOpen + ' + нал ' + (Number(b.cash) || 0) + ' − инкасс. ' + cEnc + ')\n' +
            '🧾 Факт в ящике: <b>' + cFact + ' ₽</b> (разница: <b>' + signStr + ' ₽</b>)' +
            (zUrl ? '\n📷 Фото Z-отчёта прикреплено в дашборде.' : '')
        };
        if (Array.isArray(pendingAlertsOpt)) {
          pendingAlertsOpt.push(cashAlert);
        } else {
          try { sendTelegramServerAlert_(ss, cashAlert); } catch (swErr) { swallow_('saveCashMetaAndAlert_', swErr); }
        }
      }
    }
  } catch (swErr) { swallow_('saveCashMetaAndAlert_', swErr); }
}


// ============================================================================
// v99.12.9: РОЛИ ДОСТУПА (УПРАВЛЯЮЩИЙ), FOOD COST, ИНВЕНТАРИЗАЦИЯ, МУЛЬТИТОЧКА,
//          АВТОАРХИВ ЛОГОВ И РЕЗЕРВНОЕ КОПИРОВАНИЕ GOOGLE ТАБЛИЦЫ
// ============================================================================

function findManagerByPin_(ss, rawPin) {
  var pinStr = String(rawPin || '').trim();
  if (!pinStr) return null;
  var staff = getStaffList_(ss) || [];
  for (var i = 0; i < staff.length; i++) {
    var s = staff[i];
    if (!s || s.active === false) continue;
    var r = String(s.role || '').toLowerCase();
    if (r.indexOf('управля') < 0 && r.indexOf('шеф') < 0) continue;
    try {
      var expectedHash = getStaffPinHash_(ss, s.name);
      if (expectedHash && verifyPinStored_(expectedHash, pinStr)) {
        return { name: s.name, role: s.role, id: s.id };
      }
    } catch (swErr) { swallow_('findManagerByPin_', swErr); }
  }
  return null;
}

function requireAdminOrManagerSession_(ss, body) {
  var token = String((body && (body.sessionToken || body.token)) || '').trim();
  if (token) {
    var sess = getServerSession_(token);
    if (sess && (sess.role === 'admin' || sess.role === 'manager')) {
      return sess;
    }
  }
  return requireAuth_(ss, body, 'admin');
}

function stripFinancialsForManager_(adm, actorSess) {
  var out = Object.assign({}, adm);
  out.sessionRole = 'manager';
  out.sessionName = (actorSess && actorSess.staffName) || 'Управляющий';
  out.cash = [];
  out.expenses = [];
  out.salesLog = [];
  out.productsByDate = {};
  out.plan = 0;
  out.dailyPlans = {};
  out.payrollRates = {};
  out.cashMeta = {};
  out.foodCostMeta = { itemPrices: {}, ttkRecipes: {} };
  out.lastBackup = null;
  out.tgChat = '';
  if (Array.isArray(out.ttk)) {
    out.ttk = out.ttk.map(function(t) {
      return Object.assign({}, t, { cost: 0, costBeans: 0, costMilk: 0, costSyrup: 0, costCup: 0 });
    });
  }
  return out;
}

function stripDashboardFinancialsForManager_(dash, actorSess) {
  var out = Object.assign({}, dash);
  out.sessionRole = 'manager';
  out.sessionName = (actorSess && actorSess.staffName) || 'Управляющий';
  // Сохраняем числовые типы полей getDashboard_, полностью очищая выручку, смены и дни
  out.revenue = 0;
  out.cash = 0;
  out.card = 0;
  out.avg = 0;
  out.checks = 0;
  out.writeoff = 0;
  out.plan = 0;
  out.dailyPlans = {};
  out.shifts = [];
  out.products = [];
  out.productsByDate = {};
  var zeroDay = function(d) {
    return {
      date: d && d.date ? d.date : '',
      revenue: 0,
      writeoff: 0,
      expenses: 0,
      outflow: 0,
      barista: d && d.barista ? d.barista : ''
    };
  };
  if (Array.isArray(out.days14)) out.days14 = out.days14.map(zeroDay);
  if (Array.isArray(out.days)) out.days = out.days.map(zeroDay);
  if (out.kpi && typeof out.kpi === 'object') {
    out.kpi = Object.assign({}, out.kpi);
    if (out.kpi.revenue) out.kpi.revenue = Object.assign({}, out.kpi.revenue, { value: null, dataQuality: 'restricted' });
    if (out.kpi.averageTicket) out.kpi.averageTicket = Object.assign({}, out.kpi.averageTicket, { value: null, dataQuality: 'restricted' });
    if (out.kpi.cogs) out.kpi.cogs = Object.assign({}, out.kpi.cogs, { value: null, dataQuality: 'restricted' });
    if (out.kpi.netProfit) out.kpi.netProfit = Object.assign({}, out.kpi.netProfit, { value: null, dataQuality: 'restricted' });
  }
  return out;
}

function getFoodCostMetaMap_() {
  var raw = getJsonProp_('COFFEE_FOODCOST_META_JSON', null);
  if (!raw || typeof raw !== 'object') return { itemPrices: {}, ttkRecipes: {} };
  return {
    itemPrices: (raw.itemPrices && typeof raw.itemPrices === 'object') ? raw.itemPrices : {},
    ttkRecipes: (raw.ttkRecipes && typeof raw.ttkRecipes === 'object') ? raw.ttkRecipes : {}
  };
}

function saveFoodCostMeta_(ss, body) {
  body = body || {};
  {
    var meta = getFoodCostMetaMap_();
    if (body.itemId !== undefined && body.unitPrice !== undefined) {
      var iid = String(body.itemId || '').trim();
      if (iid) meta.itemPrices[iid] = Math.max(0, Number(body.unitPrice) || 0);
    }
    var incomingPrices = body.itemPrices || body.prices || (body.foodCostMeta && (body.foodCostMeta.itemPrices || body.foodCostMeta.prices));
    if (incomingPrices && typeof incomingPrices === 'object') {
      Object.keys(incomingPrices).forEach(function (k) {
        meta.itemPrices[String(k)] = Math.max(0, Number(incomingPrices[k]) || 0);
      });
    }
    var incomingRecipes = body.ttkRecipes || body.recipes || (body.foodCostMeta && (body.foodCostMeta.ttkRecipes || body.foodCostMeta.recipes));
    if (incomingRecipes && typeof incomingRecipes === 'object') {
      Object.keys(incomingRecipes).forEach(function (tidKey) {
        if (Array.isArray(incomingRecipes[tidKey])) {
          meta.ttkRecipes[String(tidKey)] = incomingRecipes[tidKey].map(function (ing) {
            return { itemId: String((ing && ing.itemId) || '').trim(), qty: Math.max(0, Number(ing && ing.qty) || 0) };
          }).filter(function (ing) { return ing.itemId && ing.qty > 0; });
        }
      });
    }
    var updatedCost = null;
    if (body.ttkId && Array.isArray(body.ingredients)) {
      var tid = String(body.ttkId).trim();
      var cleanIngs = body.ingredients.map(function (ing) {
        return {
          itemId: String((ing && ing.itemId) || '').trim(),
          qty: Math.max(0, Number(ing && ing.qty) || 0)
        };
      }).filter(function (ing) { return ing.itemId && ing.qty > 0; });
      meta.ttkRecipes[tid] = cleanIngs;
      var calcCost = 0;
      cleanIngs.forEach(function (ing) {
        var price = Number(meta.itemPrices[ing.itemId]) || 0;
        calcCost += price * ing.qty;
      });
      updatedCost = Math.round(calcCost * 100) / 100;
      try {
        var shT = ss.getSheetByName('Техкарты');
        if (shT && shT.getLastRow() > 1) {
          var rows = shT.getDataRange().getValues();
          for (var r = 1; r < rows.length; r++) {
            if (String(rows[r][0] || '').trim() === tid || String(rows[r][1] || '').trim() === String(body.ttkName || '').trim()) {
              shT.getRange(r + 1, 6, 1, 4).setValues([[updatedCost, 0, 0, 0]]);
              break;
            }
          }
        }
      } catch (swErr) { swallow_('saveFoodCostMeta_', swErr); }
    }
    setJsonProp_('COFFEE_FOODCOST_META_JSON', meta);
    bumpDataRev_();
    return { ok: true, foodCostMeta: meta, updatedCost: updatedCost };
  }
}

function getInventoryAuditsList_() {
  var raw = getJsonProp_('COFFEE_INV_AUDITS_JSON', []);
  return Array.isArray(raw) ? raw : [];
}

function submitInventoryAudit_(ss, body, actorSess, pendingAlertsOpt) {
  body = body || {};
  var items = Array.isArray(body.items) ? body.items : [];
  if (!items.length) return { ok: false, error: 'VALIDATION_FAILED: Пустой список позиций ревизии' };
  var actor = String((actorSess && actorSess.staffName) || body.actor || 'Администратор').trim();
  var note = String(body.note || '').trim().slice(0, 240);
  var shop = String(body.shop || '').trim();
  var dt = isoDate_();
  var tm = Utilities.formatDate(new Date(), 'Europe/Chisinau', 'HH:mm');

  var auditRec = null;
  var invList = [];
  var invMoves = [];
  {
    invList = getJsonProp_('COFFEE_INVENTORY_JSON', []);
    if (!Array.isArray(invList)) invList = [];
    invMoves = getJsonProp_('COFFEE_INVENTORY_MOVES_JSON', []);
    if (!Array.isArray(invMoves)) invMoves = [];
    var invById = {};
    for (var j = 0; j < invList.length; j++) {
      if (invList[j] && invList[j].id) invById[String(invList[j].id).trim()] = invList[j];
    }

    var shW = ss.getSheetByName('Склад');
    var rows = (shW && shW.getLastRow() > 1) ? shW.getDataRange().getValues() : [];
    var rowById = {};
    for (var i = 1; i < rows.length; i++) {
      rowById[String(rows[i][0] || '').trim()] = i + 1;
    }

    var changedCount = 0;
    var shortageRub = 0;
    var surplusRub = 0;
    var diffs = [];
    var auditMoves = [];
    for (var k = 0; k < items.length; k++) {
      var it = items[k] || {};
      var id = String(it.id || it.itemId || '').trim();
      var invObj = invById[id] || null;
      var rowNumLookup = rowById[id];
      var sheetStock = (rowNumLookup && rows[rowNumLookup - 1]) ? (Number(rows[rowNumLookup - 1][3]) || 0) : 0;
      var bookStock = invObj ? (Number(invObj.stock) || 0) : sheetStock;
      var expected = (it.expected !== undefined) ? (Number(it.expected) || 0) : ((it.book !== undefined) ? (Number(it.book) || 0) : bookStock);
      var actual = Math.max(0, Number(it.actual !== undefined ? it.actual : it.fact) || 0);
      var delta = Math.round((actual - expected) * 100) / 100;
      var uPrice = Math.max(0, Number(it.unitPrice) || 0);
      var diffRub = Math.round(delta * uPrice);
      if (Math.abs(delta) > 0.001) {
        changedCount++;
        if (diffRub < 0) shortageRub += diffRub;
        if (diffRub > 0) surplusRub += diffRub;
        var itemName = String(it.name || (invObj && invObj.name) || id);
        var itemUnit = String(it.unit || (invObj && invObj.unit) || 'шт');
        diffs.push({ id: id, name: itemName, unit: itemUnit, expected: expected, actual: actual, delta: delta, diffRub: diffRub });
        if (invObj) {
          invObj.stock = actual;
          invObj.updatedAt = dt;
        }
        auditMoves.push({
          id: 'AUD_' + Date.now() + '_' + k,
          date: dt,
          time: tm,
          itemId: id,
          name: itemName,
          type: 'audit',
          delta: delta,
          stockAfter: actual,
          unit: itemUnit,
          actor: actor,
          note: 'Ревизия' + (note ? ': ' + note : '')
        });
        var rowNum = rowById[id];
        if (shW && rowNum) {
          var minSt = Number((rows[rowNum - 1] && rows[rowNum - 1][4]) || 0);
          var badgeAud = actual <= 0 ? '🚨 Нет в наличии' : (minSt > 0 && actual <= minSt ? '⚠️ Заканчивается' : '✓ Норма');
          shW.getRange(rowNum, 4).setValue(actual);
          shW.getRange(rowNum, 7).setValue(badgeAud);
          shW.getRange(rowNum, 8).setValue(dt + ' ' + tm);
        }
      }
    }
    if (invList.length) {
      setJsonProp_('COFFEE_INVENTORY_JSON', invList);
      try { syncInventoryToSheetV97_(ss, invList); } catch (swErr) { swallow_('submitInventoryAudit_', swErr); }
    }
    invMoves = appendInventoryMoves_(ss, auditMoves, invMoves);

    auditRec = {
      id: 'AUD_' + Date.now(),
      date: dt,
      time: tm,
      actor: actor,
      shop: shop,
      checkedCount: items.length,
      changedCount: changedCount,
      discrepanciesCount: changedCount,
      itemsCount: items.length,
      totalDiffRub: Math.round(shortageRub + surplusRub),
      shortageRub: Math.round(shortageRub),
      surplusRub: Math.round(surplusRub),
      netDiffRub: Math.round(shortageRub + surplusRub),
      note: note,
      diffs: diffs.slice(0, 20)
    };
    var audits = getInventoryAuditsList_();
    audits.unshift(auditRec);
    while (audits.length > 30) audits.pop();
    setJsonProp_('COFFEE_INV_AUDITS_JSON', audits);
    bumpDataRev_();
    appendAudit_(ss, actor, 'Инвентаризация склада', 'Проверено: ' + items.length + ', расхождений: ' + changedCount + ', итог: ' + auditRec.netDiffRub + ' ₽');
  }

  if (auditRec && auditRec.shortageRub <= -100) {
    var auditAlert = {
      type: 'inventory_audit',
      targetPage: 'dashboard.html',
      buttonText: '📦 Открыть склад',
      skipDedup: true,
      force: true,
      text: '📋 <b>РЕВИЗИЯ СКЛАДА (' + escapeTgHtml_(dt) + ')</b>\n' +
        '👤 Провёл: ' + escapeTgHtml_(actor) + '\n' +
        '⚠️ Недостача: <b>' + auditRec.shortageRub + ' ₽</b> (излишек: +' + auditRec.surplusRub + ' ₽)\n' +
        '📦 Позиций с расхождением: <b>' + auditRec.changedCount + '</b> из ' + auditRec.checkedCount
    };
    if (Array.isArray(pendingAlertsOpt)) {
      pendingAlertsOpt.push(auditAlert);
    } else {
      try { sendTelegramServerAlert_(ss, auditAlert); } catch (swErr) { swallow_('submitInventoryAudit_', swErr); }
    }
  }
  return { ok: true, audit: auditRec, inventory: invList, inventoryMoves: invMoves, inventoryAudits: getInventoryAuditsList_() };
}

function getShopsList_(cfgMap, masterSsOpt) {
  var list = getJsonProp_('COFFEE_SHOPS_JSON', null);
  var masterId = '';
  try {
    var mSs = masterSsOpt || getTargetSpreadsheet_();
    if (mSs && typeof mSs.getId === 'function') masterId = String(mSs.getId() || '');
  } catch (swErr) { swallow_('getShopsList_masterId', swErr); }
  if (Array.isArray(list) && list.length) {
    return list.map(function (s, idx) {
      var sid = String((s && s.id) || ('shop_' + (idx + 1))).trim();
      var spId = extractSpreadsheetId_((s && s.spreadsheetId) || '') || (sid === 'illy_main' ? masterId : '');
      return {
        id: sid,
        name: String((s && s.name) || ('ILLY ' + (idx + 1))).trim(),
        address: String((s && s.address) || '').trim(),
        spreadsheetId: spId,
        tgChatId: String((s && s.tgChatId) || '').trim(),
        active: !(s && s.active === false)
      };
    });
  }
  var defName = String((cfgMap && (cfgMap.LOCATION || cfgMap['Кофейня'])) || 'ILLY').trim() || 'ILLY';
  if (defName === 'Кофейня №1') defName = 'ILLY';
  return [{ id: 'illy_main', name: defName, address: '', spreadsheetId: masterId, tgChatId: '', active: true }];
}

function saveShops_(ss, body) {
  body = body || {};
  var raw = Array.isArray(body.shops) ? body.shops : [];
  if (!raw.length) return { ok: false, error: 'VALIDATION_FAILED: Нужна минимум 1 точка' };
  {
    var clean = raw.slice(0, 50).map(function (s, idx) {
      return {
        id: String((s && s.id) || ('shop_' + (idx + 1))).trim(),
        name: String((s && s.name) || ('ILLY ' + (idx + 1))).trim().slice(0, 48),
        address: String((s && s.address) || '').trim().slice(0, 120),
        spreadsheetId: extractSpreadsheetId_((s && (s.spreadsheetId || s.spreadsheetUrl)) || ''),
        tgChatId: String((s && s.tgChatId) || '').trim().slice(0, 48),
        active: !(s && s.active === false)
      };
    }).filter(function (s) { return !!s.name; });
    if (!clean.length) return { ok: false, error: 'VALIDATION_FAILED: Укажите название точки' };
    setJsonProp_('COFFEE_SHOPS_JSON', clean);
    bumpDataRev_('illy_main');
    appendAudit_(ss, 'Администратор', 'Обновлён список точек сети', clean.map(function (s) { return s.name; }).join(', '));
    return { ok: true, shops: clean };
  }
}

function cloneSheetValuesTo_(srcSs, dstSs, sheetName, transformRowFn) {
  try {
    var srcSh = srcSs.getSheetByName(sheetName);
    if (!srcSh || srcSh.getLastRow() <= 1) return 0;
    var dstSh = dstSs.getSheetByName(sheetName);
    if (!dstSh && typeof dstSs.insertSheet === 'function') dstSh = dstSs.insertSheet(sheetName);
    if (!dstSh) return 0;
    var vals = srcSh.getDataRange().getValues();
    if (vals.length <= 1) return 0;
    var out = [vals[0]];
    for (var i = 1; i < vals.length; i++) {
      var r = vals[i].slice();
      if (typeof transformRowFn === 'function') r = transformRowFn(r, i);
      if (r) out.push(r);
    }
    if (out.length > 1) {
      dstSh.clearContents();
      dstSh.getRange(1, 1, out.length, out[0].length).setValues(out);
    }
    return out.length - 1;
  } catch (swErr) {
    swallow_('cloneSheetValuesTo_' + sheetName, swErr);
    return 0;
  }
}

function createShopShard_(masterSs, body) {
  body = body || {};
  var name = String(body.name || '').trim().slice(0, 48);
  var address = String(body.address || '').trim().slice(0, 120);
  var tgChatId = String(body.tgChatId || '').trim().slice(0, 48);
  if (!name) return { ok: false, error: 'VALIDATION_FAILED: Укажите название точки' };

  var shops = getShopsList_(null, masterSs).slice();
  if (shops.length >= 50) return { ok: false, error: 'LIMIT_REACHED: Максимум 50 точек' };

  var newId = 'shop_' + Date.now().toString(36);
  var targetSs = null;
  var targetSid = '';
  var clonedStats = { tasks: 0, ttk: 0, plans: 0, inventory: 0 };

  if (body.autoCreateSheet) {
    targetSs = SpreadsheetApp.create('Coffee Illy · ' + name);
    targetSid = typeof targetSs.getId === 'function' ? String(targetSs.getId() || '') : '';
    ensureSheets_(targetSs);
    saveSetting_(targetSs, { id: 'LOCATION', value: name });
    if (body.cloneTemplate !== false) {
      clonedStats.tasks = cloneSheetValuesTo_(masterSs, targetSs, 'Задачи');
      clonedStats.ttk = cloneSheetValuesTo_(masterSs, targetSs, 'Техкарты');
      clonedStats.plans = cloneSheetValuesTo_(masterSs, targetSs, 'Планы');
      clonedStats.inventory = cloneSheetValuesTo_(masterSs, targetSs, 'Склад', function (r) {
        if (r.length > 3) r[3] = 0; // Обнуляем остатки для новой точки
        return r;
      });
    }
    bumpDataRev_(newId);
  } else if (body.spreadsheetUrl || body.spreadsheetId) {
    targetSid = extractSpreadsheetId_(body.spreadsheetUrl || body.spreadsheetId);
    if (!targetSid) return { ok: false, error: 'VALIDATION_FAILED: Некорректная ссылка или ID Google Таблицы' };
    try {
      targetSs = SpreadsheetApp.openById(targetSid);
    } catch (eOpen) {
      return { ok: false, error: 'ACCESS_DENIED: Нет доступа к указанной Google Таблице (' + targetSid + ')' };
    }
    ensureSheets_(targetSs);
    bumpDataRev_(newId);
  } else {
    targetSid = (typeof masterSs.getId === 'function') ? String(masterSs.getId() || '') : '';
  }

  var newShop = {
    id: newId,
    name: name,
    address: address,
    spreadsheetId: targetSid,
    tgChatId: tgChatId,
    active: true
  };
  shops.push(newShop);
  setJsonProp_('COFFEE_SHOPS_JSON', shops);
  bumpDataRev_('illy_main');
  appendAudit_(masterSs, 'Администратор', 'Создана точка сети: ' + name, targetSid ? ('Sheet: ' + targetSid) : 'Общая таблица');

  return {
    ok: true,
    shop: newShop,
    shops: shops,
    cloned: clonedStats,
    spreadsheetUrl: targetSid ? ('https://docs.google.com/spreadsheets/d/' + targetSid + '/edit') : ''
  };
}

function summarizeSingleShopKpi_(shop, targetSs, cutoffIso, masterId) {
  var cashSh = targetSs.getSheetByName('Касса');
  var incSh = targetSs.getSheetByName('Поломки');
  var invSh = targetSs.getSheetByName('Склад');
  var chkSh = targetSs.getSheetByName('Чек-листы');
  var staffSh = targetSs.getSheetByName('Сотрудники');
  var map = getSettingsMap_(targetSs);
  var pr = getDailyPlansAndRosterFromSheet_(targetSs, map) || { dailyPlans: {} };

  var rev = 0;
  var cashAmt = 0;
  var cardAmt = 0;
  var checks = 0;
  var shiftsCount = 0;
  var planRev = 0;
  var lastCashDate = '';
  var wdRuArr = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];

  if (cashSh && cashSh.getLastRow() > 1) {
    var cRows = cashSh.getDataRange().getValues();
    for (var i = 1; i < cRows.length; i++) {
      var r = cRows[i];
      if (!r[0]) continue;
      var dt = fmtIso_(r[0]);
      if (!dt || (cutoffIso && dt < cutoffIso)) continue;
      var cVal = parseRubNum_(r[1]);
      var kVal = parseRubNum_(r[2]);
      var chkVal = parseRubNum_(r[3]);
      rev += cVal + kVal;
      cashAmt += cVal;
      cardAmt += kVal;
      checks += chkVal;
      shiftsCount++;
      if (!lastCashDate || dt > lastCashDate) lastCashDate = dt;
      var dObj = new Date(dt + 'T12:00:00Z');
      var wdKey = wdRuArr[dObj.getUTCDay()];
      var dp = pr.dailyPlans && pr.dailyPlans[wdKey];
      planRev += dp ? (Number(dp.revenue) || 0) : 2200;
    }
  }

  var openIncidents = 0;
  if (incSh && incSh.getLastRow() > 1) {
    var iRows = incSh.getDataRange().getValues();
    for (var ii = 1; ii < iRows.length; ii++) {
      if (!iRows[ii][0]) continue;
      if (!/реш|закр|resolved|closed/i.test(String(iRows[ii][6] || ''))) openIncidents++;
    }
  }

  var lowStockCount = 0;
  if (invSh && invSh.getLastRow() > 1) {
    var vRows = invSh.getDataRange().getValues();
    for (var vi = 1; vi < vRows.length; vi++) {
      if (!vRows[vi][1]) continue;
      if ((Number(vRows[vi][3]) || 0) <= (Number(vRows[vi][4]) || 0)) lowStockCount++;
    }
  }

  var checklistsCount = 0;
  var lateChecklists = 0;
  if (chkSh && chkSh.getLastRow() > 1) {
    var chRows = chkSh.getDataRange().getValues();
    for (var ci = 1; ci < chRows.length; ci++) {
      if (!chRows[ci][0]) continue;
      var cDt = fmtIso_(chRows[ci][0]);
      if (cutoffIso && cDt && cDt < cutoffIso) continue;
      checklistsCount++;
      if (/да|true|1|опозд/i.test(String(chRows[ci][6] || ''))) lateChecklists++;
    }
  }

  var staffCount = 0;
  if (staffSh && staffSh.getLastRow() > 1) {
    var stRows = staffSh.getDataRange().getValues();
    for (var si = 1; si < stRows.length; si++) {
      if (stRows[si][1] && isStaffActiveVal_(stRows[si][4])) staffCount++;
    }
  }

  var avgCheck = checks > 0 ? Math.round((rev / checks) * 10) / 10 : 0;
  var planPct = planRev > 0 ? Math.round((rev / planRev) * 1000) / 10 : 0;
  var spId = extractSpreadsheetId_(shop.spreadsheetId || '') || masterId;

  return {
    id: shop.id,
    name: shop.name,
    address: shop.address || '',
    spreadsheetId: spId,
    isSharded: !!(spId && spId !== masterId),
    rev: Math.round(rev),
    cash: Math.round(cashAmt),
    card: Math.round(cardAmt),
    checks: checks,
    shiftsCount: shiftsCount,
    avgCheck: avgCheck,
    planRev: Math.round(planRev),
    planPct: planPct,
    openIncidents: openIncidents,
    lowStockCount: lowStockCount,
    checklistsCount: checklistsCount,
    lateChecklists: lateChecklists,
    staffCount: staffCount,
    lastCashDate: lastCashDate,
    status: 'ok'
  };
}

function getNetworkSummary_(masterSs, body) {
  body = body || {};
  var days = body.days != null ? Math.max(0, Number(body.days) || 0) : 30;
  var cutoffIso = days > 0
    ? Utilities.formatDate(new Date(Date.now() - days * 86400000), getAppTimeZone_(), 'yyyy-MM-dd')
    : '';
  var masterId = (masterSs && typeof masterSs.getId === 'function') ? String(masterSs.getId() || '') : '';
  var shops = getShopsList_(null, masterSs).filter(function (s) { return s && s.active !== false; });

  var perShop = [];
  var totRev = 0;
  var totCash = 0;
  var totCard = 0;
  var totChecks = 0;
  var totPlanRev = 0;
  var totInc = 0;
  var totLow = 0;

  for (var i = 0; i < shops.length; i++) {
    var sh = shops[i];
    var shRev = getDataRev_(sh.id);
    var cKey = 'net_kpi_v101_' + sh.id + '_' + shRev + '_' + days;
    var item = (shRev && shRev !== '0') ? cacheGetJsonChunked_(cKey) : null;
    if (!item || !item.id) {
      var targetSs = masterSs;
      var sid = extractSpreadsheetId_(sh.spreadsheetId || '');
      if (sid && sid !== masterId) {
        try {
          targetSs = SpreadsheetApp.openById(sid);
        } catch (openErr) {
          item = { id: sh.id, name: sh.name, address: sh.address || '', spreadsheetId: sid, isSharded: true, status: 'error', error: 'Нет доступа к таблице', rev: 0, cash: 0, card: 0, checks: 0, shiftsCount: 0, avgCheck: 0, planRev: 0, planPct: 0, openIncidents: 0, lowStockCount: 0, checklistsCount: 0, lateChecklists: 0, staffCount: 0 };
        }
      }
      if (!item) {
        item = summarizeSingleShopKpi_(sh, targetSs, cutoffIso, masterId);
        if (shRev && shRev !== '0') cachePutJsonChunked_(cKey, item, 600);
      }
    }
    perShop.push(item);
    totRev += Number(item.rev) || 0;
    totCash += Number(item.cash) || 0;
    totCard += Number(item.card) || 0;
    totChecks += Number(item.checks) || 0;
    totPlanRev += Number(item.planRev) || 0;
    totInc += Number(item.openIncidents) || 0;
    totLow += Number(item.lowStockCount) || 0;
  }

  perShop.sort(function (a, b) { return (b.rev || 0) - (a.rev || 0); });
  var wAvg = totChecks > 0 ? Math.round((totRev / totChecks) * 10) / 10 : 0;
  var netPlanPct = totPlanRev > 0 ? Math.round((totRev / totPlanRev) * 1000) / 10 : 0;

  return {
    ok: true,
    days: days,
    generatedAt: Utilities.formatDate(new Date(), getAppTimeZone_(), 'HH:mm'),
    totals: {
      activeShopsCount: shops.length,
      totalRev: Math.round(totRev),
      totalCash: Math.round(totCash),
      totalCard: Math.round(totCard),
      totalChecks: totChecks,
      weightedAvgCheck: wAvg,
      totalPlanRev: Math.round(totPlanRev),
      networkPlanPct: netPlanPct,
      totalOpenIncidents: totInc,
      totalLowStock: totLow
    },
    shops: perShop
  };
}

function archiveOldLogs_(ss, body) {
  body = body || {};
  var days = Math.max(30, Math.min(730, Number(body.olderThanDays) || 180));
  var cutoffMs = Date.now() - days * 86400000;
  var cutoffIso = Utilities.formatDate(new Date(cutoffMs), 'Europe/Chisinau', 'yyyy-MM-dd');
  var targets = [
    { src: 'Чек-листы', dst: 'Архив_Чеклисты', dateCol: 0, key: 'checklists' },
    { src: 'Продажи', dst: 'Архив_Продажи', dateCol: 0, key: 'sales' },
    { src: 'Движения_склада', dst: 'Архив_Склад', dateCol: 1, key: 'warehouse' }
  ];
  var moved = { checklists: 0, sales: 0, warehouse: 0, total: 0 };
  targets.forEach(function (t) {
    var shSrc = ss.getSheetByName(t.src);
    if (!shSrc || shSrc.getLastRow() <= 1) return;
    var vals = shSrc.getDataRange().getValues();
    var header = vals[0];
    var keep = [header];
    var toMove = [];
    for (var i = 1; i < vals.length; i++) {
      var rawDt = vals[i][t.dateCol];
      var dtStr = (rawDt instanceof Date)
        ? Utilities.formatDate(rawDt, 'Europe/Chisinau', 'yyyy-MM-dd')
        : String(rawDt || '').slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(dtStr) && dtStr < cutoffIso) {
        toMove.push(vals[i]);
      } else {
        keep.push(vals[i]);
      }
    }
    if (!toMove.length) return;
    var shDst = ss.getSheetByName(t.dst);
    if (!shDst) {
      shDst = ss.insertSheet(t.dst);
      shDst.appendRow(header);
    }
    var dstLast = shDst.getLastRow();
    shDst.getRange(dstLast + 1, 1, toMove.length, header.length).setValues(toMove);
    shSrc.clearContents();
    shSrc.getRange(1, 1, keep.length, header.length).setValues(keep);
    moved[t.key] = toMove.length;
    moved.total += toMove.length;
  });
  if (moved.total > 0) {
    bumpDataRev_();
    appendAudit_(ss, 'Администратор', 'Архивация старых логов', 'Перенесено строк: ' + moved.total + ' (старше ' + cutoffIso + ')');
  }
  return { ok: true, totalArchived: moved.total, cutoffDate: cutoffIso, olderThanDays: days, moved: moved };
}

function createSpreadsheetBackup_(ss) {
  var ts = Utilities.formatDate(new Date(), 'Europe/Chisinau', 'yyyy-MM-dd_HH-mm');
  var bName = 'ILLY_Backup_' + ts;
  if (typeof DriveApp === 'undefined') {
    var metaStub = { name: bName, url: '', createdAt: ts, note: 'DriveApp unavailable in local test env' };
    setJsonProp_('COFFEE_BACKUP_META_JSON', metaStub);
    return { ok: true, backup: metaStub };
  }
  try {
    var srcFile = DriveApp.getFileById(ss.getId());
    var it = DriveApp.getFoldersByName('ILLY_Backups');
    var folder = it.hasNext() ? it.next() : DriveApp.createFolder('ILLY_Backups');
    var copy = srcFile.makeCopy(bName, folder);
    try { copy.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE); } catch (swErr) { swallow_('createSpreadsheetBackup_', swErr); }
    var files = [];
    var fit = folder.getFiles();
    while (fit.hasNext()) {
      var f = fit.next();
      files.push({ file: f, ts: f.getDateCreated().getTime() });
    }
    files.sort(function (a, b) { return b.ts - a.ts; });
    while (files.length > 10) {
      try { files.pop().file.setTrashed(true); } catch (_) { break; }
    }
    var meta = { id: copy.getId(), name: bName, url: copy.getUrl(), createdAt: ts };
    setJsonProp_('COFFEE_BACKUP_META_JSON', meta);
    appendAudit_(ss, 'Администратор', 'Создан бэкап таблицы', bName);
    return { ok: true, backupId: copy.getId(), name: bName, url: copy.getUrl(), backup: meta };
  } catch (err) {
    return { ok: false, error: 'BACKUP_FAILED: ' + String((err && err.message) || err) };
  }
}

function dailyBackup_() {
  var ss = getTargetSpreadsheet_();
  return createSpreadsheetBackup_(ss);
}

/**
 * ===== МИГРАЦИЯ АККАУНТА (только из редактора Apps Script, не в doGet/doPost) =====
 */
function EXPORT_MIGRATION_STATE_TO_SHEET() {
  var ss = getTargetSpreadsheet_();
  var propsObj = PropertiesService.getScriptProperties().getProperties() || {};
  var keys = Object.keys(propsObj).sort();
  var skipRe = /^(SESS_|RL_|EPOCH_|TG_NOTIFIED_|CRON_|RESET_)/;
  var rows = [['KEY', 'CHUNK_IDX', 'VALUE']];
  var exportedKeys = 0;
  var CHUNK_LEN = 40000;

  keys.forEach(function (k) {
    if (!k || k === 'SPREADSHEET_ID' || k === 'DRIVE_MEDIA_FOLDER_ID' || skipRe.test(k)) return;
    var val = String(propsObj[k] == null ? '' : propsObj[k]);
    exportedKeys++;
    if (val.length === 0) {
      rows.push([k, 0, '']);
      return;
    }
    var idx = 0;
    for (var pos = 0; pos < val.length; pos += CHUNK_LEN) {
      rows.push([k, idx, val.slice(pos, pos + CHUNK_LEN)]);
      idx++;
    }
  });

  var sheetName = '_MIGRATION_SNAPSHOT_TMP';
  var sh = ss.getSheetByName(sheetName);
  if (!sh) {
    sh = ss.insertSheet(sheetName);
  } else {
    sh.clearContents();
  }
  try { sh.hideSheet(); } catch (swErr) { swallow_('EXPORT_MIGRATION_STATE_TO_SHEET.hide', swErr); }
  sh.getRange(1, 1, rows.length, 3).setValues(rows);
  var res = { ok: true, exportedKeys: exportedKeys, rows: rows.length - 1, spreadsheetId: ss.getId() };
  try { Logger.log('EXPORT_MIGRATION_STATE_TO_SHEET: ' + JSON.stringify(res)); } catch (swErr) { swallow_('EXPORT_MIGRATION_STATE_TO_SHEET.log', swErr); }
  return res;
}

function CLEANUP_MIGRATION_SNAPSHOT_SHEET() {
  var ss = getTargetSpreadsheet_();
  var sh = ss.getSheetByName('_MIGRATION_SNAPSHOT_TMP');
  if (!sh) return { ok: true, deleted: false };
  ss.deleteSheet(sh);
  return { ok: true, deleted: true };
}

function IMPORT_MIGRATION_STATE_FROM_SHEET() {
  var ss = getTargetSpreadsheet_();
  var sh = ss.getSheetByName('_MIGRATION_SNAPSHOT_TMP');
  if (!sh) throw new Error('MIGRATION_SNAPSHOT_NOT_FOUND: _MIGRATION_SNAPSHOT_TMP отсутствует');
  var vals = sh.getDataRange().getValues();
  var chunksMap = {};
  for (var i = 1; i < vals.length; i++) {
    var k = String(vals[i][0] || '').trim();
    if (!k) continue;
    var cIdx = Number(vals[i][1]) || 0;
    var cVal = String(vals[i][2] == null ? '' : vals[i][2]);
    if (!chunksMap[k]) chunksMap[k] = [];
    chunksMap[k].push({ idx: cIdx, val: cVal });
  }
  var props = PropertiesService.getScriptProperties();
  var importedKeys = 0;
  Object.keys(chunksMap).forEach(function (k) {
    chunksMap[k].sort(function (a, b) { return a.idx - b.idx; });
    var joined = chunksMap[k].map(function (c) { return c.val; }).join('');
    props.setProperty(k, joined);
    importedKeys++;
  });
  props.setProperty('SPREADSHEET_ID', ss.getId());
  try { props.deleteProperty('DRIVE_MEDIA_FOLDER_ID'); } catch (swErr) { swallow_('IMPORT_MIGRATION_STATE_FROM_SHEET.delFolder', swErr); }
  ss.deleteSheet(sh);
  if (typeof RUN_ONE_CLICK_SETUP === 'function') {
    RUN_ONE_CLICK_SETUP();
  }
  var res = {
    ok: true,
    importedKeys: importedKeys,
    newSpreadsheetId: ss.getId(),
    newDriveFolderId: props.getProperty('DRIVE_MEDIA_FOLDER_ID') || ''
  };
  try { Logger.log('IMPORT_MIGRATION_STATE_FROM_SHEET: ' + JSON.stringify(res)); } catch (swErr) { swallow_('IMPORT_MIGRATION_STATE_FROM_SHEET.log', swErr); }
  return res;
}

function COPY_ARCHIVE_PHOTOS_TO_MY_DRIVE(sourceFolderId) {
  var srcId = String(sourceFolderId || '1xwuX8YEg0qfe_x4S494iB4bOAkUPhLDq').trim();
  var ss = getTargetSpreadsheet_();
  var props = PropertiesService.getScriptProperties();
  var destFolderId = String(props.getProperty('DRIVE_MEDIA_FOLDER_ID') || '').trim();
  var destFolder = null;
  if (destFolderId) {
    try { destFolder = DriveApp.getFolderById(destFolderId); } catch (swErr) { swallow_('COPY_ARCHIVE_PHOTOS.destById', swErr); destFolder = null; }
  }
  if (!destFolder) {
    var it = DriveApp.getFoldersByName('Coffee_ERP_Photos');
    destFolder = it.hasNext() ? it.next() : DriveApp.createFolder('Coffee_ERP_Photos');
    props.setProperty('DRIVE_MEDIA_FOLDER_ID', destFolder.getId());
  }

  var idMap = {};
  try {
    var rawPropMap = props.getProperty('MIGR_PHOTO_ID_MAP_JSON');
    if (rawPropMap) Object.assign(idMap, JSON.parse(rawPropMap) || {});
  } catch (swErr) { swallow_('COPY_ARCHIVE_PHOTOS.parseMap', swErr); }
  try {
    var storedMap = getJsonProp_('MIGR_PHOTO_ID_MAP_JSON', {});
    if (storedMap && typeof storedMap === 'object') Object.assign(idMap, storedMap);
  } catch (swErr2) { swallow_('COPY_ARCHIVE_PHOTOS.parseStoredMap', swErr2); }
  var allowPublic = props.getProperty('ALLOW_PUBLIC_PHOTO_LINKS') === '1' || props.getProperty('ALLOW_PUBLIC_LINK_DRIVE_PHOTOS') === '1';

  var destByName = {};
  try {
    var dIt = destFolder.getFiles();
    while (dIt.hasNext()) {
      var df = dIt.next();
      destByName[df.getName()] = df.getId();
    }
  } catch (swErr3) { swallow_('COPY_ARCHIVE_PHOTOS.destScan', swErr3); }

  var srcFolder = DriveApp.getFolderById(srcId);
  var filesIt = srcFolder.getFiles();
  var startedMs = Date.now();
  var copiedNow = 0;
  var hasMore = false;

  while (filesIt.hasNext()) {
    if (Date.now() - startedMs > 180000) {
      hasMore = true;
      break;
    }
    var f = filesIt.next();
    var oldId = f.getId();
    if (idMap[oldId]) continue;
    var fName = f.getName();
    if (destByName[fName]) {
      idMap[oldId] = destByName[fName];
      continue;
    }
    var copied = f.makeCopy(fName, destFolder);
    if (allowPublic) {
      try { copied.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (swErr) { swallow_('COPY_ARCHIVE_PHOTOS.share', swErr); }
    }
    idMap[oldId] = copied.getId();
    destByName[fName] = copied.getId();
    copiedNow++;
  }
  setJsonProp_('MIGR_PHOTO_ID_MAP_JSON', idMap);

  var oldIds = Object.keys(idMap);
  if (oldIds.length) {
    function replaceIdsInStr(str) {
      var s = String(str || '');
      if (!s) return s;
      for (var i = 0; i < oldIds.length; i++) {
        var oId = oldIds[i];
        if (s.indexOf(oId) >= 0) {
          s = s.split(oId).join(idMap[oId]);
        }
      }
      return s;
    }
    ['Чек-листы', 'Поломки', 'Медиафайлы'].forEach(function (shName) {
      var sh = ss.getSheetByName(shName);
      if (!sh || sh.getLastRow() <= 1) return;
      var vals = sh.getDataRange().getValues();
      for (var r = 1; r < vals.length; r++) {
        for (var c = 0; c < vals[r].length; c++) {
          var cur = vals[r][c];
          if (typeof cur !== 'string' || cur.length < 15 || cur.length > 49500) continue;
          if (cur.indexOf('drive.google.com') < 0 && cur.indexOf('docs.google.com') < 0) continue;
          var nextV = replaceIdsInStr(cur);
          if (nextV !== cur && nextV.length <= 50000) {
            sh.getRange(r + 1, c + 1).setValue(nextV);
          }
        }
      }
    });
    var rawCashMeta = props.getProperty('COFFEE_CASH_META_JSON');
    if (rawCashMeta) {
      var nextCashMeta = replaceIdsInStr(rawCashMeta);
      if (nextCashMeta !== rawCashMeta) props.setProperty('COFFEE_CASH_META_JSON', nextCashMeta);
    }
    bumpDataRev_();
  }

  var res = { ok: true, copiedNow: copiedNow, totalMapped: oldIds.length, hasMore: hasMore, destFolderId: destFolder.getId() };
  try { Logger.log('COPY_ARCHIVE_PHOTOS_TO_MY_DRIVE: ' + JSON.stringify(res)); } catch (swErr) { swallow_('COPY_ARCHIVE_PHOTOS.log', swErr); }
  return res;
}

function DISABLE_ALL_TRIGGERS_ON_OLD_COPY() {
  var triggers = ScriptApp.getProjectTriggers();
  var removed = 0;
  triggers.forEach(function (t) {
    try { ScriptApp.deleteTrigger(t); removed++; } catch (swErr) { swallow_('DISABLE_ALL_TRIGGERS_ON_OLD_COPY', swErr); }
  });
  PropertiesService.getScriptProperties().setProperty('AUTOPILOT_ENABLED', '0');
  var res = { ok: true, removedTriggers: removed, autopilotEnabled: '0' };
  try { Logger.log('DISABLE_ALL_TRIGGERS_ON_OLD_COPY: ' + JSON.stringify(res)); } catch (swErr) { swallow_('DISABLE_ALL_TRIGGERS_ON_OLD_COPY.log', swErr); }
  return res;
}
