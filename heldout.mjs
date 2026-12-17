import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

// Прогон отложенного набора heldout-v1 (фиксированная разметка до результата).
// Запуск: node heldout.mjs [--json]

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const requireFromHere = createRequire(import.meta.url);
const model = requireFromHere(path.join(ROOT, 'model.js'));
const DEFAULT_FIXTURE = 'calibration/heldout-v1.json';

const sign = (v) => (v > 0 ? 1 : (v < 0 ? -1 : 0));

export function runHeldout(fixtureRel = DEFAULT_FIXTURE) {
  const fixturePath = path.resolve(ROOT, fixtureRel);
  if (fixturePath !== path.join(ROOT, 'calibration') &&
      !fixturePath.startsWith(path.join(ROOT, 'calibration') + path.sep)) {
    throw new Error('fixture must be inside calibration/');
  }
  const fixture = JSON.parse(fs.readFileSync(fixturePath, 'utf8'));
  const asOf = fixture.asOf || new Date().toISOString();
  const rows = fixture.cases.map((c) => {
    const item = {
      id: c.id,
      title: c.title || '',
      summary: c.summary || '',
      date: c.date,
      sourceKey: c.sourceKey,
      link: c.link || `https://example.test/heldout/${c.id}`
    };
    const article = model.analyzeArticle(item.title, item.summary);
    const assessment = model.computeThreatAssessment([item], c.asOf || asOf);
    const got = assessment.status === 'ok' ? assessment.direction : sign(article.itemDeltaSec);
    const indexSideOk = c.expectedDirection === 0
      ? (assessment.index === null || assessment.index === 50)
      : (assessment.index !== null &&
        (c.expectedDirection > 0 ? assessment.index > 50 : assessment.index < 50));
    return {
      id: c.id,
      title: c.title,
      context: c.context || '',
      expected: c.expectedDirection,
      got: got,
      status: assessment.status,
      index: assessment.index,
      delta: Number(article.itemDeltaSec.toFixed(3)),
      ok: got === c.expectedDirection,
      indexSideOk: indexSideOk
    };
  });
  const correct = rows.filter((r) => r.ok).length;
  const sideCorrect = rows.filter((r) => r.indexSideOk).length;
  return {
    version: fixture.version,
    kind: fixture.kind,
    used: true,
    total: rows.length,
    correct,
    sideCorrect,
    accuracy: rows.length ? Math.round((correct / rows.length) * 1000) / 10 : 0,
    sideAccuracy: rows.length ? Math.round((sideCorrect / rows.length) * 1000) / 10 : 0,
    rows
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const fixtureArg = process.argv.find((a) => a.startsWith('--fixture='));
  const fixtureRel = fixtureArg ? fixtureArg.slice('--fixture='.length) : DEFAULT_FIXTURE;
  const res = runHeldout(fixtureRel);
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify({ modelVersion: model.MODEL_VERSION, result: res }, null, 2));
  } else {
    console.log(`Отложенный набор [${res.kind}] (использован один раз)`);
    res.rows.forEach((r) => {
      console.log(`${r.ok && r.indexSideOk ? 'OK ' : 'BAD'} ${r.id} expected=${r.expected} got=${r.got} side=${r.indexSideOk ? 'ok' : 'BAD'} status=${r.status} index=${r.index} delta=${r.delta}  ${r.title} [${r.context}]`);
    });
    console.log(`Итого: ${res.correct}/${res.total} (${res.accuracy}%), сторона индекса ${res.sideCorrect}/${res.total} (${res.sideAccuracy}%)`);
  }
  if (res.correct !== res.total || res.sideCorrect !== res.total) process.exitCode = 1;
}
