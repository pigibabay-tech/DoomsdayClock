import fs from 'node:fs';
import path from 'node:path';
import { loadModel, ROOT } from './model-harness.mjs';

// Калибровочный прогон v0 по синтетическому набору направлений.
// Запуск: node calibration.mjs
// Показывает совпадение знака/статуса с ожидаемым и сводные метрики;
// реальная историческая разметка и точки Bulletin сюда будут добавляться позже.

const model = loadModel();
const fixturePath = path.join(ROOT, 'calibration', 'cases.json');
const fixture = JSON.parse(fs.readFileSync(fixturePath, 'utf8'));
const asOf = fixture.asOf || new Date().toISOString();

const sign = (value) => (value > 0 ? 1 : (value < 0 ? -1 : 0));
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
  const assessment = model.computeThreatAssessment([item], asOf);
  const gotDirection = assessment.status === 'ok'
    ? assessment.direction
    : sign(article.itemDeltaSec);
  const ok = gotDirection === c.expectedDirection;
  return {
    id: c.id,
    title,
    expected: c.expectedDirection,
    got: gotDirection,
    status: assessment.status,
    index: assessment.index,
    delta: Number(article.itemDeltaSec.toFixed(3)),
    ok
  };
});

const total = rows.length;
const correct = rows.filter((r) => r.ok).length;
const metrics = {
  total,
  correct,
  accuracy: total ? Math.round((correct / total) * 1000) / 10 : 0,
  escalation: rows.filter((r) => r.expected === 1).length,
  deescalation: rows.filter((r) => r.expected === -1).length,
  neutral: rows.filter((r) => r.expected === 0).length
};

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ asOf, kind: fixture.kind, metrics, rows }, null, 2));
} else {
  console.log(`Калибровка v0 (${fixture.kind}), asOf=${asOf}`);
  for (const r of rows) {
    const mark = r.ok ? 'OK ' : 'BAD';
    console.log(`${mark} ${r.id} expected=${r.expected} got=${r.got} status=${r.status} index=${r.index} delta=${r.delta}  ${r.title}`);
  }
  console.log(`Итого: ${correct}/${total} (${metrics.accuracy}%); эскалация ${metrics.escalation}, разрядка ${metrics.deescalation}, нейтральные ${metrics.neutral}`);
}

if (correct !== total) process.exitCode = 1;
