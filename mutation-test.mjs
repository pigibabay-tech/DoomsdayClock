import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Мини-мутатор для чистой модели: каждый смысловой мутант проверяется в
// отдельной временной копии проекта прогоном model.test.mjs. Классификация:
// killed (тесты упали), survived (тесты прошли), timeout.
// Запуск: node mutation-test.mjs [--json]

const ROOT = path.dirname(fileURLToPath(import.meta.url));

export const MUTANTS = [
  {
    id: 'M01', critical: true, file: 'model.js',
    description: 'RANGE_AWAY 60 → 30 (асимметрия разрядки)',
    find: 'const RANGE_AWAY = 60;',
    replace: 'const RANGE_AWAY = 30;'
  },
  {
    id: 'M02', critical: true, file: 'model.js',
    description: 'RANGE_TOWARD 60 → 30 (асимметрия эскалации)',
    find: 'const RANGE_TOWARD = 60;',
    replace: 'const RANGE_TOWARD = 30;'
  },
  {
    id: 'M03', critical: true, file: 'model.js',
    description: 'SIGNIFICANT_DELTA 0.2 → 0.0 (шум становится значимым)',
    find: 'const SIGNIFICANT_DELTA = 0.2;',
    replace: 'const SIGNIFICANT_DELTA = 0.0;'
  },
  {
    id: 'M04', critical: true, file: 'model.js',
    description: 'CONFIDENCE_ITEMS 4 → 0 (уверенность всегда 1)',
    find: 'const CONFIDENCE_ITEMS = 4;',
    replace: 'const CONFIDENCE_ITEMS = 0;'
  },
  {
    id: 'M05', critical: true, file: 'model.js',
    description: 'удалена дедупликация по id',
    find: "if (id) keys.push('id:' + id);",
    replace: "if (false && id) keys.push('id:' + id);"
  },
  {
    id: 'M06', critical: true, file: 'model.js',
    description: 'удалена дедупликация по clusterId',
    find: "if (cluster) keys.push('cluster:' + cluster);",
    replace: "if (false && cluster) keys.push('cluster:' + cluster);"
  },
  {
    id: 'M07', critical: true, file: 'model.js',
    description: 'удалена дедупликация по eventKey',
    find: "if (eventKey) keys.push('eventKey:' + eventKey);",
    replace: "if (false && eventKey) keys.push('eventKey:' + eventKey);"
  },
  {
    id: 'M08', critical: true, file: 'model.js',
    description: 'будущие события попадают в кризисы',
    find: 'if (eventIsFuture(ev, asOfMs)) return;',
    replace: 'if (false && eventIsFuture(ev, asOfMs)) return;'
  },
  {
    id: 'M09', critical: true, file: 'model.js',
    description: 'будущие события не исключаются из расчёта часов',
    find: 'const future = eventIsFuture(item, asOfMs);',
    replace: 'const future = false;'
  },
  {
    id: 'M10', critical: true, file: 'model.js',
    description: 'stale наступает через 70 дней вместо 7 (тишина = активность)',
    find: '? opts.staleDays : 7;',
    replace: '? opts.staleDays : 70;'
  },
  {
    id: 'M11', critical: true, file: 'model.js',
    description: 'resolves больше не закрывает кризис',
    find: 'if (resolvedInfo) {',
    replace: 'if (resolvedInfo && false) {'
  },
  {
    id: 'M12', critical: true, file: 'model.js',
    description: 'resolved-кризис снова участвует в расчёте',
    find: "if (state.status === 'resolved' || state.status === 'conflict') {",
    replace: "if (state.status === 'conflict') {"
  },
  {
    id: 'M13', critical: true, file: 'model.js',
    description: 'старая разрядка закрывает более новый кризис',
    find: 'if (resolverMs !== null && targetLast !== null && resolverMs < targetLast) return;',
    replace: 'if (false && resolverMs !== null && targetLast !== null && resolverMs < targetLast) return;'
  },
  {
    id: 'M14', critical: true, file: 'model.js',
    description: 'конфликт active/resolved больше не даёт conflict',
    find: "if (statuses.has('resolved') && statuses.has('active')) {",
    replace: "if (false && statuses.has('resolved') && statuses.has('active')) {"
  },
  {
    id: 'M15', critical: true, file: 'model.js',
    description: 'нет данных → status ok вместо no_data',
    find: "if (!hasData) status = 'no_data';",
    replace: "if (!hasData) status = 'ok';"
  },
  {
    id: 'M16', critical: true, file: 'model.js',
    description: 'нет сигнала → ok вместо insufficient_data',
    find: 'const hasSignal = result.significantCount > 0;',
    replace: 'const hasSignal = result.significantCount >= 0;'
  },
  {
    id: 'M17', critical: true, file: 'model.js',
    description: 'порог DEFCON 3 сдвинут 50 → 55',
    find: 'const DEFCON_INDEX_THRESHOLDS = [80, 65, 50, 40];',
    replace: 'const DEFCON_INDEX_THRESHOLDS = [80, 65, 55, 40];'
  },
  {
    id: 'M18', critical: true, file: 'model.js',
    description: 'тренд смешивает снимки старой версии модели',
    find: '.filter((s) => s.modelVersion === MODEL_VERSION &&',
    replace: '.filter((s) => true &&'
  },
  {
    id: 'M19', critical: true, file: 'shared-history-service.mjs',
    description: 'пустой сбор снова перезаписывает общую историю',
    find: 'if (fetched.length === 0) {',
    replace: 'if (false && fetched.length === 0) {'
  },
  {
    id: 'M20', critical: true, file: 'ai-contract.cjs',
    description: 'нулевой score ИИ превращается в +1',
    find: 'if (direction === 0) score = 0;',
    replace: 'if (direction === 0) score = 1;'
  },
  {
    id: 'M21', critical: true, file: 'event-layer.mjs',
    description: 'event-layer пропускает будущие события в записи',
    find: '.filter((ev) => !Number.isFinite(cutoff) || !model.eventIsFuture(ev, cutoff))',
    replace: '.filter(() => true)'
  },
  {
    id: 'M22', critical: true, file: 'server-feeds.mjs',
    description: 'неполный сбор лент снова считается полным (complete всегда true)',
    find: 'const complete = sources.length > 0 && sources.every((s) => s.status === \'ok\');',
    replace: 'const complete = true;'
  },
  {
    id: 'M23', critical: true, file: 'event-layer.mjs',
    description: 'resolved-запись сохраняет положительный direction',
    find: 'direction: status === \'resolved\' ? 0 : (latest ? latest.direction : 0),',
    replace: 'direction: latest ? latest.direction : 0,'
  },
  {
    id: 'M24', critical: true, file: 'crisis-registry.mjs',
    description: 'старая разрядка закрывает в реестре более новый кризис',
    find: 'if (resolverMs !== null && targetLastMs !== null && resolverMs < targetLastMs) return;',
    replace: 'if (false && resolverMs !== null && targetLastMs !== null && resolverMs < targetLastMs) return;'
  },
  {
    id: 'M25', critical: true, file: 'crisis-registry.mjs',
    description: 'resolved-кризис из реестра снова идёт в расчёт часов',
    find: 'if (rec.status === \'resolved\' || rec.status === \'conflict\') return;',
    replace: 'if (false && (rec.status === \'resolved\' || rec.status === \'conflict\')) return;'
  },
  {
    id: 'M26', critical: true, file: 'server-feeds.mjs',
    description: 'упавшая/невалидная лента получает статус ok вместо failed',
    find: "let status = 'failed';",
    replace: "let status = 'ok';"
  },
  {
    id: 'M27', critical: true, file: 'server-feeds.mjs',
    description: 'лента без pubDate подменяется датой сбора',
    find: 'publishedAt: pubDate || null,',
    replace: 'publishedAt: pubDate || availableAt,'
  },
  {
    id: 'M28', critical: true, file: 'crisis-registry.mjs',
    description: 'реестр снова переводит magnitude в aiScore не той константой (завышает вклад)',
    find: 'aiScore = direction * Math.atanh(legacyMagnitude) * model.AI_SCORE_SOFT;',
    replace: 'aiScore = direction * Math.atanh(legacyMagnitude) * model.ITEM_DELTA_SOFT;'
  },
  {
    id: 'M29', critical: true, file: 'crisis-registry.mjs',
    description: 'событие без даты снова добавляет update и омолаживает lastSeen на каждом сборе',
    find: 'if (eventOwnTimeMs(ev) === null) {',
    replace: 'if (false && eventOwnTimeMs(ev) === null) {'
  },
  {
    id: 'M30', critical: true, file: 'server-ai.mjs',
    description: 'кэш ИИ больше не используется (повторный запрос за кэшированные оценки)',
    find: 'if (hit && Number.isFinite(hit.t) && hit.t > 0 && hit.t <= nowMs && (nowMs - hit.t) <= ttlMs) {',
    replace: 'if (false && hit && Number.isFinite(hit.t) && hit.t > 0 && hit.t <= nowMs && (nowMs - hit.t) <= ttlMs) {'
  },
  {
    id: 'M31', critical: true, file: 'server-ai.mjs',
    description: 'ошибка upstream ИИ роняет плановый снимок вместо тихого отката',
    find: "    } catch (e) {\n      // Тихий откат к словарю: не роняем плановый снимок из-за ИИ.\n      break;\n    }",
    replace: "    } catch (e) {\n      throw e;\n    }"
  },
  {
    id: 'M32', critical: true, file: 'ai-proxy/netlify/functions/score.js',
    description: 'ИИ-посредник принимает POST без разрешённого Origin',
    find: "    if (!originAllowed) return reply(403, { error: 'origin_not_allowed' }, origin, config);\n    if (!config.apiKey) return reply(500, { error: 'server_not_configured' }, origin, config);",
    replace: "    if (false && !originAllowed) return reply(403, { error: 'origin_not_allowed' }, origin, config);\n    if (!config.apiKey) return reply(500, { error: 'server_not_configured' }, origin, config);"
  },
  {
    id: 'M33', critical: true, file: 'ai-proxy/netlify/functions/score.js',
    description: 'недоступное хранилище лимитов больше не даёт fail-closed 503',
    find: "      if (limit.unavailable) return reply(503, { error: 'rate_limit_unavailable' }, origin, config);\n      return reply(429, { error: 'rate_limited', reason: limit.reason }, origin, config);",
    replace: "      if (false && limit.unavailable) return reply(503, { error: 'rate_limit_unavailable' }, origin, config);\n      return reply(429, { error: 'rate_limited', reason: limit.reason }, origin, config);"
  },
  {
    id: 'M34', critical: true, file: 'ai-proxy/netlify/functions/score.js',
    description: 'лимит тела посредника снова считается в символах, а не в байтах UTF-8',
    find: "if (Buffer.byteLength(rawBody, 'utf8') > MAX_BODY_BYTES) {",
    replace: 'if (rawBody.length > MAX_BODY_BYTES) {'
  }
];

