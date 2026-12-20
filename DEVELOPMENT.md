# DoomsdayClock — технические заметки

Детали реализации: формулы, константы, внутренние механизмы, диагностика,
развёртывание ИИ-посредника. Пользовательское описание — в
[README.md](README.md) / [README.en.md](README.en.md).

Версия модели — `MODEL_VERSION = 3` (v1 — старая шкала от Bulletin, v2 —
независимый симметричный индекс, v3 — исправлена конвертация `magnitude`
реестра кризисов в `aiScore`: вклад = `ITEM_DELTA_CAP × magnitude`, старые
снимки v2 не смешиваются с v3). Она пишется в оценку и снимки истории; тренд
использует только снимки текущей версии, чтобы после смены формулы не смешивать
несопоставимые значения.

## Цель модели

Проект — **независимый динамический монитор угроз**, а не пересчёт официальных
Часов Судного дня. Основной результат — собственный **индекс угрозы 0…100** и
направление/тренд; условная шкала секунд от справочной отметки Bulletin (85 с)
оставлена для совместимости и наглядности и не используется в индексе.
Bulletin — внешний ориентир, не эталон и не обучающая разметка; вероятность
катастрофы модель пока не прогнозирует (для этого нужна отдельная калибровка).

## Оценка новости (словарный режим)

Текст новости (заголовок + описание) приводится к нижнему регистру (ё → е) и
разбивается на слова. Для каждой из пяти категорий считается число сработавших
ключевых слов эскалации и разрядки. Слова ищутся по началу слова; ключи короче
4 символов («ии», «ai», «war») — только целиком. Словосочетания — как подряд
идущие слова.

```
вес_категории:  ядерная 2.5 · климат 2.0 · технологии 2.0 · биология 1.5 · конфликты 1.5
вес_источника:  ООН 1.25 · BBC 1.12 · Reddit 0.68 · прочие 0.95

score = Σ_категорий  вес_категории × (эскалация − разрядка)
delta = 2.2 × tanh(score / 4) × вес_источника
```

Эскалация и разрядка в сырье симметричны (скрытого `×1.5` у разрядки нет).
Категория новости — с наибольшим модулем вклада, если не задана явно. Вес
источника берётся по `sourceKey` (подпись локализована и для этого не годится).

### Направление события

Словарь не различает направления, поэтому перед подсчётом ищутся маркеры
(`STOP_MARKERS` / `BREAK_MARKERS` в `index.html`):

- остановки — окончание, завершение, прекращение, остановка, отвод, вывод, снятие,
  снижение, запрет, деэскалация, разрядка (и англ. end, stop, halt, withdraw, lift,
  reduce);
- нарушения — разрыв, нарушение, срыв, провал, возобновление, выход, отказ,
  приостановка (и англ. breakdown, broke, violate, collapse, resume, suspend, exit,
  fail, scrap).

Правила:

1. остановка + слово-угроза → разрядка («отвод войск с линии фронта»);
2. нарушение + слово-договор → эскалация («разрыв соглашения о перемирии»).
   Слова-договоры — `treatyKeywords` у каждой категории.

Отрицание перед маркером (`NEGATION_WORDS`: не / ни / без / not / no) отменяет его.

## Пересчёт часов

```
вес_свежести = 0.5 ^ (возраст_дней / 14)   # абсолютный полураспад от asOf
средний      = Σ_значимые(вклад × вес_свежести) / Σ_значимые(вес_свежести)
уверенность  = Σ_значимые(вес_свежести) / (Σ_значимые(вес_свежести) + 4)
диапазон     = 60 (базовая политика симметрична: RANGE_TOWARD = RANGE_AWAY = 60)
сдвиг        = tanh(средний / 6) × диапазон × уверенность
индекс       = 50 + 50 × norm_evidence × уверенность   # 0…100, независимо от базиса
время        = round(базис − сдвиг)                     # условная шкала от отметки Bulletin
```

Округление вклада одной новости до 0.1 секунды — одно, в `computeClock` после
умножения на вес источника; `analyzeArticle` и `aiDelta` отдают сырой вклад
(иначе словарь округлялся дважды, а ИИ один раз). Полураспад абсолютный: старые
новости слабеют с течением времени от `asOf`, даже если новых поступлений нет.

Рабочий диапазон условной шкалы при `BASE_SECONDS = 85` — примерно 59…111
секунд; старый `clamp(10…600)` был недостижим и убран. DEFCON теперь считается
не по секундам Bulletin, а по независимому индексу (`defconLevelForIndex`):
`≥80 → 1`, `≥65 → 2`, `≥50 → 3`, `≥40 → 4`, `<40 → 5`; при
`insufficient_data`/`no_data` уровень `null` («DEFCON — / нет данных»), а не
DEFCON 5. Все пять уровней достижимы на 0…100.

Независимая оценка: `assessmentFromClockResult(result)` / `computeThreatAssessment(items, asOf)`
возвращает `status` (`ok`/`insufficient_data`/`no_data`), `index` (0…100 или
`null`), `direction`, `confidence`, `crisisCounts`. Отсутствие значимых данных
даёт `index = null` и статус `insufficient_data`/`no_data`, а не «спокойно».
Индекс считается из `avgDelta`, `confidence` и нормировки по максимально
возможному сырью; `BASE_SECONDS` в нём не участвует.

Правила учёта:

- дубликаты новостей определяются по `id`, `clusterId`, каноническому URL
  (без схемы, `www.`, якоря, хвостового слэша, дублей слэшей, трекинговых
  `utm_*`/`fbclid`-параметров и с отсортированными query-параметрами) или
  длинному заголовку (`TITLE_DEDUP_MIN_LENGTH` = 20 нормализованных символов;
  короткие заголовки вроде «Война» не склеиваются по названию);
- совпадение по любому ключу объединяет новости в кластер (цепочки повторов
  тоже отсекаются); представитель кластера выбирается детерминированно и не
  зависит от порядка ленты: значимая новость важнее нейтральной, затем вес
  источника, затем `|вклад|`, затем свежесть и стабильный ключ; остальные
  помечаются `duplicate` и не попадают в суммы;
- нейтральные новости не входят в среднее и не меняют показания (абсолютный
  полураспад считается только по значимым);
- `computeClock(items, baseSeconds, asOf)` — чистая функция: не меняет
  переданные объекты и не читает системные часы, если передан `asOf`;
  в `result.items` лежат разобранные копии с `index` исходного элемента, без
  ссылок на входные объекты; `recomputeClock` читает часы один раз на границе,
  сохраняет `state.asOf` / `state.updatedAt` и через `applyClockAnnotations`
  переносит поля разбора на элементы списка для интерфейса;
- `scenarioSeconds(type, asOf)` считает сценарий через `computeClock` с тем же
  `asOf` и не трогает `state`;
- слияние ленты вынесено в чистую `mergeNewsItems(existingList, fetchedItems)`:
  вход не мутируется, дубли и цепочки дублей отсекаются, ключи дублей
  запоминаются; `fetchLiveNews` использует её и при пустой/недоступной ленте
  сохраняет прежний список и показания.

Калибровочные числа собраны в одном блоке рядом с `BASE_SECONDS`: `ITEM_DELTA_CAP`,
`ITEM_DELTA_SOFT`, `NEWS_HALF_LIFE_DAYS`, `CLOCK_SOFTNESS`, `RANGE_TOWARD` /
`RANGE_AWAY`, `CONFIDENCE_ITEMS`, `SIGNIFICANT_DELTA`, `SOURCE_WEIGHTS`,
`NEWS_REFRESH_MS`.

