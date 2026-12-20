import model from './model.js';

// Слой общей истории (S1+): чистые функции контракта для серверного снимка
// и слияния локальной/общей истории. Сеть, Blobs и деплой — отдельно.
// Статический import model.js нужен, чтобы Netlify-бандлер включил модель в
// функцию (динамический require(path.join(...)) в прод-бандле не находится).

export const SHARED_HISTORY_SCHEMA_VERSION = 1;
export const SHARED_HISTORY_LIMIT = 200;
export const SHARED_MODEL_VERSION = model.MODEL_VERSION;

export function buildSharedSnapshot(items, asOf, baseSeconds = model.BASE_SECONDS) {
  if (!Array.isArray(items)) return null;
  const result = model.computeClock(items, baseSeconds, asOf);
  const assessment = model.assessmentFromClockResult(result);
  const snap = model.snapshotFromClockResult(result, baseSeconds);
  if (!snap) return null;
  const vectors = {};
  Object.keys(result.vectorTotals || {}).forEach((cat) => {
    const v = result.vectorTotals[cat] || {};
    vectors[cat] = {
      sumDelta: Math.round((v.sumDelta || 0) * 100) / 100,
      count: v.count || 0
    };
  });
  // Доказательность контракта: чистый билдер сам кладёт компактные входные
  // события и время проверки, чтобы снимок пересчитывался из `events` без
  // сервисной обёртки; старые снимки без них остаются валидными.
  const built = {
    ...snap,
    schemaVersion: SHARED_HISTORY_SCHEMA_VERSION,
    crisisCounts: assessment ? assessment.crisisCounts : {},
    vectors: vectors,
    checkedAt: asOf
  };
  if (items.length > 0) built.events = items;
  return model.normalizeSnapshotEntry(built) || null;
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
