'use strict';

/* Общий контракт оценки новостей языковой моделью: промпт, нормализация
 * ответа, список категорий и язык причины. Используется и ИИ-посредником
 * (ai-proxy/netlify/functions/score.js), и серверным скорером планового
 * снимка (server-ai.mjs), чтобы клиент, прокси и сервер понимали ответ
 * одинаково. */

const DEFAULT_AI_API_URL = 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';
const DEFAULT_AI_MODEL = 'gemini-3.5-flash-lite';
const MAX_ITEMS = 12;
const AI_CATEGORIES = ['nuclear', 'conflict', 'climate', 'technology', 'biology'];
const REASON_LANGS = ['ru', 'en', 'zh'];

const REASON_LANG_LABELS = {
  ru: 'русском',
  en: 'английском',
  zh: 'китайском (упрощённом)'
};

function sanitizeLang(value) {
  const raw = String(value === null || value === undefined ? '' : value).trim().toLowerCase();
  const short = raw.split(/[-_]/)[0];
  return REASON_LANGS.indexOf(short) >= 0 ? short : 'ru';
}

function buildSystemPrompt(lang) {
  const langCode = sanitizeLang(lang);
  const reasonLang = REASON_LANG_LABELS[langCode] || REASON_LANG_LABELS.ru;
  return [
    'Ты — аналитик глобальной безопасности. Для каждой новости оцени, приближает ли',
    'она катастрофу цивилизации (по смыслу Часов Судного дня). Текст может быть на',
    'русском или английском — оценивай смысл, а не слова.',
    '',
    'Отвечай СТРОГО JSON, без markdown и без пояснений вокруг:',
    '{"results":[{"id":"<id из запроса>","score":<целое от -5 до 5>,"direction":<-1|0|1>,"magnitude":<0..1>,"confidence":<0..1>,"category":"nuclear|conflict|climate|technology|biology|null","eventKey":"<стабильный ключ события или null>","resolves":"<ключ закрываемого кризиса или null>","reason":"<до 12 слов на ' + reasonLang + ' языке>"}]}',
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
    '-1..2 — умеренная разрядка: заключённое перемирие или прекращение огня, инспекции,',
    'отвод части войск, освобождение заложников, конкретные гуманитарные шаги;',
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
    '1. Оценивай только свершившееся событие, а не намерение, мнение или призыв.',
    '   «может», «возможно», «обсуждается», «рассматривается», «планируется», «грозит»,',
    '   «предупреждает», «призывает», «требует», «осуждает», «предлагает», «намерен» —',
    '   это ещё не событие: score 0, direction 0. «Объявлено о начале» — это начало.',
    '2. Просто переговоры, консультации или саммит без заключённого соглашения, отчёты и',
    '   заявления, обычная гуманитарная помощь, судебные процессы, политические и бытовые',
    '   новости — 0, не разрядка и не эскалация. Разрядка — только конкретный свершившийся',
    '   шаг: подписанное соглашение, прекращение огня, отвод/вывод войск, снятие санкций,',
    '   блокады или боеготовности, освобождение заложников, запрет/мораторий, инспекция.',
    '3. Учитывай масштаб: число жертв, охват, уровень угрозы. Один пострадавший и сотни —',
    '   разные оценки.',
    '4. Если новость двусмысленна — ставь меньшую по модулю оценку, вплоть до 0.',
    '5. category — вектор угрозы; если новость не про угрозы, category = null.',
    '6. reason — очень кратко, на ' + reasonLang + ' языке, без кавычек и переводов строк.',
    '7. Ответь на ВСЕ id из запроса, ничего не пропускай и не добавляй лишних.'
  ].join('\n');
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
  const allowedCats = AI_CATEGORIES;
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

module.exports = {
  DEFAULT_AI_API_URL,
  DEFAULT_AI_MODEL,
  MAX_ITEMS,
  AI_CATEGORIES,
  REASON_LANGS,
  sanitizeLang,
  buildSystemPrompt,
  extractJson,
  normalizeAiResults
};