## ИИ-анализ

```
браузер (сайт)  →  посредник (ключ здесь)  →  языковая модель
```

Сайт статический, ключ в странице спрятать нельзя, поэтому ключ хранится в
переменных окружения посредника, а сайт обращается только к посреднику.

- Посредник — Netlify Function: `ai-proxy/netlify/functions/score.js`, развёрнут на
  `https://doomsday-clock-ai.netlify.app`; адрес в константе `AI_PROXY_URL`.
- Общий контракт модели и посредника — `ai-contract.cjs`: промпт (`buildSystemPrompt`
  с языком причины `lang`: ru/en/zh), нормализация ответа (`normalizeAiResults`),
  разбор JSON, `MAX_ITEMS = 12`, список категорий, язык причины (`sanitizeLang`).
  Им же пользуется серверный скорер планового снимка.
- Посредник (`createScoreHandler({ env, fetchImpl, getStore, now })`, для тестов —
  с инъекцией зависимостей; `handler` — экземпляр по умолчанию из `process.env`):
  - POST и OPTIONS принимаются только с разрешённого Origin (`ALLOWED_ORIGINS`);
    без/чужой Origin → 403 `origin_not_allowed` без CORS-заголовков;
  - вход: тело ≤ 64 КБ в байтах UTF-8 (`Buffer.byteLength`; 413
    `payload_too_large`), JSON-объект (400 `bad_json`), `items` — массив от 1 до
    12 элементов, каждый объект с непустыми `id` (строка/число) и `title`
    (строка), `title`/`summary` обрезаются до 300; пустой/не-массив → 400
    `no_items`, лишние (>12) или битые элементы → 400 `bad_items` (для >12 —
    `reason: 'too_many_items'`), молчаливого отбрасывания нет; `lang`
    нормализуется (`ai-contract.sanitizeLang`);
  - таймаут запроса к модели — `UPSTREAM_TIMEOUT_MS` (по умолчанию 8000 мс,
    `AbortController`); по таймауту → 504 `upstream_timeout`, ошибки upstream →
    502 `upstream_unreachable`/`upstream_error`/`upstream_bad_json`/`no_results`;
  - лимиты: отдельный на IP (`PER_IP_DAILY`) и общий суточный (`GLOBAL_DAILY`)
    по UTC-дате; инкремент — оптимистичная блокировка по ETag через
    `getWithMetadata` + `onlyIfNew`/`onlyIfMatch` с повтором при проигранной
    гонке (до 6 попыток); превышение → 429 `rate_limited` (`ip_limit`/
    `global_limit`);
  - **fail-closed**: любая ошибка хранилища лимитов (или его отсутствие) → 503
    `rate_limit_unavailable`; upstream при этом не вызывается, сайт тихо уходит
    на словарь и показывает предупреждение.
- Серверный ИИ-скорер планового снимка — `server-ai.mjs`:
  - `scoreEventsWithAi(items, { apiUrl, apiKey, model, lang, fetchImpl, loadCache,
    saveCache, now, timeoutMs, budgetMs, cacheTtlMs })` — чистый слой с инъекцией
    сети/хранилища; без ключа/сети молча возвращает исходные события;
  - кэш оценок в Netlify Blobs (`doomsday-ai-cache-v1`): ключ — sha256 от
    `title + "\0" + summary.slice(0,200)` + `":" + lang`; TTL 7 дней; лимит 500
    записей; истёкшие, будущие (`t > now`), битые и лишние записи не
    используются и вычищаются при каждом запуске (даже если новых оценок в тике
    не было — тогда очищенный кэш также сохраняется);
  - батчи по 12, таймаут запроса 7 с, общий бюджет 12 с на тик; ошибка/таймаут
    любого батча → тихий откат к словарю (остальные события не оценены ИИ,
    снимок считается), частично полученные оценки сохраняются;
  - `applyAiResultToEvent` применяет ответ к событию так же, как клиентский
    `applyAiResultToItem` (aiScore/aiCategory, direction, severity, aiConfidence,
    eventKey, resolves); `runScheduledSharedHistory` передаёт AI-конфиг из
    `history-snapshot` (`AI_API_KEY`, `AI_API_URL`, `AI_MODEL`), оценённые события
    попадают в реестр кризисов, а число оценённых событий — в снимок (`aiScored`).
- Движок задаётся переменными окружения:

  | Движок | `AI_API_URL` | `AI_MODEL` | Карта |
  |---|---|---|---|
  | Google Gemini (по умолчанию) | `https://generativelanguage.googleapis.com/v1beta/openai/chat/completions` | `gemini-3.5-flash-lite` | не нужна |
  | Groq | `https://api.groq.com/openai/v1/chat/completions` | `openai/gpt-oss-120b` | не нужна |
  | OpenRouter | `https://openrouter.ai/api/v1/chat/completions` | `qwen/qwen-2.5-72b-instruct:free` | не нужна |
  | Mistral | `https://api.mistral.ai/v1/chat/completions` | `mistral-small-latest` | нужна (pay-as-you-go) |

- Синхронная функция Netlify живёт ~10 секунд, поэтому модель должна быть быстрой:
  `gemini-3.5-flash-lite` отвечает за 1–2 секунды, `gemini-flash-latest` — минуты
  (и даёт 504).
- Клиент: батчи по `AI_BATCH_SIZE` (10), кэш оценок в `localStorage`
  (`doomsday-clock-ai-cache-v1`), таймаут `AI_TIMEOUT_MS`, флаг включения
  `doomsday-clock-ai-enabled`. Ключ кэша включает язык причины (`aiReasonLang()`:
  `:ru` / `:en` / `:zh`); в запрос к посреднику уходит `lang: aiReasonLang()`,
  чтобы причины возвращались на языке интерфейса; анализатор использует тот же
  язык и ключ. Записи кэша с истёкшей или будущей (`t > now`) меткой времени
  отбрасываются `loadAiCache`/`isAiCacheEntryFresh` и не считаются свежими.
  При смене языка интерфейса (`setLanguage`) применённые ИИ-поля у новостей
  сбрасываются (`clearItemAiFields`) и при активном ИИ вызывается
  `refreshAiScores()`, поэтому причины 🤖 переоцениваются на новом языке (из
  кэша нового языка или запросом), а не остаются на старом до перезагрузки;
  промежуточный словарный пересчёт при этом не пишется в историю
  (`recomputeClock({ recordHistory: false })`), а `aiScoreItems` запоминает
  язык запроса и не применяет ответ, если язык успел смениться (защита от
  гонки быстрых переключений).
  Оценка −5…+5 переводится в секунды как
  `2.2 × tanh(оценка / 2.5) × вес источника`.
- При ошибке — переход на словарь; в интерфейсе появляется предупреждение.

Развёртывание посредника и типовые ошибки — в [ai-proxy/README.md](ai-proxy/README.md).

## Схема события v1 (слой «новости → события»)

`normalizeEventTime(value)` — чистое разбирание времени:

- `YYYY-MM-DD` (существующая дата дня, с проверкой календаря) → значение как есть,
  `precision: 'date'`;
- полный ISO-timestamp, `Date`/число или формат rss2json `YYYY-MM-DD HH:MM:SS`
  (UTC; сверено с исходным RSS ООН: `pubDate ... +0000`) → ISO-строка,
  `precision: 'exact'`;
