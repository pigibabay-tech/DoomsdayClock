import model from './model.js';

// P2: персистентный реестр кризисов. Записи хранятся как JSON и обновляются
// событиями (а не пересчитываются каждый раз из верхушки ленты). Чистый слой
// без сети/Blobs: сохранение подключается снаружи (shared-history/Netlify).

export const CRISIS_REGISTRY_SCHEMA_VERSION = 1;
export const CRISIS_REGISTRY_LIMIT = 200;
export const CRISIS_STALE_DAYS = 7;

function hasInvalidCalendarDate(raw) {
  return /^\d{4}-\d{2}-\d{2}/.test(raw) && model.normalizeEventTime(raw).precision === 'unknown';
}

function toIso(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number' && Number.isFinite(value)) {
    return new Date(value).toISOString();
  }
  if (Object.prototype.toString.call(value) === '[object Date]') {
    const ms = value.getTime();
    return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
  }
  const raw = String(value).trim();
  if (!raw) return null;
  if (hasInvalidCalendarDate(raw)) return null;
  let ms = Date.parse(raw);
  if (!Number.isFinite(ms) && /^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    ms = Date.parse(raw + 'T00:00:00Z');
  }
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

function sourceRef(update) {
  const key = update.sourceKey || update.source || 'unknown';
  const name = update.source || update.sourceKey || 'unknown';
  return { key: String(key), name: String(name) };
}

function mergeSources(list, incoming) {
  const out = [];
  const seen = new Set();
  (Array.isArray(list) ? list : []).concat(incoming || []).forEach((raw) => {
    if (!raw) return;
    let src;
    if (typeof raw === 'string') src = { key: raw, name: raw };
    else if (typeof raw === 'object') {
      const key = raw.key || raw.sourceKey || raw.name;
      const name = raw.name || raw.source || raw.key || raw.sourceKey;
      if (!key && !name) return;
      src = { key: String(key || name), name: String(name || key) };
    } else return;
    const id = src.key + '\u0000' + src.name;
    if (seen.has(id)) return;
    seen.add(id);
    out.push(src);
  });
  out.sort((a, b) => (a.key + '\u0000' + a.name < b.key + '\u0000' + b.name ? -1 : 1));
  return out;
}

function uniqueStrings(values) {
  const out = [];
  values.forEach((v) => {
    if (v === null || v === undefined) return;
    const s = String(v).trim();
    if (s && out.indexOf(s) === -1) out.push(s);
  });
  return out.sort();
}

function normalizeResolves(raw) {
  const values = Array.isArray(raw) ? raw : [raw];
  return uniqueStrings(values);
}

function normalizeUpdate(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const magNum = Number(raw.magnitude);
  const reliabilityRaw = raw.reliability;
  const versionNum = Number(raw.version);
  const direction = raw.direction === -1 || raw.direction === 1 ? raw.direction : 0;
  const aiNum = Number(raw.aiScore);
  const aiScore = raw.aiScore !== null && raw.aiScore !== undefined && raw.aiScore !== '' &&
    Number.isFinite(aiNum)
    ? Math.max(-5, Math.min(5, aiNum)) : null;
  return {
    at: toIso(raw.at),
    eventId: raw.eventId !== undefined && raw.eventId !== null ? String(raw.eventId) : null,
    eventKey: raw.eventKey !== undefined && raw.eventKey !== null ? String(raw.eventKey) : null,
    version: Number.isInteger(versionNum) && versionNum > 0 ? versionNum : 1,
    direction: direction,
    magnitude: Number.isFinite(magNum) ? Math.max(0, Math.min(1, magNum)) : 0,
    reliability: typeof reliabilityRaw === 'number' && Number.isFinite(reliabilityRaw)
      ? Math.max(0, Math.min(1, reliabilityRaw)) : null,
    aiScore: aiScore,
    reason: typeof raw.reason === 'string' ? raw.reason.slice(0, 200) : '',
    status: raw.status === 'resolved' ? 'resolved' : 'active',
    category: raw.category || null,
    sourceKey: raw.sourceKey !== undefined && raw.sourceKey !== null ? String(raw.sourceKey) : null,
    source: raw.source !== undefined && raw.source !== null ? String(raw.source) : '',
    title: raw.title !== undefined && raw.title !== null ? String(raw.title) : '',
    url: raw.url !== undefined && raw.url !== null ? String(raw.url) : '',
    resolves: normalizeResolves(raw.resolves)
  };
}

