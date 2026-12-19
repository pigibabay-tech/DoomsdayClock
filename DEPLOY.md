# Деплой общей истории (S1+) на Netlify

**Статус на 20.12.2026: релиз `v1.5.2` опубликован** (после явного «да»
пользователя). Бэкенд передеплоен на `doomsday-clock-ai`
(`https://doomsday-clock-ai.netlify.app`): 3 функции (`history`,
`history-snapshot`, `score`), Blobs store `doomsday-history`;
`GET /.netlify/functions/history` → 200 JSON с `modelVersion = 3`;
`POST/OPTIONS /.netlify/functions/score` работает (`OPTIONS` → 204, CORS
`https://pigibabay-tech.github.io`). Плановый тик `history-snapshot` 21:00:56 UTC
создал первый снимок v3 (`index=67.8`, `seconds=76`, `status='ok'`); старые
снимки v2 отфильтрованы. Статический фронтенд на GitHub Pages опубликован:
живая страница содержит `feedLoaded`, `model.js` — `MODEL_VERSION = 3`,
`sw.js` — `CACHE_NAME = doomsday-clock-v16`. Прямой HTTP-вызов
`/.netlify/functions/history-snapshot` извне возвращает 403 (scheduled function,
ожидаемо).

Ниже — исходная инструкция; она же для повторного деплоя/отката.

## Что уже подготовлено

- `netlify.toml` в корне: `functions = "netlify/functions"`,
  `publish = "ai-proxy/public"` (существующая заглушка сайта `doomsday-clock-ai`
  сохраняется).
- `netlify/functions/history.mjs` — публичный read-only GET:
  `https://doomsday-clock-ai.netlify.app/.netlify/functions/history`
  (CORS `*`, `Cache-Control: public, max-age=60`).
- `netlify/functions/history-snapshot.mjs` — Scheduled Function
  `*/30 * * * *`, пишет снимок в Netlify Blobs store `doomsday-history`.
- `netlify/functions/score.js` — обёртка на канонический
  `ai-proxy/netlify/functions/score.js` (ИИ-прокси остаётся доступен).
- `package.json` корня: зависимость `@netlify/blobs`, скрипты
  `test`/`calibrate`/`benchmark`/`mutate`/`heldout`.
- `index.html`: `SHARED_HISTORY_URL` уже указывает на
  `https://doomsday-clock-ai.netlify.app/.netlify/functions/history`; при
  недоступности функции клиент молча работает на локальной истории.

## Что нужно от пользователя

1. Явное «да» на деплой (и, если нужно, на обновление существующего сайта
   `doomsday-clock-ai`).
2. Авторизация Netlify в терминале: либо `netlify login` (браузер),
   либо переменная окружения `NETLIFY_AUTH_TOKEN` (personal access token).
3. Подтверждение, что деплоим в существующий сайт `doomsday-clock-ai`
   (он же `https://doomsday-clock-ai.netlify.app`). Если нужен отдельный
   сайт — сказать его имя; тогда `SHARED_HISTORY_URL` надо будет поменять и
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

# 4. Проверить
curl -s https://doomsday-clock-ai.netlify.app/.netlify/functions/history
# ожидаем JSON: schemaVersion, modelVersion=3, updatedAt, snapshots[]
# сразу после деплоя история может быть пустой до первого запуска Scheduled
# Function; снимок также можно создать ручным вызовом/триггером функции.

curl -s -X POST https://doomsday-clock-ai.netlify.app/.netlify/functions/score \
  -H "Content-Type: application/json" -d '{"items":[{"id":"t1","title":"test","summary":""}]}'
# ИИ-прокси должен продолжать отвечать (или server_not_configured, если ключ не задан)
```

## Переменные окружения

Новых обязательных переменных для общей истории нет: используется
`@netlify/blobs` и store `doomsday-history`. Существующие переменные ИИ-прокси
(`AI_API_KEY`, `AI_API_URL`, `AI_MODEL`, `ALLOWED_ORIGINS`, `PER_IP_DAILY`,
`GLOBAL_DAILY`) должны остаться на сайте.

## Проверка после деплоя

- `GET /.netlify/functions/history` отдаёт 200 JSON с `modelVersion = 3`.
- `POST /.netlify/functions/score` работает как раньше.
- Через 30 минут (или после ручного запуска `history-snapshot`) в `snapshots`
  появляется снимок; в браузере на сайте часы показывают объединённую
  локальную+общую историю, при отключении сети — локальный fallback.
- Если Scheduled Function не настроилась автоматически в тарифе — проверить
  в Netlify UI: Site configuration → Functions → Scheduled Functions.

## Откат

Если что-то пошло не так: откатить деплой в Netlify UI (Deploys → предыдущий
deploy → Publish deploy) или временно вернуть `SHARED_HISTORY_URL = ''` в
`index.html` и задеплоить статику; клиентский fallback уже безопасен.
