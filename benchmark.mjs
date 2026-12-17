import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

// Бенчмарк на тех же метках направления, что и calibration.mjs: словарная
// модель против наивных базовых линий. Метки свои (синтетика + грубая
// историческая разметка), не «экспертные» и не Bulletin. Запуск: node benchmark.mjs
// [--json]

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const requireFromHere = createRequire(import.meta.url);
const model = requireFromHere(path.join(ROOT, 'model.js'));

const FIXTURES = [
  { file: 'cases.json', label: 'synthetic' },
  { file: 'historical.json', label: 'historical' }
];

const THREAT_WORDS = [
  'удар', 'обстрел', 'война', 'атака', 'наступление', 'мобилизация', 'испытание',
  'блокада', 'разрыв', 'эпидемия', 'вирус', 'утечка', 'пожар', 'засуха',
  'кибератака', 'теракт', 'ядерн', 'конфликт', 'вторжение', 'аннексия'
];
const CALM_WORDS = [
  'мир', 'перемири', 'отвод', 'вывод войск', 'прекращ', 'разоруж', 'инспекц',
  'соглашен', 'вакцин', 'снижение', 'моратор', 'пакт', 'локализац', 'переговор'
];

function sign(value) {
  return value > 0 ? 1 : (value < 0 ? -1 : 0);
}

function textOf(c) {
  return ((c.title || '') + ' ' + (c.summary || '')).toLowerCase();
}

function majorityClass(expectedList) {
  const counts = new Map();
  expectedList.forEach((v) => counts.set(v, (counts.get(v) || 0) + 1));
  let best = 0;
  let bestCount = -1;
  [1, -1, 0].forEach((v) => {
    const n = counts.get(v) || 0;
    if (n > bestCount) {
      best = v;
      bestCount = n;
    }
  });
  return best;
}

function lexiconPredict(c) {
  const text = textOf(c);
  let score = 0;
  THREAT_WORDS.forEach((w) => { if (text.indexOf(w) >= 0) score++; });
  CALM_WORDS.forEach((w) => { if (text.indexOf(w) >= 0) score--; });
  return sign(score);
}

function dictionaryPredict(c, fixtureAsOf) {
  const item = {
    id: c.id,
    title: c.title || '',
    summary: c.summary || '',
    date: c.date,
    sourceKey: c.sourceKey,
    link: c.link || `https://example.test/benchmark/${c.id}`
  };
  const assessment = model.computeThreatAssessment([item], c.asOf || fixtureAsOf);
  if (assessment.status === 'ok') return assessment.direction;
  const article = model.analyzeArticle(item.title, item.summary);
  return sign(article.itemDeltaSec);
}

function scorePredictions(rows, predictions) {
  const total = rows.length;
  const correct = rows.filter((r, i) => predictions[i] === r.expected).length;
  const byClass = { '1': { total: 0, correct: 0 }, '-1': { total: 0, correct: 0 }, '0': { total: 0, correct: 0 } };
  rows.forEach((r, i) => {
    const bucket = byClass[String(r.expected)];
    bucket.total++;
    if (predictions[i] === r.expected) bucket.correct++;
  });
  return {
    total,
    correct,
    accuracy: total ? Math.round((correct / total) * 1000) / 10 : 0,
    byClass
  };
}

export function runBenchmark() {
  const fixtures = FIXTURES.map((entry) => {
    const fixture = JSON.parse(fs.readFileSync(path.join(ROOT, 'calibration', entry.file), 'utf8'));
    const asOf = fixture.asOf || new Date().toISOString();
    const rows = fixture.cases.map((c) => ({ id: c.id, expected: c.expectedDirection, raw: c }));
    const expectedList = rows.map((r) => r.expected);
    const majority = majorityClass(expectedList);
    const predictions = {
      'dictionary-model': rows.map((r) => dictionaryPredict(r.raw, asOf)),
      'majority-class': rows.map(() => majority),
      'always-escalation': rows.map(() => 1),
      'always-deescalation': rows.map(() => -1),
      'always-neutral': rows.map(() => 0),
      'lexicon-simple': rows.map((r) => lexiconPredict(r.raw))
    };
    const models = {};
    Object.keys(predictions).forEach((name) => {
      models[name] = scorePredictions(rows, predictions[name]);
    });
    return {
      label: entry.label,
      kind: fixture.kind || entry.label,
      asOf,
      total: rows.length,
      majorityClass: majority,
      models
    };
  });

  const modelNames = Object.keys(fixtures[0].models);
  const overall = {};
  modelNames.forEach((name) => {
    let total = 0;
    let correct = 0;
    fixtures.forEach((f) => {
      total += f.models[name].total;
      correct += f.models[name].correct;
    });
    overall[name] = {
      total,
      correct,
      accuracy: total ? Math.round((correct / total) * 1000) / 10 : 0
    };
  });

  return {
    version: 1,
    modelVersion: model.MODEL_VERSION,
    note: 'Свои метки направления (синтетика + грубая история); не вероятностный прогноз и не Bulletin.',
    fixtures,
    overall
  };
}

export function formatBenchmark(result) {
  const lines = [];
  lines.push(`Бенчмарк моделей (modelVersion=${result.modelVersion})`);
  lines.push(result.note);
  result.fixtures.forEach((f) => {
    lines.push('');
    lines.push(`[${f.label}] ${f.total} кейсов, majority=${f.majorityClass}`);
    Object.keys(f.models).forEach((name) => {
      const m = f.models[name];
      lines.push(`  ${name.padEnd(20)} ${m.correct}/${m.total} (${m.accuracy}%)`);
    });
  });
  lines.push('');
  lines.push('Итого по всем меткам:');
  Object.keys(result.overall).forEach((name) => {
    const m = result.overall[name];
    lines.push(`  ${name.padEnd(20)} ${m.correct}/${m.total} (${m.accuracy}%)`);
  });
  return lines.join('\n');
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const result = runBenchmark();
  if (process.argv.includes('--json')) console.log(JSON.stringify(result, null, 2));
  else console.log(formatBenchmark(result));
}