function updateKey(u) {
  return [
    u.at || '',
    u.eventId || '',
    u.version,
    u.direction,
    u.magnitude,
    u.reliability === null ? '' : u.reliability,
    u.status,
    u.sourceKey || '',
    u.title || '',
    u.url || '',
    (u.resolves || []).join(',')
  ].join('|');
}

// score и причина — метаданные оценки, а не идентичность события: при
// совпадении ключа они обогащают существующее обновление, не создавая копию.
function enrichUpdateMetadata(keep, incoming) {
  if (incoming.aiScore !== null && incoming.aiScore !== undefined) keep.aiScore = incoming.aiScore;
  if (incoming.reason) keep.reason = incoming.reason;
}

function roundedMagnitude(value) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n * 1000) / 1000 : 0;
}

function isLegacyRoundedMagnitude(value) {
  const n = Number(value);
  return Number.isFinite(n) && Math.abs(n - roundedMagnitude(n)) < 1e-12;
}

function updateKeyNormalized(u, options) {
  const opts = options || {};
  return updateKey(Object.assign({}, u, {
    at: opts.ignoreAt ? null : u.at,
    magnitude: opts.roundedMagnitude ? roundedMagnitude(u.magnitude) : u.magnitude
  }));
}

function compareUpdates(a, b) {
  const aAt = a.at || '';
  const bAt = b.at || '';
  if (aAt !== bAt) return aAt < bAt ? -1 : 1;
  if (a.version !== b.version) return a.version - b.version;
  const ka = updateKey(a);
  const kb = updateKey(b);
  return ka < kb ? -1 : (ka > kb ? 1 : 0);
}

function sanitizeUpdates(list) {
  const out = [];
  const seen = new Set();
  (Array.isArray(list) ? list : []).forEach((raw) => {
    const u = normalizeUpdate(raw);
    if (!u) return;
    const key = updateKey(u);
    if (seen.has(key)) return;
    seen.add(key);
    out.push(u);
  });
  out.sort(compareUpdates);
  return out;
}

function deriveFromUpdates(updates) {
  if (!updates.length) {
    return {
      status: 'active',
      direction: 0,
      currentMagnitude: 0,
      peakMagnitude: 0,
      version: 1,
      firstSeen: null,
      lastSeen: null,
      title: '',
      category: null,
      reliability: null
    };
  }
  const maxVersion = Math.max.apply(null, updates.map((u) => u.version || 1));
  const latest = updates.filter((u) => (u.version || 1) === maxVersion);
  const statuses = new Set(latest.map((u) => u.status || 'active'));
  const directions = new Set(latest.map((u) => u.direction));
  let status;
  let direction;
  let currentMagnitude;
  if (statuses.has('resolved') && statuses.has('active')) {
    status = 'conflict';
    direction = 0;
    currentMagnitude = 0;
  } else if (statuses.has('resolved')) {
    status = 'resolved';
    direction = 0;
    currentMagnitude = 0;
  } else if (directions.size > 1) {
    status = 'conflict';
    direction = 0;
    currentMagnitude = 0;
  } else {
    status = 'active';
    direction = latest[0].direction;
    currentMagnitude = Math.max.apply(null, latest.map((u) => u.magnitude || 0));
  }
  const times = updates.map((u) => u.at).filter(Boolean).sort();
  const magnitudeTimes = updates.map((u) => u.magnitude || 0);
  let reliability = null;
  updates.forEach((u) => {
    if (u.reliability !== null && u.reliability !== undefined) reliability = u.reliability;
  });
  const latestWithTitle = updates.slice().reverse().find((u) => u.title);
  const latestWithCategory = updates.slice().reverse().find((u) => u.category);
  return {
    status: status,
    direction: direction,
    currentMagnitude: currentMagnitude,
    peakMagnitude: magnitudeTimes.length ? Math.max.apply(null, magnitudeTimes) : 0,
    version: maxVersion,
    firstSeen: times.length ? times[0] : null,
    lastSeen: times.length ? times[times.length - 1] : null,
    title: latestWithTitle ? latestWithTitle.title : '',
    category: latestWithCategory ? latestWithCategory.category : null,
    reliability: reliability
  };
}