- пустое/невалидное (`Сценарий`, `2026-02-30`) → `null`, `precision: 'unknown'`.

`normalizeEvent(item, options)` возвращает новый объект (вход не мутируется) и
сохраняет все старые поля (`id`, `title`, `summary`, `date`, `source`,
`sourceKey`, `link`), добавляя схему v1:

| Поле | Смысл |
|---|---|
| `schemaVersion` | `1` |
| `occurredAt` | когда событие случилось (если известно), иначе `null` |
| `publishedAt` | когда опубликовал источник (из `publishedAt` или `date`) |
| `availableAt` | когда мы узнали (из поля или `options.availableAt`), иначе `null` |
| `precision` | `exact` \| `date` \| `unknown` (явное поле или из дат) |
| `source` / `sourceKey` | источник (отображаемое имя / ключ веса) |
| `url` / `link` | ссылка (`url` — новое поле, `link` сохраняется) |
| `quote` | цитата/выдержка (пока по умолчанию `''`) |
| `category` | категория новости или вклад словаря, иначе `null` |
| `severity` | `clamp(|вклад| / ITEM_DELTA_CAP, 0…1)`, округление до 0.001 |
| `direction` | `+1` эскалация, `-1` разрядка, `0` нейтрально |
| `confidence` | `0…1`, если задано; по умолчанию `null` (неизвестно, не ноль) |
| `halfLifeDays` | положительное число или `NEWS_HALF_LIFE_DAYS` (14) |
| `clusterId` / `version` | id кластера (trim) или `null`; версия — целое > 0, иначе `1` |
| `eventKey` | необязательный ключ события от ИИ/сервера (trim) или `null`; входит в ключи дедупликации наравне с id/URL/заголовком |
| `resolves` | необязательный список целей (`clusterId`/`eventKey`/`id`), которые закрывает разрядка (`direction<0`) или `status='resolved'`; нормализуется в уникальный массив строк |
| `status` | `active` (по умолчанию) или `resolved` (явное завершение; `resolved:true` тоже понимается) |

Явные `direction`/`severity` из входа сохраняются (если валидны), иначе считаются
по вкладу; это делает нормализацию идемпотентной.

Правила применения:

- `normalizeEvents(items)` отфильтровывает `null`; `normalizeEvent` идемпотентен.
- Стартовый список и сценарии нормализуются при создании (`state.newsList`,
  `scenarioItems`); у сценариев дата-заглушка остаётся `unknown`.
- `fetchLiveNews`: RSS `pubDate` → `publishedAt` (`exact` при времени, `date`
  без времени); если `pubDate` нет — `publishedAt=null`/`date=null`/
  `precision='unknown'`, а не сегодняшний день. Reddit `created_utc` →
  `publishedAt` `exact`. `availableAt` ставится по моменту получения ленты
  (отдельно для канала), а не по времени публикации.
- `newsDateLabel`: дата в карточке/окне показывается по языку интерфейса, а не
  ISO `YYYY-MM-DD`: RU `05.03.2026` (ДД.ММ.ГГГГ), EN `5 Mar 2026`
  (день + сокращённый месяц + год, без ведущего нуля дня), ZH `2026年3月5日`
  (без ведущих нулей месяца/дня); берётся календарная часть строки (без сдвига
  таймзоны), `publishedAt` используется, если `date` пуст. Пустая дата
  показывается как «Дата не указана» (`news.unknownDate`), а не «Сегодня»;
  сценарная/нераспознанная строка сохраняется как есть; невалидные месяц/день
  (вне 1..12 / 1..31) возвращаются строкой без изменений.
- `newsAgeDays` берёт `date`, затем `publishedAt`/`occurredAt`, а при их
  отсутствии — `availableAt` (событие без даты публикации затухает, а не висит
  свежим вечно). Будущим считается событие, у которого **любой** известный
  штамп (`date`, `publishedAt`, `availableAt`, `occurredAt`) позже `asOf`
  (`eventIsFuture`); такие события помечаются `future` и исключаются из
  `computeClock`, `buildCrisisStates` и `event-layer`.
- Слои: `normalizeEvents` — новости → события; `buildCrisisStates` — события →
  состояния кризисов; дедупликация/кластеризация — в `computeClock` (события →
  индекс/секунды).

## Слой состояний кризисов

`buildCrisisStates(events, asOf, options)` — чистая функция (вход не мутирует):
группирует события в кластеры по ключам идентичности (явный `clusterId`
авторитетен и не смешивается с другим `clusterId`; без него — id/URL/длинный
заголовок), возвращает отсортированный по `id` массив состояний. В каждом
состоянии есть `eventIndices` и `latestEventIndices` для связи со слоем индекса.
Дедупликация по длинному заголовку ограничена фиксированным окном ±1 сутки
(разница дат не больше 1 суток: событие дня `D`
получает ключи `title:<нормализованный заголовок>@D` и `@D+1`; пересечение есть
только у дней с разницей ≤ 1, для разницы 2 суток и больше — разные события;
без даты — `@undated`).

- `status`: `active` | `stale` | `resolved` | `conflict`;
  `resolved`/`stale` — отдельные булевы флаги.
- Версии: берётся максимальная `version`; более старые заменяются. Повтор того же
  факта в той же версии не удваивает вклад (`direction`/`severity` те же,
  `eventCount` растёт).
- `status='resolved'` у последней версии → `resolved` (`direction=0`, `severity=0`).
- Явное закрытие: событие с `direction<0` или `status='resolved'` и полем
  `resolves` закрывает указанную группу (`resolvedBy`, `resolvedAt`). Более
  поздняя эскалация цели не даёт старой разрядке её закрыть. Сама разрядка
  остаётся отдельным отрицательным вкладом в индексе, а цель исключается.
- Конфликт последней версии: разные `direction` или одновременно `active` и
  `resolved` → `status='conflict'`, `direction=null`, `severity=null`.
- Давность: без новых событий кризис не закрывается; если `ageDays >=
  staleAfterDays` (по умолчанию 7, от `availableAt`/`publishedAt`/`occurredAt`
  до `asOf`), статус становится `stale`, но не `resolved`; `direction`/`severity`
  сохраняются.

Интеграция в `computeClock`:

- `computeClock` сначала строит `crisisStates = buildCrisisStates(items, asOf)`;
- у каждого элемента разбора есть `crisisStatus` (`active`/`stale`/`resolved`/
  `conflict`) и флаг `excluded`;
- `resolved`/`conflict` кластеры исключаются из вклада (`excluded=true`,
  `excludedCount`), не показываются в списке влияющих новостей;
- `active`/`stale` кластеры дают одного представителя среди последней версии
  (старые версии и повторы помечаются `duplicate`); `stale` пока участвует в
  расчёте с обычным полураспадом 14 дней — это отдельный статус давности, а не
  завершение кризиса;
- `result.crisisStates` возвращается для диагностики; `buildDiagnostics`
  включает `crisisStatus`/`excluded` по каждой новости и `crisisStates` в
  `result`.

## Слой событий (event-layer.mjs)

Хранимая запись события (JSON, схема v1):
`{ schemaVersion, id, firstSeen, lastSeen, sources[{key,name}], magnitude,
reliability, status, direction, category, updates[], resolvedBy, resolvedAt }`.

- `normalizeEventRecord(input)` — принимает запись или одиночное событие и
  приводит к схеме; `updates` сортируются и дедуплицируются, `sources`
  уникальны, `magnitude` — значение последнего обновления 0…1, `reliability` —
  последняя известная или `null`, `status` — `active`/`resolved`/`stale`/
  `conflict`; у `resolved` direction = 0.
