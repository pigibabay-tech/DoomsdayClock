/* Netlify Function: посредник между сайтом «Часы Судного дня» и языковой моделью.
 *
 * Зачем он нужен: сайт статический, спрятать ключ в странице нельзя — его
 * увидит любой. Поэтому ключ живёт здесь, в переменных окружения Netlify,
 * наружу не выходит. Сайт зовёт только эту функцию.
 *
 * Что даёт посредник помимо ключа:
 *   - ограничение по домену (CORS): отвечаем только нашему сайту;
 *   - лимит на посетителя (IP) в сутки — выжечь квоту не получится;
 *   - запрос к модели идёт «из-за бугра», поэтому движок может быть любым,
 *     включая сервисы, недоступные из России напрямую.
 *
 * Переменные окружения (Netlify → Site settings → Environment variables):
 *   AI_API_KEY      — ключ модели (обязательно)
 *   AI_API_URL      — адрес OpenAI-совместимого chat/completions
 *                     (по умолчанию Gemini: https://generativelanguage.googleapis.com/v1beta/openai/chat/completions)
 *   AI_MODEL        — имя модели (по умолчанию gemini-3.5-flash-lite)
 *   ALLOWED_ORIGINS — через запятую, по умолчанию наш GitHub Pages
 *   PER_IP_DAILY    — лимит запросов с одного IP в сутки (по умолчанию 60)
 */

const contract = require('../../../ai-contract.cjs');

const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || 'https://pigibabay-tech.github.io')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const API_URL = process.env.AI_API_URL || contract.DEFAULT_AI_API_URL;
const API_KEY = process.env.AI_API_KEY || '';
const MODEL = process.env.AI_MODEL || contract.DEFAULT_AI_MODEL;
const PER_IP_DAILY = parseInt(process.env.PER_IP_DAILY || '60', 10);
const GLOBAL_DAILY = parseInt(process.env.GLOBAL_DAILY || '200', 10);
const MAX_ITEMS = contract.MAX_ITEMS;

const SYSTEM_PROMPT = contract.buildSystemPrompt('ru');

function corsHeaders(origin) {
  const allow = ALLOWED_ORIGINS.indexOf(origin) >= 0 ? origin : ALLOWED_ORIGINS[0];
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin'
  };
}

function reply(statusCode, body, origin) {
  return {
    statusCode: statusCode,
    headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8' }, corsHeaders(origin || '')),
    body: JSON.stringify(body)
  };
}

// Лимиты: общий суточный (защищает квоту движка от толпы посетителей)
// и отдельный на IP. Если хранилище недоступно — не блокируем.
async function checkLimits(ip) {
  try {
    const { getStore } = require('@netlify/blobs');
    const store = getStore('ai-ratelimit');
    const day = new Date().toISOString().slice(0, 10);

    const gKey = 'global:' + day;
    const gCur = parseInt((await store.get(gKey)) || '0', 10);
    if (gCur >= GLOBAL_DAILY) return { ok: false, reason: 'global_limit' };

    const iKey = day + ':' + ip;
    const iCur = parseInt((await store.get(iKey)) || '0', 10);
    if (iCur >= PER_IP_DAILY) return { ok: false, reason: 'ip_limit' };

    await store.set(gKey, String(gCur + 1));
    await store.set(iKey, String(iCur + 1));
    return { ok: true };
  } catch (e) {
    return { ok: true };
  }
}

// Промпт, разбор JSON и нормализация ответа — общий контракт ai-contract.cjs
// (тот же использует серверный скорер планового снимка).
const extractJson = contract.extractJson;
const normalizeAiResults = contract.normalizeAiResults;
exports._normalizeAiResults = contract.normalizeAiResults;

exports.handler = async (event) => {
  const origin = (event.headers && (event.headers.origin || event.headers.Origin)) || '';

  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers: corsHeaders(origin), body: '' };
  }
  if (event.httpMethod !== 'POST') {
    return reply(405, { error: 'method_not_allowed' }, origin);
  }
  // Отвечаем только разрешённым источникам.
  if (origin && ALLOWED_ORIGINS.indexOf(origin) < 0) {
    return reply(403, { error: 'origin_not_allowed' }, origin);
  }
  if (!API_KEY) {
    return reply(500, { error: 'server_not_configured' }, origin);
  }

  let payload;
  try { payload = JSON.parse(event.body || '{}'); }
  catch (e) { return reply(400, { error: 'bad_json' }, origin); }

  const items = Array.isArray(payload.items) ? payload.items.slice(0, MAX_ITEMS) : [];
  if (items.length === 0) return reply(400, { error: 'no_items' }, origin);

  const ip = (event.headers && (event.headers['x-nf-client-connection-ip'] || event.headers['x-forwarded-for'])) || 'unknown';
  const limit = await checkLimits(String(ip).split(',')[0].trim());
  if (!limit.ok) {
    return reply(429, { error: 'rate_limited', reason: limit.reason }, origin);
  }

  const userPayload = items.map((it) => ({
    id: String(it.id),
    title: String(it.title || '').slice(0, 300),
    summary: String(it.summary || '').slice(0, 300)
  }));

  let modelResp;
  try {
    modelResp = await fetch(API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + API_KEY
      },
      body: JSON.stringify({
        model: MODEL,
        temperature: 0,
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: JSON.stringify({ items: userPayload }) }
        ]
      })
    });
  } catch (err) {
    return reply(502, { error: 'upstream_unreachable' }, origin);
  }

  if (!modelResp.ok) {
    const detail = await modelResp.text().catch(() => '');
    return reply(502, { error: 'upstream_error', status: modelResp.status, detail: detail.slice(0, 200) }, origin);
  }

  let data;
  try { data = await modelResp.json(); }
  catch (e) { return reply(502, { error: 'upstream_bad_json' }, origin); }

  const content = data && data.choices && data.choices[0] && data.choices[0].message
    ? data.choices[0].message.content : '';
  const parsed = extractJson(content);
  const raw = parsed && Array.isArray(parsed.results) ? parsed.results : [];

  // Нормализуем: score -5..5, direction/magnitude/confidence, eventKey/resolves.
  const results = normalizeAiResults(raw);

  if (results.length === 0) return reply(502, { error: 'no_results' }, origin);

  return reply(200, { results: results, model: MODEL }, origin);
};
