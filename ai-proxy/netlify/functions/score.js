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
 *                     (по умолчанию Mistral: https://api.mistral.ai/v1/chat/completions)
 *   AI_MODEL        — имя модели (по умолчанию mistral-small-latest)
 *   ALLOWED_ORIGINS — через запятую, по умолчанию наш GitHub Pages
 *   PER_IP_DAILY    — лимит запросов с одного IP в сутки (по умолчанию 60)
 */

const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || 'https://pigibabay-tech.github.io')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const API_URL = process.env.AI_API_URL || 'https://api.mistral.ai/v1/chat/completions';
const API_KEY = process.env.AI_API_KEY || '';
const MODEL = process.env.AI_MODEL || 'mistral-small-latest';
const PER_IP_DAILY = parseInt(process.env.PER_IP_DAILY || '60', 10);
const MAX_ITEMS = 12;

const SYSTEM_PROMPT = [
  'Ты — аналитик глобальной безопасности. Оцениваешь, приближает ли новость',
  'катастрофу цивилизации (по смыслу Часов Судного дня).',
  'Отвечай СТРОГО JSON без пояснений и без markdown:',
  '{"results":[{"id":"<id из запроса>","score":<целое от -5 до 5>,"category":"nuclear|conflict|climate|technology|biology|null","reason":"<до 12 слов>"}]}',
  'Шкала score: -5 — сильная разрядка (мир, разоружение, деэскалация),',
  '0 — нейтрально или не относится к угрозам, +5 — сильная эскалация (война,',
  'ядерный удар, катастрофа).',
  'ВАЖНО учитывай НАПРАВЛЕНИЕ события: «прекращение обстрелов», «отвод войск»,',
  '«подписание мира», «снятие блокады» — это разрядка (минус); «разрыв перемирия»,',
  '«выход из договора», «возобновление ударов» — эскалация (плюс).',
  'Учитывай масштаб: число жертв, охват, уровень угрозы.',
  'Если новость не про угрозу (спорт, шоу-бизнес, быт) — score 0, category null.',
  'reason — очень кратко, на русском.'
].join(' ');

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

// Лимит на IP в сутки. Если хранилище недоступно — не блокируем.
async function withinRateLimit(ip) {
  try {
    const { getStore } = require('@netlify/blobs');
    const store = getStore('ai-ratelimit');
    const day = new Date().toISOString().slice(0, 10);
    const key = day + ':' + ip;
    const cur = parseInt((await store.get(key)) || '0', 10);
    if (cur >= PER_IP_DAILY) return false;
    await store.set(key, String(cur + 1));
    return true;
  } catch (e) {
    return true;
  }
}

// Достаём JSON из ответа модели, даже если он обёрнут в текст.
function extractJson(text) {
  if (!text) return null;
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try { return JSON.parse(text.slice(start, end + 1)); }
  catch (e) { return null; }
}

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
  if (!(await withinRateLimit(String(ip).split(',')[0].trim()))) {
    return reply(429, { error: 'rate_limited' }, origin);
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
        response_format: { type: 'json_object' },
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

  // Нормализуем: score целое -5..5, category из списка или null.
  const allowedCats = ['nuclear', 'conflict', 'climate', 'technology', 'biology'];
  const results = raw.map((r) => {
    let score = parseInt(r.score, 10);
    if (isNaN(score)) score = 0;
    score = Math.max(-5, Math.min(5, score));
    return {
      id: String(r.id),
      s: score,
      c: allowedCats.indexOf(r.category) >= 0 ? r.category : null,
      r: String(r.reason || '').slice(0, 200)
    };
  }).filter((r) => r.id);

  if (results.length === 0) return reply(502, { error: 'no_results' }, origin);

  return reply(200, { results: results, model: MODEL }, origin);
};
