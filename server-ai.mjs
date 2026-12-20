import { createHash } from 'node:crypto';
import contract from './ai-contract.cjs';

// Серверный ИИ-скорер планового снимка: оценивает события ленты по тому же
// контракту, что и браузерный ИИ-слой (общий промпт/нормализация в
// ai-contract.cjs), с кэшем оценок в Blobs по хэшу текста. Любая ошибка
// (нет ключа, таймаут, квота, битый ответ) — тихий откат к словарю:
// функция возвращает исходные события без исключения.

export const AI_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const AI_CACHE_MAX_ENTRIES = 500;
export const SERVER_AI_TIMEOUT_MS = 7000;
export const SERVER_AI_BUDGET_MS = 12000;
export const SERVER_AI_LANG = 'ru';

function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}

function resolveNowMs(now) {
  let raw = typeof now === 'function' ? now() : now;
  if (Object.prototype.toString.call(raw) === '[object Date]') raw = raw.getTime();
  if (typeof raw === 'string') raw = Date.parse(raw);
  return Number.isFinite(Number(raw)) ? Number(raw) : Date.now();
}

// Ключ кэша: хэш заголовка и начала описания (как в браузерном aiCacheKey,
// slice(0,200)) + язык причины, чтобы оценки разных языков не смешивались.
export function aiCacheKey(item, lang = SERVER_AI_LANG) {
  const text = String((item && item.title) || '') + '\u0000' +
    String((item && item.summary) || '').slice(0, 200);
  const digest = createHash('sha256').update(text).digest('hex').slice(0, 32);
  return digest + ':' + contract.sanitizeLang(lang);
}

const RESERVED_CACHE_KEYS = ['__proto__', 'constructor', 'prototype'];

function safeCacheKey(rawKey) {
  const key = String(rawKey).trim().slice(0, 120);
  if (!key || RESERVED_CACHE_KEYS.indexOf(key) >= 0) return null;
  return key;
}

export function sanitizeAiCache(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  Object.keys(raw).slice(0, 4000).forEach((rawKey) => {
    const entry = raw[rawKey];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return;
    if (typeof entry.s !== 'number' || !Number.isFinite(entry.s)) return;
    const key = safeCacheKey(rawKey);
    if (!key) return;
    const s = Math.max(-5, Math.min(5, Math.round(entry.s)));
    const dir = entry.dir === -1 || entry.dir === 0 || entry.dir === 1
      ? entry.dir : (s > 0 ? 1 : (s < 0 ? -1 : 0));
    const magNum = Number(entry.mag);
    const confNum = Number(entry.conf);
    const tNum = Number(entry.t);
    out[key] = {
      s: s,
      c: contract.AI_CATEGORIES.indexOf(entry.c) >= 0 ? entry.c : null,
      r: String(entry.r || '').slice(0, 200),
      dir: dir,
      mag: Number.isFinite(magNum) ? clamp01(magNum) : Math.abs(s) / 5,
      conf: typeof entry.conf === 'number' && Number.isFinite(confNum) ? clamp01(confNum) : null,
      ek: typeof entry.ek === 'string' && entry.ek ? entry.ek.slice(0, 80) : null,
      res: typeof entry.res === 'string' && entry.res ? entry.res.slice(0, 80) : null,
      t: Number.isFinite(tNum) ? tNum : 0
    };
  });
  return out;
}

export function pruneAiCache(cache, nowMs, ttlMs = AI_CACHE_TTL_MS, limit = AI_CACHE_MAX_ENTRIES) {
  if (!cache || typeof cache !== 'object' || Array.isArray(cache)) return {};
  const keys = Object.keys(cache);
  const fresh = keys.filter((rawKey) => {
    const key = safeCacheKey(rawKey);
    if (!key) return false;
    const entry = cache[rawKey];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return false;
    const t = Number(entry.t);
    return Number.isFinite(t) && t > 0 && t <= nowMs && (nowMs - t) <= ttlMs;
  });
  fresh.sort((a, b) => cache[a].t - cache[b].t);
  const kept = fresh.length > limit ? fresh.slice(fresh.length - limit) : fresh;
  const out = {};
  kept.forEach((rawKey) => {
    const key = safeCacheKey(rawKey);
    if (key) out[key] = cache[rawKey];
  });
  return out;
}

// Применяем нормализованный ответ ИИ к событию так же, как браузерный
// applyAiResultToItem: aiScore/aiCategory, direction, severity (magnitude),
// aiConfidence, eventKey, resolves. Возвращает копию события.
export function applyAiResultToEvent(item, r) {
  if (!item || !r || typeof r.s !== 'number' || !Number.isFinite(r.s)) return null;
  const out = Object.assign({}, item);
  out.aiScore = r.s;
  out.aiCategory = contract.AI_CATEGORIES.indexOf(r.c) >= 0 ? r.c : null;
  out.aiReason = String(r.r || '').slice(0, 200);
  if (r.dir === -1 || r.dir === 0 || r.dir === 1) out.direction = r.dir;
  if (typeof r.mag === 'number' && Number.isFinite(r.mag)) out.severity = clamp01(r.mag);
  out.aiConfidence = typeof r.conf === 'number' && Number.isFinite(r.conf)
    ? clamp01(r.conf) : null;
  if (r.ek) {
    out.eventKey = String(r.ek);
    out.aiEventKeySet = true;
  }
  // Закрывать кризис может только разрядка (или явный resolved).
  if (r.res && (r.dir === -1 || r.s < 0)) out.resolves = [String(r.res)];
  out.aiApplied = true;
  return out;
}