export function normalizeCrisisRecord(raw, options) {
  if (!raw || typeof raw !== 'object') return null;
  const id = raw.id !== undefined && raw.id !== null ? String(raw.id).trim() : '';
  if (!id) return null;
  const updates = sanitizeUpdates(raw.updates);
  const base = deriveFromUpdates(updates);
  const rawStatus = raw.status === 'resolved' || raw.status === 'conflict' ||
    raw.status === 'stale' ? raw.status : null;
  const peakRaw = Number(raw.peakMagnitude);
  const peak = Number.isFinite(peakRaw)
    ? Math.max(0, Math.min(1, peakRaw)) : base.peakMagnitude;
  let status = rawStatus || base.status;
  let direction = base.direction;
  let currentMagnitude = base.currentMagnitude;
  let resolvedBy = raw.resolvedBy || null;
  let resolvedAt = toIso(raw.resolvedAt);
  if (status === 'resolved') {
    direction = 0;
    currentMagnitude = 0;
  } else if (status === 'conflict') {
    direction = 0;
    currentMagnitude = 0;
  } else if (status === 'stale') {
    direction = base.direction;
    currentMagnitude = base.currentMagnitude;
  }
  return {
    schemaVersion: CRISIS_REGISTRY_SCHEMA_VERSION,
    id: id,
    title: raw.title ? String(raw.title) : base.title || id,
    category: raw.category || base.category || null,
    firstSeen: base.firstSeen || toIso(raw.firstSeen),
    lastSeen: base.lastSeen || toIso(raw.lastSeen),
    status: status,
    direction: direction,
    peakMagnitude: peak,
    currentMagnitude: currentMagnitude,
    reliability: base.reliability !== null ? base.reliability : (typeof raw.reliability === 'number' ? raw.reliability : null),
    version: base.version,
    aliases: uniqueStrings([].concat(raw.aliases || [])),
    eventKeys: uniqueStrings([].concat(raw.eventKeys || []).concat(updates.map((u) => u.eventKey))),
    sources: mergeSources(raw.sources, updates.map(sourceRef)),
    updates: updates,
    resolvedBy: status === 'resolved' ? resolvedBy : null,
    resolvedAt: status === 'resolved' ? resolvedAt : null
  };
}

function trimCrises(crises, limit) {
  const max = Number.isFinite(Number(limit)) && Number(limit) >= 1
    ? Math.floor(Number(limit)) : CRISIS_REGISTRY_LIMIT;
  const sorted = crises.slice().sort((a, b) => {
    const aLast = a.lastSeen || '';
    const bLast = b.lastSeen || '';
    if (aLast !== bLast) return aLast < bLast ? -1 : 1;
    return a.id < b.id ? -1 : (a.id > b.id ? 1 : 0);
  });
  const kept = sorted.length > max ? sorted.slice(sorted.length - max) : sorted;
  kept.sort((a, b) => (a.id < b.id ? -1 : (a.id > b.id ? 1 : 0)));
  return kept;
}

export function sanitizeRegistry(value, limit = CRISIS_REGISTRY_LIMIT) {
  let raw = value;
  if (typeof raw === 'string') {
    try { raw = JSON.parse(raw); } catch (e) { raw = null; }
  }
  if (!raw) return { schemaVersion: CRISIS_REGISTRY_SCHEMA_VERSION, updatedAt: null, crises: [] };
  const rawList = Array.isArray(raw) ? raw : (Array.isArray(raw.crises) ? raw.crises : []);
  const byId = new Map();
  rawList.forEach((entry) => {
    const rec = normalizeCrisisRecord(entry);
    if (rec) byId.set(rec.id, rec);
  });
  const crises = trimCrises(Array.from(byId.values()), limit);
  const updatedAt = raw && !Array.isArray(raw) ? toIso(raw.updatedAt) : null;
  return {
    schemaVersion: CRISIS_REGISTRY_SCHEMA_VERSION,
    updatedAt: updatedAt,
    crises: crises
  };
}

function timestampMs(raw) {
  if (raw === null || raw === undefined || raw === '') return null;
  const rawStr = String(raw).trim();
  if (hasInvalidCalendarDate(rawStr)) return null;
  let ms = Date.parse(rawStr);
  if (!Number.isFinite(ms) && /^\d{4}-\d{2}-\d{2}$/.test(rawStr)) {
    ms = Date.parse(rawStr + 'T00:00:00Z');
  }
  return Number.isFinite(ms) ? ms : null;
}

// Собственное время события — публикация/происшествие/дата. availableAt —
// только запасной штамп для события вообще без даты: он фиксирует первый
// сбор (первое появление), а повторный сбор того же материала не должен
// добавлять update и омолаживать lastSeen.
function eventOwnTimeMs(ev) {
  const order = [ev.publishedAt, ev.occurredAt, ev.date];
  for (let i = 0; i < order.length; i++) {
    const ms = timestampMs(order[i]);
    if (ms !== null) return ms;
  }
  return null;
}

