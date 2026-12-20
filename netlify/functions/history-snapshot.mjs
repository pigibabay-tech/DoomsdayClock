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
  // Серверный ИИ-скорер использует те же переменные окружения, что и
  // ИИ-посредник; если ключа нет — тихий словарный откат.
  const result = await runScheduledSharedHistory({
    store,
    ai: {
      apiKey: process.env.AI_API_KEY || '',
      apiUrl: process.env.AI_API_URL || undefined,
      model: process.env.AI_MODEL || undefined
    }
  });
  const summary = {
    ok: true,
    count: result.count,
    skipped: !!result.skipped,
    reason: result.reason || null,
    fetchedCount: result.fetchedCount,
    sourceKeys: result.sourceKeys,
    sources: result.sources || [],
    sourcesComplete: result.sourcesComplete === null || result.sourcesComplete === undefined
      ? null : result.sourcesComplete === true,
    aiScored: result.aiScored || 0,
    aiRequests: result.aiRequests || 0,
    registryCounts: result.registryCounts || null
  };
  // Журналируем итог планового запуска: без этого «пустой» тик неотличим от
  // успешного. Секретов в логе нет — только счётчики и ключи источников.
  console.log('[history-snapshot] ' + JSON.stringify(summary));
  return new Response(JSON.stringify(Object.assign({}, summary, {
    schemaVersion: result.schemaVersion,
    modelVersion: result.modelVersion,
    snapshot: result.snapshot
  })), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  });
}