async function requestAiBatch(batch, cfg) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), cfg.timeoutMs);
  try {
    const resp = await cfg.fetchImpl(cfg.apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + cfg.apiKey
      },
      signal: ctrl.signal,
      body: JSON.stringify({
        model: cfg.model,
        temperature: 0,
        messages: [
          { role: 'system', content: contract.buildSystemPrompt(cfg.lang) },
          { role: 'user', content: JSON.stringify({ items: batch }) }
        ]
      })
    });
    if (!resp || !resp.ok) throw new Error('upstream_error');
    const data = await resp.json();
    const content = data && data.choices && data.choices[0] && data.choices[0].message
      ? data.choices[0].message.content : '';
    const parsed = contract.extractJson(content);
    const raw = parsed && Array.isArray(parsed.results) ? parsed.results : [];
    const results = contract.normalizeAiResults(raw);
    const map = {};
    results.forEach((r) => { if (r && r.id !== undefined) map[r.id] = r; });
    if (Object.keys(map).length === 0) throw new Error('no_results');
    return map;
  } finally {
    clearTimeout(timer);
  }
}

export async function scoreEventsWithAi(items, options = {}) {
  const list = Array.isArray(items) ? items : [];
  const base = { items: list, aiScored: 0, aiRequests: 0, aiUsed: false };
  if (list.length === 0) return base;

  const apiUrl = options.apiUrl || contract.DEFAULT_AI_API_URL;
  const apiKey = options.apiKey || '';
  const fetchImpl = options.fetchImpl;
  // Без ключа или сети — молча словарный режим.
  if (!apiKey || typeof fetchImpl !== 'function') return base;

  const lang = contract.sanitizeLang(options.lang || SERVER_AI_LANG);
  const model = options.model || contract.DEFAULT_AI_MODEL;
  const timeoutMs = Number.isFinite(options.timeoutMs) && options.timeoutMs > 0
    ? options.timeoutMs : SERVER_AI_TIMEOUT_MS;
  const budgetMs = Number.isFinite(options.budgetMs) && options.budgetMs > 0
    ? options.budgetMs : SERVER_AI_BUDGET_MS;
  const ttlMs = Number.isFinite(options.cacheTtlMs) && options.cacheTtlMs > 0
    ? options.cacheTtlMs : AI_CACHE_TTL_MS;
  const nowMs = resolveNowMs(options.now);

  let cache = {};
  let cacheDirty = false;
  if (typeof options.loadCache === 'function') {
    try {
      const rawCache = await options.loadCache();
      const rawCount = rawCache && typeof rawCache === 'object' && !Array.isArray(rawCache)
        ? Object.keys(rawCache).length : 0;
      cache = pruneAiCache(sanitizeAiCache(rawCache), nowMs, ttlMs, AI_CACHE_MAX_ENTRIES);
      // Истёкшие/будущие/битые/лишние записи вычищаются при любом запуске,
      // даже если новых оценок в этом тике не было.
      cacheDirty = Object.keys(cache).length !== rawCount;
    } catch (e) { cache = {}; }
  }

  const outItems = list.slice();
  const pendingByKey = new Map();
  let aiScored = 0;
  let aiRequests = 0;

  list.forEach((item, index) => {
    if (!item || typeof item !== 'object') return;
    const key = aiCacheKey(item, lang);
    const hit = cache[key];
    if (hit && Number.isFinite(hit.t) && hit.t > 0 && hit.t <= nowMs && (nowMs - hit.t) <= ttlMs) {
      const applied = applyAiResultToEvent(item, hit);
      if (applied) {
        outItems[index] = applied;
        aiScored++;
      }
      return;
    }
    if (!item.title) return;
    if (!pendingByKey.has(key)) {
      pendingByKey.set(key, {
        id: key,
        title: String(item.title).slice(0, 300),
        summary: String(item.summary || '').slice(0, 300),
        indices: []
      });
    }
    pendingByKey.get(key).indices.push(index);
  });

  const pending = Array.from(pendingByKey.values());
  const startedAt = Date.now();
  for (let i = 0; i < pending.length; i += contract.MAX_ITEMS) {
    const elapsed = Date.now() - startedAt;
    const remaining = budgetMs - elapsed;
    if (remaining <= 0) break;
    const batch = pending.slice(i, i + contract.MAX_ITEMS);
    const payload = batch.map((p) => ({ id: p.id, title: p.title, summary: p.summary }));
    let results;
    try {
      results = await requestAiBatch(payload, {
        fetchImpl: fetchImpl,
        apiUrl: apiUrl,
        apiKey: apiKey,
        model: model,
        lang: lang,
        timeoutMs: Math.min(timeoutMs, Math.max(1, remaining))
      });
    } catch (e) {
      // Тихий откат к словарю: не роняем плановый снимок из-за ИИ.
      break;
    }
    aiRequests++;
    batch.forEach((p) => {
      const r = results[p.id];
      if (!r) return;
      cache[p.id] = {
        s: r.s,
        c: r.c || null,
        r: (r.r || '').slice(0, 200),
        dir: r.dir,
        mag: r.mag,
        conf: r.conf === undefined ? null : r.conf,
        ek: r.ek || null,
        res: r.res || null,
        t: nowMs
      };
      cacheDirty = true;
      p.indices.forEach((idx) => {
        const applied = applyAiResultToEvent(list[idx], r);
        if (applied) {
          outItems[idx] = applied;
          aiScored++;
        }
      });
    });
  }

  if (cacheDirty) {
    const pruned = pruneAiCache(cache, nowMs, ttlMs, AI_CACHE_MAX_ENTRIES);
    if (typeof options.saveCache === 'function') {
      try { await options.saveCache(pruned); } catch (e) {}
    }
  }

  return { items: outItems, aiScored: aiScored, aiRequests: aiRequests, aiUsed: aiScored > 0 };
}
