import model from './model.js';

// Серверный сбор лент для общей истории (S1+): фиксированный канонический
// состав официальных RSS-лент (UN News, BBC World), запрос напрямую с сервера
// с таймаутом, чистый XML-парсер RSS 2.0 и оркестрация с инъекцией fetch для
// тестов. Условного добора сторонних источников (Reddit/AllOrigins/rss2json)
// нет: состав постоянный, а отказ ленты виден в поле sources/complete.
// События нормализуются через model.normalizeEvent (схема v1, precision/availableAt).

export const SERVER_RSS_ENDPOINTS = [
  {
    labelKey: 'feed.label.un',
    label: 'UN News',
    url: 'https://news.un.org/feed/subscribe/ru/news/all/rss.xml'
  },
  {
    labelKey: 'feed.label.bbc',
    label: 'BBC World',
    url: 'https://feeds.bbci.co.uk/news/world/rss.xml'
  }
];

// Декодирование XML/HTML-сущностей в обычный текст.
function decodeXmlEntities(text) {
  return String(text)
    .replace(/&#x([0-9a-fA-F]+);/g, (m, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m;
    })
    .replace(/&#(\d+);/g, (m, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m;
    })
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&');
}

// Текст узла с учётом CDATA: секции CDATA не декодируются как сущности.
function decodeXmlText(raw) {
  const s = typeof raw === 'string' ? raw : '';
  let out = '';
  let last = 0;
  const re = /<!\[CDATA\[([\s\S]*?)\]\]>/g;
  let m;
  while ((m = re.exec(s)) !== null) {
    out += decodeXmlEntities(s.slice(last, m.index)) + m[1];
    last = m.index + m[0].length;
  }
  out += decodeXmlEntities(s.slice(last));
  return out;
}

function extractTag(block, tag) {
  const re = new RegExp('<' + tag + '(?:\\s[^>]*)?>([\\s\\S]*?)<\\/' + tag + '>', 'i');
  const m = re.exec(block);
  return m ? m[1] : '';
}

function extractLinkHref(block) {
  const m = /<link\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>/i.exec(block);
  return m ? decodeXmlEntities(m[1]) : '';
}

function stripHtml(text) {
  return decodeXmlEntities(String(text).replace(/<[^>]*>?/gm, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

// Проверка, что ответ — именно RSS-лента (а не HTML-ошибка/заглушка).
export function isRssFeedXml(xml) {
  return typeof xml === 'string' && /<rss[\s>]/i.test(xml) && /<channel[\s>]/i.test(xml);
}

// Чистый парсер RSS 2.0 (UN News, BBC World): поля item → схема события v1.
export function parseRssXml(xml, feed, availableAt) {
  if (!isRssFeedXml(xml)) return [];
  const out = [];
  const itemRe = /<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi;
  let match;
  while ((match = itemRe.exec(xml)) !== null) {
    const block = match[1];
    const title = decodeXmlText(extractTag(block, 'title')).trim();
    if (!title) continue;
    const link = decodeXmlText(extractTag(block, 'link')).trim() || extractLinkHref(block);
    const guid = decodeXmlText(extractTag(block, 'guid')).trim();
    const pubDate = decodeXmlText(extractTag(block, 'pubDate')).trim();
    const description = decodeXmlText(extractTag(block, 'description'));
    const raw = {
      id: 'rss:' + String(guid || link || title).slice(0, 300),
      title: title,
      summary: stripHtml(description).slice(0, 400),
      sourceKey: feed.labelKey,
      source: feed.label || feed.labelKey,
      publishedAt: pubDate || null,
      availableAt,
      link: link || ''
    };
    const ev = model.normalizeEvent(raw, { availableAt });
    if (ev) out.push(ev);
  }
  return out;
}

export const SERVER_FETCH_TIMEOUT_MS = 8000;

// Один GET с таймаутом: зависший внешний источник прерывается. Планировщик
// Netlify убивает функцию через 30 с, поэтому RSS опрашиваются параллельно.
async function httpGetText(fetchImpl, url, timeoutMs) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const resp = await fetchImpl(url, { signal: ctrl.signal });
    if (!resp || !resp.ok) return null;
    return typeof resp.text === 'function' ? await resp.text() : null;
  } finally {
    clearTimeout(timer);
  }
}

// Статусы источников: ok (есть события) | empty (лента пуста) | failed
// (сеть/HTTP/не RSS). complete = true только если все канонические ленты дали
// события; частичный сбор не подменяется другим источником.
export async function fetchServerFeedEvents({
  fetchImpl = fetch,
  now = () => new Date().toISOString(),
  timeoutMs = SERVER_FETCH_TIMEOUT_MS,
  rssEndpoints = SERVER_RSS_ENDPOINTS
} = {}) {
  if (typeof fetchImpl !== 'function') throw new Error('fetchImpl required');
  const availableAt = now();

  const rssResults = await Promise.all(rssEndpoints.map(async (feed) => {
    let status = 'failed';
    try {
      const text = await httpGetText(fetchImpl, feed.url, timeoutMs);
      if (typeof text === 'string' && isRssFeedXml(text)) {
        const events = parseRssXml(text, feed, availableAt);
        if (events.length > 0) return { feed, events, status: 'ok' };
        status = 'empty';
      }
    } catch (e) {
      status = 'failed';
    }
    return { feed, events: [], status };
  }));

  const items = [];
  const sourceKeys = [];
  const sources = [];
  rssResults.forEach(({ feed, events, status }) => {
    sources.push({ key: feed.labelKey, status, count: events.length });
    if (status === 'ok') {
      items.push(...events);
      sourceKeys.push(feed.labelKey);
    }
  });
  const complete = sources.length > 0 && sources.every((s) => s.status === 'ok');

  return { items, sourceKeys, sources, complete, availableAt };
}
