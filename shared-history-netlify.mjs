import { buildSharedHistoryPayload, refreshSharedHistory } from './shared-history-service.mjs';
import { sanitizeSharedHistory, SHARED_HISTORY_LIMIT } from './shared-history.mjs';
import { fetchServerFeedEvents } from './server-feeds.mjs';

// Тонкий адаптер для Netlify Blobs / Scheduled Function. Не импортирует
// @netlify/blobs, чтобы тестироваться без установленного пакета: снаружи
// передаётся store (getStore('doomsday-history')) и fetchImpl.

export const SHARED_BLOBS_KEY = 'doomsday-history-v1';
export const SHARED_BLOBS_STORE = 'doomsday-history';

export function createBlobsHistoryAdapter(store, key = SHARED_BLOBS_KEY, limit = SHARED_HISTORY_LIMIT) {
  if (!store || typeof store.get !== 'function' || typeof store.set !== 'function') {
    throw new Error('store with get/set required');
  }
  return {
    load: async () => {
      const raw = await store.get(key);
      if (!raw) return [];
      if (typeof raw === 'string') {
        try {
          const parsed = JSON.parse(raw);
          return parsed && Array.isArray(parsed.snapshots) ? parsed.snapshots : parsed;
        } catch (e) {
          return [];
        }
      }
      return Array.isArray(raw.snapshots) ? raw.snapshots : raw;
    },
    save: async (history) => {
      const payload = buildSharedHistoryPayload(sanitizeSharedHistory(history || [], limit));
      await store.set(key, JSON.stringify(payload));
    }
  };
}

export async function runScheduledSharedHistory({
  store,
  fetchImpl = fetch,
  now = () => new Date().toISOString(),
  limit = SHARED_HISTORY_LIMIT,
  key = SHARED_BLOBS_KEY
} = {}) {
  const adapter = createBlobsHistoryAdapter(store, key, limit);
  return refreshSharedHistory({
    load: adapter.load,
    save: adapter.save,
    fetchItems: async (asOf) => {
      const result = await fetchServerFeedEvents({ fetchImpl, now: () => asOf });
      return result.items;
    },
    now,
    limit
  });
}
