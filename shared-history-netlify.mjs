import { buildSharedHistoryPayload, refreshSharedHistory } from './shared-history-service.mjs';
import { sanitizeSharedHistory, SHARED_HISTORY_LIMIT } from './shared-history.mjs';
import { sanitizeRegistry, CRISIS_REGISTRY_LIMIT, CRISIS_REGISTRY_SCHEMA_VERSION } from './crisis-registry.mjs';
import { fetchServerFeedEvents } from './server-feeds.mjs';

// Тонкий адаптер для Netlify Blobs / Scheduled Function. Не импортирует
// @netlify/blobs, чтобы тестироваться без установленного пакета: снаружи
// передаётся store (getStore('doomsday-history')) и fetchImpl.

export const SHARED_BLOBS_KEY = 'doomsday-history-v1';
export const SHARED_REGISTRY_BLOBS_KEY = 'doomsday-crisis-registry-v1';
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

export function createBlobsRegistryAdapter(store, key = SHARED_REGISTRY_BLOBS_KEY, limit = CRISIS_REGISTRY_LIMIT) {
  if (!store || typeof store.get !== 'function' || typeof store.set !== 'function') {
    throw new Error('store with get/set required');
  }
  return {
    load: async () => {
      const raw = await store.get(key);
      if (!raw) return { schemaVersion: CRISIS_REGISTRY_SCHEMA_VERSION, updatedAt: null, crises: [] };
      if (typeof raw === 'string') {
        try { return JSON.parse(raw); } catch (e) { return { schemaVersion: CRISIS_REGISTRY_SCHEMA_VERSION, updatedAt: null, crises: [] }; }
      }
      return raw;
    },
    save: async (registry) => {
      await store.set(key, JSON.stringify(sanitizeRegistry(registry || [], limit)));
    }
  };
}

export async function runScheduledSharedHistory({
  store,
  fetchImpl = fetch,
  now = () => new Date().toISOString(),
  limit = SHARED_HISTORY_LIMIT,
  key = SHARED_BLOBS_KEY,
  registryKey = SHARED_REGISTRY_BLOBS_KEY
} = {}) {
  const adapter = createBlobsHistoryAdapter(store, key, limit);
  const registryAdapter = createBlobsRegistryAdapter(store, registryKey, CRISIS_REGISTRY_LIMIT);
  let lastFetch = null;
  const result = await refreshSharedHistory({
    load: adapter.load,
    save: adapter.save,
    loadRegistry: registryAdapter.load,
    saveRegistry: registryAdapter.save,
    fetchItems: async (asOf) => {
      const fetched = await fetchServerFeedEvents({ fetchImpl, now: () => asOf });
      lastFetch = fetched;
      return { items: fetched.items, sources: fetched.sources, complete: fetched.complete };
    },
    now,
    limit
  });
  // Наблюдаемость для планового запуска: сколько новостей пришло, из каких
  // источников и полон ли канонический набор лент.
  return Object.assign({}, result, {
    fetchedCount: lastFetch ? lastFetch.items.length : 0,
    sourceKeys: lastFetch ? lastFetch.sourceKeys : [],
    sources: lastFetch ? lastFetch.sources : [],
    complete: lastFetch ? lastFetch.complete : null
  });
}