- `applyEventRecord(record, item)` — добавляет наблюдение/обновление, не
  мутируя вход; отсутствие новых сообщений не переводит запись в `resolved`.
- `buildEventRecords(items, asOf)` — детерминированная (не зависит от порядка)
  группировка событий в записи: явный `clusterId` изолирует кластер (как в
  `buildCrisisStates`), без него — по id/eventKey/URL/заголовку; будущие
  события (по любому штампу, без подстановки `availableAt=asOf`) исключаются;
  `resolves` закрывает цель, если она не новее закрывающего события, и
  обнуляет её `direction`. Отсутствие новостей оставляет запись `active` и не
  «улучшает» её. Слой пока не подключён к персистентному серверному пайплайну
  (см. `QA-REPORT.md`).

## P2: реестр кризисов (crisis-registry.mjs)

Персистентный JSON-реестр: события обновляют записи, а не пересчитываются из
верхушки ленты каждый запуск.

- `applyEventsToRegistry(registry, items, asOf, options)` — нормализует события
  (будущие по всем штампам исключаются), группирует по `clusterId` (авторитетен),
  иначе по `eventKey`/id/URL/заголовку; при появлении `clusterId`/`eventKey` у
  уже известного события ищет запись по всем ключам идентичности и добавляет
  алиас, но разные `clusterId`/`eventKey` не склеивает по заголовку или общему
  `eventKey` (`clusterId` авторитетнее). Дедуплицирует update (поздний `eventKey`
  не считается новым событием); legacy-записи с `magnitude`, округлённой до
  3 знаков (до `modelVersion 3`), мигрируют на месте — точная `magnitude` и
  `peakMagnitude` обновляются без дубля и без омоложения `lastSeen`; точные и
  legacy-округлённые дубли (включая промежуточное состояние «legacy-rounded +
  точный») схлопываются: у бездатных — в самый ранний update, у датных — в один
  с тем же `at`; считает `firstSeen`/`lastSeen` по времени
  публикации/происшествия, а для события без собственной даты — по первому
  `availableAt` (повторный сбор не добавляет update и не двигает `lastSeen`),
  `peakMagnitude`, `currentMagnitude`, `conflict`, `stale` после 7 дней;
  `resolves` закрывает цель, если она не новее закрытия; более новое событие
  переоткрывает закрытый кризис.
- `sanitizeRegistry`, `normalizeCrisisRecord` — битый JSON/пустые записи
  безопасны, лимит 200, сортировка/дедуп по `id`.
- `registryCrisisStates(registry, asOf)` — состояния, совместимые по смыслу с
  `buildCrisisStates` (active/stale/resolved/conflict, null для conflict).
- `registryToClockItems(registry)` — активные/устаревшие кризисы превращаются в
  синтетические новости для `computeClock` (`aiScore = atanh(magnitude) ×
  AI_SCORE_SOFT` без промежуточного округления, то есть вклад =
  `ITEM_DELTA_CAP × magnitude`; `clusterId` без двойного префикса),
  resolved/conflict исключаются. Выпавший из ленты кризис остаётся в реестре и
  продолжает влиять на снимок.
- `registrySummary(registry)` — счётчики по статусам для наблюдаемости.
- Подключение: `shared-history-service.refreshSharedHistory` принимает
  `loadRegistry/saveRegistry`; `shared-history-netlify` хранит реестр в Blobs
  ключом `doomsday-crisis-registry-v1` (store `doomsday-history`);
  `history-snapshot` возвращает `registryCounts`. Без registry-адаптеров
  поведение прежнее (снимок из текущей ленты).

## История показаний

- Снимок показания создаётся из результата `computeClock` и привязан к его `asOf`:
  `asOf`, `seconds`, `shift`, `confidence`, `baseSeconds`, `significantCount`,
  `totalCount`, `index` (индекс угрозы 0…100 или `null`), `direction`, `status`.
  Старые снимки без `index` санируются с `index = null`; снимки без явной
  `modelVersion` считаются legacy v1 (даже при наличии `index`) и не участвуют
  в тренде/графике текущей версии.
- Чистые функции: `normalizeSnapshotEntry`, `snapshotFromClockResult`,
  `appendHistorySnapshot`, `sanitizeHistory`, `snapshotsShareReading`.
  `appendHistorySnapshot` не мутирует вход, сортирует по времени, заменяет
  снимок с тем же `asOf`, не добавляет подряд идущее одинаковое показание и
  хранит последние `HISTORY_LIMIT` (200) записей.
- Хранилище — `localStorage` под ключом `doomsday-clock-history-v1`; битый JSON
  или недоступное хранилище дают пустую историю и не ломают расчёт. История
  локальная для браузера/профиля и origin (не общая для пользователей); событие
  `storage` синхронизирует уже открытые вкладки того же браузера через
  `syncHistoryFromStorage`.
- `recomputeClock` записывает снимок только для реальной ленты: при активном
  вымышленном сценарии (`state.activeScenario`) и пока живая лента не загружена
  (`state.feedStatus.kind !== 'sources'`: стартовый набор `INITIAL_NEWS` или
  офлайн) история не пополняется — первый стартовый снимок не занимает
  30-минутное окно и не блокирует первое реальное показание. Троттлинг считает
  `last`/`elapsed` только по снимкам текущей `MODEL_VERSION` (старый снимок v2
  не задерживает первый снимок v3). Пустые/битые записи событий (`{}`, без
  title/summary/id/url/link) игнорируются.
- Мини-график рисуется в `renderHistoryChart` (canvas, последние
  `HISTORY_CHART_POINTS` = 60 точек с индексом угрозы, ось Y — 0…100, последняя
  точка выделена). Подписи и заголовок локализованы в RU/EN/ZH.
- `computeThreatTrend(history, options)` — чистый тренд по истории индекса:
  последний снимок против самого раннего в окне (по умолчанию 7 дней),
  `minDelta` = 1 пункт индекса; статусы `ok` / `insufficient_history` /
  `no_data`. UI показывает «тренд: растёт/снижается/без направления/истории
  пока мало». `snapshotsShareReading` учитывает и `index/direction/status`.
- В карточке часов рядом с индексом показывается сводка кризисов
  (`active/stale/conflict`) из `assessment.crisisCounts`.

## Прозрачность интерфейса

- В карточке часов и в справке явно сказано: динамическая оценка по новостям, а
  не официальные Часы Судного дня; то же в README (RU/EN).
- Симулятор сценариев скрыт (`#scenariosBox` с `display:none`), код и тесты
  `scenarioSeconds`/`scenarioItems` сохранены до пересмотра модели.
- «Уверенность» и «Обновлено» расшифрованы в справке и в `title`/`aria-label`
  под циферблатом.
- `README.md`/`README.en.md` обновлены: DEFCON-таблица под реальный диапазон,
  убраны сценарии из возможностей/кнопок, добавлен дисклеймер.

## Калибровка v0

```
node calibration.mjs           # таблица по синтетическому набору направлений
node calibration.mjs --json    # то же в JSON
```

- `calibration/cases.json` — нейтральный синтетический набор из 20 формулировок
  (10 эскалация, 8 разрядка, 2 нейтральные). Это **не реальные новости и не
  разметка Bulletin**, а базовый регрессионный набор направлений и масштаба.
