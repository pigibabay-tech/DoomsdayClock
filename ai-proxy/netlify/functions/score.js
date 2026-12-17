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

const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || 'https://pigibabay-tech.github.io')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const API_URL = process.env.AI_API_URL || 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';
const API_KEY = process.env.AI_API_KEY || '';
const MODEL = process.env.AI_MODEL || 'gemini-3.5-flash-lite';
const PER_IP_DAILY = parseInt(process.env.PER_IP_DAILY || '60', 10);
const GLOBAL_DAILY = parseInt(process.env.GLOBAL_DAILY || '200', 10);
const MAX_ITEMS = 12;

const SYSTEM_PROMPT = [
  'Ты — аналитик глобальной безопасности. Для каждой новости оцени, приближает ли',
  'она катастрофу цивилизации (по смыслу Часов Судного дня). Текст может быть на',
  'русском или английском — оценивай смысл, а не слова.',
  '',
  'Отвечай СТРОГО JSON, без markdown и без пояснений вокруг:',
  '{"results":[{"id":"<id из запроса>","score":<целое от -5 до 5>,"direction":<-1|0|1>,"magnitude":<0..1>,"confidence":<0..1>,"category":"nuclear|conflict|climate|technology|biology|null","eventKey":"<стабильный ключ события или null>","resolves":"<ключ закрываемого кризиса или null>","reason":"<до 12 слов по-русски>"}]}',
  '',
  'ПОЛЯ КОНТРАКТА:',
  'direction — направление: 1 эскалация, -1 разрядка, 0 нейтрально; знак должен',
  'совпадать со знаком score. magnitude — масштаб/тяжесть события 0..1 (не',
  'вероятность). confidence — насколько надёжно текст подтверждает событие: 0.2',
  'слух/обсуждение, 0.5 сообщение без деталей, 1 официальное подтверждение.',
  'eventKey — короткий стабильный ключ события (латиница/цифры/дефис, например',
  '"iran-nuclear-talks-2026-12") ОДИНАКОВЫЙ для разных пересказов одного события;',
  'если событие уникально и ключ не нужен — null. resolves — только для явной',
  'разрядки/закрытия: ключ (eventKey/clusterId) кризиса, который она завершает;',
  'иначе null. Не выдумывай resolves, если в тексте нет явного завершения.',
  '',
  'ШКАЛА score (влияние на глобальную безопасность):',
  '+5 — катастрофа: ядерный удар, применение ОМП, крупная война между державами;',
  '+3..4 — серьёзная эскалация: наступление, мобилизация, разрыв договора, удар с жертвами;',
  '+1..2 — умеренная эскалация: локальный конфликт, испытание ракет, крупная кибератака;',
  '0 — нейтрально, бытовое или не относится к угрозам (спорт, шоу-бизнес, экономика без угрозы);',
  '-1..2 — умеренная разрядка: переговоры, прекращение огня, инспекции, гуманитарные шаги;',
  '-3..4 — заметная разрядка: подписание мира, отвод войск, разоружение, снятие блокады;',
  '-5 — сильная разрядка: окончание крупной войны, полное разоружение.',
  '',
  'НАПРАВЛЕНИЕ важнее отдельных слов:',
  '«прекращение обстрелов», «отвод/вывод войск», «подписание мира», «снятие блокады',
  'или боеготовности», «прекращение испытаний» → разрядка (минус);',
  '«разрыв/срыв соглашения», «выход из договора», «нарушение перемирия», «возобновление',
  'ударов», «начало операции», «мобилизация» → эскалация (плюс).',
  '',
  'ПРАВИЛА:',
  '1. Различай событие и упоминание: «обсуждают возможность удара» — это не удар;',
  '   «объявлено о начале» — это начало. Оценивай то, что произошло.',
  '   Слова «может», «возможно», «обсуждается», «рассматривается», «планируется»,',
  '   «грозит», «предупреждает» — это ещё не событие: оценка должна быть около 0.',
  '2. Учитывай масштаб: число жертв, охват, уровень угрозы. Один пострадавший и сотни —',
  '   разные оценки.',
  '3. Если новость двусмысленна — ставь меньшую по модулю оценку, вплоть до 0.',
  '4. category — вектор угрозы; если новость не про угрозы, category = null.',
  '5. reason — очень кратко, по-русски, без кавычек и переводов строк.',
  '6. Ответь на ВСЕ id из запроса, ничего не пропускай и не добавляй лишних.'
].join('\n');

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

// Достаём JSON из ответа модели, даже если он обёрнут в текст.
function extractJson(text) {
  if (!text) return null;
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try { return JSON.parse(text.slice(start, end + 1)); }
  catch (e) { return null; }
}

// Нормализация ответа ИИ: score -5..5, direction/magnitude/confidence,
// eventKey/resolves, category из списка. Чистая функция — покрыта тестами.
function normalizeAiResults(raw) {
  const allowedCats = ['nuclear', 'conflict', 'climate', 'technology', 'biology'];
  const keyOf = (value, max) => {
    if (value === null || value === undefined) return null;
    const key = String(value).trim().toLowerCase().replace(/\s+/g, '-').slice(0, max);
    return key || null;
  };
  const out = [];
  const seenIds = new Set();
  (Array.isArray(raw) ? raw : []).forEach((r) => {
    if (!r || typeof r !== 'object') return;
    if (r.id === null || r.id === undefined || r.id === '') return;
    const id = String(r.id);
    if (seenIds.has(id)) return;
    seenIds.add(id);

    const scoreNum = Number(r.score);
    let score = Number.isFinite(scoreNum) ? Math.max(-5, Math.min(5, Math.round(scoreNum))) : 0;
    let direction = parseInt(r.direction, 10);
    if (direction !== -1 && direction !== 0 && direction !== 1) {
      direction = score > 0 ? 1 : (score < 0 ? -1 : 0);
    }
    // Направление и score не должны противоречить друг другу.
    if (direction > 0 && score <= 0) score = Math.max(1, Math.abs(score));
    if (direction < 0 && score >= 0) score = -Math.max(1, Math.abs(score));
    if (direction === 0) score = 0;

    const magNum = Number(r.magnitude);
    let magnitude = r.magnitude === null || r.magnitude === undefined || r.magnitude === '' || !Number.isFinite(magNum)
      ? Math.abs(score) / 5 : magNum;
    magnitude = Math.round(Math.max(0, Math.min(1, magnitude)) * 100) / 100;

    const confRaw = r.confidence;
    const confNum = confRaw === null || confRaw === undefined || confRaw === '' ? NaN : Number(confRaw);
    const confidence = Number.isFinite(confNum)
      ? Math.round(Math.max(0, Math.min(1, confNum)) * 100) / 100 : null;

    out.push({
      id: id,
      s: score,
      c: allowedCats.indexOf(r.category) >= 0 ? r.category : null,
      r: String(r.reason || '').slice(0, 200),
      dir: direction,
      mag: magnitude,
      conf: confidence,
      ek: keyOf(r.eventKey, 80),
      res: keyOf(r.resolves, 80)
    });
  });
  return out;
}
exports._normalizeAiResults = normalizeAiResults;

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
