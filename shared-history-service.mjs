import {
  buildSharedSnapshot,
  appendSharedSnapshot,
  sanitizeSharedHistory,
  SHARED_HISTORY_LIMIT,
  SHARED_HISTORY_SCHEMA_VERSION,
  SHARED_MODEL_VERSION
} from './shared-history.mjs';

// Оркестрация серверного снимка общей истории. Зависимости (хранилище,
// загрузка ленты, часы) передаются снаружи — удобно тестировать без сети и
// подключать Netlify Blobs/Function тонким адаптером.

export async function refreshSharedHistory({
  load,
  save,
  fetchItems,
  now,
  limit = SHARED_HISTORY_LIMIT
}) {
  if (typeof fetchItems !== 'function') throw new Error('fetchItems required');
  const asOf = typeof now === 'function'
    ? now()
    : (now || new Date().toISOString());
  const items = await fetchItems(asOf);
  const fetched = Array.isArray(items) ? items : [];
  const snapshot = buildSharedSnapshot(fetched, asOf);
  if (!snapshot) throw new Error('bad_items');
  const existing = sanitizeSharedHistory(await load(), limit);
  // Пустой сбор (все ленты упали/ничего не вернули) не перезаписывает общую
  // историю: иначе серия no_data-снимков вытеснила бы валидные показания.
  if (fetched.length === 0) {
    return {
      schemaVersion: SHARED_HISTORY_SCHEMA_VERSION,
      modelVersion: SHARED_MODEL_VERSION,
      snapshot,
      history: existing,
      count: existing.length,
      skipped: true,
      reason: 'empty_fetch'
    };
  }
  const history = appendSharedSnapshot(existing, snapshot, limit);
  await save(history);
  return {
    schemaVersion: SHARED_HISTORY_SCHEMA_VERSION,
    modelVersion: SHARED_MODEL_VERSION,
    snapshot,
    history,
    count: history.length,
    skipped: false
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