const COPY_ITEMS = [
  'model.js', 'index.html', 'model-harness.mjs', 'model.test.mjs',
  'shared-history.mjs', 'shared-history-service.mjs', 'shared-history-netlify.mjs',
  'server-feeds.mjs', 'event-layer.mjs', 'benchmark.mjs', 'sw.js', 'manifest.json',
  'calibration', 'ai-contract.cjs', 'server-ai.mjs',
  'ai-proxy/netlify/functions/score.js', 'package.json',
  'netlify.toml', 'netlify/functions/score.js', 'mutation-test.mjs',
  'RELEASE-NOTES.md', 'crisis-registry.mjs',
  'README.md', 'README.en.md', 'DEPLOY.md', 'retrospective.mjs'
];

function copyProject(dest) {
  fs.mkdirSync(dest, { recursive: true });
  COPY_ITEMS.forEach((rel) => {
    const src = path.join(ROOT, rel);
    if (!fs.existsSync(src)) return;
    fs.cpSync(src, path.join(dest, rel), { recursive: true });
  });
}

function runTests(dir, timeout = 45000) {
  const started = Date.now();
  const res = spawnSync(process.execPath, ['--test', 'model.test.mjs'], {
    cwd: dir,
    timeout: timeout,
    stdio: 'ignore',
    windowsHide: true
  });
  return {
    status: res.status,
    signal: res.signal,
    error: res.error ? String(res.error.code || res.error.message) : null,
    ms: Date.now() - started
  };
}

