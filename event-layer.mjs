import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

// Слой событий (P1): запись события {id, firstSeen, lastSeen, sources[],
// magnitude, reliability, status, direction, category, updates[]}.
// Запись обновляется приходящими наблюдениями и хранится как JSON; отсутствие
// новых сообщений не переводит её в resolved и не улучшает состояние.

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const requireFromHere = createRequire(import.meta.url);
const model = requireFromHere(path.join(ROOT, 'model.js'));

export const EVENT_RECORD_SCHEMA_VERSION = 1;

function isoOrNull(value) {
  const parsed = model.normalizeEventTime(value);
  return parsed.value ? new Date(parsed.value).toISOString() : null;
}

function sourceRef(ev) {
  const key = ev.sourceKey || ev.source || 'unknown';
  const name = ev.source || ev.sourceKey || 'unknown';
  return { key: String(key), name: String(name) };
}

function updateFromEvent(ev, forced) {
  const time = ev.availableAt || ev.publishedAt || ev.occurredAt || null;
  const base = {
    at: isoOrNull(time),
    eventId: ev.id !== undefined && ev.id !== null ? String(ev.id) : null,
    eventKey: ev.eventKey || null,
    version: ev.version || 1,
    direction: ev.direction,
    magnitude: ev.severity,
    reliability: ev.confidence,
    status: ev.status || 'active',
    category: ev.category || null,
    sourceKey: ev.sourceKey || null,
    source: ev.source || '',
    resolves: ev.resolves || []
  };
  return forced ? Object.assign(base, forced) : base;
}

function updateKey(update) {
  return [
    update.at || '',
    update.eventId || '',
    update.eventKey || '',
    update.version || 1,
    update.direction,
    update.status,
    update.magnitude,
    update.reliability
  ].join('|');
}

function compareUpdates(a, b) {
  const atA = a.at || '';
  const atB = b.at || '';
  if (atA !== atB) return atA < atB ? -1 : 1;
  const v = (a.version || 1) - (b.version || 1);
  if (v !== 0) return v;
  return updateKey(a) < updateKey(b) ? -1 : (updateKey(a) > updateKey(b) ? 1 : 0);
}

function sanitizeSource(source) {
  if (!source) return null;
  if (typeof source === 'string') {
    return { key: source, name: source };
  }
  if (typeof source !== 'object') return null;
  const key = source.key || source.sourceKey || source.name;
  const name = source.name || source.source || source.key || source.sourceKey;
  if (!key && !name) return null;
  return { key: String(key || name), name: String(name || key) };
}

function mergeSources(list, incoming) {
  const out = [];
  const seen = new Set();
  (Array.isArray(list) ? list : []).concat(incoming || []).forEach((raw) => {
    const src = sanitizeSource(raw);
    if (!src) return;
    const id = src.key + '\u0000' + src.name;
    if (seen.has(id)) return;
    seen.add(id);
    out.push(src);
  });
  out.sort((a, b) => (a.key + '\u0000' + a.name < b.key + '\u0000' + b.name ? -1 : 1));
  return out;
}

function sanitizeUpdates(updates) {
  const out = [];
  const seen = new Set();
  (Array.isArray(updates) ? updates : []).forEach((raw) => {
    if (!raw || typeof raw !== 'object') return;
    const magnitudeRaw = Number(raw.magnitude);
    const reliabilityRaw = raw.reliability;
    const update = {
      at: isoOrNull(raw.at),
      eventId: raw.eventId !== undefined && raw.eventId !== null ? String(raw.eventId) : null,
      eventKey: raw.eventKey !== undefined && raw.eventKey !== null ? String(raw.eventKey) : null,
      version: Number.isInteger(Number(raw.version)) && Number(raw.version) > 0 ? Number(raw.version) : 1,
      direction: raw.direction === -1 || raw.direction === 1 ? raw.direction : 0,
      magnitude: Number.isFinite(magnitudeRaw) ? Math.max(0, Math.min(1, magnitudeRaw)) : 0,
      reliability: typeof reliabilityRaw === 'number' && Number.isFinite(reliabilityRaw)
        ? Math.max(0, Math.min(1, reliabilityRaw)) : null,
      status: raw.status === 'resolved' ? 'resolved' : 'active',
      category: raw.category || null,
      sourceKey: raw.sourceKey || null,
      source: raw.source || '',
      resolves: Array.isArray(raw.resolves) ? raw.resolves.map((x) => String(x)) : []
    };
    const key = updateKey(update);
    if (seen.has(key)) return;
    seen.add(key);
    out.push(update);
  });
  out.sort(compareUpdates);
  return out;
}