- `calibration/historical.json` — грубая историческая разметка направления v0
  (30 общеизвестных событий 1945–2023: 13 эскалация, 14 разрядка, 3 нейтральных)
  с `asOf` на следующий день после события; это ориентир знака, не тексты
  новостей и не оценки Bulletin, возможен hindsight bias.
- `calibration/bulletin-reference.json` — 28 официальных точек таймлайна
  Bulletin (1947–2026, год + секунды до полуночи + время); источник — таблица
  Wikipedia, сверенная с анонсами Bulletin. Это **только внешний справочный
  ориентир**: не эталон, не обучающая разметка и не используется в формуле.
  Структура и согласованность «секунды ↔ время» проверяются тестом.
- `calibration.mjs` использует чистый `model.js` через `require` (без DOM и
  inline-скрипта), прогоняет оба набора через `analyzeArticle` и
  `computeThreatAssessment`, печатает ожидаемый/фактический знак, статус, индекс,
  вклад и завершается кодом 1 при расхождении.
- Текущий результат: синтетика **20/20**, исторические **30/30**; нейтральные
  получают `insufficient_data` и `index = null` (не «спокойно»).
- Подробности о датасетах, методологии и ограничениях — в
  `calibration/README.md`; сводный отчёт о валидации, ретроспективе Bulletin,
  отклонённых экспериментах и протоколе внешней проверки — в
  [VALIDATION.md](VALIDATION.md).
- Сеть и ИИ в прогоне не используются. Историческая калибровка уже нашла реальный
  баг словаря: вложенные слова угрозы внутри фразы разрядки («климат» в
  «климатический пакт», «выброс» в «сокращение выбросов», «ai» в «ai safety»)
  взаимно гасились; теперь более длинная фраза разрядки поглощает вложенное
  слово угрозы.

## Общая история (S1+, контракт)

Чистый слой для будущей серверной общей истории (без сети/деплоя):

- `shared-history.mjs`:
  - `buildSharedSnapshot(items, asOf, baseSeconds)` — снимок через `computeClock` /
    `snapshotFromClockResult` + `crisisCounts`, `vectors`, `schemaVersion = 1`,
    `modelVersion`;
  - `sanitizeSharedHistory` — только снимки текущей `MODEL_VERSION`;
  - `mergeSharedHistory(local, shared)` — слияние с приоритетом общей истории
    при одинаковом `asOf`, сортировка/лимит;
  - `appendSharedSnapshot`.
- `shared-history-service.mjs`:
  - `refreshSharedHistory({ load, save, fetchItems, now, loadRegistry, saveRegistry })` —
    оркестрация fetch→build→load→append→save, без привязки к Netlify
    (Blobs/Function подключаются тонким адаптером); при переданных
    registry-адаптерах события обновляют реестр кризисов, а снимок строится из
    `registryToClockItems(registry)`; пустой сбор (`items=[]`) возвращает
    `skipped: true`, `reason: 'empty_fetch'` и не перезаписывает ни историю, ни
    реестр;
  - `fetchItems` может вернуть массив (совместимость) или объект
    `{ items, sources, complete, aiScored }`; метаданные попадают в снимок как
    `sources` (`key`, `status` ok/empty/failed, `count`), `sourcesComplete`,
    `aiScored` (целое ≥ 0); `model.normalizeSnapshotEntry` их валидирует, поля
    `crisisCounts`/`vectors` тоже сохраняются; старые снимки без этих полей
    остаются валидными;
  - при совпадении показания (`snapshotsShareReading`) новая точка не
    добавляется, но метаданные существующего снимка освежаются (и при новом
    `asOf` последнего, и при совпадении `asOf`), а его `asOf` (время самого
    показания) не двигается — `/history` и UI видят актуальные полноту/
    `aiScored`; `normalizeSnapshotEntry` сохраняет `schemaVersion` (по умолчанию
    1), поэтому `schemaVersion: 1` есть у локальных и сохраняемых/отдаваемых
    снимков, включая `snapshots[]` в `/history`;
  - `buildSharedHistoryPayload(history)` — публичный read-only JSON для клиента
    (`schemaVersion`, `modelVersion`, `updatedAt`, `snapshots`).

- `server-feeds.mjs`: фиксированный канонический состав — только официальные
  RSS-ленты напрямую: UN News (`news.un.org/feed/subscribe/ru/news/all/rss.xml`) и
  BBC World (`feeds.bbci.co.uk/news/world/rss.xml`), без rss2json/AllOrigins/
  Reddit и без условного добора; `parseRssXml` — чистый парсер RSS 2.0
  (маскирует CDATA, чтобы теги внутри описания не перебивали поля item,
  декодирует сущности, очищает CDATA-заголовок, без `pubDate` ставит
  `publishedAt=null`/`precision=unknown`), `isRssFeedXml`; `fetchServerFeedEvents`
  с таймаутом каждого запроса (`SERVER_FETCH_TIMEOUT_MS = 8с`), параллельным
  опросом лент (`Promise.all`), статусами источников `ok`/`empty`/`failed` и
  `complete = true` только если все канонические ленты дали события;
  `sourceKeys` — ключи лент со статусом `ok`, события нормализуются
  `normalizeEvent`. `cleanRssText` разворачивает CDATA-токены, срезает теги и
  декодирует сущности ровно один раз (двойного декодирования `&amp;lt;` нет,
  CDATA-заголовок и описание чистятся единообразно).
- `shared-history-netlify.mjs`: `createBlobsHistoryAdapter(store)` (get/set,
  JSON-payload `{schemaVersion, modelVersion, updatedAt, snapshots}`),
  `createBlobsRegistryAdapter(store)` (ключ `doomsday-crisis-registry-v1`),
  `createBlobsAiCacheAdapter(store)` (ключ `doomsday-ai-cache-v1`),
  `runScheduledSharedHistory({ store, fetchImpl, now, ai })` — плановый снимок,
  реестр и серверный ИИ-скорер (`server-ai.mjs`) в Blobs; при включённом ИИ
  оценённые события идут в реестр, в результат/снимок добавляется `aiScored`.

- `netlify/functions/history-snapshot.mjs` + `package.json`: Scheduled Function
  (`*/30 * * * *`, store `doomsday-history`, `@netlify/blobs`); передаёт в
  `runScheduledSharedHistory` AI-конфиг из окружения (`AI_API_KEY`, `AI_API_URL`,
  `AI_MODEL`), логирует/возвращает сводку: счётчики, `sources`,
  `sourcesComplete`, `aiScored`, `aiRequests`, `registryCounts`.
- Scheduled Function `history-snapshot.mjs` пишет снимок в Blobs; отдельная
  read-only функция `history.mjs` отдаёт публичный JSON для клиента
  (`SHARED_HISTORY_URL` после деплоя = `https://<site>.netlify.app/.netlify/functions/history`).
- Клиент (`index.html`): `SHARED_HISTORY_URL` указывает на
  `https://doomsday-clock-ai.netlify.app/.netlify/functions/history`, только
  чтение `fetchSharedHistory(url)`; `refreshSharedHistoryView()` вызывается при
  загрузке, в фоновом таймере (5 мин, пока вкладка видима) и на
  `visibilitychange`; при ошибке сети/URL молча остаётся прежняя общая или
  локальная история. `viewHistoryList()` выбирает общую историю текущей
  `MODEL_VERSION`, локальную — только как fallback (не смешивает); подпись
  графика — «общая (сервер)» / «локальная».
