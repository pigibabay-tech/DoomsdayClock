import model from './model.js';

// Серверный сбор лент для общей истории (S1+): чистые парсеры RSS-ответов
// rss2json и Reddit + оркестрация fetch с инъекцией для тестов. События
// нормализуются через model.normalizeEvent (схема v1, precision/availableAt).
// Статический import model.js — чтобы модель попала в Netlify-бандл функции.

export const SERVER_RSS_ENDPOINTS = [
  {
    labelKey: 'feed.label.un',
    label: 'UN News',
    url: 'https://api.rss2json.com/v1/api.json?rss_url=https%3A%2F%2Fnews.un.org%2Ffeed%2Fsubscribe%2Fru%2Fnews%2Fall%2Frss.xml'
  },
  {
    labelKey: 'feed.label.bbc',
    label: 'BBC World',
    url: 'https://api.rss2json.com/v1/api.json?rss_url=https%3A%2F%2Ffeeds.bbci.co.uk%2Fnews%2Fworld%2Frss.xml'
  }
];

export const SERVER_REDDIT_DIRECT_URL = 'https://www.reddit.com/r/worldnews/hot.json?limit=25';
export const SERVER_REDDIT_PROXY_URL = 'https://api.allorigins.win/get?url=' +
  encodeURIComponent(SERVER_REDDIT_DIRECT_URL);

export function parseRss2JsonPayload(data, feed, availableAt) {
  if (!data || data.status !== 'ok' || !Array.isArray(data.items)) return [];
  const out = [];
  data.items.forEach((item) => {
    if (!item || !item.title) return;
    const raw = {
      id: 'rss:' + String(item.guid || item.link || item.title).slice(0, 300),
      title: String(item.title).trim(),
      summary: String(item.description || '').replace(/<[^>]*>?/gm, '').slice(0, 400),
      sourceKey: feed.labelKey,
      source: (data.feed && data.feed.title) || feed.label || feed.labelKey,
      publishedAt: item.pubDate || null,
      availableAt,
      link: item.link || ''
    };
    const ev = model.normalizeEvent(raw, { availableAt });
    if (ev) out.push(ev);
  });
  return out;
}

export function parseRedditPayload(data, availableAt) {
  if (!data || !data.data || !Array.isArray(data.data.children)) return [];
  const out = [];
  data.data.children.forEach((child) => {
    const p = child && child.data;
    if (!p || p.stickied || !p.title) return;
    const createdMs = Number(p.created_utc) * 1000;
    const raw = {
      id: 'reddit:' + String(p.id || p.name || ''),
      title: String(p.title).trim(),
      summary: p.selftext || '',
      sourceKey: 'feed.label.reddit',
      source: 'Reddit r/worldnews',
      publishedAt: Number.isFinite(createdMs) ? new Date(createdMs).toISOString() : null,
      availableAt,
      link: p.url || (p.permalink ? 'https://www.reddit.com' + p.permalink : '')
    };
    const ev = model.normalizeEvent(raw, { availableAt });
    if (ev) out.push(ev);
  });
  return out;
}

export const SERVER_FETCH_TIMEOUT_MS = 8000;

// Один GET с таймаутом: зависший внешний источник прерывается. Планировщик
// Netlify убивает функцию через 30 с, поэтому RSS опрашиваются параллельно, а
// таймаут подобран так, чтобы даже худший путь (RSS + AllOrigins + прямой
// Reddit) укладывался в бюджет.
async function httpGetJson(fetchImpl, url, timeoutMs) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const resp = await fetchImpl(url, { signal: ctrl.signal });
    if (!resp || !resp.ok) return null;
    return await resp.json();
  } finally {
    clearTimeout(timer);
  }
}

// Reddit как резервный источник: сначала CORS-шлюз AllOrigins, затем прямое
// обращение. Возвращает события и ключ источника либо пустой результат.
async function fetchRedditEvents(fetchImpl, availableAt, timeoutMs, redditProxyUrl, redditDirectUrl) {
  try {
    const wrapper = await httpGetJson(fetchImpl, redditProxyUrl, timeoutMs);
    if (wrapper && wrapper.contents) {
      const events = parseRedditPayload(JSON.parse(wrapper.contents), availableAt);
      if (events.length > 0) return { items: events, key: 'feed.proxy' };
    }
  } catch (e) {}
  try {
    const data = await httpGetJson(fetchImpl, redditDirectUrl, timeoutMs);
    const events = parseRedditPayload(data, availableAt);
    if (events.length > 0) return { items: events, key: 'feed.direct' };
  } catch (e) {}
  return { items: [], key: null };
}

export async function fetchServerFeedEvents({
  fetchImpl = fetch,
  now = () => new Date().toISOString(),
  timeoutMs = SERVER_FETCH_TIMEOUT_MS,
  rssEndpoints = SERVER_RSS_ENDPOINTS,
  redditDirectUrl = SERVER_REDDIT_DIRECT_URL,
  redditProxyUrl = SERVER_REDDIT_PROXY_URL
} = {}) {
  if (typeof fetchImpl !== 'function') throw new Error('fetchImpl required');
  const availableAt = now();
  const items = [];
  const sourceKeys = [];

  // Все RSS-ленты опрашиваются параллельно: у планировщика Netlify жёсткий
  // лимит 30 с, а последовательные запросы с индивидуальным таймаутом могли бы
  // его превысить. Порядок сохраняем по исходному списку лент.
  const rssResults = await Promise.all(rssEndpoints.map(async (feed) => {
    try {
      const data = await httpGetJson(fetchImpl, feed.url, timeoutMs);
      return { feed, events: parseRss2JsonPayload(data, feed, availableAt) };
    } catch (e) {
      // один упавший источник не должен ломать остальные
      return { feed, events: [] };
    }
  }));

  let covered = 0;
  for (const { feed, events } of rssResults) {
    if (events.length > 0) {
      items.push(...events);
      sourceKeys.push(feed.labelKey);
      covered++;
    }
  }

  // Reddit — резерв, причём только при полном провале RSS. Частичный добор
  // намеренно НЕ делается: добавление пачки Reddit из-за сбоя одной ленты
  // скакало бы индекс часов и делало общую историю нестабильной (см.
  // ограничения в QA-REPORT.md).
  if (covered === 0) {
    const reddit = await fetchRedditEvents(
      fetchImpl, availableAt, timeoutMs, redditProxyUrl, redditDirectUrl
    );
    if (reddit.items.length > 0) {
      items.push(...reddit.items);
      sourceKeys.push(reddit.key);
    }
  }

  return { items, sourceKeys, availableAt };
}