function deriveStatus(updates) {
  if (!updates.length) return 'active';
  const latest = updates[updates.length - 1];
  return latest.status === 'resolved' ? 'resolved' : 'active';
}

export function normalizeEventRecord(input, options) {
  if (!input || typeof input !== 'object') return null;
  const hasUpdates = Array.isArray(input.updates);
  if (!hasUpdates) {
    const ev = model.normalizeEvent(input, options);
    if (!ev) return null;
    return normalizeEventRecord({
      id: ev.id !== undefined && ev.id !== null
        ? String(ev.id)
        : (ev.eventKey || ev.clusterId || ev.url || ev.title || 'unknown'),
      firstSeen: ev.availableAt || ev.publishedAt || ev.occurredAt || null,
      lastSeen: ev.availableAt || ev.publishedAt || ev.occurredAt || null,
      sources: [sourceRef(ev)],
      magnitude: ev.severity,
      reliability: ev.confidence,
      status: ev.status,
      direction: ev.direction,
      category: ev.category,
      updates: [updateFromEvent(ev)]
    });
  }
  const updates = sanitizeUpdates(input.updates);
  const times = updates.map((u) => u.at).filter(Boolean).sort();
  const firstSeen = isoOrNull(input.firstSeen) || (times.length ? times[0] : null);
  const lastSeen = isoOrNull(input.lastSeen) || (times.length ? times[times.length - 1] : null);
  const latest = updates.length ? updates[updates.length - 1] : null;
  const magnitudes = updates.map((u) => u.magnitude).filter((m) => Number.isFinite(m));
  const magnRaw = Number(input.magnitude);
  const magnitude = Number.isFinite(magnRaw)
    ? Math.max(0, Math.min(1, magnRaw))
    : (magnitudes.length ? Math.max.apply(null, magnitudes) : 0);
  const reliabilityRaw = input.reliability === undefined || input.reliability === null
    ? (latest ? latest.reliability : null)
    : input.reliability;
  const reliability = typeof reliabilityRaw === 'number' && Number.isFinite(reliabilityRaw)
    ? Math.max(0, Math.min(1, reliabilityRaw)) : null;
  const statusRaw = input.status || deriveStatus(updates);
  const status = statusRaw === 'resolved' ? 'resolved'
    : (statusRaw === 'stale' || statusRaw === 'conflict' ? statusRaw : 'active');
  return {
    schemaVersion: EVENT_RECORD_SCHEMA_VERSION,
    id: input.id !== undefined && input.id !== null ? String(input.id) : 'unknown',
    firstSeen: firstSeen,
    lastSeen: lastSeen,
    sources: mergeSources(input.sources, []),
    magnitude: magnitude,
    reliability: reliability,
    status: status,
    direction: latest ? latest.direction : 0,
    category: (latest && latest.category) || input.category || null,
    updates: updates,
    resolvedBy: input.resolvedBy || null,
    resolvedAt: isoOrNull(input.resolvedAt)
  };
}

export function applyEventRecord(record, item, options) {
  const base = normalizeEventRecord(record);
  if (!base) return normalizeEventRecord(item, options);
  if (item && typeof item === 'object') {
    const ev = model.normalizeEvent(item, options);
    if (!ev) return base;
    const update = updateFromEvent(ev);
    base.sources = mergeSources(base.sources, [sourceRef(ev)]);
    base.updates = sanitizeUpdates(base.updates.concat([update]));
    const latest = base.updates[base.updates.length - 1];
    base.direction = latest.direction;
    base.magnitude = Math.max(base.magnitude, latest.magnitude);
    if (latest.reliability !== null) base.reliability = latest.reliability;
    base.status = deriveStatus(base.updates);
    if (latest.category) base.category = latest.category;
    const times = base.updates.map((u) => u.at).filter(Boolean).sort();
    if (times.length) {
      base.firstSeen = base.firstSeen && base.firstSeen < times[0] ? base.firstSeen : times[0];
      base.lastSeen = times[times.length - 1];
    }
  }
  return normalizeEventRecord(base);
}

