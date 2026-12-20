import model from './model.js';
import {
  buildSharedSnapshot,
  appendSharedSnapshot,
  sanitizeSharedHistory,
  SHARED_HISTORY_LIMIT,
  SHARED_HISTORY_SCHEMA_VERSION,
  SHARED_MODEL_VERSION
} from './shared-history.mjs';
import {
  applyEventsToRegistry,
  registryToClockItems,
  registrySummary,
  sanitizeRegistry,
  CRISIS_REGISTRY_LIMIT
} from './crisis-registry.mjs';

// Оркестрация серверного снимка общей истории. Зависимости (хранилище,
// загрузка ленты, часы) передаются снаружи — удобно тестировать без сети и
// подключать Netlify Blobs/Function тонким адаптером.

// fetchItems может вернуть массив (совместимость) или объект
// { items, sources, complete }; метаданные источников попадают в снимок.
function parseFetchResult(raw) {
  if (Array.isArray(raw)) return { items: raw, meta: null };
  if (raw && Array.isArray(raw.items)) {
    const meta = {};
    if (raw.sources) {
      meta.sources = raw.sources;
      meta.sourcesComplete = raw.complete === true;
    }
    const aiRaw = Number(raw.aiScored);
    if (raw.aiScored !== null && raw.aiScored !== undefined && raw.aiScored !== '' &&
        Number.isFinite(aiRaw) && aiRaw >= 0) {
      meta.aiScored = Math.round(aiRaw);
    }
    return { items: raw.items, meta: Object.keys(meta).length ? meta : null };
  }
  return { items: [], meta: null };
}

// Пригодная запись события для сборки: не пустой объект и есть хотя бы одно
// содержательное поле. Битые/пустые записи игнорируются и не превращают сбор
// в «нет данных».
function isUsableEventItem(item) {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
  return ['title', 'summary', 'id', 'url', 'link'].some((key) => {
    const value = item[key];
    if (key === 'id') {
      return (typeof value === 'string' && value.trim() !== '') ||
        (typeof value === 'number' && Number.isFinite(value));
    }
    return typeof value === 'string' && value.trim() !== '';
  });
}

function applySourceMeta(snapshot, meta) {
  if (!snapshot) return snapshot;
  const normalized = model.normalizeSnapshotEntry(Object.assign({}, snapshot, meta || {}));
  if (!normalized) return snapshot;
  normalized.schemaVersion = SHARED_HISTORY_SCHEMA_VERSION;
  return normalized;
}

// Снимок хранит компактные входные события, из которых он посчитан; старые
// снимки остаются без событий, чтобы не раздувать Blob и ответ /history.
function stripOldEvents(history) {
  if (!Array.isArray(history)) return history;
  return history.map((snap, idx) => {
    if (idx === history.length - 1) return snap;
    if (!snap || typeof snap !== 'object' || snap.events === undefined) return snap;
    const copy = Object.assign({}, snap);
    delete copy.events;
    return copy;
  });
}

export async function refreshSharedHistory({
  load,
  save,
  fetchItems,
  now,
  limit = SHARED_HISTORY_LIMIT,
  loadRegistry,
  saveRegistry,
  registryLimit = CRISIS_REGISTRY_LIMIT
}) {
  if (typeof fetchItems !== 'function') throw new Error('fetchItems required');
  const asOf = typeof now === 'function'
    ? now()
    : (now || new Date().toISOString());
  const parsedFetch = parseFetchResult(await fetchItems(asOf));
  const fetched = parsedFetch.items.filter(isUsableEventItem);
  const sourceMeta = parsedFetch.meta;
  const existing = sanitizeSharedHistory(await load(), limit);
  // Пустой сбор (все ленты упали/ничего не вернули или пришли только битые
  // записи) не перезаписывает общую историю: иначе серия no_data-снимков
  // вытеснила бы валидные показания.
  if (fetched.length === 0) {
    const emptySnapshot = applySourceMeta(buildSharedSnapshot([], asOf), sourceMeta);
    if (!emptySnapshot) throw new Error('bad_items');
    return {
      schemaVersion: SHARED_HISTORY_SCHEMA_VERSION,
      modelVersion: SHARED_MODEL_VERSION,
      snapshot: emptySnapshot,
      history: existing,
      count: existing.length,
      skipped: true,
      reason: 'empty_fetch',
      sources: sourceMeta ? emptySnapshot.sources || null : null,
      sourcesComplete: sourceMeta ? emptySnapshot.sourcesComplete === true : null,
      aiScored: sourceMeta && typeof emptySnapshot.aiScored === 'number' ? emptySnapshot.aiScored : null
    };
  }

  const useRegistry = typeof loadRegistry === 'function' && typeof saveRegistry === 'function';
  let nextRegistry = null;
  let snapshotItems = fetched;
  if (useRegistry) {
    const prevRegistry = sanitizeRegistry(await loadRegistry(), registryLimit);
    nextRegistry = applyEventsToRegistry(prevRegistry, fetched, asOf, { limit: registryLimit });
    snapshotItems = registryToClockItems(nextRegistry);
  }
  const built = buildSharedSnapshot(snapshotItems, asOf);
  if (!built) throw new Error('bad_items');
  built.checkedAt = asOf;
  built.events = snapshotItems;
  const snapshot = applySourceMeta(built, sourceMeta);
  if (!snapshot) throw new Error('bad_items');
  const appended = appendSharedSnapshot(existing, snapshot, limit);
  const history = stripOldEvents(appended);
  if (useRegistry) await saveRegistry(nextRegistry);
  await save(history);
  return {
    schemaVersion: SHARED_HISTORY_SCHEMA_VERSION,
    modelVersion: SHARED_MODEL_VERSION,
    snapshot,
    history,
    count: history.length,
    skipped: false,
    registryCounts: useRegistry ? registrySummary(nextRegistry).counts : null,
    sources: sourceMeta ? snapshot.sources || null : null,
    sourcesComplete: sourceMeta ? snapshot.sourcesComplete === true : null,
    aiScored: sourceMeta && typeof snapshot.aiScored === 'number' ? snapshot.aiScored : null,
    checkedAt: snapshot.checkedAt || snapshot.asOf
  };
}

export function buildSharedHistoryPayload(history) {
  const snapshots = sanitizeSharedHistory(history || [], SHARED_HISTORY_LIMIT);
  const latest = snapshots.length ? snapshots[snapshots.length - 1] : null;
  return {
    schemaVersion: SHARED_HISTORY_SCHEMA_VERSION,
    modelVersion: SHARED_MODEL_VERSION,
    updatedAt: latest ? latest.asOf : null,
    lastCheckedAt: latest ? (latest.checkedAt || latest.asOf) : null,
    snapshots
  };
}