export function runMutationSuite() {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'doomsday-mutation-'));
  const baseDir = path.join(tempRoot, 'base');
  const results = [];
  let baseline;
  try {
    copyProject(baseDir);
    baseline = runTests(baseDir);
    if (baseline.status !== 0) {
      return {
        ok: false,
        baseline,
        results,
        summary: { total: MUTANTS.length, killed: 0, survived: 0, timeout: 0, invalid: 0 }
      };
    }
    MUTANTS.forEach((m) => {
      const fileRel = m.file || 'model.js';
      const fileSrc = fs.readFileSync(path.join(ROOT, fileRel), 'utf8');
      const occurrences = fileSrc.split(m.find).length - 1;
      if (occurrences !== 1) {
        results.push({
          id: m.id, description: m.description, critical: m.critical,
          outcome: 'invalid', detail: `find в ${fileRel} встречается ${occurrences} раз`, ms: 0
        });
        return;
      }
      const dir = path.join(tempRoot, m.id);
      fs.cpSync(baseDir, dir, { recursive: true });
      const mutated = fileSrc.replace(m.find, m.replace);
      fs.writeFileSync(path.join(dir, fileRel), mutated, 'utf8');
      const run = runTests(dir);
      const outcome = run.status === 0
        ? 'survived'
        : (run.signal === 'SIGTERM' || run.error === 'ETIMEDOUT' ? 'timeout' : 'killed');
      results.push({
        id: m.id, description: m.description, critical: m.critical,
        outcome: outcome, ms: run.ms,
        detail: outcome === 'timeout' ? 'таймаут' : ''
      });
      fs.rmSync(dir, { recursive: true, force: true });
    });
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
  const summary = {
    total: results.length,
    killed: results.filter((r) => r.outcome === 'killed').length,
    survived: results.filter((r) => r.outcome === 'survived').length,
    timeout: results.filter((r) => r.outcome === 'timeout').length,
    invalid: results.filter((r) => r.outcome === 'invalid').length
  };
  const criticalSurvived = results.filter((r) => r.critical && r.outcome !== 'killed').length;
  return { ok: criticalSurvived === 0, baseline, results, summary };
}