function canonicalSortKey(ev, keys) {
  const id = ev.id !== undefined && ev.id !== null ? String(ev.id) : '';
  const time = ev.availableAt || ev.publishedAt || ev.occurredAt || '';
  return [time, id, ev.title || '', keys.join('|')].join('\u0000');
}

export function buildEventRecords(items, asOf) {
  const opts = asOf ? { availableAt: asOf } : undefined;
  const normalized = (Array.isArray(items) ? items : [])
    .map((item) => model.normalizeEvent(item, opts))
    .filter(Boolean)
    .filter((ev) => {
      if (!asOf) return true;
      const cutoff = Date.parse(asOf);
      const stamp = model.normalizeEventTime(
        ev.availableAt || ev.publishedAt || ev.occurredAt
      ).value;
      return !stamp || Date.parse(stamp) <= cutoff;
    })
    .map((ev) => ({ ev: ev, keys: model.newsIdentityKeys(ev) }))
    .sort((a, b) => {
      const ka = canonicalSortKey(a.ev, a.keys);
      const kb = canonicalSortKey(b.ev, b.keys);
      return ka < kb ? -1 : (ka > kb ? 1 : 0);
    });

  // Группировка по общим ключам (id/clusterId/eventKey/URL/длинный заголовок).
  const parent = normalized.map((_, i) => i);
  const find = (i) => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  const union = (a, b) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };
  const owner = new Map();
  normalized.forEach((entry, idx) => {
    entry.keys.forEach((key) => {
      if (owner.has(key)) union(idx, owner.get(key));
      else owner.set(key, idx);
    });
  });
  const groups = new Map();
  normalized.forEach((entry, idx) => {
    const root = find(idx);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(entry);
  });

  const records = [];
  const aliasToIndex = new Map();
  groups.forEach((group) => {
    const allKeys = [];
    group.forEach((entry) => entry.keys.forEach((key) => {
      if (allKeys.indexOf(key) === -1) allKeys.push(key);
    }));
    allKeys.sort();
    const clusterKey = allKeys.find((k) => k.indexOf('cluster:') === 0);
    const id = clusterKey || (allKeys.length ? allKeys[0] : 'event:unknown');
    let record = null;
    group.forEach((entry) => {
      record = record ? applyEventRecord(record, entry.ev) : normalizeEventRecord(entry.ev);
    });
    record.id = id;
    record.firstSeen = record.updates.map((u) => u.at).filter(Boolean).sort()[0] || null;
    record.lastSeen = record.updates.map((u) => u.at).filter(Boolean).sort().slice(-1)[0] || null;
    const idx = records.length;
    records.push(record);
    allKeys.forEach((key) => aliasToIndex.set(key, idx));
    [record.id, record.id.replace(/^[a-zA-Z]+:/, '')].forEach((raw) => {
      if (raw) aliasToIndex.set(raw, idx);
    });
    record.updates.forEach((u) => {
      if (u.eventId) aliasToIndex.set('id:' + u.eventId, idx);
      if (u.eventKey) aliasToIndex.set('eventKey:' + u.eventKey, idx);
    });
  });

  // Явное закрытие: разрядка/status resolved с resolves закрывает цель, если
  // она не новее самого закрывающего события.
  records.forEach((record, idx) => {
    const resolvers = record.updates.filter((u) =>
      u.resolves && u.resolves.length &&
      (u.status === 'resolved' || u.direction < 0));
    resolvers.forEach((u) => {
      u.resolves.forEach((target) => {
        const targetIdx = aliasToIndex.get(String(target));
        if (targetIdx === undefined || targetIdx === idx) return;
        const targetRec = records[targetIdx];
        if (u.at && targetRec.lastSeen && u.at < targetRec.lastSeen) return;
        targetRec.status = 'resolved';
        targetRec.resolvedBy = u.eventId || u.eventKey || record.id;
        targetRec.resolvedAt = u.at;
      });
    });
  });

  records.sort((a, b) => (a.id < b.id ? -1 : (a.id > b.id ? 1 : 0)));
  return records;
}