- Единый канон на клиенте: `displayReading()`/`latestSharedSnapshot()` — основное
  показание UI (секунды, индекс, DEFCON, тренд, кризисы, векторы) берётся из
  последнего серверного снимка общей истории; локальный расчёт — fallback при
  отсутствии общей истории и в сценарном режиме (вымышленные события не
  подменяются реальным снимком). Подпись у телеметрии —
  «Серверный расчёт (общий) · время» / «Локальный расчёт · время»; при
  `sourcesComplete === false` добавляется «данные неполные». `updateUI` не
  перерисовывает ничего, если DOM недоступен (vm-харнес); `recomputeClock({
  recordHistory: false })` используется при ручном удалении новости, чтобы оно не
  писало снимок в локальную историю.

Деплой: S1+ выполнен 18.12.2026, релиз v1.5.2 — 20.12.2026 (после явных «да»)
на `doomsday-clock-ai` — `history`, `history-snapshot`, `score`; Blobs store
`doomsday-history` (`doomsday-history-v1`, `doomsday-crisis-registry-v1`).
**v1.6.0 задеплоена и проверена вживую 20.12.2026** (после условного «да»
пользователя): коммиты `c2e82c3` (версия 1.6.0), `a8db1b6` (посредник:
`connectLambda` для Blobs и консистентность по умолчанию — иначе CJS
Lambda-обработчик получал fail-closed 503), `d98dc9a` (сводка тика одной
строкой). GitHub Pages отдаёт `displayReading`/`sourcesComplete`, SW
`doomsday-clock-v17`, manifest `1.6.0`; плановый тик создал снимок
`08:00:57Z` (`index=71.6`, `seconds=74`, источники UN News 30 + BBC World 22,
`sourcesComplete=true`, `aiScored=52`, `vectors`/`crisisCounts`); живой POST
посредника с разрешённым Origin → 200 (причина на английском при `lang=en`),
без/чужой Origin → 403; реальный браузер показывает «Серверный расчёт (общий)»
и DEFCON 2. Релиз опубликован 20.12.2026 (после отдельного «да»): тег `v1.6.0`,
GitHub Release Latest с ассетом `doomsday-clock-v1.6.0.zip`, локальный снимок
`_archive\doomsday-clock-v1.6.0-2026-12-20.zip`.
Патч **v1.6.1** (даты в ленте по языку: RU `10.12.2026`, EN `5 Mar 2026`,
ZH `2026年3月5日`; `CACHE_NAME` v18; только `index.html`/`sw.js`/версии/доки)
опубликован 20.12.2026: GitHub Pages отдаёт manifest `1.6.1`/SW `v18`, живой
браузер показывает даты `ДД.ММ.ГГГГ`; функции Netlify не менялись.

## Проверка модели

Тесты расчётной модели запускаются без браузера и без сети (Node 22+):

```
node --test model.test.mjs
node calibration.mjs
```

`model-harness.mjs` сначала исполняет `model.js`, затем inline-скрипт
`index.html` в том же vm-контексте. `require('./model.js')` из Node возвращает
чистые функции/константы без браузера и DOM. `sw.js` кэширует `model.js`
(`CACHE_NAME = doomsday-clock-v17`).

Харнес вытаскивает inline-скрипт из `index.html` в изолированный `vm`-контекст
с минимальными заглушками браузера и проверяет инварианты:

- `analyzeArticle` не даёт вклада на нейтральном тексте, детерминирован,
  не превышает предел сжатия и различает направление события;
- `analyzeArticle` отдаёт сырой вклад без преждевременного округления (одно
  округление в `computeClock`);
- `computeClock` не двигает часы на пустой/нейтральной ленте, не меняет
  показания от добавления нейтральной новости, не считает дубликат дважды
  (id, URL с разными схемами/`www`/query, `clusterId`, длинный заголовок — в
  пределах окна ±1 сутки, одинаковые заголовки разных дней не склеиваются), не
  склеивает короткие одинаковые заголовки, выбирает представителя кластера
  независимо от порядка ленты, остаётся чистым и детерминированным при явном
  `asOf` (невалидный дата-штамп `asOf` — `TypeError`, а не тихая подмена текущим
  временем; отсутствующий `asOf` по-прежнему означает «сейчас» на границе
  вызова), а результат не содержит ссылок на входные объекты;
- `mergeNewsItems` и `fetchLiveNews` при пустой/недоступной сети не меняют
  список, показания и историю, отсекают дубли и цепочки дублей;
- схема события v1: `normalizeEventTime` (exact/date/unknown, UTC для ленты),
  `normalizeEvent`/`normalizeEvents` (старые поля целы, вход не мутируется,
  идемпотентность, поля `occurredAt`/`publishedAt`/`availableAt`/`precision`/
  `source`/`url`/`quote`/`category`/`severity`/`direction`/`confidence`/
  `halfLifeDays`/`clusterId`/`version`/`status`), RSS без `pubDate` не подменяется
  сегодняшней датой, прямой Reddit получает `publishedAt`/`availableAt` и
  схему v1, `newsDateLabel` показывает «Дата не указана» для пустой даты и
  форматирует ISO-дату по языку (RU `05.03.2026`, EN `5 Mar 2026`,
  ZH `2026年3月5日`);
- `buildCrisisStates`: повтор не удваивает вклад, отсутствие новостей даёт stale
  (не resolved) после 7 дней, новая версия заменяет старую, явное завершение
  закрывает кризис, конфликт версий — отдельный статус, вход не мутируется;
- `defconLevelForIndex`: все 5 уровней достижимы на 0…100, `null` при нет
  данных; будущая дата не даёт возраст 0 и не влияет на расчёт; прозрачность UI
  (дисклеймер, скрытые сценарии, ключи уверенности/обновления во всех языках);
  абсолютный полураспад
  (старые новости слабеют без новых поступлений); одно округление вклада;
  `computeThreatAssessment`: `no_data`/`insufficient_data` не притворяются
  спокойствием, индекс растёт при эскалации и падает при разрядке, сырьё
  симметрично (`RANGE_TOWARD = RANGE_AWAY = 60`);
- `shared-history`/`shared-history-service`: снимок для всех (schema/modelVersion,
  index/status/crisisCounts/vectors), метаданные `sources`/`sourcesComplete`/
  `aiScored` и их санитизация, дедуп по показанию освежает метаданные последнего
  снимка без сдвига `asOf` и без новой точки, `schemaVersion` возвращаемого
  снимка, слияние локальной и общей истории, цикл load→fetch→build→save с
  инъекцией зависимостей;
- `server-feeds` + `shared-history-netlify` + Netlify wrapper: прямой
  XML-парсер RSS 2.0 (`parseRssXml`, CDATA-маскирование, теги в описании не
  перебивают поля item, CDATA-заголовок чистится, лента без `pubDate` не
  подменяется датой сбора), канон только UN News + BBC World (никаких
  rss2json/AllOrigins/Reddit), статусы источников `ok/empty/failed` и `complete`,
  параллельность и таймаут, Blobs-адаптеры истории/реестра/кэша ИИ, плановый
  прогон снимка, клиентское чтение общей истории с fallback;
- `server-ai` (`scoreEventsWithAi`): батчи по 12, кэш в хранилище по хэшу+языку,
  попадание в кэш без сети, истёкший и будущий `t` игнорируются, тихий откат при
  ошибке/таймауте upstream, без ключа — словарный режим без сети, применение
  результата к событию как на клиенте, интеграция в плановый снимок
  (`aiScored`), битый кэш не ломает; `ai-contract.cjs`: язык причины в промпте
  (ru/en/zh), нормализация языка, общий контракт с посредником;
