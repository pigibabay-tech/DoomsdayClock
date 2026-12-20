/* Netlify Function: посредник между сайтом «Часы Судного дня» и языковой моделью.
 *
 * Зачем он нужен: сайт статический, спрятать ключ в странице нельзя — его
 * увидит любой. Поэтому ключ живёт здесь, в переменных окружения Netlify,
 * наружу не выходит. Сайт зовёт только эту функцию.
 *
 * Что даёт посредник помимо ключа:
 *   - разрешённые источники (Origin): POST без разрешённого Origin отклоняется;
 *   - лимит на посетителя (IP) в сутки и общий суточный потолок через
 *     атомарные условные записи Netlify Blobs; при недоступности хранилища —
 *     fail-closed (503), сайт тихо переходит на словарь;
 *   - таймаут запроса к модели (AbortController), чтобы не висеть до лимита
 *     функции;
 *   - запрос к модели идёт «из-за бугра», поэтому движок может быть любым.
 *
 * Переменные окружения (Netlify → Site settings → Environment variables):
 *   AI_API_KEY           — ключ модели (обязательно)
 *   AI_API_URL           — адрес OpenAI-совместимого chat/completions
 *                          (по умолчанию Gemini)
 *   AI_MODEL             — имя модели (по умолчанию gemini-3.5-flash-lite)
 *   ALLOWED_ORIGINS      — через запятую, по умолчанию наш GitHub Pages
 *   PER_IP_DAILY         — лимит запросов с одного IP в сутки (по умолчанию 60)
 *   GLOBAL_DAILY         — общий суточный потолок (по умолчанию 200)
 *   UPSTREAM_TIMEOUT_MS  — таймаут запроса к модели, мс (по умолчанию 8000)
 */

const net = require('net');
const contract = require('../../../ai-contract.cjs');

const RATE_LIMIT_STORE = 'ai-ratelimit';
const MAX_BODY_BYTES = 64 * 1024;
const DEFAULT_UPSTREAM_TIMEOUT_MS = 8000;
const LIMIT_RETRIES = 6;

function parseIntEnv(raw, fallback, min) {
  const n = parseInt(String(raw === undefined || raw === null ? '' : raw), 10);
  return Number.isFinite(n) && n >= min ? n : fallback;
}

function readConfig(env) {
  const e = env || {};
  const allowedOrigins = String(e.ALLOWED_ORIGINS || 'https://pigibabay-tech.github.io')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return {
    allowedOrigins: allowedOrigins,
    apiUrl: e.AI_API_URL || contract.DEFAULT_AI_API_URL,
    apiKey: e.AI_API_KEY || '',
    model: e.AI_MODEL || contract.DEFAULT_AI_MODEL,
    perIpDaily: parseIntEnv(e.PER_IP_DAILY, 60, 1),
    globalDaily: parseIntEnv(e.GLOBAL_DAILY, 200, 1),
    upstreamTimeoutMs: parseIntEnv(e.UPSTREAM_TIMEOUT_MS, DEFAULT_UPSTREAM_TIMEOUT_MS, 1)
  };
}

function isOriginAllowed(origin, config) {
  return typeof origin === 'string' && origin !== '' && config.allowedOrigins.indexOf(origin) >= 0;
}

function corsHeaders(origin, config) {
  const headers = { 'Vary': 'Origin' };
  if (isOriginAllowed(origin, config)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Methods'] = 'POST, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Content-Type';
    headers['Access-Control-Max-Age'] = '86400';
  }
  return headers;
}

function reply(statusCode, body, origin, config) {
  return {
    statusCode: statusCode,
    headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8' }, corsHeaders(origin, config)),
    body: JSON.stringify(body)
  };
}

function headerValue(headers, name) {
  if (!headers || typeof headers !== 'object') return '';
  const lower = String(name).toLowerCase();
  const key = Object.keys(headers).find((k) => String(k).toLowerCase() === lower);
  if (!key) return '';
  const value = headers[key];
  return value === null || value === undefined ? '' : String(value);
}

// IP клиента берём только из заголовка платформы Netlify
// (`x-nf-client-connection-ip`), очищая от пробелов/порта/скобок и проверяя
// формат. Произвольный `x-forwarded-for` не используем: его легко подделать
// и обойти лимит на IP. Нет валидного заголовка — общая корзина 'unknown'.
function normalizeClientIp(rawValue) {
  const first = String(rawValue || '').split(',')[0].trim();
  if (!first) return '';
  let candidate = first;
  const bracket = candidate.match(/^\[([^\]]+)\](?::\d+)?$/);
  if (bracket) candidate = bracket[1];
  else if (/^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(candidate)) candidate = candidate.split(':')[0];
  return net.isIP(candidate) ? candidate : '';
}