function eventRecordTimeMs(ev) {
  const own = eventOwnTimeMs(ev);
  if (own !== null) return own;
  return timestampMs(ev.availableAt);
}

function eventUpdate(ev) {
  const time = eventRecordTimeMs(ev);
  return normalizeUpdate({
    at: time === null ? null : new Date(time).toISOString(),
    eventId: ev.id !== undefined && ev.id !== null ? String(ev.id) : null,
    eventKey: ev.eventKey || null,
    version: ev.version || 1,
    direction: ev.direction,
    magnitude: ev.severity,
    reliability: ev.confidence,
    aiScore: ev.aiScore,
    reason: ev.aiReason || ev.reason || '',
    status: ev.status,
    category: ev.category || null,
    sourceKey: ev.sourceKey || null,
    source: ev.source || ev.sourceKey || '',
    title: ev.title || '',
    url: ev.url || ev.link || '',
    resolves: ev.resolves || []
  });
}

function crisisIdForEvent(ev) {
  if (ev.clusterId) return 'cluster:' + ev.clusterId;
  if (ev.eventKey) return 'eventKey:' + ev.eventKey;
  if (ev.id !== undefined && ev.id !== null && String(ev.id).trim()) {
    return 'id:' + String(ev.id).trim();
  }
  const keys = model.newsIdentityKeys(ev);
  if (keys.length) return keys[0];
  return 'event:' + (ev.url || ev.title || 'unknown');
}

function eventSortKey(ev) {
  const time = eventRecordTimeMs(ev);
  return [
    time === null ? '' : new Date(time).toISOString(),
    ev.id !== undefined && ev.id !== null ? String(ev.id) : '',
    ev.eventKey || '',
    ev.clusterId || '',
    ev.title || '',
    ev.url || ''
  ].join('\u0000');
}

function aliasesForEvent(ev) {
  const all = model.newsIdentityKeys(ev).slice();
  [ev.clusterId ? 'cluster:' + ev.clusterId : null,
   ev.eventKey ? 'eventKey:' + ev.eventKey : null,
   ev.id !== undefined && ev.id !== null ? 'id:' + String(ev.id).trim() : null,
   ev.clusterId || null, ev.eventKey || null,
   ev.id !== undefined && ev.id !== null ? String(ev.id).trim() : null].forEach((v) => {
    if (v) all.push(String(v));
  });
  return uniqueStrings(all);
}

