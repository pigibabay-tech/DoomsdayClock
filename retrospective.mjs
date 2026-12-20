import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

// Ретроспектива Bulletin MVP: грубая внешняя сверка historical.json
// (30 событий, разметка направления) с официальными точками Bulletin
// (bulletin-reference.json). Это НЕ эталон и НЕ «процент точности» модели:
// Bulletin ставит время раз в год, а события исторические и короткие.
// Использует только чистый model.js и файлы репозитория.
// Запуск: node retrospective.mjs [--json]

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const requireFromHere = createRequire(import.meta.url);
const model = requireFromHere(path.join(ROOT, 'model.js'));

const sign = (value) => (value > 0 ? 1 : (value < 0 ? -1 : 0));
const yearOf = (c) => Number(String(c.date || '').slice(0, 4));

export function runRetrospective() {
  const hist = JSON.parse(fs.readFileSync(path.join(ROOT, 'calibration', 'historical.json'), 'utf8'));
  const ref = JSON.parse(fs.readFileSync(path.join(ROOT, 'calibration', 'bulletin-reference.json'), 'utf8'));
  const points = (ref.points || []).slice().sort((a, b) => a.year - b.year);
  const cases = hist.cases || [];

  const intervals = [];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const dSec = b.secondsToMidnight - a.secondsToMidnight;
    const dir = dSec < 0 ? 1 : (dSec > 0 ? -1 : 0);
    const inInterval = cases.filter((c) => yearOf(c) >= a.year && yearOf(c) < b.year);
    intervals.push({ a, b, dSec, dir, cases: inInterval });
  }
  const coveredIntervals = intervals.filter((x) => x.cases.length > 0).length;

  let signCompared = 0;
  let signAgree = 0;
  intervals.forEach((itv) => {
    itv.cases.forEach((c) => {
      if (c.expectedDirection === 0 || itv.dir === 0) return;
      signCompared++;
      if (c.expectedDirection === itv.dir) signAgree++;
    });
  });

  const windows = {};
  [1, 3].forEach((winYears) => {
    let coveredPoints = 0;
    let compared = 0;
    let agree = 0;
    for (let i = 1; i < points.length; i++) {
      const prev = points[i - 1];
      const cur = points[i];
      const dSec = cur.secondsToMidnight - prev.secondsToMidnight;
      const bullDir = dSec < 0 ? 1 : (dSec > 0 ? -1 : 0);
      const items = cases.filter((c) => {
        const y = yearOf(c);
        return y >= prev.year - (winYears - 1) && y < cur.year;
      });
      if (items.length === 0) continue;
      coveredPoints++;
      const asOf = `${cur.year}-01-15T12:00:00.000Z`;
      const evals = items.map((c) => {
        const item = {
          id: c.id, title: c.title, summary: c.summary || '', date: c.date,
          sourceKey: c.sourceKey, link: `https://example.test/${c.id}`
        };
        const as = model.computeThreatAssessment([item], c.asOf || asOf);
        return as.direction !== 0
          ? as.direction
          : sign(model.analyzeArticle(item.title, item.summary).itemDeltaSec);
      });
      const nonNeutral = evals.filter((d) => d !== 0);
      if (nonNeutral.length === 0 || bullDir === 0) continue;
      const sum = nonNeutral.reduce((s, d) => s + d, 0);
      const modelDir = sum > 0 ? 1 : (sum < 0 ? -1 : 0);
      if (modelDir === 0) continue;
      compared++;
      if (modelDir === bullDir) agree++;
    }
    windows[winYears] = {
      coveredPoints, totalPoints: points.length - 1, compared, agree
    };
  });

  const indices = [];
  cases.forEach((c) => {
    const item = {
      id: c.id, title: c.title, summary: c.summary || '', date: c.date,
      sourceKey: c.sourceKey, link: `https://example.test/${c.id}`
    };
    const as = model.computeThreatAssessment([item], c.asOf || hist.asOf);
    if (typeof as.index === 'number' && Number.isFinite(as.index)) indices.push(as.index);
  });

  return {
    historicalCases: cases.length,
    bulletinPoints: points.length,
    intervals: intervals.length,
    coveredIntervals,
    signCompared,
    signAgree,
    windows,
    indexRange: {
      count: indices.length,
      min: indices.length ? Math.min(...indices) : null,
      max: indices.length ? Math.max(...indices) : null
    }
  };
}

export function formatRetrospective(result) {
  const lines = [];
  lines.push('Ретроспектива Bulletin MVP (ориентир, не эталон и не «процент точности»)');
  lines.push(`historical: кейсов ${result.historicalCases}; bulletin-reference: точек ${result.bulletinPoints}, интервалов ${result.intervals}`);
  lines.push(`Покрытие интервалов событиями: ${result.coveredIntervals}/${result.intervals}`);
  lines.push(`Совпадение знака «событие vs сдвиг Bulletin»: ${result.signAgree}/${result.signCompared}`);
  [1, 3].forEach((win) => {
    const w = result.windows[win];
    lines.push(`Окно ${win} год(а): точек с событиями ${w.coveredPoints}/${w.totalPoints}; сопоставимо ${w.compared}; совпадений ${w.agree}/${w.compared}`);
  });
  lines.push(`Диапазон индекса historical: ${result.indexRange.count} кейсов, min ${result.indexRange.min}, max ${result.indexRange.max}`);
  return lines.join('\n');
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const result = runRetrospective();
  if (process.argv.includes('--json')) console.log(JSON.stringify(result, null, 2));
  else console.log(formatRetrospective(result));
}