export function formatMutationReport(report) {
  const lines = [];
  lines.push('Мутационное тестирование модулей проекта');
  lines.push(`Базовый прогон: ${report.baseline.status === 0 ? 'OK' : 'FAIL'} (${report.baseline.ms} мс)`);
  report.results.forEach((r) => {
    lines.push(`${r.outcome === 'killed' ? 'KILLED  ' : (r.outcome === 'survived' ? 'SURVIVED' : r.outcome.toUpperCase().padEnd(8))} ${r.id} ${r.description}${r.detail ? ' — ' + r.detail : ''}`);
  });
  const s = report.summary;
  lines.push(`Итого: создано ${s.total}, убито ${s.killed}, выжило ${s.survived}, таймаутов ${s.timeout}, некорректных ${s.invalid}`);
  lines.push(report.ok ? 'Критичные инварианты: выживших нет.' : 'ЕСТЬ ВЫЖИВШИЕ/НЕКОРРЕКТНЫЕ В КРИТИЧНЫХ ИНВАРИАНТАХ!');
  return lines.join('\n');
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const report = runMutationSuite();
  if (process.argv.includes('--json')) console.log(JSON.stringify(report, null, 2));
  else console.log(formatMutationReport(report));
  if (!report.ok) process.exitCode = 1;
}
