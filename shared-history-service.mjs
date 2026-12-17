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
  const items = await fetchItems(asOf);
  const fetched = Array.isArray(items) ? items : [];
  const existing = sanitizeSharedHistory(await load(), limit);
  // Пустой сбор (все ленты упали/ничего не вернули) не перезаписывает общую
  // историю: иначе серия no_data-снимков вытеснила бы валидные показания.
  if (fetched.length === 0) {
    const emptySnapshot = buildSharedSnapshot([], asOf);
    if (!emptySnapshot) throw new Error('bad_items');
    return {
      schemaVersion: SHARED_HISTORY_SCHEMA_VERSION,
      modelVersion: SHARED_MODEL_VERSION,
      snapshot: emptySnapshot,
      history: existing,
      count: existing.length,
      skipped: true,
      reason: 'empty_fetch'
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
  const snapshot = buildSharedSnapshot(snapshotItems, asOf);
  if (!snapshot) throw new Error('bad_items');
  const history = appendSharedSnapshot(existing, snapshot, limit);
  if (useRegistry) await saveRegistry(nextRegistry);
  await save(history);
  return {
    schemaVersion: SHARED_HISTORY_SCHEMA_VERSION,
    modelVersion: SHARED_MODEL_VERSION,
    snapshot,
    history,
    count: history.length,
    skipped: false,
    registryCounts: useRegistry ? registrySummary(nextRegistry).counts : null
  };
}

export function buildSharedHistoryPayload(history) {
  const snapshots = sanitizeSharedHistory(history || [], SHARED_HISTORY_LIMIT);
  const latest = snapshots.length ? snapshots[snapshots.length - 1] : null;
  return {
    schemaVersion: SHARED_HISTORY_SCHEMA_VERSION,
    modelVersion: SHARED_MODEL_VERSION,
    updatedAt: latest ? latest.asOf : null,
    snapshots
  };
}
