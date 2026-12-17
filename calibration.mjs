import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

// Калибровочный прогон v0: синтетический набор направлений + грубая
// историческая разметка (только ориентир, не тексты новостей и не Bulletin).
// Использует чистый model.js через require — без DOM и inline-скрипта.
// Запуск: node calibration.mjs [--json]

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const requireFromHere = createRequire(import.meta.url);
const model = requireFromHere(path.join(ROOT, 'model.js'));
const fixtures = [
  { file: 'cases.json', label: 'synthetic' },
  { file: 'historical.json', label: 'historical' }
];

const sign = (value) => (value > 0 ? 1 : (value < 0 ? -1 : 0));

function runFixture(entry) {
  const fixturePath = path.join(ROOT, 'calibration', entry.file);
  const fixture = JSON.parse(fs.readFileSync(fixturePath, 'utf8'));
  const asOf = fixture.asOf || new Date().toISOString();
  const rows = fixture.cases.map((c) => {
    const title = c.title || '';
    const summary = c.summary || '';
    const article = model.analyzeArticle(title, summary);
    const item = {
      id: c.id,
      title,
      summary,
      date: c.date,
      sourceKey: c.sourceKey,
      link: c.link || `https://example.test/calibration/${c.id}`
    };
    const caseAsOf = c.asOf || asOf;
    const assessment = model.computeThreatAssessment([item], caseAsOf);
    const gotDirection = assessment.status === 'ok'
      ? assessment.direction
      : sign(article.itemDeltaSec);
    const ok = gotDirection === c.expectedDirection;
    return {
      id: c.id,
      title,
      context: c.context || '',
      expected: c.expectedDirection,
      got: gotDirection,
      status: assessment.status,
      category: article.category || 'unknown',
      index: assessment.index,
      delta: Number(article.itemDeltaSec.toFixed(3)),
      ok
    };
  });
  const total = rows.length;
  const correct = rows.filter((r) => r.ok).length;
  const statusCounts = { ok: 0, insufficient_data: 0, no_data: 0 };
  const categoryCounts = {};
  rows.forEach((r) => {
    if (statusCounts[r.status] !== undefined) statusCounts[r.status]++;
    const cat = r.category || 'unknown';
    categoryCounts[cat] = (categoryCounts[cat] || 0) + 1;
  });
  return {
    label: entry.label,
    kind: fixture.kind,
    asOf,
    rows,
    metrics: {
      total,
      correct,
      accuracy: total ? Math.round((correct / total) * 1000) / 10 : 0,
      escalation: rows.filter((r) => r.expected === 1).length,
      deescalation: rows.filter((r) => r.expected === -1).length,
      neutral: rows.filter((r) => r.expected === 0).length,
      statuses: statusCounts,
      categories: categoryCounts
    }
  };
}

const results = fixtures.map(runFixture);

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ version: 1, modelVersion: model.MODEL_VERSION, results }, null, 2));
} else {
  for (const res of results) {
    console.log(`Калибровка v0 [${res.label}] (${res.kind}), asOf=${res.asOf}`);
    for (const r of res.rows) {
      const mark = r.ok ? 'OK ' : 'BAD';
      const ctx = r.context ? `  [${r.context}]` : '';
      console.log(`${mark} ${r.id} expected=${r.expected} got=${r.got} status=${r.status} index=${r.index} delta=${r.delta}  ${r.title}${ctx}`);
    }
    const m = res.metrics;
    console.log(`Итого [${res.label}]: ${m.correct}/${m.total} (${m.accuracy}%); эскалация ${m.escalation}, разрядка ${m.deescalation}, нейтральные ${m.neutral}; статусы ok=${m.statuses.ok}, insufficient=${m.statuses.insufficient_data}, no_data=${m.statuses.no_data}; категории ${JSON.stringify(m.categories)}`);
  }
}

if (results.some((r) => r.metrics.correct !== r.metrics.total)) process.exitCode = 1;
