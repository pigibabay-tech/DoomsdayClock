import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

// Общий Node-харнес: вытаскивает inline-скрипт из index.html в изолированный
// vm-контекст с минимальными заглушками браузера. Используется тестами и
// калибровочным прогоном; сеть и таймеры интерфейса не запускаются.

export const ROOT = path.dirname(fileURLToPath(import.meta.url));
export const HTML_PATH = path.join(ROOT, 'index.html');

function createStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(String(key), String(value)); },
    removeItem: (key) => { map.delete(key); },
    clear: () => { map.clear(); }
  };
}

export function loadModel() {
  const html = fs.readFileSync(HTML_PATH, 'utf8');
  const modelPath = path.join(ROOT, 'model.js');
  const modelSource = fs.readFileSync(modelPath, 'utf8');
  const scripts = Array.from(html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g))
    .map((m) => m[1]);
  const source = scripts.find((s) => s.includes('function recomputeClock'));
  assert.ok(source, 'в index.html должен быть inline-скрипт с recomputeClock');

  const storage = createStorage();
  const sandbox = {
    console,
    URL,
    URLSearchParams,
    setTimeout,
    clearTimeout,
    AbortController,
    AbortSignal,
    Blob: globalThis.Blob,
    localStorage: storage,
    navigator: { language: 'ru', languages: ['ru'] },
    fetch: async () => {
      throw new Error('network disabled in model tests');
    }
  };
  sandbox.window = sandbox;
  sandbox.window.location = { search: '', protocol: 'https:' };
  sandbox.window.addEventListener = () => {};
  sandbox.document = {
    documentElement: {},
    getElementById: () => null,
    querySelectorAll: () => [],
    querySelector: () => null
  };

  vm.createContext(sandbox);
  vm.runInContext(modelSource, sandbox, { filename: 'model.js' });
  vm.runInContext(source, sandbox, { filename: 'index.html#inline-script' });

  const evaluate = (code) => vm.runInContext(code, sandbox);
  return {
    analyzeArticle: sandbox.analyzeArticle,
    computeClock: sandbox.computeClock,
    scenarioSeconds: sandbox.scenarioSeconds,
    scenarioItems: sandbox.scenarioItems,
    sourceWeight: sandbox.sourceWeight,
    snapshotFromClockResult: sandbox.snapshotFromClockResult,
    appendHistorySnapshot: sandbox.appendHistorySnapshot,
    sanitizeHistory: sandbox.sanitizeHistory,
    mergeNewsItems: sandbox.mergeNewsItems,
    normalizeEvent: sandbox.normalizeEvent,
    normalizeEvents: sandbox.normalizeEvents,
    normalizeEventTime: sandbox.normalizeEventTime,
    buildCrisisStates: sandbox.buildCrisisStates,
    newsDateLabel: sandbox.newsDateLabel,
    newsAgeDays: sandbox.newsAgeDays,
    defconLevelForIndex: sandbox.defconLevelForIndex,
    computeThreatAssessment: sandbox.computeThreatAssessment,
    assessmentFromClockResult: sandbox.assessmentFromClockResult,
    computeThreatTrend: sandbox.computeThreatTrend,
    constants: evaluate(`({
      BASE_SECONDS, ITEM_DELTA_CAP, ITEM_DELTA_SOFT, NEWS_HALF_LIFE_DAYS,
      CLOCK_SOFTNESS, RANGE_TOWARD, RANGE_AWAY, CONFIDENCE_ITEMS,
      SIGNIFICANT_DELTA, SOURCE_WEIGHT_DEFAULT, MODEL_VERSION
    })`),
    scenarioKeys: evaluate('Object.keys(SCENARIOS)'),
    scenario: (key) => evaluate(`SCENARIOS[${JSON.stringify(key)}]`),
    evaluate
  };
}
