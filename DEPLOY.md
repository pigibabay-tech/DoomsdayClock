# Деплой общей истории и серверного расчёта (S1+) на Netlify

**Статус на 20.12.2026: v1.6.0 задеплоена и проверена вживую** (после
условного «да» пользователя на деплой после ревью/QA). Бэкенд на
`doomsday-clock-ai` (`https://doomsday-clock-ai.netlify.app`) — 3 функции
(`history`, `history-snapshot`, `score`), Blobs store `doomsday-history`
(`doomsday-history-v1`, `doomsday-crisis-registry-v1`, `doomsday-ai-cache-v1`).
Живые проверки после деплоя (20.12.2026):
- `GET /.netlify/functions/history` → 200 JSON (`modelVersion = 3`); плановый тик
  `08:00:57Z` создал снимок `index=71.6`, `seconds=74`, `sources` = UN News
  (`ok`, 30) + BBC World (`ok`, 22), `sourcesComplete=true`, `aiScored=52`,
  `vectors` и `crisisCounts` на месте; старые вкладки/снимки без метаданных
  нормализуются с `schemaVersion=1`.
- `POST /.netlify/functions/score` с `Origin: https://pigibabay-tech.github.io` и
  `lang=en` → 200, `model=gemini-3.5-flash-lite`, причина на английском;
  без/чужой Origin → 403 `origin_not_allowed` (без CORS); `OPTIONS` → 204.
- GitHub Pages: `index.html` содержит `displayReading`/`sourcesComplete`,
  `sw.js` — `doomsday-clock-v17`, `manifest.json` — `version 1.6.0`.
- Живой браузер (in-app Chromium): страница открылась, подпись
  «Серверный расчёт (общий) · 20.12, 13:00», индекс `71.6 / 100 · растёт`,
  `DEFCON 2`, 74 секунды до полуночи, график — «общая (сервер)», 8 снимков;
  ошибок приложения в консоли нет (только предсуществующий 404 `favicon.ico`).
- Найденная при живом деплое особенность: CJS-обработчик `exports.handler`
  (Lambda-совместимый) не получает контекст Netlify Blobs автоматически —
  `getStore()` бросал «environment has not been configured», из-за чего
  fail-closed отдавал 503. Исправлено в `a8db1b6`: перед `getStore` вызывается
  `connectLambda(event)`, консистентность Blobs — по умолчанию (в Lambda-контексте
  нет `uncachedEdgeURL` для `strong`), атомарность держится на условных записях
  `onlyIfNew`/`onlyIfMatch`. Старая версия маскировала это fail-open'ом.
- **Релиз опубликован 20.12.2026:** тег `v1.6.0`, GitHub Release Latest
  (`v1.6.0 — Единый серверный расчёт и надёжность`) с ассетом
  `doomsday-clock-v1.6.0.zip`, локальный снимок
  `_archive\doomsday-clock-v1.6.0-2026-12-20.zip`.

Ниже — инструкция для деплоя/повторного деплоя/отката.

## Статус v1.6.1 (20.12.2026)

Патч дат в ленте новостей: функции Netlify не менялись, передеплой не
требовался; GitHub Pages отдаёт `manifest.json` `1.6.1` и SW
`doomsday-clock-v18`, в браузере даты карточек — `ДД.ММ.ГГГГ`
(`10.12.2026`), форматы RU/EN/ZH проверены. Серверные функции остаются от
v1.6.0 (`a8db1b6`/`d98dc9a`). Релиз v1.6.1 опубликован 20.12.2026: тег
`v1.6.1`, GitHub Release Latest с ассетом `doomsday-clock-v1.6.1.zip`, снимок
`_archive\doomsday-clock-v1.6.1-2026-12-20.zip`.

## Что подготовлено

- `netlify.toml` в корне: `functions = "netlify/functions"`,
  `publish = "ai-proxy/public"` (заглушка сайта `doomsday-clock-ai`).
- `netlify/functions/history.mjs` — публичный read-only GET:
  `https://doomsday-clock-ai.netlify.app/.netlify/functions/history`
  (CORS `*`, `Cache-Control: public, max-age=60`).
- `netlify/functions/history-snapshot.mjs` — Scheduled Function
  `*/30 * * * *`: серверный сбор канонических лент (UN News, BBC World — прямой
  RSS), ИИ-оценка с кэшем в Blobs (`AI_API_KEY`/`AI_API_URL`/`AI_MODEL` из
  окружения; без ключа — тихий словарный откат), реестр кризисов и снимок в
  Blobs store `doomsday-history` (`doomsday-history-v1`,
  `doomsday-crisis-registry-v1`, `doomsday-ai-cache-v1`).
- `netlify/functions/score.js` — обёртка на канонический
  `ai-proxy/netlify/functions/score.js` (общий `ai-contract.cjs` из корня).
  Посредник принимает POST/OPTIONS только с разрешённого `Origin`, тело ≤ 64 КБ
  в байтах UTF-8, массив `items` от 1 до 12 с непустыми `id`/`title` (битые/лишние
  → 400 `bad_items`), необязательный `lang` (ru/en/zh);
  лимиты IP/global — условные записи Blobs с повтором при гонке, при
  недоступном хранилище fail-closed 503 `rate_limit_unavailable`; таймаут
  upstream `UPSTREAM_TIMEOUT_MS` (8 с) → 504 `upstream_timeout`.