- `eventKey` в дедупликации (пересказы с общим ключом), `resolves` (явное
  закрытие кризиса разрядкой) и ИИ-контракт `aiScore/aiCategory` →
  direction/severity/category, confidence null при неизвестности;
- `event-layer.mjs`: хранимые записи событий, источники, обновления, отсутствие
  новостей не закрывает событие; будущее исключается по всем штампам, resolved
  обнуляет direction (итого тесты 125/125 в v1.7, 126/126 после v1.8);
- P2 `crisis-registry.mjs`: персистентный реестр кризисов, `resolves`/переоткрытие,
  `registryToClockItems`, сохранение в Netlify Blobs (`doomsday-crisis-registry-v1`)
  и питание снимка общей истории из реестра;
- единое правило будущего (`eventIsFuture`) для часов/кризисов/event-layer;
  затухание событий без даты по `availableAt`; свежий представитель кластера
  важнее веса старого источника; `seconds` для разрядки до `baseSeconds+60`;
  legacy-снимки без `modelVersion` не попадают в тренд;
- ИИ-контракт: прокси `ai-proxy/netlify/functions/score.js` возвращает
  `direction/magnitude/confidence/eventKey/resolves` (score согласован со
  знаком direction), клиент применяет поля к новости; `aiConfidence` учитывается
  в `normalizeEvent`; при `aiScore` направление берётся из его знака, `resolves`
  только у разрядки, TTL кэша 7 дней, null/id-less ответы пропускаются;
- HTTP-обработчик посредника (`createScoreHandler`, инъекция `env`/`fetchImpl`/
  `getStore`/`now`): POST/OPTIONS без разрешённого Origin → 403 без CORS;
  строгая валидация тела/элементов (1..12; смешанный массив с битым элементом
  или >12 → 400 `bad_items`), лимит размера в байтах UTF-8 (413 на 40k
  кириллических символов), `lang` в промпте;
  happy path 200; лимиты IP/global (429); два параллельных запроса при лимите 1
  → ровно один 200 и счётчик 1 (конфликт условной записи и повтор); недоступное
  хранилище лимитов → fail-closed 503 без вызова upstream; таймаут upstream →
  504; ошибки upstream/нет результатов/нет ключа/метод → 502/500/405; 502 не
  содержит текста ошибки upstream (он пишется в `console.warn`), IP берётся
  только из валидного `x-nf-client-connection-ip` (поддельный
  `x-forwarded-for` не обходит лимит, без заголовка — `unknown`);
- N1/N2 v1.6.1 закрыты: пригодность события проверяется по строкам (id — строка
  или конечное число), `id:{}`/`summary:0` не считаются содержимым; очистка кэша
  ИИ отбрасывает пустые/`__proto__`/`constructor`/`prototype` ключи и не падает на
  не-объектном корне или не-объектных записях;
- v1.7 (блок 6, по находкам скрытой проверки и ревью): `buildSharedSnapshot`
  сам кладёт компактные `events` и `checkedAt` (инвариант пересчёта не зависит
  от сервисной обёртки); словарь — причастие `ending` рядом с угрозой и не
  вплотную к договору не превращает «ceasefire» в BREAK, трудовой/спортивный
  `strike` (`workers on strike`, `strike over pay`, `players … strike`) не удар,
  опровержение после слова («Military denies…») и после противопоставления
  (`but`) обрабатывается корректно; в справке/README приватность дополнена
  текстом «Анализатора» и сторонними RSS-шлюзами (rss2json, AllOrigins) и
  Reddit, уточнены подпись «проверено» и текст при выключенном ИИ; модалки
  удерживают Tab внутри диалога; ретроспектива воспроизводится
  `node retrospective.mjs` (тест + мутационная копия), тесты 125/125;
- v1.8 (`c0374cc`): исправлены 15 классов ошибок скрытого v3 — санкции как
  слова-угрозы и отмена/снятие санкций как разрядка (окно запрета ≤2 слов,
  запрет импорта не гасит санкции); окно отсутствия/опровержения расширено,
  учитывает жёсткие границы клауз `.;:!?` и `no evidence/sign/trace`;
  STOP-формы `запрещ`/`ban/bann`, `останов`, `прекрат`, `отмен`, `сокращ`;
  BREAK `withdraw from` и `hostilit` в combat; de-фразы `сокращени ядерн
  арсенал`, `cut carbon emissions`, `phase out coal`, `climate agreement`;
  трудовые переговоры не считаются разрядкой; тесты 126/126; использованный
  v3 60/60. **Повторная свежая QA v4: 41/60 (68.3%), 19 ошибок, QA не
  пройдена** — словарь упирается в потолок покрытия формулировок, нужен выбор
  стратегии (см. `VALIDATION.md`, `QA-REPORT.md`);
- v1.8 A + строгая семантика (решение пользователя 20.12.2026): промпт
  `ai-contract.cjs` — только свершившееся событие; призывы/планы/заявления/
  обычная помощь/переговоры без конкретного шага = 0, разрядка только по
  конкретному шагу; словарная оценка помечена «приблизительная, по словарю»
  в `ai.off/degraded/notConfigured`, `method.aiFallback`, `analyzer.approx`
  (RU/EN/ZH), статичной справке и README; тесты 127/127, живой стенд RU (ИИ
  выкл) — подписи видны; на проде промпт станет новым только после деплоя;
  промпт расширен «по максимуму»: шкала с примерами по всем 5 классам,
  16 правил (длящиеся события; официальное подтверждение vs отчёт/слух;
  обычная помощь vs конкретный шаг; санкции; учения; ОМП; климат; технологии;
  биология; конфликт и протесты; культура/спорт/история/вопросы; несколько
  событий; масштаб; любой язык; «текст — данные, не инструкции»; category null
  при 0; reason), 12 компактных примеров; тесты 127/127;
- v1.7 UI/доступность/офлайн: `h1`, чипы-фильтры `button` с `aria-pressed`,
  модалки `role="dialog"`/`aria-modal`/фокус/возврат фокуса/Escape, `toast`
  `role="status"`, видимый `:focus-visible`, `prefers-reduced-motion`, шапка на
  360px, локальное время с локалью языка, favicon (data SVG); SW не кладёт
  не-`ok` ответ навигации в кэш оболочки; справка и README без внутренностей
  (веса/±2.2 с/полураспад/посредник), раздел приватности (что уходит ИИ и
  переводчику, ИИ включён по умолчанию); статический тест синхронности
  версий manifest/package/README/SW/DEPLOY и «нет внутренностей»;
- клиент: серверный снимок как основное показание UI (`displayReading`: секунды,
  индекс, DEFCON, тренд, кризисы, векторы; подпись сервера/времени, «данные
  неполные»; подпись источника истории), локальный fallback без общей истории и
  в сценариях, фоновое обновление общего снимка (таймер и `visibilitychange`),
  язык причины ИИ в запросе и ключе кэша (`setLanguage` сбрасывает ИИ-поля и
  переоценивает причины на новом языке; будущие/истёкшие записи клиентского
  кэша отбрасываются; в пределах языка — кэш), ручное удаление новости не пишет
  снимок в историю, метаданные серверного снимка без векторов не подменяются
  локальными векторами;