export function applyEventsToRegistry(registry, items, asOf, options) {
  const opts = options || {};
  const staleDays = typeof opts.staleDays === 'number' && Number.isFinite(opts.staleDays) &&
    opts.staleDays > 0 ? opts.staleDays : CRISIS_STALE_DAYS;
  const asOfIso = toIso(asOf) || new Date().toISOString();
  const asOfMs = Date.parse(asOfIso);
  const limit = opts.limit || CRISIS_REGISTRY_LIMIT;
  const clean = sanitizeRegistry(registry, limit);
  const records = new Map();
  clean.crises.forEach((rec) => {
    const copy = JSON.parse(JSON.stringify(rec));
    copy._baseStatus = copy.status === 'resolved' && !copy.resolvedBy
      ? 'active' : (copy.status === 'stale' ? 'active' : copy.status);
    records.set(copy.id, copy);
  });

  // Карта алиасов существующих записей (id, eventKeys, aliases, raw-варианты).
  const aliasMap = new Map();
  const registerAlias = (alias, id) => {
    if (!alias) return;
    const key = String(alias);
    if (!aliasMap.has(key)) aliasMap.set(key, id);
  };
  records.forEach((rec) => {
    registerAlias(rec.id, rec.id);
    const rawId = rec.id.replace(/^[a-zA-Z]+:/, '');
    registerAlias(rawId, rec.id);
    rec.aliases.forEach((a) => registerAlias(a, rec.id));
    rec.eventKeys.forEach((k) => {
      registerAlias('eventKey:' + k, rec.id);
      registerAlias(k, rec.id);
    });
  });

  const normalized = (Array.isArray(items) ? items : [])
    .map((item) => model.normalizeEvent(item))
    .filter(Boolean)
    .filter((ev) => !model.eventIsFuture(ev, asOfMs))
    .sort((a, b) => {
      const ka = eventSortKey(a);
      const kb = eventSortKey(b);
      return ka < kb ? -1 : (ka > kb ? 1 : 0);
    });

  const hasExplicitCluster = (rec) => !!rec && (
    String(rec.id).indexOf('cluster:') === 0 ||
    (rec.aliases || []).some((a) => String(a).indexOf('cluster:') === 0)
  );
  const compatibleTarget = (rec, ev) => {
    if (!rec) return false;
    // Разные clusterId не склеиваются по общему заголовку/URL (изоляция
    // кластеров). Точное совпадение clusterId уже проверено выше.
    if (ev.clusterId && hasExplicitCluster(rec)) return false;
    // Разные eventKey тоже не склеиваются по заголовку; совпадение того же
    // eventKey уже проверено выше.
    if (ev.eventKey && rec.eventKeys && rec.eventKeys.length > 0) return false;
    return true;
  };

  normalized.forEach((ev) => {
    const keys = model.newsIdentityKeys(ev);
    // Ищем существующую запись по всем ключам идентичности: сначала
    // cluster/eventKey (они сильнее), затем id/url/длинный заголовок. Если
    // clusterId/eventKey появились у уже известного события позже, это
    // добавляет алиас к старой записи, а не создаёт дубликат кризиса.
    let targetId = null;
    if (ev.clusterId) {
      const clusterKey = 'cluster:' + ev.clusterId;
      if (aliasMap.has(clusterKey)) targetId = aliasMap.get(clusterKey);
    }
    if (!targetId && ev.eventKey) {
      const eventKeyKey = 'eventKey:' + ev.eventKey;
      const candidate = aliasMap.has(eventKeyKey)
        ? aliasMap.get(eventKeyKey)
        : (aliasMap.has(ev.eventKey) ? aliasMap.get(ev.eventKey) : null);
      if (candidate) {
        const candidateRec = records.get(candidate);
        // Точное совпадение eventKey допустимо, но разные clusterId не
        // склеиваются даже при общем eventKey (clusterId авторитетнее).
        if (!(ev.clusterId && hasExplicitCluster(candidateRec))) targetId = candidate;
      }
    }
    if (!targetId) {
      for (let i = 0; i < keys.length; i++) {
        if (!aliasMap.has(keys[i])) continue;
        const candidate = aliasMap.get(keys[i]);
        if (compatibleTarget(records.get(candidate), ev)) {
          targetId = candidate;
          break;
        }
      }
    }
    if (!targetId) targetId = crisisIdForEvent(ev);

    let rec = records.get(targetId);
    if (!rec) {
      rec = {
        schemaVersion: CRISIS_REGISTRY_SCHEMA_VERSION,
        id: targetId,
        title: ev.title || targetId,
        category: ev.category || null,
        firstSeen: null,
        lastSeen: null,
        status: 'active',
        direction: 0,
        peakMagnitude: 0,
        currentMagnitude: 0,
        reliability: null,
        version: 1,
        aliases: [],
        eventKeys: [],
        sources: [],
        updates: [],
        resolvedBy: null,
        resolvedAt: null,
        _baseStatus: 'active'
      };
      records.set(targetId, rec);
    }
    const update = eventUpdate(ev);
    if (eventOwnTimeMs(ev) === null) {
      // Без собственной даты: повторный сбор того же материала отличается
      // только availableAt — не плодим update и оставляем первый (самый
      // ранний) штамп. Заодно схлопываем дубли, накопленные до исправления,
      // и мигрируем legacy-магнитуду, округлённую до 3 знаков (до modelVersion 3).
      const baseKey = updateKeyNormalized(update, { ignoreAt: true });
      const legacyKey = updateKeyNormalized(update, { ignoreAt: true, roundedMagnitude: true });
      // Собираем и точные совпадения, и legacy-округлённые дубли (включая
      // промежуточное состояние «legacy-rounded + уже точный update»).
      const same = rec.updates.filter((u) =>
        updateKeyNormalized(u, { ignoreAt: true }) === baseKey ||
        (isLegacyRoundedMagnitude(u.magnitude) &&
          updateKeyNormalized(u, { ignoreAt: true, roundedMagnitude: true }) === legacyKey));
      if (same.length === 0) {
        rec.updates.push(update);
      } else {
        same.sort((a, b) => (a.at || '') < (b.at || '') ? -1 : ((a.at || '') > (b.at || '') ? 1 : 0));
        const keep = same[0];
        keep.magnitude = update.magnitude;
        if (!keep.eventKey && update.eventKey) keep.eventKey = update.eventKey;
        enrichUpdateMetadata(keep, update);
        if (same.length > 1) {
          const drop = new Set(same.slice(1));
          rec.updates = rec.updates.filter((u) => !drop.has(u));
        }
      }
    } else {
      // Датное событие: точное совпадение updateKey или legacy-округлённая
      // magnitude (раньше округлялась до 3 знаков). Совпавшие дубли, включая
      // промежуточное состояние «legacy-rounded + точный» с тем же at,
      // схлопываем в один update с точной magnitude.
      const exactKey = updateKey(update);
      const legacyKey = updateKeyNormalized(update, { roundedMagnitude: true });
      const exact = rec.updates.filter((u) => updateKey(u) === exactKey);
      const legacy = rec.updates.filter((u) =>
        exact.indexOf(u) === -1 &&
        isLegacyRoundedMagnitude(u.magnitude) &&
        updateKeyNormalized(u, { roundedMagnitude: true }) === legacyKey);
      const same = exact.concat(legacy);
      if (same.length === 0) {
        rec.updates.push(update);
      } else {
        const keep = same[0];
        keep.magnitude = update.magnitude;
        if (!keep.eventKey && update.eventKey) keep.eventKey = update.eventKey;
        enrichUpdateMetadata(keep, update);
        if (same.length > 1) {
          const drop = new Set(same.slice(1));
          rec.updates = rec.updates.filter((u) => !drop.has(u));
        }
      }
    }
    rec.aliases = uniqueStrings(rec.aliases.concat(aliasesForEvent(ev)));
    if (ev.eventKey) rec.eventKeys = uniqueStrings(rec.eventKeys.concat([ev.eventKey]));
    rec.aliases.forEach((a) => registerAlias(a, targetId));
    if (ev.eventKey) {
      registerAlias('eventKey:' + ev.eventKey, targetId);
      registerAlias(ev.eventKey, targetId);
    }
    if (ev.clusterId) registerAlias('cluster:' + ev.clusterId, targetId);
    keys.forEach((k) => registerAlias(k, targetId));
  });

  // Собираем резолверы (разрядка/status resolved с resolves) и закрываем цели,
  // только если цель не новее закрывающего события.
  const closures = new Map();
  records.forEach((rec) => {
    rec.updates.forEach((u) => {
      if (!u.resolves || u.resolves.length === 0) return;
      if (!(u.status === 'resolved' || u.direction < 0)) return;
      const resolverMs = u.at ? Date.parse(u.at) : null;
      u.resolves.forEach((targetAlias) => {
        const targetId = aliasMap.get(String(targetAlias));
        if (!targetId || targetId === rec.id) return;
        const targetRec = records.get(targetId);
        if (!targetRec) return;
        const targetTimes = targetRec.updates.map((x) => x.at).filter(Boolean).sort();
        const targetLast = targetTimes.length ? targetTimes[targetTimes.length - 1] : null;
        const targetLastMs = targetLast ? Date.parse(targetLast) : null;
        if (resolverMs !== null && targetLastMs !== null && resolverMs < targetLastMs) return;
        const prev = closures.get(targetId);
        if (!prev || (resolverMs === null ? -Infinity : resolverMs) >=
            (prev.ms === null ? -Infinity : prev.ms)) {
          closures.set(targetId, {
            ms: Number.isFinite(resolverMs) ? resolverMs : null,
            at: u.at,
            by: u.eventId || u.eventKey || rec.id
          });
        }
      });
    });
  });

  const result = [];
  records.forEach((rec) => {
    const updates = sanitizeUpdates(rec.updates);
    const base = deriveFromUpdates(updates);
    const title = base.title || rec.title || rec.id;
    const category = base.category || rec.category || null;
    let peak = Math.max(rec.peakMagnitude || 0, base.peakMagnitude || 0);
    // Legacy-пик, округлённый до 3 знаков, заменяем точным значением из
    // мигрированных updates (если это тот же пик, а не независимый старый).
    if (base.peakMagnitude > 0 && isLegacyRoundedMagnitude(rec.peakMagnitude) &&
        roundedMagnitude(rec.peakMagnitude) === roundedMagnitude(base.peakMagnitude)) {
      peak = base.peakMagnitude;
    }
    const sources = mergeSources(rec.sources, updates.map(sourceRef));
    const eventKeys = uniqueStrings((rec.eventKeys || []).concat(
      updates.map((u) => u.eventKey).filter(Boolean)
    ));
    const aliases = uniqueStrings((rec.aliases || []).concat(
      eventKeys.map((k) => 'eventKey:' + k)
    ));
    const out = {
      schemaVersion: CRISIS_REGISTRY_SCHEMA_VERSION,
      id: rec.id,
      title: title,
      category: category,
      firstSeen: base.firstSeen || rec.firstSeen || null,
      lastSeen: base.lastSeen || rec.lastSeen || null,
      status: base.status,
      direction: base.direction,
      peakMagnitude: peak,
      currentMagnitude: base.currentMagnitude,
      reliability: base.reliability !== null ? base.reliability : rec.reliability,
      version: base.version,
      aliases: aliases,
      eventKeys: eventKeys,
      sources: sources,
      updates: updates,
      resolvedBy: null,
      resolvedAt: null,
      _baseStatus: base.status
    };

    // Существующее закрытие сохраняется, пока цель не получила более новое событие.
    if (rec.resolvedBy && rec.resolvedAt) {
      const closeMs = Date.parse(rec.resolvedAt);
      const lastMs = out.lastSeen ? Date.parse(out.lastSeen) : null;
      if (Number.isFinite(closeMs) && (lastMs === null || lastMs <= closeMs)) {
        out.resolvedBy = rec.resolvedBy;
        out.resolvedAt = rec.resolvedAt;
      }
    }
    const freshClosure = closures.get(rec.id);
    if (freshClosure) {
      const prevMs = out.resolvedAt ? Date.parse(out.resolvedAt) : -Infinity;
      const newMs = freshClosure.ms === null ? -Infinity : freshClosure.ms;
      if (!out.resolvedAt || newMs >= prevMs) {
        out.resolvedBy = freshClosure.by;
        out.resolvedAt = freshClosure.at;
      }
    }
    if (out.resolvedBy && out.resolvedAt) {
      out.status = 'resolved';
      out.direction = 0;
      out.currentMagnitude = 0;
    } else if (out._baseStatus === 'active') {
      if (out.lastSeen) {
        const ageDays = (asOfMs - Date.parse(out.lastSeen)) / 86400000;
        out.status = ageDays >= staleDays ? 'stale' : 'active';
      } else {
        out.status = 'active';
      }
    } else if (out._baseStatus === 'stale') {
      out.status = 'stale';
    } else {
      out.status = out._baseStatus;
    }
    if (out.status === 'conflict') {
      out.direction = 0;
      out.currentMagnitude = 0;
    }
    result.push(out);
  });

  const trimmed = trimCrises(result, limit).map((rec) => {
    const copy = Object.assign({}, rec);
    delete copy._baseStatus;
    return normalizeCrisisRecord(copy);
  }).filter(Boolean);
  return {
    schemaVersion: CRISIS_REGISTRY_SCHEMA_VERSION,
    updatedAt: asOfIso,
    crises: trimmed
  };
}

