import { buildSharedHistoryPayload, refreshSharedHistory } from './shared-history-service.mjs';
import { sanitizeSharedHistory, SHARED_HISTORY_LIMIT } from './shared-history.mjs';
import { sanitizeRegistry, CRISIS_REGISTRY_LIMIT, CRISIS_REGISTRY_SCHEMA_VERSION } from './crisis-registry.mjs';
import { fetchServerFeedEvents } from './server-feeds.mjs';
import { scoreEventsWithAi } from './server-ai.mjs';

// Тонкий адаптер для Netlify Blobs / Scheduled Function. Не импортирует
// @netlify/blobs, чтобы тестироваться без установленного пакета: снаружи
// передаётся store (getStore('doomsday-history')) и fetchImpl.

export const SHARED_BLOBS_KEY = 'doomsday-history-v1';
export const SHARED_REGISTRY_BLOBS_KEY = 'doomsday-crisis-registry-v1';
export const SHARED_AI_CACHE_BLOBS_KEY = 'doomsday-ai-cache-v1';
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

export function createBlobsAiCacheAdapter(store, key = SHARED_AI_CACHE_BLOBS_KEY) {
  if (!store || typeof store.get !== 'function' || typeof store.set !== 'function') {
    throw new Error('store with get/set required');
  }
  return {
    load: async () => {
      const raw = await store.get(key);
      if (!raw) return {};
      if (typeof raw === 'string') {
        try { return JSON.parse(raw) || {}; } catch (e) { return {}; }
      }
      return typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    },
    save: async (cache) => {
      await store.set(key, JSON.stringify(cache || {}));
    }
  };
}

export async function runScheduledSharedHistory({
  store,
  fetchImpl = fetch,
  now = () => new Date().toISOString(),
  limit = SHARED_HISTORY_LIMIT,
  key = SHARED_BLOBS_KEY,
  registryKey = SHARED_REGISTRY_BLOBS_KEY,
  ai = null
} = {}) {
  const adapter = createBlobsHistoryAdapter(store, key, limit);
  const registryAdapter = createBlobsRegistryAdapter(store, registryKey, CRISIS_REGISTRY_LIMIT);
  let lastFetch = null;
  let aiResult = null;
  const result = await refreshSharedHistory({
    load: adapter.load,
    save: adapter.save,
    loadRegistry: registryAdapter.load,
    saveRegistry: registryAdapter.save,
    fetchItems: async (asOf) => {
      const fetched = await fetchServerFeedEvents({ fetchImpl, now: () => asOf });
      lastFetch = fetched;
      let items = fetched.items;
      let aiScored = 0;
      // Серверный ИИ-скорер: тот же контракт, что у клиента; кэш в Blobs;
      // любая ошибка — тихий словарный откат (items остаются как были).
      if (ai && items.length > 0) {
        const cacheAdapter = createBlobsAiCacheAdapter(
          store, (ai && ai.cacheKey) || SHARED_AI_CACHE_BLOBS_KEY
        );
        const scored = await scoreEventsWithAi(items, {
          apiUrl: ai.apiUrl || undefined,
          apiKey: ai.apiKey || '',
          model: ai.model || undefined,
          lang: ai.lang || undefined,
          fetchImpl: ai.fetchImpl || fetchImpl,
          loadCache: cacheAdapter.load,
          saveCache: cacheAdapter.save,
          now: () => asOf,
          timeoutMs: ai.timeoutMs,
          budgetMs: ai.budgetMs,
          cacheTtlMs: ai.cacheTtlMs
        });
        items = scored.items;
        aiScored = scored.aiScored;
        aiResult = scored;
      }
      return { items: items, sources: fetched.sources, complete: fetched.complete, aiScored: aiScored };
    },
    now,
    limit
  });
  // Наблюдаемость для планового запуска: сколько новостей пришло, из каких
  // источников, полон ли канонический набор лент и сколько оценено ИИ.
  return Object.assign({}, result, {
    fetchedCount: lastFetch ? lastFetch.items.length : 0,
    sourceKeys: lastFetch ? lastFetch.sourceKeys : [],
    sources: lastFetch ? lastFetch.sources : [],
    complete: lastFetch ? lastFetch.complete : null,
    aiScored: aiResult ? aiResult.aiScored : 0,
    aiRequests: aiResult ? aiResult.aiRequests : 0
  });
}
