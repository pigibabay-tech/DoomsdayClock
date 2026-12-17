/* Netlify Function: публичное read-only чтение общей истории показаний.
 * Запись сюда не принимается; снимки пишет Scheduled Function history-snapshot.
 * Ответ: { schemaVersion, modelVersion, updatedAt, snapshots }.
 */
import { createBlobsHistoryAdapter, SHARED_BLOBS_STORE } from '../../shared-history-netlify.mjs';
import { buildSharedHistoryPayload } from '../../shared-history-service.mjs';

export default async function handler() {
  const { getStore } = await import('@netlify/blobs');
  const store = getStore(SHARED_BLOBS_STORE);
  const adapter = createBlobsHistoryAdapter(store);
  const history = await adapter.load();
  const payload = buildSharedHistoryPayload(history);
  return new Response(JSON.stringify(payload), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=60',
      'Access-Control-Allow-Origin': '*'
    }
  });
}