// Одно чтение счётчика: с ETag (условная запись) или простым get (совместимость).
async function readCounter(store, key) {
  if (typeof store.getWithMetadata === 'function') {
    // Консистентность по умолчанию (eventual): Lambda-контекст connectLambda
    // не содержит uncachedEdgeURL, нужного для strong. Атомарность инкремента
    // обеспечивает сама условная запись onlyIfNew/onlyIfMatch по ETag на сервере.
    const entry = await store.getWithMetadata(key, { type: 'text' });
    if (!entry) return { value: 0, etag: null, conditional: true };
    const parsed = parseInt(String(entry.data === undefined || entry.data === null ? '0' : entry.data), 10);
    const value = Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
    return { value: value, etag: entry.etag || null, conditional: true };
  }
  const raw = await store.get(key);
  const parsed = parseInt(String(raw === undefined || raw === null ? '0' : raw), 10);
  const value = Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  return { value: value, etag: null, conditional: false };
}

async function tryWriteCounter(store, key, next, current) {
  if (current.conditional && typeof store.set === 'function') {
    const opts = current.etag ? { onlyIfMatch: current.etag } : { onlyIfNew: true };
    const res = await store.set(key, String(next), opts);
    if (res && typeof res === 'object' && Object.prototype.hasOwnProperty.call(res, 'modified')) {
      return res.modified === true;
    }
    return true;
  }
  await store.set(key, String(next));
  return true;
}

// Атомарный инкремент счётчика: оптимистичная блокировка по ETag и повтор
// при проигранной гонке. Исчерпан лимит → { ok: false, reason: 'limit' }.
async function bumpCounter(store, key, limit) {
  for (let attempt = 0; attempt < LIMIT_RETRIES; attempt++) {
    const current = await readCounter(store, key);
    if (current.value >= limit) return { ok: false, reason: 'limit' };
    const written = await tryWriteCounter(store, key, current.value + 1, current);
    if (written) return { ok: true, value: current.value + 1 };
  }
  const contention = new Error('limit_contention');
  contention.code = 'contention';
  throw contention;
}

// Лимиты: отдельный на IP и общий суточный (по UTC-дате). Любая ошибка
// хранилища → unavailable (fail-closed), а не пропуск запроса.
async function enforceLimits(store, ip, day, config) {
  try {
    const ipResult = await bumpCounter(store, day + ':' + ip, config.perIpDaily);
    if (!ipResult.ok) return { ok: false, reason: 'ip_limit' };
    const globalResult = await bumpCounter(store, 'global:' + day, config.globalDaily);
    if (!globalResult.ok) return { ok: false, reason: 'global_limit' };
    return { ok: true };
  } catch (e) {
    // Диагностика в логах функции без секретов: почему хранилище лимитов
    // недоступно (fail-closed 503 не должен быть «немым»).
    console.warn('[score] rate limit unavailable:', e && (e.message || String(e)),
      e && e.status ? 'status=' + e.status : '', e && e.code ? 'code=' + e.code : '');
    return { ok: false, unavailable: true, reason: 'rate_limit_unavailable' };
  }
}

// Нормализация ответа ИИ — общий контракт ai-contract.cjs.
const extractJson = contract.extractJson;
const normalizeAiResults = contract.normalizeAiResults;
exports._normalizeAiResults = contract.normalizeAiResults;