- `package.json` корня: зависимость `@netlify/blobs`, скрипты
  `test`/`calibrate`/`benchmark`/`mutate`/`heldout`.
- `index.html`: `SHARED_HISTORY_URL` указывает на
  `https://doomsday-clock-ai.netlify.app/.netlify/functions/history`; основной
  показ часов — последний общий серверный снимок (`displayReading`), локальный
  расчёт — запасной вариант; при недоступности функции клиент молча работает на
  локальной истории.

## Что нужно от пользователя

1. Явное «да» на push/деплой/релиз (обновление существующего сайта
   `doomsday-clock-ai` и GitHub Pages).
2. Авторизация Netlify в терминале: либо `netlify login` (браузер), либо
   переменная окружения `NETLIFY_AUTH_TOKEN` (personal access token).
3. Подтверждение, что деплоим в существующий сайт `doomsday-clock-ai`
   (`https://doomsday-clock-ai.netlify.app`). Если нужен отдельный сайт —
   сказать его имя; тогда `SHARED_HISTORY_URL` надо будет поменять и
   задеплоить статику повторно.

## Команды (после «да» и авторизации)

```bash
# 1. Установить CLI (если ещё нет) и войти
npm install -g netlify-cli
netlify login

# 2. Из корня проекта привязать существующий сайт (ID или выбор из списка)
cd D:\!VibeCode\Main\_published\doomsday-clock
netlify link

# 3. Задеплоить функции и статику в прод
netlify deploy --prod --dir=ai-proxy/public

# 4. Проверить историю
curl -s https://doomsday-clock-ai.netlify.app/.netlify/functions/history
# ожидаем JSON: schemaVersion, modelVersion=3, updatedAt, snapshots[];
# у свежих снимков есть sources, sourcesComplete, aiScored, crisisCounts, vectors

# 5. Проверить ИИ-посредник (Origin обязателен)
curl -s -X POST https://doomsday-clock-ai.netlify.app/.netlify/functions/score \
  -H "Origin: https://pigibabay-tech.github.io" \
  -H "Content-Type: application/json" \
  -d '{"items":[{"id":"t1","title":"test","summary":""}],"lang":"ru"}'
# ожидаем 200 с results и model; без Origin/чужой Origin — 403 origin_not_allowed;
# server_not_configured — если не задан AI_API_KEY
```

Прямой HTTP-вызов `/.netlify/functions/history-snapshot` извне возвращает 403
(scheduled function, ожидаемо); снимок появляется после планового тика.

## Переменные окружения

Новых обязательных переменных для общей истории нет: используется
`@netlify/blobs` и store `doomsday-history`. Переменные ИИ
(`AI_API_KEY`, `AI_API_URL`, `AI_MODEL`, `ALLOWED_ORIGINS`, `PER_IP_DAILY`,
`GLOBAL_DAILY`) должны остаться на сайте — теперь их использует и
`history-snapshot` (серверный скорер), а `UPSTREAM_TIMEOUT_MS` (необязательно)
задаёт таймаут upstream посредника (по умолчанию 8000 мс).

## Проверка после деплоя

- `GET /.netlify/functions/history` отдаёт 200 JSON с `modelVersion = 3`;
  у новых снимков `sources` (UN News/BBC World, статусы `ok/empty/failed`) и
  `sourcesComplete`.
- `POST /.netlify/functions/score` с разрешённым `Origin` работает; без/чужой
  `Origin` → 403; при недоступных Blobs лимитов → 503 `rate_limit_unavailable`.
- Через 30 минут (или после планового тика) `history-snapshot` создаёт снимок v3;
  в его суточной сводке видны `fetchedCount`, `sourceKeys`, `sources`,
  `sourcesComplete`, `aiScored`, `aiRequests`; при рабочем `AI_API_KEY`
  `aiScored > 0`, при сбое ИИ — тихий словарный откат (`aiScored = 0`, снимок есть).
- Статика GitHub Pages: `model.js` — `MODEL_VERSION = 3`, `sw.js` —
  `CACHE_NAME = doomsday-clock-v17`; в браузере часы показывают подпись
  «Серверный расчёт (общий) · время» (или «данные неполные», если часть
  источников не ответила), график — «общая (сервер)».
- Если Scheduled Function не настроилась автоматически в тарифе — проверить
  в Netlify UI: Site configuration → Functions → Scheduled Functions.

## Откат

Если что-то пошло не так: откатить деплой в Netlify UI (Deploys → предыдущий
deploy → Publish deploy) или временно вернуть `SHARED_HISTORY_URL = ''` в
`index.html` и задеплоить статику; клиентский fallback уже безопасен
(показывает локальный расчёт и локальную историю).
