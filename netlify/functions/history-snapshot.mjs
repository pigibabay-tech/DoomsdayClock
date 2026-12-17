/* Netlify Scheduled Function: серверный снимок общей истории часов.
 * Разворачивается на Netlify вместе с @netlify/blobs (см. package.json в корне).
 * Расписание: раз в 30 минут; хранилище — Netlify Blobs store 'doomsday-history'.
 * Клиент только читает публичный JSON; запись от клиентов не принимается.
 */
import { getStore } from '@netlify/blobs';
import { runScheduledSharedHistory, SHARED_BLOBS_STORE } from '../../shared-history-netlify.mjs';

export const config = {
  schedule: '*/30 * * * *'
};

export default async function handler() {
  const store = getStore(SHARED_BLOBS_STORE);
  const result = await runScheduledSharedHistory({ store });
  return new Response(JSON.stringify({
    ok: true,
    schemaVersion: result.schemaVersion,
    modelVersion: result.modelVersion,
    count: result.count,
    skipped: !!result.skipped,
    reason: result.reason || null,
    registryCounts: result.registryCounts || null,
    snapshot: result.snapshot
  }), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  });
}