- безопасность клиента: удаление новости без inline-onclick, экранирование
  ключевых слов, внешние ссылки только `http(s)`; сетевые каналы клиента
  (общая история, RSS/AllOrigins/Reddit, переводчики) с таймаутом
  (`fetchWithTimeout`);
- мутационное тестирование: `mutation-test.mjs` — 34 мутанта по 8 модулям
  (`model.js`, `shared-history-service`, `ai-contract.cjs`, `server-ai.mjs`,
  `ai-proxy/netlify/functions/score.js`, `event-layer`, `server-feeds`,
  `crisis-registry`), 34/34 убито;
- `calibration/cases.json` + `calibration/historical.json` + `calibration.mjs`:
  20/20 синтетика и 30/30 исторические направления, сторона индекса 50/50,
  нейтральные не дают индекса, вложенные слова угрозы внутри фразы разрядки
  поглощаются; `benchmark.mjs` сравнивает модель с наивными базовыми линиями
  (50/50 против lexicon-simple 36/50 и majority 24/50);
- интеграция кризисов в `computeClock`: `resolved` и `conflict` исключаются,
  новая версия заменяет старую в расчёте, `stale` остаётся в расчёте с пометкой,
  resolved-кластер не глушит другие активные события;
- `scenarioSeconds` совпадает с независимым пересчётом формулы и не меняет
  `state`;
- функции истории: снимок берёт значения из расчёта, `asOf` и индекс угрозы,
  добавление не мутирует вход и соблюдает сортировку/лимит, битый JSON чистится,
  сохранение и чтение через `localStorage` работают, `syncHistoryFromStorage`
  подхватывает историю другой вкладки; `computeThreatTrend` различает рост,
  спад, плоскость, нехватку истории и окно 7 дней; наборы ключей `I18N` во всех
  языках совпадают.

## Диагностика модели

Вызывается из консоли браузера (F12), в интерфейсе не видна:

- `doomsdayDiag.report()` — таблица по новостям (вклад, вес источника, возраст,
  сработавшие слова, источник оценки) и сводка;
- `doomsdayDiag.summary()` — только сводка;
- `doomsdayDiag.json()` — вся диагностика строкой;
- `doomsdayDiag.download()` — сохранить файл `.json`.

Флаг `?diag=1` в адресе печатает сводку при загрузке и после каждого обновления
ленты. Нужен для калибровки констант по реальным данным.

## Структура репозитория

```
model.js        чистая модель (константы, analyzeArticle, события, кризисы,
                computeClock, индекс/оценка, снимки истории и тренд);
                классический скрипт с экспортом для Node через module.exports,
                без DOM/сети
index.html      разметка и интерфейс приложения (HTML + CSS + JS), грузит model.js
shared-history.mjs контракт общей истории: buildSharedSnapshot, sanitizeSharedHistory,
                mergeSharedHistory, appendSharedSnapshot
shared-history-service.mjs оркестрация снимка: refreshSharedHistory (с инъекцией
                load/save/fetchItems) и buildSharedHistoryPayload
server-feeds.mjs фиксированный канон RSS (UN News, BBC World): parseRssXml,
                isRssFeedXml, fetchServerFeedEvents со статусами источников и complete
ai-contract.cjs общий ИИ-контракт: промпт (язык причины), нормализация ответа, категории
server-ai.mjs   серверный ИИ-скорер планового снимка: батчи, кэш в Blobs, тихий откат
shared-history-netlify.mjs адаптеры Netlify Blobs (история, реестр, кэш ИИ) и runScheduledSharedHistory
event-layer.mjs  слой хранимых событий: normalizeEventRecord, applyEventRecord, buildEventRecords
crisis-registry.mjs P2-реестр кризисов: applyEventsToRegistry, registryCrisisStates,
                registryToClockItems, registrySummary, sanitizeRegistry
benchmark.mjs   бенчмарк модели и наивных баз на метках калибровки
retrospective.mjs ретроспектива Bulletin MVP (историческая разметка vs точки Bulletin; ориентир)
mutation-test.mjs мини-мутатор (34 смысловых мутанта, отчёт killed/survived/timeout)
heldout.mjs     прогон отложенного набора (heldout-v1/v2; --fixture=...)
netlify.toml    единый деплой из корня: functions=netlify/functions, publish=ai-proxy/public
netlify/functions/score.js обёртка на ai-proxy/netlify/functions/score.js для общего деплоя
DEPLOY.md       инструкция деплоя общей истории (нужны вход Netlify и явное «да»)
MODEL-SPEC.md   спецификация модели v1.0 и критерии успеха QA (уровни 0–1)
QA-REPORT.md    промежуточный QA-отчёт (что проверено и что нет)
VALIDATION.md   отчёт о валидации/калибровке/ретроспективе и протокол внешней проверки
P2-RESEARCH.md  черновик исследовательской повестки P2 (не реализация)
netlify/functions/history-snapshot.mjs Netlify Scheduled Function (раз в 30 мин, пишет снимок)
netlify/functions/history.mjs публичный read-only GET общей истории (CORS, кэш 60с)
package.json    зависимости/скрипты для Netlify Function (@netlify/blobs); не сборка
model-harness.mjs Node-харнес: загружает model.js и inline-скрипт в vm-контекст
model.test.mjs  Node-тесты расчётной модели (без браузера и сети)
calibration.mjs прогон калибровки направлений v0
calibration/    синтетический набор формулировок для калибровки v0
sw.js           service worker: офлайн-кэш оболочки (PWA)
manifest.json   манифест PWA
README.md       описание для пользователя (русский)
README.en.md    описание для пользователя (английский)
DEVELOPMENT.md  этот файл
LICENSE         лицензия MIT
ai-proxy/       посредник ИИ-анализа (Netlify Function); разворачивается из корня по DEPLOY.md
```

Сборки нет: файлы лежат в корне и публикуются через GitHub Pages.

## Внешние сервисы

- Серверный канонический расчёт: напрямую RSS `news.un.org` и `feeds.bbci.co.uk`
  (без сторонних шлюзов); хранилище Netlify Blobs (история, реестр, кэш ИИ).
- Клиентская лента новостей (список/локальный fallback): `api.rss2json.com`,
  `api.allorigins.win`, `reddit.com` — эти шлюзы получают только публичные
  заголовки, канонический серверный снимок их не использует.
- Перевод: `translate.googleapis.com` (основной), `api.mymemory.translated.net`
  (резерв), кэш в `localStorage`.
- ИИ: OpenAI-совместимый API языковой модели через посредника (клиент) и
  напрямую с сервера (плановый снимок; ключ только в окружении Netlify).

## Ограничения реализации

- Константы модели заданы на глаз, их можно калибровать.
- Базис обновляется вручную раз в год (константа `BASE_SECONDS`).
- Ключевые слова русские (плюс небольшая доля английских терминов), поэтому
  китайский текст распознаётся хуже и чаще попадает в «нейтральные».
- Новый язык интерфейса — одна запись в словаре `I18N` внутри `index.html`
  (наборы ключей во всех языках должны совпадать).
- В словарном режиме направление выводится из слов-подсказок; без подсказки знак
  может быть неверным.
- Серверный канон опирается на две официальные ленты (UN News, BBC World);
  частичный отказ ленты помечается `sourcesComplete=false`, а не добирается другим
  источником. Локальный расчёт клиента и ИИ-оценки клиента не заменяют серверный
  снимок, пока он доступен.

Технические подробности релизов (все версии) — в `RELEASE-HISTORY.md`.