// Преобразование активных/устаревших кризисов реестра в синтетические
// новости для computeClock: реестр становится источником состояния, а не
// верхушка ленты. Resolved/conflict исключаются.
export function registryToClockItems(registry) {
  const clean = sanitizeRegistry(registry);
  const items = [];
  clean.crises.forEach((rec) => {
    if (rec.status === 'resolved' || rec.status === 'conflict') return;
    const updates = rec.updates || [];
    const latest = updates.length ? updates[updates.length - 1] : null;
    const direction = rec.direction === -1 || rec.direction === 1 ? rec.direction : 0;
    // 1.0 — допустимая magnitude (например, сильный словарный вклад); atanh(1)
    // бесконечен, поэтому берём ближайшее представимое значение без потери
    // точности округления (разница вклада < 1e-5 с).
    const magnitude = Math.max(0, Math.min(0.999999, rec.currentMagnitude || 0));
    // Канон ИИ-вклада: score определяет вклад (aiDelta), magnitude — severity
    // кризиса. Храним score в update явно; для старых записей без него
    // сохраняем прежнюю конвертацию magnitude → aiScore (обратную к aiDelta).
    let aiScore = 0;
    if (direction !== 0) {
      // Берём score только из последнего обновления: если новое событие
      // оценено словарём (aiScore=null), старый ИИ-score не должен «перебивать»
      // новую оценку. Если в записи уже есть ИИ-оценки, для нового словарного
      // обновления конвертируем его собственную magnitude (кризисная
      // currentMagnitude — пик по всем обновлениям и устарела бы). Для старых
      // записей без aiScore вовсе — прежняя конвертация из currentMagnitude.
      const latestAi = latest && typeof latest.aiScore === 'number' && Number.isFinite(latest.aiScore)
        ? latest.aiScore : null;
      const hasAnyAi = updates.some((u) =>
        typeof u.aiScore === 'number' && Number.isFinite(u.aiScore));
      if (latestAi !== null && ((direction > 0 && latestAi > 0) || (direction < 0 && latestAi < 0))) {
        aiScore = latestAi;
      } else {
        const legacyMagnitude = hasAnyAi && latest
          ? Math.max(0, Math.min(0.999999, latest.magnitude || 0))
          : magnitude;
        if (legacyMagnitude > 0) {
          aiScore = direction * Math.atanh(legacyMagnitude) * model.AI_SCORE_SOFT;
        }
      }
    }
    const reasonSource = updates.slice().reverse().find((u) => u.reason);
    const at = rec.lastSeen || (latest && latest.at) || null;
    const source = rec.sources && rec.sources.length ? rec.sources[0] : null;
    const title = (latest && latest.title) || rec.title || rec.id;
    items.push({
      id: 'registry:' + rec.id,
      title: title,
      summary: '',
      date: at,
      publishedAt: at,
      availableAt: at,
      clusterId: rec.id.indexOf('cluster:') === 0 ? rec.id.slice('cluster:'.length) : rec.id,
      eventKey: rec.eventKeys && rec.eventKeys.length ? rec.eventKeys[0] : null,
      sourceKey: (latest && latest.sourceKey) || (source && source.key) || null,
      source: (latest && latest.source) || (source && source.name) || '',
      category: rec.category || null,
      direction: direction,
      severity: magnitude,
      confidence: rec.reliability,
      aiScore: aiScore,
      aiCategory: rec.category || null,
      aiReason: reasonSource ? reasonSource.reason : '',
      status: 'active',
      link: (latest && latest.url) || ''
    });
  });
  return items;
}

