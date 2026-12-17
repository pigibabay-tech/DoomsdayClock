import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

// Слой общей истории (S1+): чистые функции контракта для серверного снимка
// и слияния локальной/общей истории. Сеть, Blobs и деплой — отдельно.

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const requireFromHere = createRequire(import.meta.url);
const model = requireFromHere(path.join(ROOT, 'model.js'));

export const SHARED_HISTORY_SCHEMA_VERSION = 1;
export const SHARED_HISTORY_LIMIT = 200;
export const SHARED_MODEL_VERSION = model.MODEL_VERSION;

export function buildSharedSnapshot(items, asOf, baseSeconds = model.BASE_SECONDS) {
  if (!Array.isArray(items)) return null;
  const result = model.computeClock(items, baseSeconds, asOf);
  const assessment = model.assessmentFromClockResult(result);
  const snap = model.snapshotFromClockResult(result, baseSeconds);
  if (!snap) return null;
  return {
    ...snap,
    schemaVersion: SHARED_HISTORY_SCHEMA_VERSION,
    crisisCounts: assessment ? assessment.crisisCounts : {}
  };
}

export function sanitizeSharedHistory(value, limit = SHARED_HISTORY_LIMIT) {
  return model.sanitizeHistory(value, limit)
    .filter((s) => s.modelVersion === model.MODEL_VERSION);
}

export function mergeSharedHistory(localHistory, sharedHistory, limit = SHARED_HISTORY_LIMIT) {
  const local = model.sanitizeHistory(localHistory || [], limit);
  const shared = model.sanitizeHistory(sharedHistory || [], limit);
  const merged = local.concat(shared)
    .filter((s) => s.modelVersion === model.MODEL_VERSION);
  return model.sanitizeHistory(merged, limit);
}

export function appendSharedSnapshot(history, snapshot, limit = SHARED_HISTORY_LIMIT) {
  return model.appendHistorySnapshot(history || [], snapshot, limit);
}
