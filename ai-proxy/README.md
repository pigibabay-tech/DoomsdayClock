# Посредник ИИ-анализа (Netlify Function)

Служебная часть приложения **«Часы Судного дня»**. Нужна по одной причине: сайт
статический, и ключ языковой модели в нём спрятать негде — любой посетитель
увидел бы его в исходнике страницы. Здесь ключ живёт в переменных окружения
Netlify и наружу не выходит.

```
браузер (сайт)  →  эта функция (ключ здесь)  →  языковая модель
```

Что даёт посредник помимо секретного ключа:

- **проверка Origin** — POST и OPTIONS принимаются только с разрешённых адресов
  сайта (`ALLOWED_ORIGINS`); без/чужой Origin получает 403 без CORS-заголовков;
- **лимит на IP** и **общий суточный потолок** — атомарные условные записи
  Netlify Blobs (`onlyIfNew` / `onlyIfMatch`, повтор при гонке); если хранилище
  лимитов недоступно, функция честно отвечает 503 (`fail-closed`), а сайт тихо
  переходит на словарь; IP берётся только из платформенного заголовка
  `x-nf-client-connection-ip` и проверяется по формату, поддельный
  `x-forwarded-for` не учитывается (без валидного заголовка — общая корзина
  `unknown`);
- **таймаут запроса к модели** (`UPSTREAM_TIMEOUT_MS`, по умолчанию 8000 мс) —
  зависший движок не держит функцию до платформенного лимита;
- запрос к модели идёт «из-за бугра», поэтому движок может быть **любым**,
  включая сервисы, недоступные из России напрямую (важно: сам Netlify
  из России доступен, а `*.workers.dev` и `*.pages.dev` — нет).

Промпт, нормализация ответа, список категорий и язык причины (`lang`: ru/en/zh)
вынесены в общий файл **`ai-contract.cjs`** в корне репозитория. Его же
использует серверный скорер планового снимка общей истории — клиент, посредник и
сервер понимают ответ модели одинаково.

Если посредник недоступен или квота кончилась, сайт **молча возвращается** к
словарной модели и показывает об этом.

---

## Развёртывание

Посредник разворачивается **из корня репозитория** вместе с функциями общей
истории (`history`, `history-snapshot`) по инструкции [../DEPLOY.md](../DEPLOY.md):

```bash
cd <корень репозитория>
netlify link     # существующий сайт doomsday-clock-ai
netlify deploy --prod --dir=ai-proxy/public
```

Отдельный деплой из каталога `ai-proxy/` больше не поддерживается: посредник
требует общий `ai-contract.cjs` из корня (локальный `require` внутри функции).

### Переменные окружения

В панели Netlify: **Site configuration → Environment variables** добавьте:

| Переменная | Значение |
|---|---|
| `AI_API_KEY` | ключ языковой модели (обязательно) |
| `AI_API_URL` | `https://generativelanguage.googleapis.com/v1beta/openai/chat/completions` |
| `AI_MODEL` | `gemini-3.5-flash-lite` |
| `ALLOWED_ORIGINS` | `https://pigibabay-tech.github.io` |
| `PER_IP_DAILY` | `60` (необязательно) |
| `GLOBAL_DAILY` | `200` (необязательно) |
| `UPSTREAM_TIMEOUT_MS` | `8000` (необязательно, миллисекунды) |

Те же `AI_*` использует Scheduled Function `history-snapshot` для серверной
оценки ленты; если ключа нет, снимок считается по словарю (тихий откат).

После изменения переменных повторите `netlify deploy --prod --dir=ai-proxy/public`.

Сайт Netlify обязан быть **публичным** (Site configuration → Access & security →
Visitor access → Public), иначе функция отдаёт 401.

---

## HTTP-контракт

`POST /.netlify/functions/score`, заголовок `Origin` с разрешённого домена обязателен,
`Content-Type: application/json`:

```json
{
  "items": [{ "id": "t1", "title": "Russia withdraws troops from the frontline", "summary": "" }],
  "lang": "ru"
}
```

- `items` — массив от 1 до 12 элементов; каждый — объект с непустыми `id`
  (строка/число) и `title` (строка, обрезается до 300 символов, `summary` — до
  300); пустой/не-массив → 400 `no_items`, лишние (>12) или битые элементы →
  400 `bad_items` (`reason: too_many_items` для >12), молчаливого отбрасывания
  нет; `lang` — `ru` / `en` / `zh` (иначе `ru`), на нём модель пишет `reason`;
- тело запроса — не больше 64 КБ **в байтах UTF-8** (кириллица/эмодзи занимают
  2–4 байта на символ).

Ответы:

| Статус | Тело | Когда |
|---|---|---|
| 200 | `{ results, model }` | `results`: `id`, `score` (−5…5), `direction`, `magnitude`, `confidence`, `category`, `eventKey`, `resolves`, `reason` |
| 204 | — | `OPTIONS` с разрешённого Origin (CORS-заголовки) |
| 400 | `bad_json` / `no_items` / `bad_items` | битый JSON, пустой/не-массив `items`, >12 элементов или невалидный элемент |
| 403 | `origin_not_allowed` | Origin отсутствует или не входит в `ALLOWED_ORIGINS` |
| 405 | `method_not_allowed` | не `POST`/`OPTIONS` |
| 413 | `payload_too_large` | тело больше 64 КБ |
| 429 | `rate_limited` (`ip_limit` / `global_limit`) | исчерпан лимит на IP или общий суточный потолок |
| 500 | `server_not_configured` | не задан `AI_API_KEY` (проверяется после Origin) |
| 502 | `upstream_error` / `upstream_unreachable` / `upstream_bad_json` / `no_results` | ошибка движка или его ответа; текст `upstream_error` пишется только в лог функции, клиенту не отдаётся |
| 503 | `rate_limit_unavailable` | хранилище лимитов недоступно — **fail-closed** |
| 504 | `upstream_timeout` | движок не ответил за `UPSTREAM_TIMEOUT_MS` |

Лимиты хранятся в Netlify Blobs store `ai-ratelimit`: ключи
`global:YYYY-MM-DD` и `YYYY-MM-DD:<ip>`; счётчик увеличивается условной записью
с ETag (`getWithMetadata` + `onlyIfNew`/`onlyIfMatch`) и повтором при
проигранной гонке.

---

## Проверка, что всё работает

Из корня репозитория (запрос должен идти с разрешённым `Origin`):

```bash
curl -s -X POST https://doomsday-clock-ai.netlify.app/.netlify/functions/score \
  -H "Origin: https://pigibabay-tech.github.io" \
  -H "Content-Type: application/json" \
  -d '{"items":[{"id":"t1","title":"Russia withdraws troops from the frontline","summary":""}],"lang":"ru"}'
```

Ожидаемый ответ — JSON с отрицательным `score` (разрядка) и `reason`.
Без `Origin` или с чужим Origin тот же запрос должен вернуть 403
`origin_not_allowed`. Если вместо оценки ошибка `server_not_configured` — не
задан `AI_API_KEY`.

---

## Частые проблемы

- **`401` и страница входа вместо ответа** — у сайта включена защита (SSO).
  Отключите: Netlify → **Site configuration → Access & security → Visitor
  access → Public**. Для посредника сайт обязан быть публичным.
- **`502 upstream_error`** — у движка нет бесплатного API или он отклонил
  запрос; текст ошибки движка ищите в логах функции (клиенту он не отдаётся).
  Так у Mistral на плане Free. Возьмите Gemini или Groq.
- **`504 upstream_timeout`** — модель отвечает дольше таймаута (по умолчанию
  8 с). Возьмите быструю модель: `gemini-3.5-flash-lite` отвечает за 1–2
  секунды, а, например, `gemini-flash-latest` может думать больше минуты.
- **`503 rate_limit_unavailable`** — хранилище Blobs/лимитов недоступно;
  запрос сознательно не пропускается, сайт тихо переходит на словарь.
- **`429 rate_limited`** — исчерпан лимит на IP или общий суточный потолок.
  Это нормально: сайт молча переходит на словарь.
- **`403 origin_not_allowed`** — запрос без разрешённого `Origin` (например,
  `curl` без заголовка `Origin`); добавьте `-H "Origin: https://pigibabay-tech.github.io"`.

---

## Сменить движок

Клиент ничего не знает про конкретную модель — он зовёт только посредника.
Поэтому движок меняется переменными окружения, без правок сайта (и те же
переменные использует серверный скорер планового снимка):

| Движок | `AI_API_URL` | `AI_MODEL` | Карта | Бесплатно |
|---|---|---|---|---|
| **Google Gemini** (по умолчанию) | `https://generativelanguage.googleapis.com/v1beta/openai/chat/completions` | `gemini-3.5-flash-lite` | не нужна | 1500 запросов/сутки |
| Groq | `https://api.groq.com/openai/v1/chat/completions` | `openai/gpt-oss-120b` | не нужна | 1000 запросов/сутки |
| OpenRouter | `https://openrouter.ai/api/v1/chat/completions` | `qwen/qwen-2.5-72b-instruct:free` | не нужна | ~50 запросов/сутки |
| Mistral | `https://api.mistral.ai/v1/chat/completions` | `mistral-small-latest` | **нужна** | нет (pay-as-you-go) |

---

## Экономика запросов

- Один запрос — до 12 заголовков (батч).
- Повторные заголовки берутся из кэша: сайт хранит оценки в `localStorage` (ключ
  включает язык причины), серверный скорер — в Netlify Blobs
  (`doomsday-ai-cache-v1`, TTL 7 дней).
- При обычном использовании это единицы запросов в час — бесплатной квоты
  хватает с большим запасом.