export function registryCrisisStates(registry, asOf, options) {
  const opts = options || {};
  const staleDays = typeof opts.staleDays === 'number' && Number.isFinite(opts.staleDays) &&
    opts.staleDays > 0 ? opts.staleDays : CRISIS_STALE_DAYS;
  const asOfIso = toIso(asOf) || new Date().toISOString();
  const asOfMs = Date.parse(asOfIso);
  const clean = sanitizeRegistry(registry);
  return clean.crises.map((rec) => {
    const lastMs = rec.lastSeen ? Date.parse(rec.lastSeen) : null;
    const ageDays = lastMs !== null ? Math.max(0, (asOfMs - lastMs) / 86400000) : null;
    let status = rec.status;
    if (status === 'active' && ageDays !== null && ageDays >= staleDays) status = 'stale';
    const direction = status === 'conflict' ? null : (status === 'resolved' ? 0 : rec.direction);
    const severity = status === 'conflict' ? null : (status === 'resolved' ? 0 : rec.currentMagnitude);
    const eventIds = [];
    rec.updates.forEach((u) => {
      if (u.eventId !== null && u.eventId !== undefined && eventIds.indexOf(u.eventId) === -1) {
        eventIds.push(u.eventId);
      }
    });
    return {
      id: rec.id,
      status: status,
      resolved: status === 'resolved',
      stale: status === 'stale',
      resolvedBy: rec.resolvedBy,
      resolvedAt: rec.resolvedAt,
      version: rec.version,
      direction: direction,
      severity: severity,
      firstSeen: rec.firstSeen,
      lastSeen: rec.lastSeen,
      asOf: asOfIso,
      ageDays: ageDays === null ? null : Math.round(ageDays * 1000) / 1000,
      staleAfterDays: staleDays,
      eventCount: rec.updates.length,
      eventIds: eventIds,
      sources: rec.sources,
      eventKeys: rec.eventKeys
    };
  }).sort((a, b) => (a.id < b.id ? -1 : (a.id > b.id ? 1 : 0)));
}

export function registrySummary(registry) {
  const clean = sanitizeRegistry(registry);
  const counts = { total: clean.crises.length, active: 0, stale: 0, resolved: 0, conflict: 0 };
  clean.crises.forEach((rec) => {
    if (counts[rec.status] !== undefined) counts[rec.status]++;
  });
  return {
    schemaVersion: clean.schemaVersion,
    updatedAt: clean.updatedAt,
    counts: counts,
    crises: clean.crises.map((rec) => ({
      id: rec.id, status: rec.status, direction: rec.direction,
      currentMagnitude: rec.currentMagnitude, lastSeen: rec.lastSeen
    }))
  };
}