function createScoreHandler(options) {
  const opts = options || {};
  const config = readConfig(opts.env || process.env);
  const fetchImpl = opts.fetchImpl || ((url, init) => fetch(url, init));
  // Lambda-совместимый CJS-обработчик (exports.handler) не получает контекст
  // Netlify Blobs автоматически: перед getStore нужен connectLambda(event)
  // (без этого getStore бросает «environment has not been configured» — так
  // было и в старой версии, где fail-open прятал проблему).
  const getStore = opts.getStore || ((event) => {
    const blobs = require('@netlify/blobs');
    if (typeof blobs.connectLambda === 'function' && event && typeof event.blobs === 'string') {
      blobs.connectLambda(event);
    }
    return blobs.getStore(RATE_LIMIT_STORE);
  });
  const now = opts.now || (() => new Date());
  const handler = async (event) => {
    const ev = event || {};
    const headers = ev.headers || {};
    const origin = headerValue(headers, 'origin');
    const method = String(ev.httpMethod || '').toUpperCase();
    const originAllowed = isOriginAllowed(origin, config);

    if (method === 'OPTIONS') {
      if (!originAllowed) return reply(403, { error: 'origin_not_allowed' }, origin, config);
      return { statusCode: 204, headers: corsHeaders(origin, config), body: '' };
    }
    if (method !== 'POST') return reply(405, { error: 'method_not_allowed' }, origin, config);
    // POST принимаем только с разрешённого Origin (CORS-заголовков чужим не даём).
    if (!originAllowed) return reply(403, { error: 'origin_not_allowed' }, origin, config);
    if (!config.apiKey) return reply(500, { error: 'server_not_configured' }, origin, config);

    const rawBody = typeof ev.body === 'string' ? ev.body : '';
    // Лимит в байтах UTF-8, а не в UTF-16 символах строки: кириллица/эмодзи
    // занимают 2–4 байта на символ.
    if (Buffer.byteLength(rawBody, 'utf8') > MAX_BODY_BYTES) {
      return reply(413, { error: 'payload_too_large' }, origin, config);
    }
    let payload;
    try { payload = JSON.parse(rawBody || '{}'); }
    catch (e) { return reply(400, { error: 'bad_json' }, origin, config); }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return reply(400, { error: 'bad_json' }, origin, config);
    }

    const rawItems = Array.isArray(payload.items) ? payload.items : [];
    if (rawItems.length === 0) return reply(400, { error: 'no_items' }, origin, config);
    if (rawItems.length > contract.MAX_ITEMS) {
      return reply(400, { error: 'bad_items', reason: 'too_many_items' }, origin, config);
    }
    // Строгая валидация: каждый элемент должен быть объектом с непустыми
    // id (строка/число) и title (строка); лишние/битые не отбрасываются молча.
    const userPayload = [];
    for (let i = 0; i < rawItems.length; i++) {
      const it = rawItems[i];
      if (!it || typeof it !== 'object' || Array.isArray(it)) {
        return reply(400, { error: 'bad_items' }, origin, config);
      }
      if (it.id === null || it.id === undefined ||
          (typeof it.id !== 'string' && typeof it.id !== 'number')) {
        return reply(400, { error: 'bad_items' }, origin, config);
      }
      const id = String(it.id).trim().slice(0, 80);
      const title = typeof it.title === 'string' ? it.title.trim().slice(0, 300) : '';
      if (!id || !title) return reply(400, { error: 'bad_items' }, origin, config);
      userPayload.push({
        id: id,
        title: title,
        summary: typeof it.summary === 'string' ? it.summary.trim().slice(0, 300) : ''
      });
    }
    const lang = contract.sanitizeLang(payload.lang);

    const ip = normalizeClientIp(headerValue(headers, 'x-nf-client-connection-ip')) || 'unknown';
    const dateRaw = now();
    const date = dateRaw instanceof Date && !isNaN(dateRaw.getTime())
      ? dateRaw : new Date(dateRaw || Date.now());
    const day = date.toISOString().slice(0, 10);

    let store = null;
    try { store = getStore(ev); } catch (e) {
      console.warn('[score] getStore failed:', e && (e.message || String(e)));
      store = null;
    }
    if (!store || (typeof store.getWithMetadata !== 'function' && typeof store.get !== 'function') ||
        typeof store.set !== 'function') {
      return reply(503, { error: 'rate_limit_unavailable' }, origin, config);
    }
    const limit = await enforceLimits(store, ip, day, config);
    if (!limit.ok) {
      if (limit.unavailable) return reply(503, { error: 'rate_limit_unavailable' }, origin, config);
      return reply(429, { error: 'rate_limited', reason: limit.reason }, origin, config);
    }

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), config.upstreamTimeoutMs);
    let modelResp;
    let data;
    try {
      modelResp = await fetchImpl(config.apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + config.apiKey
        },
        signal: ctrl.signal,
        body: JSON.stringify({
          model: config.model,
          temperature: 0,
          messages: [
            { role: 'system', content: contract.buildSystemPrompt(lang) },
            { role: 'user', content: JSON.stringify({ items: userPayload }) }
          ]
        })
      });
      if (!modelResp || !modelResp.ok) {
        const status = modelResp ? modelResp.status : 0;
        const detail = modelResp && typeof modelResp.text === 'function'
          ? await modelResp.text().catch(() => '') : '';
        // Текст ошибки upstream пишем только в лог функции, клиенту не отдаём.
        console.warn('[score] upstream error:', status, String(detail).slice(0, 500));
        return reply(502, {
          error: 'upstream_error',
          status: status
        }, origin, config);
      }
      try { data = await modelResp.json(); }
      catch (e) { return reply(502, { error: 'upstream_bad_json' }, origin, config); }
    } catch (err) {
      if (ctrl.signal.aborted) return reply(504, { error: 'upstream_timeout' }, origin, config);
      return reply(502, { error: 'upstream_unreachable' }, origin, config);
    } finally {
      clearTimeout(timer);
    }

    const content = data && data.choices && data.choices[0] && data.choices[0].message
      ? data.choices[0].message.content : '';
    const parsed = extractJson(content);
    const raw = parsed && Array.isArray(parsed.results) ? parsed.results : [];

    // Нормализуем: score -5..5, direction/magnitude/confidence, eventKey/resolves.
    const results = normalizeAiResults(raw);

    if (results.length === 0) return reply(502, { error: 'no_results' }, origin, config);

    return reply(200, { results: results, model: config.model }, origin, config);
  };
  return handler;
}

const handler = createScoreHandler();
exports.handler = handler;
exports.createScoreHandler = createScoreHandler;
