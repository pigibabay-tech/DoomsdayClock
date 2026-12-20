/* DoomsdayClock — чистая модель (классический скрипт без сборки).
 * Загружается до inline-скрипта в index.html; используется Node-харнесом и калибровкой.
 * Здесь нет DOM, сети и localStorage — только константы и чистые функции. */

    const THREAT_CATEGORIES = {
      nuclear: {
        id: 'nuclear',
        name: "Ядерная угроза и ОМП",
        icon: "☢️",
        color: "#ff334b",
        weight: 2.5,
        escalationKeywords: [
          "nuclear", "warhead", "icbm", "enrichment", "uranium", "plutonium", "tactical nuke",
          "atomic", "missile test", "nuclear test", "deterrence", "sarmat", "yars", "hypersonic", "proliferation",
          "ядерн", "боеголов", "мбр", "обогащени", "уран", "плутони", "тактическ", "полигон",
          "сдерживани", "сармат", "ярс", "триад", "атомн", "ракет", "баллистическ",
          "боеготовност", "ядерн удар", "ядерн испытани"
        ],
        deescalationKeywords: [
          "disarmament", "iaea", "non-proliferation", "nuclear treaty", "new start", "inspection",
          "extend new start nuclear", "eliminat intermediate range nuclear missiles",
          "разоружени", "магатэ", "снв", "нераспространени", "инспекци", "денуклеаризаци",
          "ликвидац ракет средней и меньшей дальности",
          "нераспространени ядерн оружи", "ограничени стратегических вооружени",
          "ограничени вооружени", "соглашени по ядерн программе",
          "сокращени ядерн арсенал", "сокращени арсенал"
        ],
        // Договоры и инспекции: их нарушение — эскалация, даже если рядом стоит
        // слово «соглашение». Обычная разрядка («разоружение») сюда не входит.
        treatyKeywords: [
          "non-proliferation", "nuclear treaty", "new start", "inspection",
          "снв", "нераспространени", "инспекци",
          "нераспространени ядерн оружи", "ограничени стратегических вооружени",
          "ограничени вооружени", "соглашени по ядерн программе"
        ]
      },
      conflict: {
        id: 'conflict',
        name: "Геополитические конфликты",
        icon: "⚔️",
        color: "#ff9800",
        weight: 1.5,
        escalationKeywords: [
          "war", "warfare", "invasion", "airstrike", "offensive", "mobilization", "tank", "drone",
          "casualties", "martial law", "frontline", "escalation", "skirmish", "missile", "combat",
          "attack", "strike", "military", "troops", "clashes", "shelling", "invad",
          "coup", "protest", "unrest", "riot", "terror",
          "выйти из договор", "вышл из договор", "выход из договор", "выход из соглашен",
          "войн", "вторжени", "наступлени", "мобилизаци", "военное положени", "авиаудар", "беспилотник",
          "дрон", "эскалаци", "обстрел", "фронт", "ракетн", "боевые действия", "нато",
          "блокад", "перехват", "столкновени", "удар", "атак", "погиб", "жертв", "kill",
          // Официальная лексика, которой раньше не было в словаре вовсе.
          "спецопераци", "сво", "военн операци", "специальн военн", "вооруженн конфликт",
          "переворот", "путч", "протест", "беспорядк", "оккуп", "боеготовност",
          "теракт", "повстанц", "мятеж",
          "присоединени", "аннекси", "ввод войск",
          "санкц", "sanction"
        ],
        deescalationKeywords: [
          "ceasefire", "peace talks", "truce", "peace treaty", "peace accord", "diplomacy", "prisoner exchange",
          "eliminat intermediate range nuclear missiles", "demilitarized", "negotiations",
          "перемири", "мирн", "дипломати", "обмен пленными",
          "ликвидац ракет средней и меньшей дальности",
          "демилитаризаци", "переговор", "соглашени",
          "деэскалаци", "разрядк", "прекращени огня", "огонь прекращ", "отмен санкц",
          "сняти санкц", "ослаблени санкц"
        ],
        // Перемирие, переговоры, соглашения: «разрыв», «срыв», «выход», «отказ»
        // рядом с ними — это эскалация, а не разрядка.
        treatyKeywords: [
          "ceasefire", "peace talks", "truce", "peace treaty", "negotiations",
          "перемири", "переговор", "соглашени", "прекращени огня"
        ]
      },
      climate: {
        id: 'climate',
        name: "Климатический кризис",
        icon: "🌱",
        color: "#00e676",
        weight: 2.0,
        escalationKeywords: [
          "climate", "global warming", "heatwave", "glacier melt", "drought", "emissions", "wildfire",
          "tipping point", "permafrost", "sea level", "acidification", "catastrophe", "antarctica",
          "cyclone", "flood", "hurricane", "typhoon", "storm",
          "климат", "потепление", "рекордная жара", "таяние ледник", "засух", "выброс", "пожар",
          "мерзлот", "уровень океан", "наводнени", "экологическ", "ледник",
          "антарктид", "арктик", "гренланди", "тайфун", "ураган"
        ],
        deescalationKeywords: [
          "renewable", "emissions cut", "green energy", "reforestation", "climate pact", "paris agreement",
          "limit global warming", "cut carbon emissions", "cut emissions", "reduce emissions",
          "emissions reduction", "phase out coal", "phase out fossil", "climate agreement",
          "возобновляем", "сокращение выбросов", "зеленая энергетик", "лесовосстановлени", "климатическ пакт",
          "снижение выбросов", "снизить выброс", "энергопереход", "климатическое соглашение"
        ],
        treatyKeywords: [
          "climate pact", "paris agreement", "климатическ пакт"
        ]
      },
      technology: {
        id: 'technology',
        name: "ИИ и разрушительные технологии",
        icon: "🤖",
        color: "#00d2ff",
        weight: 2.0,
        escalationKeywords: [
          "ai", "artificial intelligence", "superintelligence", "agi", "autonomous weapon", "cyberattack",
          "grid hack", "deepfake", "zero-day", "malware", "bioweapon", "infrastructure attack",
          "cyber", "hack",
          "ии", "искусственный интеллект", "сверхинтеллект", "автономное оружие", "кибератак",
          "взлом энергосистем", "уязвимост", "боевой робот", "дипфейк",
          "блэкаут", "эксплойт", "энергосистем", "scada", "отключени"
        ],
        deescalationKeywords: [
          "ai safety", "ai regulation", "regulat artificial intelligence", "cyber treaty", "ethical ai", "tech pact",
          "безопасность ии", "регулирование ии", "регулир искусственн интеллект", "регулир ии",
          "киберпакт", "этичный ии", "мораторий"
        ],
        treatyKeywords: [
          "cyber treaty", "tech pact", "киберпакт", "мораторий"
        ]
      },
      biology: {
        id: 'biology',
        name: "Биобезопасность и пандемии",
        icon: "☣️",
        color: "#ea80fc",
        weight: 1.5,
        escalationKeywords: [
          "pandemic", "bird flu", "h5n1", "gain of function", "pathogen", "virus outbreak", "biohazard",
          "laboratory leak", "contagion", "mutation", "ebola", "outbreak", "epidemic",
          "пандеми", "птичий грипп", "биологическое оружие", "патоген", "вспышк", "вирус",
          "лабораторн утечк", "мутаци", "эпидеми"
        ],
        deescalationKeywords: [
          "vaccine", "who treaty", "containment", "cure", "eradication",
          "вакцин", "пакт воз", "локализаци", "ликвидация эпидеми", "противовирусн"
        ],
        treatyKeywords: [
          "who treaty", "пакт воз"
        ]
      }
    };

    // Официальное положение часов (Bulletin of the Atomic Scientists).
    // На 27.01.2026 — 85 секунд до полуночи. Обновляется раз в год.
    const BASE_SECONDS = 85;

    /* ===== Константы модели часов =====
     * Подобраны замерами на живой ленте (снимок 12.12.2026, 26 новостей).
     * Держим все в одном месте, чтобы калибровать, не читая формулы.
     */
    const ITEM_DELTA_CAP = 2.2;      // максимум вклада одной новости, секунды
    const ITEM_DELTA_SOFT = 4;       // «мягкость» сжатия: больше — плавнее отклик
    const NEWS_HALF_LIFE_DAYS = 14;  // полураспад свежести (важен для смеси старых и свежих)
    const CLOCK_SOFTNESS = 6;        // чувствительность общих часов: больше — спокойнее
    // Базовая политика симметрична: движение к полуночи и от неё равноправно.
    // Асимметрия — кандидат для калибровки, а не скрытый множитель.
    const RANGE_TOWARD = 60;         // максимум сдвига К полуночи, секунды
    const RANGE_AWAY = 60;           // максимум сдвига ОТ полуночи, секунды
    const CONFIDENCE_ITEMS = 4;      // сколько значимых новостей дают «уверенность» 50%
    const SIGNIFICANT_DELTA = 0.2;   // порог значимости вклада новости, секунды
    const TITLE_DEDUP_MIN_LENGTH = 20; // короткие заголовки не склеиваем по названию

    // Схема события v1 (расширяет поля новости, старые поля сохраняются).
    const EVENT_SCHEMA_VERSION = 1;
    const EVENT_PRECISIONS = ['exact', 'date', 'unknown'];

    // Версия модели для истории/калибровки: v1 — старая шкала от Bulletin,
    // v2 — независимый симметричный индекс угрозы 0…100, v3 — исправлена
    // конвертация magnitude реестра кризисов в aiScore (вклад = CAP * magnitude;
    // старые серверные снимки v2 завышали вклад и не смешиваются с v3).
    // При смене формулы версию поднимать, чтобы не смешивать снимки.
    const MODEL_VERSION = 3;

    // DEFCON считается по независимому индексу угрозы 0…100 (не по секундам
    // Bulletin): ≥80 → 1, ≥65 → 2, ≥50 → 3, ≥40 → 4, <40 → 5; нет данных → null.
    const DEFCON_INDEX_THRESHOLDS = [80, 65, 50, 40];

    /* ===== Маркеры направления =====
     * Словарь ключевых слов сам по себе не знает НАПРАВЛЕНИЯ: «прекращение
     * обстрелов» и «прекращение договора» выглядят одинаково. Эти два списка
     * дают модели понятие «что происходит с угрозой»:
     *
     *   STOP  — угрозу гасят (окончание, отвод, прекращение, снижение…);
     *   BREAK — договорённость ломают (разрыв, нарушение, выход, срыв…).
     *
     * Правила (см. analyzeArticle):
     *   1) STOP + слова-угрозы  → угроза гасится: это разрядка, а не эскалация
     *      («Отвод войск с фронта», «Прекращение ядерных испытаний»);
     *   2) BREAK + слово-договор → договор ломается: это эскалация, а не разрядка
     *      («Разрыв перемирия», «Выход из договора о нераспространении»).
     * «отказ» стоит в обоих списках: «отказ от испытаний» — разрядка,
     * «отказ от переговоров» — срыв переговоров (разбирается по слову-договору).
     */
    const STOP_MARKERS = [
      "прекращени", "прекращен", "окончани", "окончан", "завершени", "завершен",
      "остановк", "остановл", "остановлен", "отвод", "отход", "вывод", "сняти",
      "деэскалаци", "разрядк", "снижени", "сокращ", "замирени", "прекращени огня", "окончани огня", "отказ",
      "запрет", "запрещ", "запрещени", "моратори", "останов", "прекрат", "отмен",
      // «cease» здесь НЕТ намеренно: оно совпало бы с «ceasefire» (перемирие —
      // это слово-договор, а не маркер остановки) и переворачивало бы смысл.
      "end", "ends", "ended", "ending", "stop", "stops", "stopped", "halt",
      "halts", "halted", "withdraw", "pullout", "lift", "reduce", "reduces",
      "reduced", "de-escalat", "deescalat", "ban", "bann", "phase out"
    ];
    const BREAK_MARKERS = [
      "разрыв", "разорв", "нарушени", "нарушен", "срыв", "сорван", "провал",
      "провален", "возобновл", "возобновлен", "возобновил", "вышл", "выход", "отказ",
      "приостанов", "заморозк", "прерван",
      // «break» заменено на точные формы: «break» совпало бы с «breakthrough»
      // («прорыв в переговорах» — это хорошо, а не срыв).
      "breakdown", "broke", "breaks", "violat", "collaps", "resum", "suspend",
      "exit", "fail", "scrap", "abandon", "withdraw from"
    ];

    // Отрицания: «war does NOT stop» — это не остановка войны, а её продолжение.
    // Маркер, перед которым стоит отрицание, сработавшим не считается.
    const NEGATION_WORDS = ["not", "no", "never", "without", "не", "ни", "без"];
    // Отрицание/опровержение сообщения: «denies reports of…», «опроверг».
    const DENIAL_WORDS = ["deny", "denies", "denied", "опроверг", "опроверга", "отрицает", "отрицают"];
    // Отсутствие события: «обстрелов не было», «missile tests were not observed».
    const ABSENCE_WORDS = [
      "наблюда", "зафиксирова", "зарегистрирова", "отмеча", "обнаруж", "подтвержд",
      "выявл", "следов", "признак", "доказательств",
      "observed", "reported", "detected", "recorded", "registered", "seen", "confirmed",
      "evidence", "sign", "signs", "indication", "indications", "trace", "traces", "suspicion"
    ];
    // Гипотеза/обсуждение/слух: это ещё не событие (оценка около 0).
    const HYPOTHESIS_STEMS = [
      "обсужда", "рассматрива", "планиру", "предупрежда", "возможн", "прогнозир", "угрожа"
    ];
    const HYPOTHESIS_EXACT = [
      "может", "могут", "могли", "возможно", "грозит", "грозят", "слух", "слухи",
      "may", "might", "could", "consider", "considered", "discuss", "discussed",
      "plan", "planned", "warn", "warned", "reportedly", "rumor", "rumors", "speculation"
    ];
    // «Возобновление» — нарушение только рядом с боевыми действиями; иначе это
    // разрядка (возобновились переговоры/инспекции).
    const RESUME_COMBAT_WORDS = [
      "войн", "боев", "атак", "удар", "обстрел", "наступл", "наступат", "бомб", "фронт",
      "артобстрел", "миномет", "штурм", "war", "wars", "attack", "strike", "strikes",
      "airstrike", "airstrikes", "shelling", "offensive", "invasion", "bombing",
      "combat", "fighting", "clashes", "mobiliz", "missile test", "nuclear test",
      "hostilit"
    ];
    const SPORT_CONTEXT_WORDS = [
      "match", "matches", "game", "games", "goal", "goals", "forward", "striker",
      "football", "soccer", "hockey", "basketball", "tennis", "cricket", "baseball",
      "league", "tournament", "championship", "cup", "final", "win", "wins", "won",
      "team", "teams", "player", "players", "club", "clubs", "coach", "referee",
      "scored", "penalty", "inning", "innings", "season", "transfer"
    ];
    // Трудовая забастовка («workers strike over pay») — тоже не военный удар.
    const STRIKE_LABOR_WORDS = [
      "worker", "employee", "staff", "union", "pay", "wage", "salary", "labor",
      "labour", "contract", "dispute", "protest", "factory", "plant", "miner",
      "teacher", "doctor", "nurse", "driver", "pilot"
    ];
    const STRIKE_LABOR_ACTORS = [
      "worker", "employee", "staff", "miner", "teacher", "doctor", "nurse",
      "driver", "pilot", "player", "union"
    ];
    const STRIKE_COMBAT_WORDS = [
      "military", "troop", "troops", "army", "missile", "missiles", "drone",
      "drones", "aircraft", "jet", "jets", "forces", "border", "city", "target",
      "base", "naval", "navy", "air", "airstrike", "airstrikes", "shelling"
    ];
    const CIVILIAN_CONTEXT_WORDS = [
      "жител", "населен", "гражд", "детей", "детск", "дети", "детям", "женщин", "ребен", "больниц", "школ",
      "civilian", "civilians", "children", "women", "refugee", "refugees", "hospital"
    ];
    // Окно действия маркера: в пределах одной фразы/клаузы, а не на весь
    // текст (иначе «прекращение обстрелов, однако удар» перевернёт удар).
    const STOP_SCOPE_WINDOW = 4;
    const BREAK_SCOPE_WINDOW = 5;
    const RESUME_COMBAT_WINDOW = 4;

    // Вес источника. Ключ — sourceKey: подпись источника локализована
    // («Новости ООН» / «UN News» / «联合国新闻») и для этого не годится.
    const SOURCE_WEIGHTS = {
      'feed.label.un': 1.25,         // официальная лента ООН
      'feed.label.bbc': 1.12,        // крупное агентство
      'feed.label.reddit': 0.68      // пользовательский контент
    };
    const SOURCE_WEIGHT_DEFAULT = 0.95;
    const AI_SCORE_SOFT = 2.5;       // мягкость перевода оценки ИИ в секунды
    function normalizeText(text) {
      return (text || "").toLowerCase().replace(/ё/g, "е");
    }
    function keywordParts(keyword) {
      return normalizeText(keyword).split(/[^a-zа-я0-9]+/).filter(Boolean);
    }
    function wordMatches(word, part) {
      if (part.length >= 4) return word.startsWith(part);
      // Короткие основы (war, riot, coup…) понимают простую множественную
      // форму: wars, riots, coups.
      return word === part || (part.length >= 3 && word === part + 's');
    }
    function hasKeyword(words, keyword) {
      return keywordSpans(words, keyword).length > 0;
    }
    function keywordSpans(words, keyword) {
      const parts = keywordParts(keyword);
      const spans = [];
      if (parts.length === 0) return spans;
      if (parts.length === 1) {
        words.forEach((word, idx) => {
          if (wordMatches(word, parts[0])) spans.push([idx, idx]);
        });
        return spans;
      }
      for (let i = 0; i + parts.length <= words.length; i++) {
        let matched = true;
        for (let j = 0; j < parts.length; j++) {
          if (!wordMatches(words[i + j], parts[j])) { matched = false; break; }
        }
        if (matched) spans.push([i, i + parts.length - 1]);
      }
      return spans;
    }
    function spansOverlap(a, b) {
      return a[0] <= b[1] && b[0] <= a[1];
    }
    function markerSpans(words, keyword) {
      const parts = keywordParts(keyword);
      const spans = [];
      if (parts.length === 0) return spans;
      for (let i = 0; i + parts.length <= words.length; i++) {
        let matched = true;
        for (let j = 0; j < parts.length; j++) {
          if (!wordMatches(words[i + j], parts[j])) { matched = false; break; }
        }
        if (!matched) continue;
        let negated = false;
        for (let k = 1; k <= 2; k++) {
          const w = words[i - k];
          if (w && NEGATION_WORDS.includes(w)) { negated = true; break; }
        }
        if (!negated) spans.push([i, i + parts.length - 1]);
      }
      return spans;
    }
    function markerMatch(words, keyword) {
      return markerSpans(words, keyword).length > 0;
    }
    function hasAnyMarker(words, markers) {
      return markers.some((m) => markerMatch(words, m));
    }
    function spanDistance(a, b) {
      if (spansOverlap(a, b)) return 0;
      if (a[1] < b[0]) return b[0] - a[1];
      return a[0] - b[1];
    }
    function nearAnySpan(span, list, window) {
      return list.some((other) => spanDistance(span, other) <= window);
    }
    function tokenStartsWithAny(word, stems) {
      return stems.some((stem) => word === stem || word.indexOf(stem) === 0);
    }
    function spanIsHypothetical(words, span, breaks) {
      for (let k = 1; k <= 3; k++) {
        const idxBefore = span[0] - k;
        const before = words[idxBefore];
        if (before && !(breaks && hasBreakBetween(breaks, idxBefore, span[0])) &&
            (HYPOTHESIS_EXACT.indexOf(before) >= 0 || tokenStartsWithAny(before, HYPOTHESIS_STEMS))) return true;
        const idxAfter = span[1] + k;
        const after = words[idxAfter];
        if (after && !(breaks && hasBreakBetween(breaks, span[1], idxAfter)) &&
            (HYPOTHESIS_EXACT.indexOf(after) >= 0 || tokenStartsWithAny(after, HYPOTHESIS_STEMS))) return true;
      }
      return false;
    }
    // Противопоставление («denies reports, but attacks continue») разрывает
    // область действия отрицания/опровержения.
    const CONTRAST_WORDS = [
      "but", "however", "yet", "though", "although", "nevertheless",
      "но", "однако", "хотя", "зато", "а"
    ];
    function contrastBetween(words, a, b) {
      const from = Math.min(a, b) + 1;
      const to = Math.max(a, b) - 1;
      for (let i = from; i <= to; i++) {
        if (CONTRAST_WORDS.indexOf(words[i]) >= 0) return true;
      }
      return false;
    }
    // Жёсткая граница клаузы/предложения (точка, ; : ! ?): отрицание,
    // опровержение и отсутствие не перескакивают через неё.
    function hasBreakBetween(breaks, a, b) {
      if (!breaks || !breaks.size) return false;
      const from = Math.min(a, b) + 1;
      const to = Math.max(a, b);
      for (let i = from; i <= to; i++) {
        if (breaks.has(i)) return true;
      }
      return false;
    }
    // Отрицание/опровержение перед словом не перескакивает через другое
    // ключевое слово (кроме примыкающей части той же фразы эскалации: «nuclear
    // strike»): «No ceasefire, war continues» и «Без перемирия война» — война
    // остаётся эскалацией, а не гасится отрицанием.
    function negationCrossed(otherSpans, fromIdx, span, kind) {
      return (otherSpans || []).some((o) => {
        const s = o.span || o;
        if (!s || s[1] >= span[0] || s[0] <= fromIdx) return false;
        if (kind === 'esc' && o.kind === 'esc' && s[1] === span[0] - 1) return false;
        return true;
      });
    }
    // Отрицание, опровержение или констатация отсутствия рядом со словом:
    // «обстрелов не было», «missile tests were not observed», «denies reports».
    // Такое слово не считается ни эскалацией, ни разрядкой.
    function spanIsNegatedOrAbsent(words, span, otherSpans, kind, breaks) {
      for (let k = 1; k <= 3; k++) {
        const idx = span[0] - k;
        const w = words[idx];
        if (!w || NEGATION_WORDS.indexOf(w) < 0) continue;
        if (contrastBetween(words, idx, span[0])) continue;
        if (breaks && hasBreakBetween(breaks, idx, span[0])) continue;
        if (!negationCrossed(otherSpans, idx, span, kind)) return true;
      }
      // «denies reports that … preparing a nuclear strike» — опровержение может
      // стоять дальше в той же фразе (до 8 слов).
      for (let k = 1; k <= 8; k++) {
        const idx = span[0] - k;
        const w = words[idx];
        if (!w || !DENIAL_WORDS.some((d) => w.indexOf(d) === 0)) continue;
        if (contrastBetween(words, idx, span[0])) continue;
        if (breaks && hasBreakBetween(breaks, idx, span[0])) continue;
        if (!negationCrossed(otherSpans, idx, span, kind)) return true;
      }
      // «Military denies reports of mobilization»: подлежащее-источник перед
      // глаголом отрицания («military») — часть опровергаемого сообщения, а не
      // событие; «strike denied» — опровержение сразу после слова.
      for (let k = 1; k <= 3; k++) {
        const idx = span[1] + k;
        const w = words[idx];
        if (!w || !DENIAL_WORDS.some((d) => w.indexOf(d) === 0)) continue;
        if (contrastBetween(words, span[1], idx)) continue;
        if (breaks && hasBreakBetween(breaks, span[1], idx)) continue;
        return true;
      }
      const from = Math.max(0, span[0] - 6);
      const to = Math.min(words.length - 1, span[1] + 4);
      for (let pos = from; pos <= to; pos++) {
        if (breaks && pos < span[0] && hasBreakBetween(breaks, pos, span[0])) continue;
        if (breaks && pos > span[1] && hasBreakBetween(breaks, span[1], pos)) continue;
        const w = words[pos] || '';
        const next = words[pos + 1] || '';
        if (pos < span[0] && negationCrossed(otherSpans, pos, span, kind)) continue;
        if ((w === 'не' || w === 'not' || w === 'no') &&
            (next === 'было' || tokenStartsWithAny(next, ABSENCE_WORDS))) return true;
        if ((w === 'were' || w === 'was' || w === 'are' || w === 'is' || w === 'be') && next === 'not') {
          const next2 = words[pos + 2] || '';
          if (tokenStartsWithAny(next2, ABSENCE_WORDS)) return true;
        }
        if (tokenStartsWithAny(w, ABSENCE_WORDS) &&
            (words[pos - 1] === 'не' || words[pos - 1] === 'not' || words[pos - 1] === 'no')) return true;
      }
      return false;
    }
    function extractKeywordMatches(words, keywords, spanFilter, otherSpans, kind, breaks) {
      const out = [];
      (keywords || []).forEach((kw) => {
        const spans = keywordSpans(words, kw).filter((span) => {
          if (spanIsHypothetical(words, span, breaks)) return false;
          if (spanIsNegatedOrAbsent(words, span, otherSpans, kind, breaks)) return false;
          if (spanFilter && !spanFilter(span, kw)) return false;
          return true;
        });
        if (spans.length > 0) out.push({ kw: kw, spans: spans });
      });
      return out;
    }
    function isNonThreatContext(words, span, kw, catKey) {
      const word = words[span[0]] || '';
      // «prisoners of war» — не эскалация.
      if (word.indexOf('war') === 0 && (words[span[0] - 1] === 'of') &&
          String(words[span[0] - 2] || '').indexOf('prisoner') === 0) return true;
      // Спортивный/трудовой «strike»/«strikes» — не удар. Только для одиночного
      // strike (не airstrike). Спорт — при ≥2 спортивных словах рядом, чтобы
      // «forward strikes hit the city» не гасили атаку; трудовая забастовка —
      // «workers on strike», «strike over pay», сильный субъект без военного
      // контекста («players threaten strike over pay dispute»).
      const kwText = normalizeText(kw);
      if (word.indexOf('airstrike') !== 0 && kwText.indexOf('airstrike') !== 0 &&
          (kwText === 'strike' || kwText === 'strikes' || word === 'strike' || word === 'strikes')) {
        const from = Math.max(0, span[0] - 5);
        const to = Math.min(words.length - 1, span[1] + 5);
        const sportCues = new Set();
        let laborCue = false;
        let laborActor = false;
        let combatCue = false;
        for (let pos = from; pos <= to; pos++) {
          const w = words[pos];
          if (SPORT_CONTEXT_WORDS.indexOf(w) >= 0) sportCues.add(w);
          if (tokenStartsWithAny(w, STRIKE_LABOR_WORDS)) laborCue = true;
          if (tokenStartsWithAny(w, STRIKE_LABOR_ACTORS)) laborActor = true;
          if (STRIKE_COMBAT_WORDS.indexOf(w) >= 0 || tokenStartsWithAny(w, STRIKE_COMBAT_WORDS)) combatCue = true;
        }
        if (sportCues.size >= 2) return true;
        const prev = words[span[0] - 1] || '';
        const next = words[span[1] + 1] || '';
        if (laborCue && (prev === 'on' || next === 'over' || next === 'for')) return true;
        if (laborActor && !combatCue) return true;
      }
      return false;
    }
    function isFalsePeacfulContext(words, span, kw) {
      // «мирные жители/население» — не разрядка.
      if (normalizeText(kw).indexOf('мирн') !== 0) return false;
      const from = Math.max(0, span[0] - 3);
      const to = Math.min(words.length - 1, span[1] + 3);
      for (let pos = from; pos <= to; pos++) {
        if (tokenStartsWithAny(words[pos] || '', CIVILIAN_CONTEXT_WORDS)) return true;
      }
      return false;
    }
    // Переговоры/диалог в трудовом или уличном контексте (забастовка,
    // зарплата, профсоюз, работники) — не международная разрядка.
    function isLaborNegotiationContext(words, span, kw) {
      const kwNorm = normalizeText(kw);
      const isNegotiation = kwNorm.indexOf('переговор') === 0 || kwNorm.indexOf('negotiat') === 0 ||
        kwNorm === 'talks' || kwNorm === 'dialogue';
      if (!isNegotiation) return false;
      const laborStems = [
        'забастов', 'протест', 'зарплат', 'требован', 'работник', 'профсоюз', 'митинг',
        'worker', 'union', 'strike', 'pay', 'wage', 'salary', 'employee', 'staff', 'labor', 'labour', 'protest'
      ];
      const from = Math.max(0, span[0] - 6);
      const to = Math.min(words.length - 1, span[1] + 6);
      for (let pos = from; pos <= to; pos++) {
        if (tokenStartsWithAny(words[pos] || '', laborStems)) return true;
      }
      return false;
    }
    function analyzeArticle(title, summary = "") {
      const rawText = normalizeText(title + " " + summary);
      const words = [];
      const breaks = new Set();
      let sep = '';
      let tokenMatch;
      const tokenRe = /[a-zа-я0-9]+|[^a-zа-я0-9]+/g;
      while ((tokenMatch = tokenRe.exec(rawText))) {
        const tok = tokenMatch[0];
        if (/^[a-zа-я0-9]/.test(tok)) {
          if (words.length && /[.;:!?]/.test(sep)) breaks.add(words.length);
          words.push(tok);
          sep = '';
        } else {
          sep += tok;
        }
      }

      // Все сырые совпадения по словарю с типом (esc/de/treaty) — нужны, чтобы
      // отрицание не перескакивало через другое ключевое слово к чужой фразе.
      const allRawSpans = [];
      Object.values(THREAT_CATEGORIES).forEach((cat) => {
        [['esc', cat.escalationKeywords], ['de', cat.deescalationKeywords], ['treaty', cat.treatyKeywords || []]]
          .forEach(([kind, kws]) => {
            (kws || []).forEach((kw) => {
              keywordSpans(words, kw).forEach((sp) => allRawSpans.push({ span: sp, kind: kind }));
            });
          });
      });

      const prepared = Object.entries(THREAT_CATEGORIES).map(([catKey, cat]) => {
        const deMatches = extractKeywordMatches(words, cat.deescalationKeywords,
          (span, kw) => !isFalsePeacfulContext(words, span, kw) && !isLaborNegotiationContext(words, span, kw),
          allRawSpans, 'de', breaks);
        // Обмен/возврат пленных (в т.ч. «exchange 200 prisoners of war», где
        // слова разнесены числом) — гуманитарная разрядка.
        if (catKey === 'conflict') {
          const prisonerIdx = words.findIndex((w) => w === 'prisoner' || w === 'prisoners');
          const verb = /^(exchange|exchanged|swap|swapped|release|released|return|returned|handed|handover)/;
          if (prisonerIdx >= 0 && words.some((w, idx) =>
            Math.abs(idx - prisonerIdx) <= 5 && verb.test(w))) {
            deMatches.push({ kw: 'exchange prisoners', spans: [[prisonerIdx, prisonerIdx]] });
          }
        }
        const longDeSpans = [];
        deMatches.forEach((m) => m.spans.forEach((span) => {
          longDeSpans.push({ span, len: span[1] - span[0] + 1 });
        }));
        // Слова-угрозы, вложенные в более длинную фразу разрядки
        // («климат» внутри «климатический пакт», «выброс» внутри
        // «сокращение выбросов», «ai» внутри «ai safety»), не считаем
        // отдельной эскалацией — фраза разрядки поглощает их.
        const escMatches = extractKeywordMatches(words, cat.escalationKeywords,
          (span, kw) => !isNonThreatContext(words, span, kw, catKey), allRawSpans, 'esc', breaks)
          .map((m) => ({
            kw: m.kw,
            spans: m.spans.filter((span) => {
              const len = span[1] - span[0] + 1;
              return !longDeSpans.some((d) => d.len > len && spansOverlap(span, d.span));
            })
          }))
          .filter((m) => m.spans.length > 0);
        const treatyMatches = extractKeywordMatches(words, cat.treatyKeywords || [], null, allRawSpans, 'treaty', breaks);
        return { catKey, cat, deMatches, escMatches, treatyMatches };
      });

      const allDeSpans = [];
      prepared.forEach((c) => c.deMatches.forEach((m) => m.spans.forEach((sp) => allDeSpans.push(sp))));
      const combatSpans = [];
      RESUME_COMBAT_WORDS.forEach((kw) => {
        keywordSpans(words, kw).forEach((sp) => combatSpans.push(sp));
      });
      const breakSpans = [];
      BREAK_MARKERS.forEach((kw) => {
        const normKw = normalizeText(kw);
        const isResume = normKw.indexOf('возобнов') === 0 || normKw.indexOf('resum') === 0;
        markerSpans(words, kw).forEach((sp) => {
          if (spanIsHypothetical(words, sp)) return;
          // Возобновление — нарушение только рядом с боевыми действиями;
          // «возобновились переговоры/инспекции» — не нарушение.
          if (isResume && !nearAnySpan(sp, combatSpans, RESUME_COMBAT_WINDOW)) return;
          breakSpans.push(sp);
        });
      });
      const allEscSpans = [];
      prepared.forEach((c) => c.escMatches.forEach((m) => m.spans.forEach((sp) => allEscSpans.push(sp))));
      const stopSpans = [];
      STOP_MARKERS.forEach((kw) => {
        const normKw = normalizeText(kw);
        const endFamily = normKw === 'end' || normKw === 'ends' || normKw === 'ended' || normKw === 'ending';
        markerSpans(words, kw).forEach((sp) => {
          if (spanIsHypothetical(words, sp)) return;
          // «Ceasefire ends» — это конец договорённости (BREAK), а не STOP.
          // Но причастие «ending» рядом с угрозой и не вплотную к договору
          // («Ceasefire agreement signed, ending months of artillery shelling»)
          // относится к угрозе — это STOP для обстрелов.
          if (endFamily && nearAnySpan(sp, allDeSpans, STOP_SCOPE_WINDOW)) {
            const deAdjacent = allDeSpans.some((d) => spanDistance(sp, d) <= 1);
            const threatNear = nearAnySpan(sp, allEscSpans, STOP_SCOPE_WINDOW);
            if (!(normKw === 'ending' && threatNear && !deAdjacent)) {
              breakSpans.push(sp);
              return;
            }
          }
          // STOP внутри разорванной фразы («прекращение огня сорвано») не гасит
          // угрозы в остальном тексте.
          if (nearAnySpan(sp, breakSpans, BREAK_SCOPE_WINDOW) &&
              nearAnySpan(sp, allDeSpans, STOP_SCOPE_WINDOW)) return;
          // «запрет/ban» действует вплотную к угрозе (≤2 слов): иначе
          // «санкции … и запретил импорт нефти» гасило бы санкции.
          const prohibition = normKw.indexOf('запрет') === 0 || normKw.indexOf('запрещ') === 0 ||
            normKw.indexOf('ban') === 0;
          stopSpans.push({ span: sp, window: prohibition ? 2 : STOP_SCOPE_WINDOW });
        });
      });

      let bestCategory = null;
      let maxCatScore = 0;
      let totalScore = 0;
      const detectedKeywords = [];

      for (const { catKey, cat, deMatches, escMatches, treatyMatches } of prepared) {
        const treatySpans = [];
        treatyMatches.forEach((m) => m.spans.forEach((sp) => treatySpans.push(sp)));
        let esc = 0;
        let de = 0;
        const marks = [];
        // Правило 1 (в пределах фразы): STOP рядом со словом-угрозой гасит
        // именно его — «прекращение обстрелов, однако удар» не отменяет удар.
        escMatches.forEach((m) => {
          const stopped = m.spans.some((sp) =>
            stopSpans.some((entry) => spanDistance(sp, entry.span) <= entry.window));
          if (stopped) { de++; marks.push({ kw: m.kw, mark: "✓ " }); }
          else { esc++; marks.push({ kw: m.kw, mark: "" }); }
        });
        // Правило 2 (в пределах фразы): BREAK рядом со словом-договором
        // превращает разрядку этого договора в эскалацию.
        deMatches.forEach((m) => {
          const broken = m.spans.some((sp) =>
            nearAnySpan(sp, breakSpans, BREAK_SCOPE_WINDOW) &&
            nearAnySpan(sp, treatySpans, BREAK_SCOPE_WINDOW));
          if (broken) { esc++; marks.push({ kw: m.kw, mark: "" }); }
          else { de++; marks.push({ kw: m.kw, mark: "✓ " }); }
        });
        marks.forEach(({ kw, mark }) => {
          if (!detectedKeywords.includes(mark + kw)) detectedKeywords.push(mark + kw);
        });
        // Вклад категории: эскалация «+», разрядка «−» симметрично.
        const catScore = cat.weight * (esc - de);
        totalScore += catScore;
        if (Math.abs(catScore) > maxCatScore) {
          maxCatScore = Math.abs(catScore);
          bestCategory = catKey;
        }
      }

      // Нелинейное сжатие: вклад одной новости ограничен ±ITEM_DELTA_CAP секундами.
      // Не округляем здесь: округление одно — в computeClock после веса источника
      // (иначе словарь округлялся дважды, а ИИ один раз).
      const itemDeltaSec = ITEM_DELTA_CAP * Math.tanh(totalScore / ITEM_DELTA_SOFT);

      return {
        // null — «не определена»: ни одно ключевое слово не сработало или
        // баланс нулевой (не подменяем conflict нейтральным исходом).
        category: detectedKeywords.length && totalScore !== 0 ? (bestCategory || null) : null,
        netScore: totalScore,
        itemDeltaSec: itemDeltaSec,
        keywords: detectedKeywords.slice(0, 4)
      };
    }
    function normalizeAsOf(asOf) {
      // asOf не передан — удобство вызова на границе (текущее время). А вот
      // явно переданное невалидное значение — ошибка, а не тихая подмена
      // текущим временем (иначе результат перестаёт быть детерминированным).
      if (Object.prototype.toString.call(asOf) === '[object Date]') {
        const ms = asOf.getTime();
        if (Number.isFinite(ms)) return new Date(ms).toISOString();
        throw new TypeError('invalid asOf');
      }
      if (typeof asOf === 'number') {
        if (Number.isFinite(asOf)) return new Date(asOf).toISOString();
        throw new TypeError('invalid asOf');
      }
      if (typeof asOf === 'string') {
        if (!isValidCalendarDatePrefix(asOf)) throw new TypeError('invalid asOf');
        const parsed = Date.parse(asOf);
        if (!isNaN(parsed)) return new Date(parsed).toISOString();
        throw new TypeError('invalid asOf');
      }
      if (asOf === undefined || asOf === null) return new Date().toISOString();
      throw new TypeError('invalid asOf');
    }
    // Проверка календарной даты в начале ISO-строки (YYYY-MM-DD…): JS
    // Date.parse переносит «2026-02-30» на март, поэтому такие даты отвергаем.
    function isValidCalendarDatePrefix(value) {
      const raw = String(value || '').trim();
      const m = /^(\d{4})-(\d{2})-(\d{2})(?:$|[T\s])/.exec(raw);
      if (!m) return true;
      const y = Number(m[1]);
      const mo = Number(m[2]);
      const d = Number(m[3]);
      if (mo < 1 || mo > 12 || d < 1 || d > 31) return false;
      const dt = new Date(Date.UTC(y, mo - 1, d));
      return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
    }
    function timestampValueMs(value) {
      if (value === null || value === undefined || value === '') return null;
      if (typeof value === 'number' && Number.isFinite(value)) return value;
      if (Object.prototype.toString.call(value) === '[object Date]') {
        const ms = value.getTime();
        return Number.isFinite(ms) ? ms : null;
      }
      const raw = String(value).trim();
      if (!raw) return null;
      if (!isValidCalendarDatePrefix(raw)) return null;
      let ms = Date.parse(raw);
      if (!Number.isFinite(ms) && /^\d{4}-\d{2}-\d{2}$/.test(raw)) {
        ms = Date.parse(raw + 'T00:00:00Z');
      }
      return Number.isFinite(ms) ? ms : null;
    }
    function allEventTimestampsMs(item) {
      if (!item || typeof item !== 'object') return [];
      const out = [];
      [item.date, item.publishedAt, item.availableAt, item.occurredAt].forEach((value) => {
        const ms = timestampValueMs(value);
        if (ms !== null) out.push(ms);
      });
      return out;
    }
    // Событие будущего: любой известный штамп (дата, публикация, доступность,
    // момент происшествия) позже asOf. Единое правило для часов и кризисов.
    function eventIsFuture(item, asOfMs) {
      if (!Number.isFinite(asOfMs)) return false;
      return allEventTimestampsMs(item).some((ms) => ms > asOfMs);
    }
    function newsTimestampMs(item) {
      if (!item) return null;
      const order = [item.date, item.publishedAt, item.occurredAt, item.availableAt];
      for (let i = 0; i < order.length; i++) {
        const ms = timestampValueMs(order[i]);
        if (ms !== null) return ms;
      }
      return null;
    }
    function newsAgeDays(item, asOf) {
      const time = newsTimestampMs(item);
      if (time === null) return null;
      const nowMs = typeof asOf === 'number' ? asOf : Date.parse(normalizeAsOf(asOf));
      if (!Number.isFinite(nowMs)) return null;
      if (time > nowMs) return null;
      return (nowMs - time) / 86400000;
    }
    function defconLevelForIndex(index) {
      if (typeof index !== 'number' || !Number.isFinite(index)) return null;
      for (let i = 0; i < DEFCON_INDEX_THRESHOLDS.length; i++) {
        if (index >= DEFCON_INDEX_THRESHOLDS[i]) return i + 1;
      }
      return 5;
    }
    function canonicalNewsUrl(rawUrl) {
      const value = String(rawUrl || '').trim();
      if (!value) return '';
      try {
        const u = new URL(value);
        const drop = [];
        u.searchParams.forEach((_, key) => {
          if (/^(utm_.*|fbclid|gclid|yclid|mc_cid|mc_eid|igshid)$/i.test(key)) drop.push(key);
        });
        drop.forEach((key) => u.searchParams.delete(key));
        u.hash = '';
        let pathname = (u.pathname || '/').replace(/\/{2,}/g, '/').replace(/\/+$/, '');
        if (!pathname) pathname = '/';
        const host = u.hostname.replace(/^www\./i, '') + (u.port ? ':' + u.port : '');
        const pairs = [];
        u.searchParams.forEach((paramValue, key) => pairs.push([key, paramValue]));
        pairs.sort((a, b) => {
          if (a[0] !== b[0]) return a[0] < b[0] ? -1 : 1;
          if (a[1] !== b[1]) return a[1] < b[1] ? -1 : 1;
          return 0;
        });
        const search = pairs.length
          ? '?' + pairs.map(([key, paramValue]) =>
            encodeURIComponent(key) + '=' + encodeURIComponent(paramValue)).join('&')
          : '';
        return host + pathname + search;
      } catch (e) {
        return value.replace(/#.*$/, '').replace(/\?.*$/, '').replace(/\/+$/, '').toLowerCase();
      }
    }
    function normalizeTitleKey(title) {
      return normalizeText(title).replace(/[^\p{L}\p{N}]+/gu, '');
    }
    // Ключи окна дедупликации по длинному заголовку: событие дня D получает
    // два ключа — D и D+1. Два дня пересекаются по ключу только при разнице
    // дат не больше 1 суток (симметричное окно ±1: D и D±1 склеиваются, D и
    // D+2 — уже нет). Без даты — 'undated'.
    function identityDayKeys(item) {
      if (!item || typeof item !== 'object') return ['undated'];
      const stamps = [item.date, item.publishedAt, item.occurredAt, item.availableAt];
      for (let i = 0; i < stamps.length; i++) {
        const ms = timestampValueMs(stamps[i]);
        if (ms !== null) {
          const day = Math.floor(ms / 86400000);
          return [String(day), String(day + 1)];
        }
      }
      return ['undated'];
    }
    function newsIdentityKeys(item) {
      if (!item || typeof item !== 'object') return [];
      const keys = [];
      const id = item.id !== undefined && item.id !== null ? String(item.id).trim() : '';
      if (id) keys.push('id:' + id);
      const cluster = item.clusterId !== undefined && item.clusterId !== null
        ? String(item.clusterId).trim() : '';
      if (cluster) keys.push('cluster:' + cluster);
      const eventKey = item.eventKey !== undefined && item.eventKey !== null
        ? String(item.eventKey).trim() : '';
      if (eventKey) keys.push('eventKey:' + eventKey);
      const url = canonicalNewsUrl(item.link || item.url);
      if (url) keys.push('url:' + url);
      const title = normalizeTitleKey(item.title);
      // Очень короткие заголовки («Война», «Обзор») слишком легко совпадают
      // у разных событий — по названию склеиваем только достаточно длинные.
      if (title.length >= TITLE_DEDUP_MIN_LENGTH) {
        identityDayKeys(item).forEach((dayKey) => {
          keys.push('title:' + title + '@' + dayKey);
        });
      }
      return keys;
    }
    function newsClusterKeys(item) {
      if (!item || typeof item !== 'object') return [];
      const cluster = item.clusterId !== undefined && item.clusterId !== null
        ? String(item.clusterId).trim() : '';
      if (cluster) return ['cluster:' + cluster];
      return newsIdentityKeys(item).filter((key) => key.indexOf('cluster:') !== 0);
    }
    function mergeNewsItems(existingList, fetchedItems) {
      const existing = Array.isArray(existingList) ? existingList : [];
      const existingKeys = new Set();
      existing.forEach((item) => {
        newsIdentityKeys(item).forEach((key) => existingKeys.add(key));
      });
      const addedItems = [];
      (Array.isArray(fetchedItems) ? fetchedItems : []).forEach((item) => {
        if (!item || typeof item !== 'object') return;
        const keys = newsIdentityKeys(item);
        const isDuplicate = keys.some((key) => existingKeys.has(key));
        if (!isDuplicate) addedItems.push(item);
        keys.forEach((key) => existingKeys.add(key));
      });
      return {
        addedItems: addedItems,
        newsList: addedItems.concat(existing)
      };
    }
    function normalizeEventTime(value) {
      if (value === null || value === undefined || value === '') {
        return { value: null, precision: 'unknown' };
      }
      const tag = Object.prototype.toString.call(value);
      if (tag === '[object Date]') {
        const ms = value.getTime();
        return Number.isFinite(ms)
          ? { value: new Date(ms).toISOString(), precision: 'exact' }
          : { value: null, precision: 'unknown' };
      }
      if (typeof value === 'number') {
        return Number.isFinite(value)
          ? { value: new Date(value).toISOString(), precision: 'exact' }
          : { value: null, precision: 'unknown' };
      }
      const raw = String(value).trim();
      if (!raw) return { value: null, precision: 'unknown' };
      if (!isValidCalendarDatePrefix(raw)) return { value: null, precision: 'unknown' };

      // Дата без времени: YYYY-MM-DD (с проверкой, что день существует).
      if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
        const ms = Date.parse(raw + 'T00:00:00Z');
        if (!Number.isFinite(ms)) return { value: null, precision: 'unknown' };
        const iso = new Date(ms).toISOString();
        if (iso.slice(0, 10) !== raw) return { value: null, precision: 'unknown' };
        return { value: raw, precision: 'date' };
      }

      // Формат rss2json: «YYYY-MM-DD HH:MM:SS» (считаем UTC).
      const feedMatch = raw.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)$/);
      if (feedMatch) {
        const timePart = feedMatch[2].length === 5 ? feedMatch[2] + ':00' : feedMatch[2];
        const ms = Date.parse(feedMatch[1] + 'T' + timePart + 'Z');
        if (Number.isFinite(ms)) {
          return { value: new Date(ms).toISOString(), precision: 'exact' };
        }
        return { value: null, precision: 'unknown' };
      }

      const ms = Date.parse(raw);
      if (Number.isFinite(ms)) {
        return { value: new Date(ms).toISOString(), precision: 'exact' };
      }
      return { value: null, precision: 'unknown' };
    }
    // Пригодность записи события: текст — только непустая строка, id — строка
    // или конечное число. Объекты/массивы/число 0 в summary не считаются
    // содержимым (края N1: `id:{}`, `summary:0`).
    function isEmptyEventItem(item) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return true;
      return !['title', 'summary', 'id', 'url', 'link'].some((key) => {
        const value = item[key];
        if (key === 'id') {
          return (typeof value === 'string' && value.trim() !== '') ||
            (typeof value === 'number' && Number.isFinite(value));
        }
        return typeof value === 'string' && value.trim() !== '';
      });
    }
    function normalizeEvent(item, options) {
      if (isEmptyEventItem(item)) return null;
      const opts = options || {};
      const hasOwn = (key) => Object.prototype.hasOwnProperty.call(item, key);

      const publishedSource = hasOwn('publishedAt') &&
        item.publishedAt !== null && item.publishedAt !== undefined && item.publishedAt !== ''
        ? item.publishedAt : item.date;
      const pub = normalizeEventTime(publishedSource);
      const occ = normalizeEventTime(item.occurredAt);

      const availableSource = hasOwn('availableAt') &&
        item.availableAt !== null && item.availableAt !== undefined && item.availableAt !== ''
        ? item.availableAt : opts.availableAt;
      const avail = normalizeEventTime(availableSource);

      const precision = EVENT_PRECISIONS.indexOf(item.precision) >= 0
        ? item.precision
        : (pub.precision !== 'unknown' ? pub.precision : occ.precision);

      const contrib = itemContribution(item);
      const computedDirection = contrib.delta > 0 ? 1 : (contrib.delta < 0 ? -1 : 0);
      const hasAiScore = typeof item.aiScore === 'number' && Number.isFinite(item.aiScore);
      const aiDirection = hasAiScore
        ? (item.aiScore > 0 ? 1 : (item.aiScore < 0 ? -1 : 0)) : null;
      // Если есть aiScore, знак направления берётся из него: противоречивый
      // direction из кэша/подмены не может одновременно ухудшать часы и
      // закрывать кризис.
      const direction = hasAiScore
        ? aiDirection
        : (item.direction === -1 || item.direction === 0 || item.direction === 1
          ? item.direction : computedDirection);
      let severity;
      if (typeof item.severity === 'number' && Number.isFinite(item.severity) && item.severity >= 0) {
        severity = Math.min(1, item.severity);
      } else {
        severity = Math.abs(contrib.delta) / ITEM_DELTA_CAP;
        if (!Number.isFinite(severity) || severity < 0) severity = 0;
        severity = Math.min(1, severity);
      }
      const status = item.status === 'resolved' || item.resolved === true
        ? 'resolved' : 'active';

      let confidence = null;
      const confidenceRaw = typeof item.confidence === 'number' ? item.confidence : item.aiConfidence;
      if (typeof confidenceRaw === 'number' && Number.isFinite(confidenceRaw)) {
        confidence = Math.max(0, Math.min(1, confidenceRaw));
      }

      const halfLifeDays = typeof item.halfLifeDays === 'number' &&
        Number.isFinite(item.halfLifeDays) && item.halfLifeDays > 0
        ? item.halfLifeDays : NEWS_HALF_LIFE_DAYS;

      const clusterRaw = item.clusterId !== undefined && item.clusterId !== null
        ? String(item.clusterId).trim() : '';
      const clusterId = clusterRaw || null;
      const eventKeyRaw = item.eventKey !== undefined && item.eventKey !== null
        ? String(item.eventKey).trim() : '';
      const eventKey = eventKeyRaw || null;
      const resolves = [];
      const rawResolves = Array.isArray(item.resolves) ? item.resolves : [item.resolves];
      rawResolves.forEach((value) => {
        if (value === undefined || value === null) return;
        const target = String(value).trim();
        if (target && resolves.indexOf(target) === -1) resolves.push(target);
      });
      // Закрывать кризис может только разрядка (direction < 0) или явный
      // status='resolved'; эскалация с resolves цель не закрывает.
      if (!(direction < 0 || status === 'resolved')) resolves.length = 0;

      const versionRaw = Number(item.version);
      const version = Number.isInteger(versionRaw) && versionRaw > 0
        ? versionRaw : EVENT_SCHEMA_VERSION;

      const url = typeof item.url === 'string' && item.url.trim()
        ? item.url.trim()
        : (typeof item.link === 'string' ? item.link.trim() : '');
      const source = item.source !== undefined && item.source !== null
        ? item.source : (item.sourceKey || '');
      const quote = typeof item.quote === 'string' ? item.quote : '';

      let legacyDate = item.date;
      if (legacyDate === undefined || legacyDate === null || legacyDate === '') {
        legacyDate = pub.value ? String(pub.value).slice(0, 10) : null;
      }

      return Object.assign({}, item, {
        schemaVersion: EVENT_SCHEMA_VERSION,
        occurredAt: occ.value,
        publishedAt: pub.value,
        availableAt: avail.value,
        precision: precision,
        source: source,
        url: url,
        link: item.link !== undefined ? item.link : (url || ''),
        quote: quote,
        category: item.category || contrib.category || null,
        severity: severity,
        direction: direction,
        confidence: confidence,
        halfLifeDays: halfLifeDays,
        clusterId: clusterId,
        eventKey: eventKey,
        resolves: resolves,
        version: version,
        status: status,
        date: legacyDate
      });
    }
    function normalizeEvents(items, options) {
      if (!Array.isArray(items)) return [];
      return items.map((item) => normalizeEvent(item, options)).filter(Boolean);
    }
    function eventCrisisKey(event) {
      if (event.clusterId) return 'cluster:' + event.clusterId;
      const keys = newsIdentityKeys(event);
      return keys.length ? keys[0] : 'event:' + (event.id || event.url || event.title || 'unknown');
    }
    function eventTimestampMs(event) {
      const times = allEventTimestampsMs(event);
      return times.length ? Math.max.apply(null, times) : null;
    }
    function buildCrisisStates(events, asOf, options) {
      const opts = options || {};
      const asOfIso = normalizeAsOf(asOf);
      const asOfMs = Date.parse(asOfIso);
      const staleAfterDays = typeof opts.staleDays === 'number' &&
        Number.isFinite(opts.staleDays) && opts.staleDays > 0
        ? opts.staleDays : 7;

      const entries = [];
      (Array.isArray(events) ? events : []).forEach((raw, index) => {
        if (!raw || typeof raw !== 'object') return;
        const ev = normalizeEvent(raw);
        if (!ev) return;
        // Будущие даты/доступность/происшествие не должны влиять на asOf.
        if (eventIsFuture(ev, asOfMs)) return;
        entries.push({
          ev: ev,
          index: index,
          keys: newsClusterKeys(ev),
          identityKeys: newsIdentityKeys(ev)
        });
      });

      // Кластеры по всем ключам идентичности (id, clusterId, URL, длинный
      // заголовок), транзитивно — так же, как в computeClock.
      const parent = entries.map((_, i) => i);
      const findRoot = (i) => {
        let root = i;
        while (parent[root] !== root) root = parent[root];
        while (parent[i] !== root) {
          const next = parent[i];
          parent[i] = root;
          i = next;
        }
        return root;
      };
      const unionRoots = (a, b) => {
        const ra = findRoot(a);
        const rb = findRoot(b);
        if (ra !== rb) parent[rb] = ra;
      };
      const keyOwner = new Map();
      entries.forEach((entry, idx) => {
        entry.keys.forEach((key) => {
          if (keyOwner.has(key)) unionRoots(idx, keyOwner.get(key));
          else keyOwner.set(key, idx);
        });
      });
      const groups = new Map();
      entries.forEach((entry, idx) => {
        const root = findRoot(idx);
        if (!groups.has(root)) groups.set(root, []);
        groups.get(root).push(entry);
      });

      // Явное закрытие кризиса: событие с direction < 0 (разрядка) или
      // status: 'resolved' и полем resolves: 'cluster-id' / 'event-key' / 'id'
      // закрывает указанную группу. Более поздняя эскалация цели не даёт
      // старой разрядке закрыть её; сам акт разрядки остаётся отрицательным
      // вкладом, а цель исключается как resolved.
      const targetExact = new Map();
      const targetRaw = new Map();
      entries.forEach((entry, idx) => {
        const root = findRoot(idx);
        const allKeys = entry.identityKeys.concat(entry.keys);
        allKeys.forEach((key) => {
          if (!targetExact.has(key)) targetExact.set(key, root);
          const sep = key.indexOf(':');
          if (sep > 0) {
            const raw = key.slice(sep + 1);
            if (raw && !targetRaw.has(raw)) targetRaw.set(raw, root);
          }
        });
        [entry.ev.id, entry.ev.eventKey, entry.ev.clusterId].forEach((raw) => {
          if (raw && !targetRaw.has(String(raw))) targetRaw.set(String(raw), root);
        });
      });

      const resolvedByRoot = new Map();
      entries.forEach((entry, idx) => {
        const ev = entry.ev;
        if (!Array.isArray(ev.resolves) || ev.resolves.length === 0) return;
        if (!(ev.status === 'resolved' || ev.direction < 0)) return;
        const resolverRoot = findRoot(idx);
        const resolverMs = eventTimestampMs(ev);
        const resolverBy = ev.id || ev.eventKey || ev.url || ev.title || 'unknown';
        ev.resolves.forEach((target) => {
          let root = targetExact.get(target);
          if (root === undefined) root = targetRaw.get(target);
          if (root === undefined || root === resolverRoot) return;
          const targetEntries = groups.get(root) || [];
          const targetTimes = targetEntries
            .map((e) => eventTimestampMs(e.ev))
            .filter((ms) => ms !== null);
          const targetLast = targetTimes.length ? Math.max.apply(null, targetTimes) : null;
          if (resolverMs !== null && targetLast !== null && resolverMs < targetLast) return;
          const prev = resolvedByRoot.get(root);
          if (!prev || (resolverMs === null ? -Infinity : resolverMs) >=
              (prev.ms === null ? -Infinity : prev.ms)) {
            resolvedByRoot.set(root, {
              ms: resolverMs,
              by: resolverBy,
              resolverIndex: entry.index
            });
          }
        });
      });

      const states = [];
      groups.forEach((groupEntries, root) => {
        const evs = groupEntries.map((e) => e.ev);
        const indices = groupEntries.map((e) => e.index).sort((a, b) => a - b);
        const allKeys = [];
        groupEntries.forEach((entry) => entry.keys.forEach((key) => {
          if (allKeys.indexOf(key) === -1) allKeys.push(key);
        }));
        const clusterKeys = allKeys.filter((key) => key.indexOf('cluster:') === 0).sort();
        const otherKeys = allKeys.filter((key) => key.indexOf('cluster:') !== 0).sort();
        const id = clusterKeys.length ? clusterKeys[0]
          : (otherKeys.length ? otherKeys[0]
            : 'event:' + (evs[0].id || evs[0].url || evs[0].title || 'unknown'));

        const maxVersion = Math.max.apply(null, evs.map((e) => e.version || 1));
        const latestEntries = groupEntries.filter((e) => (e.ev.version || 1) === maxVersion);
        const latest = latestEntries.map((e) => e.ev);
        const latestEventIndices = latestEntries.map((e) => e.index).sort((a, b) => a - b);
        const times = evs.map((e) => eventTimestampMs(e)).filter((ms) => ms !== null);
        const firstMs = times.length ? Math.min.apply(null, times) : null;
        const lastMs = times.length ? Math.max.apply(null, times) : null;
        const ageDays = lastMs !== null ? Math.max(0, (asOfMs - lastMs) / 86400000) : null;

        const statuses = new Set(latest.map((e) => e.status || 'active'));
        const directions = new Set(latest.map((e) => e.direction));
        let status;
        let direction = null;
        let severity = null;
        const resolvedInfo = resolvedByRoot.get(root) || null;

        if (resolvedInfo) {
          status = 'resolved';
          direction = 0;
          severity = 0;
        } else if (statuses.has('resolved') && statuses.has('active')) {
          status = 'conflict';
        } else if (statuses.has('resolved')) {
          status = 'resolved';
          direction = 0;
          severity = 0;
        } else if (directions.size > 1) {
          status = 'conflict';
        } else {
          direction = latest[0].direction;
          severity = Math.max.apply(null, latest.map((e) =>
            typeof e.severity === 'number' ? e.severity : 0));
          status = (ageDays !== null && ageDays >= staleAfterDays) ? 'stale' : 'active';
        }

        states.push({
          id: id,
          status: status,
          resolved: status === 'resolved',
          stale: status === 'stale',
          resolvedBy: resolvedInfo ? resolvedInfo.by : null,
          resolvedAt: resolvedInfo && resolvedInfo.ms !== null
            ? new Date(resolvedInfo.ms).toISOString() : null,
          version: maxVersion,
          direction: direction,
          severity: severity,
          firstSeen: firstMs === null ? null : new Date(firstMs).toISOString(),
          lastSeen: lastMs === null ? null : new Date(lastMs).toISOString(),
          asOf: asOfIso,
          ageDays: ageDays === null ? null : Math.round(ageDays * 1000) / 1000,
          staleAfterDays: staleAfterDays,
          eventCount: evs.length,
          eventIds: evs.map((e) => e.id).filter((id) => id !== undefined && id !== null),
          eventIndices: indices,
          latestEventIndices: latestEventIndices
        });
      });

      states.sort((a, b) => (a.id < b.id ? -1 : (a.id > b.id ? 1 : 0)));
      return states;
    }
    function sourceWeight(item) {
      if (!item) return SOURCE_WEIGHT_DEFAULT;
      return SOURCE_WEIGHTS[item.sourceKey] || SOURCE_WEIGHT_DEFAULT;
    }
    function aiDelta(score) {
      if (typeof score !== 'number' || !Number.isFinite(score)) return 0;
      return ITEM_DELTA_CAP * Math.tanh(score / AI_SCORE_SOFT);
    }
    function itemContribution(item) {
      // Нечисловая/бесконечная оценка ИИ не даёт вклада (и не откатывается
      // молча к словарю с другим знаком).
      if (typeof item.aiScore === 'number') {
        return {
          delta: Number.isFinite(item.aiScore) ? aiDelta(item.aiScore) : 0,
          category: item.aiCategory || null,
          keywords: [],
          source: 'ai'
        };
      }
      const a = analyzeArticle(item.title, item.summary);
      return { delta: a.itemDeltaSec, category: a.category, keywords: a.keywords, source: 'dict' };
    }
    function computeClock(items, baseSeconds, asOf) {
      const asOfIso = normalizeAsOf(asOf);
      const asOfMs = Date.parse(asOfIso);

      const vectorTotals = {
        nuclear: { sumDelta: 0, count: 0 },
        conflict: { sumDelta: 0, count: 0 },
        climate: { sumDelta: 0, count: 0 },
        technology: { sumDelta: 0, count: 0 },
        biology: { sumDelta: 0, count: 0 }
      };

      // 1. Оцениваем каждую новость (ИИ, если доступен, иначе словарь),
      //    применяем вес источника, запоминаем возраст. Входные объекты не
      //    меняем; в результат кладём только индекс исходного элемента.
      const analyzed = [];
      (items || []).forEach((item, index) => {
        if (isEmptyEventItem(item)) return;

        const keys = newsIdentityKeys(item);
        const itemWeight = sourceWeight(item);
        const contrib = itemContribution(item);
        const rawDelta = contrib.delta;
        const delta = Math.round(rawDelta * itemWeight * 10) / 10;
        const ageDays = newsAgeDays(item, asOfMs);
        const future = eventIsFuture(item, asOfMs);

        analyzed.push({
          index: index,
          duplicate: false,
          excluded: false,
          future: future,
          crisisStatus: null,
          category: item.category || contrib.category || null,
          rawDelta: rawDelta,
          delta: delta,
          deltaSource: contrib.source,
          keywords: contrib.keywords || [],
          ageDays: ageDays,
          sourceWeightValue: itemWeight,
          keys: keys,
          significant: false,
          weight: 0,
          weightedDelta: 0
        });
      });

      // 1b. Слой состояний кризисов: кластеры по id/clusterId/URL/длинному
      //     заголовку, версии, resolved/conflict, stale. Представитель
      //     активного/устаревшего кластера выбирается детерминированно среди
      //     последней версии (не зависит от порядка ленты): значимая важнее
      //     нейтральной, затем свежесть, вес источника, |вклад|, стабильный ключ.
      const crisisStates = buildCrisisStates(items, asOfIso);
      const analyzedByIndex = new Map();
      analyzed.forEach((a) => analyzedByIndex.set(a.index, a));

      const betterRepresentative = (a, b) => {
        const aSig = Math.abs(a.delta) >= SIGNIFICANT_DELTA;
        const bSig = Math.abs(b.delta) >= SIGNIFICANT_DELTA;
        if (aSig !== bSig) return aSig;
        // Свежесть важнее веса источника: старый пост крупного агентства не
        // должен подавлять свежее продолжение того же события.
        const aAge = a.ageDays === null ? Infinity : a.ageDays;
        const bAge = b.ageDays === null ? Infinity : b.ageDays;
        if (aAge !== bAge) return aAge < bAge;
        if (a.sourceWeightValue !== b.sourceWeightValue) {
          return a.sourceWeightValue > b.sourceWeightValue;
        }
        const aAbs = Math.abs(a.delta);
        const bAbs = Math.abs(b.delta);
        if (aAbs !== bAbs) return aAbs > bAbs;
        if (a.delta !== b.delta) return a.delta > b.delta;
        const aKey = a.keys.join('|');
        const bKey = b.keys.join('|');
        if (aKey !== bKey) return aKey < bKey;
        const aFingerprint = [a.category, a.deltaSource, a.rawDelta, (a.keywords || []).join(',')].join('|');
        const bFingerprint = [b.category, b.deltaSource, b.rawDelta, (b.keywords || []).join(',')].join('|');
        if (aFingerprint !== bFingerprint) return aFingerprint < bFingerprint;
        // Только полностью идентичные по разбору элементы — порядок не важен.
        return a.index < b.index;
      };

      crisisStates.forEach((state) => {
        const crisisIndices = state.eventIndices || [];
        crisisIndices.forEach((idx) => {
          const entry = analyzedByIndex.get(idx);
          if (entry) entry.crisisStatus = state.status;
        });
        if (state.status === 'resolved' || state.status === 'conflict') {
          crisisIndices.forEach((idx) => {
            const entry = analyzedByIndex.get(idx);
            if (entry) entry.excluded = true;
          });
          return;
        }
        const latest = (state.latestEventIndices || crisisIndices)
          .map((idx) => analyzedByIndex.get(idx)).filter(Boolean);
        if (latest.length === 0) return;
        let best = latest[0];
        for (let i = 1; i < latest.length; i++) {
          if (betterRepresentative(latest[i], best)) best = latest[i];
        }
        crisisIndices.forEach((idx) => {
          const entry = analyzedByIndex.get(idx);
          if (entry) entry.duplicate = entry !== best;
        });
      });

      analyzed.forEach((a) => {
        if (a.future) {
          a.excluded = true;
          a.crisisStatus = 'future';
        }
        delete a.keys;
        delete a.sourceWeightValue;
      });

      // 2. Вес свежести: абсолютный полураспад от asOf — старые новости
      //    слабеют сами по себе, даже если новых поступлений нет. Нейтральные
      //    и незначимые новости в расчёт не входят.
      const significantItems = analyzed.filter(
        (a) => !a.duplicate && !a.excluded && Math.abs(a.delta) >= SIGNIFICANT_DELTA
      );

      // 3. Средневзвешенный вклад — ТОЛЬКО по значимым уникальным новостям.
      let weightedSum = 0;
      let significantWeight = 0;
      let significantCount = 0;

      significantItems.forEach((a) => {
        const weight = a.ageDays === null
          ? 1
          : Math.pow(0.5, a.ageDays / NEWS_HALF_LIFE_DAYS);
        const weightedDelta = a.delta * weight;

        a.significant = true;
        a.weight = weight;
        a.weightedDelta = weightedDelta;

        weightedSum += weightedDelta;
        significantWeight += weight;
        significantCount++;

        if (vectorTotals[a.category]) {
          vectorTotals[a.category].sumDelta += weightedDelta;
          vectorTotals[a.category].count++;
        }
      });

      const avgDelta = significantWeight > 0 ? weightedSum / significantWeight : 0;

      // 4. Уверенность: чем меньше значимых новостей, тем сильнее оценка
      //    подтягивается к официальному базису. Одна новость не должна
      //    сдвигать стрелку на десятки секунд.
      const confidence = significantWeight / (significantWeight + CONFIDENCE_ITEMS);

      // 5. Нелинейный сдвиг: к полуночи «легче» (RANGE_TOWARD),
      //    обратно — сложнее (RANGE_AWAY).
      const maxRange = avgDelta >= 0 ? RANGE_TOWARD : RANGE_AWAY;
      const shift = Math.tanh(avgDelta / CLOCK_SOFTNESS) * maxRange * confidence;
      const roundedShift = Math.round(shift * 10) / 10;
      const seconds = Math.max(0, Math.round(baseSeconds - roundedShift));

      return {
        shift: roundedShift,
        seconds: seconds,
        vectorTotals: vectorTotals,
        significantCount: significantCount,
        totalCount: analyzed.filter((a) => !a.duplicate && !a.excluded).length,
        duplicateCount: analyzed.filter((a) => a.duplicate).length,
        excludedCount: analyzed.filter((a) => a.excluded).length,
        confidence: confidence,
        avgDelta: avgDelta,
        asOf: asOfIso,
        crisisStates: crisisStates,
        items: analyzed
      };
    }
    function assessmentFromClockResult(result) {
      if (!result || typeof result !== 'object') return null;
      const crisisStates = result.crisisStates || [];
      const crisisCounts = { active: 0, stale: 0, resolved: 0, conflict: 0 };
      crisisStates.forEach((state) => {
        if (crisisCounts[state.status] !== undefined) crisisCounts[state.status]++;
      });
      const hasData = result.totalCount > 0;
      const hasSignal = result.significantCount > 0;
      let status = 'ok';
      if (!hasData) status = 'no_data';
      else if (!hasSignal) status = 'insufficient_data';

      let index = null;
      let direction = 0;
      if (hasSignal) {
        const maxAvg = ITEM_DELTA_CAP * Math.max(SOURCE_WEIGHT_DEFAULT,
          ...Object.values(SOURCE_WEIGHTS));
        const scale = Math.tanh(maxAvg / CLOCK_SOFTNESS);
        let normalized = Math.tanh((result.avgDelta || 0) / CLOCK_SOFTNESS) / scale;
        normalized = Math.max(-1, Math.min(1, normalized));
        index = Math.round((50 + 50 * normalized * (result.confidence || 0)) * 10) / 10;
        direction = result.avgDelta > 0 ? 1 : (result.avgDelta < 0 ? -1 : 0);
      }

      return {
        schemaVersion: 1,
        modelVersion: MODEL_VERSION,
        asOf: result.asOf,
        status: status,
        index: index,
        direction: direction,
        confidence: Math.round((result.confidence || 0) * 1000) / 1000,
        significantCount: result.significantCount,
        totalCount: result.totalCount,
        excludedCount: result.excludedCount || 0,
        crisisCounts: crisisCounts
      };
    }
    function computeThreatAssessment(items, asOf) {
      return assessmentFromClockResult(computeClock(items, BASE_SECONDS, asOf));
    }

    const HISTORY_LIMIT = 200;

    function normalizeSnapshotSources(value) {
      if (!Array.isArray(value)) return null;
      const out = [];
      const seen = new Set();
      value.slice(0, 8).forEach((source) => {
        if (!source || typeof source !== 'object') return;
        const key = typeof source.key === 'string' ? source.key.trim().slice(0, 64) : '';
        if (!key || seen.has(key)) return;
        const status = source.status === 'ok' || source.status === 'empty' || source.status === 'failed'
          ? source.status : 'failed';
        const countNum = Number(source.count);
        const count = Number.isFinite(countNum) && countNum >= 0 ? Math.round(countNum) : 0;
        seen.add(key);
        out.push({ key: key, status: status, count: count });
      });
      return out.length ? out : null;
    }
    function normalizeSnapshotCrisisCounts(value) {
      if (!value || typeof value !== 'object') return null;
      const out = {};
      ['active', 'stale', 'resolved', 'conflict'].forEach((key) => {
        const n = Number(value[key]);
        out[key] = Number.isFinite(n) && n >= 0 ? Math.round(n) : 0;
      });
      return out;
    }
    function normalizeSnapshotVectors(value) {
      if (!value || typeof value !== 'object') return null;
      const out = {};
      Object.keys(THREAT_CATEGORIES).forEach((cat) => {
        const raw = value[cat];
        const sum = raw && typeof raw === 'object' ? Number(raw.sumDelta) : NaN;
        const cnt = raw && typeof raw === 'object' ? Number(raw.count) : NaN;
        out[cat] = {
          sumDelta: Number.isFinite(sum) ? Math.round(sum * 100) / 100 : 0,
          count: Number.isFinite(cnt) && cnt >= 0 ? Math.round(cnt) : 0
        };
      });
      return out;
    }
    // Компактные входные события снимка (доказательность): достаточно полей,
    // чтобы пересчитать индекс через computeClock(events, baseSeconds, asOf).
    function normalizeSnapshotEvents(value) {
      if (!Array.isArray(value)) return null;
      const categoryKeys = Object.keys(THREAT_CATEGORIES);
      const out = [];
      value.slice(0, 500).forEach((raw) => {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return;
        const text = (v, max) => (v === null || v === undefined ? '' : String(v).slice(0, max));
        const ev = {};
        const strFields = [
          ['id', 160], ['title', 1000], ['summary', 4000], ['date', 40],
          ['publishedAt', 40], ['availableAt', 40], ['occurredAt', 40],
          ['sourceKey', 80], ['source', 160], ['link', 500],
          ['category', 40], ['aiCategory', 40], ['aiReason', 200],
          ['eventKey', 120], ['clusterId', 160]
        ];
        strFields.forEach(([key, max]) => {
          if (raw[key] === null || raw[key] === undefined || raw[key] === '') return;
          const s = text(raw[key], max);
          if (s !== '') ev[key] = s;
        });
        if (ev.category && categoryKeys.indexOf(ev.category) < 0) delete ev.category;
        if (ev.aiCategory && categoryKeys.indexOf(ev.aiCategory) < 0) delete ev.aiCategory;
        if (raw.direction === -1 || raw.direction === 0 || raw.direction === 1) ev.direction = raw.direction;
        if (typeof raw.severity === 'number' && Number.isFinite(raw.severity)) {
          ev.severity = Math.round(Math.max(0, Math.min(1, raw.severity)) * 1000) / 1000;
        }
        if (typeof raw.confidence === 'number' && Number.isFinite(raw.confidence)) {
          ev.confidence = Math.max(0, Math.min(1, raw.confidence));
        }
        if (typeof raw.aiScore === 'number' && Number.isFinite(raw.aiScore)) ev.aiScore = raw.aiScore;
        const versionNum = Number(raw.version);
        if (Number.isInteger(versionNum) && versionNum > 0) ev.version = versionNum;
        ev.status = raw.status === 'resolved' || raw.resolved === true ? 'resolved' : 'active';
        if (Array.isArray(raw.resolves)) {
          const res = [];
          raw.resolves.forEach((r) => {
            if (r === null || r === undefined) return;
            const s = String(r).trim().slice(0, 120);
            if (s && res.indexOf(s) === -1 && res.length < 8) res.push(s);
          });
          if (res.length) ev.resolves = res;
        }
        if (!ev.title && !ev.summary && !ev.id && !ev.url && !ev.link) return;
        out.push(ev);
      });
      return out.length ? out : null;
    }
    function normalizeSnapshotEntry(entry) {
      if (!entry || typeof entry !== 'object') return null;
      const time = Date.parse(entry.asOf);
      if (!Number.isFinite(time)) return null;
      if (entry.seconds === null || entry.seconds === undefined || entry.seconds === '') return null;
      const seconds = Number(entry.seconds);
      if (!Number.isFinite(seconds)) return null;
      const shift = Number(entry.shift);
      const confidence = Number(entry.confidence);
      const base = Number(entry.baseSeconds);
      const significantCount = Number(entry.significantCount);
      const totalCount = Number(entry.totalCount);
      const rawIndex = entry.index;
      const index = rawIndex !== null && rawIndex !== undefined && rawIndex !== '' &&
        Number.isFinite(Number(rawIndex))
        ? Math.round(Number(rawIndex) * 10) / 10 : null;
      const direction = entry.direction === -1 || entry.direction === 0 || entry.direction === 1
        ? entry.direction : 0;
      const status = entry.status === 'ok' || entry.status === 'insufficient_data' ||
        entry.status === 'no_data'
        ? entry.status : (index === null ? 'no_data' : 'ok');
      const mvRaw = Number(entry.modelVersion);
      const modelVersion = Number.isInteger(mvRaw) && mvRaw > 0 ? mvRaw : 1;
      const schemaRaw = Number(entry.schemaVersion);
      const schemaVersion = Number.isInteger(schemaRaw) && schemaRaw > 0 ? schemaRaw : 1;
      const snapshot = {
        schemaVersion: schemaVersion,
        modelVersion: modelVersion,
        asOf: new Date(time).toISOString(),
        seconds: Math.round(seconds),
        shift: Number.isFinite(shift) ? Math.round(shift * 10) / 10 : 0,
        confidence: Number.isFinite(confidence) ? Math.round(confidence * 1000) / 1000 : 0,
        baseSeconds: Number.isFinite(base) ? base : BASE_SECONDS,
        significantCount: Number.isFinite(significantCount) ? Math.round(significantCount) : 0,
        totalCount: Number.isFinite(totalCount) ? Math.round(totalCount) : 0,
        index: index,
        direction: direction,
        status: status
      };
      // Необязательные метаданные серверного снимка: полнота источников и
      // счётчики оценок. Старые снимки без них остаются валидными.
      const sources = normalizeSnapshotSources(entry.sources);
      if (sources) snapshot.sources = sources;
      if (typeof entry.sourcesComplete === 'boolean') snapshot.sourcesComplete = entry.sourcesComplete;
      const aiScoredRaw = Number(entry.aiScored);
      if (entry.aiScored !== null && entry.aiScored !== undefined && entry.aiScored !== '' &&
          Number.isFinite(aiScoredRaw) && aiScoredRaw >= 0) {
        snapshot.aiScored = Math.round(aiScoredRaw);
      }
      const crisisCounts = normalizeSnapshotCrisisCounts(entry.crisisCounts);
      if (crisisCounts) snapshot.crisisCounts = crisisCounts;
      const vectors = normalizeSnapshotVectors(entry.vectors);
      if (vectors) snapshot.vectors = vectors;
      if (entry.checkedAt !== null && entry.checkedAt !== undefined && entry.checkedAt !== '') {
        const checkedMs = Date.parse(entry.checkedAt);
        if (Number.isFinite(checkedMs)) snapshot.checkedAt = new Date(checkedMs).toISOString();
      }
      const events = normalizeSnapshotEvents(entry.events);
      if (events) snapshot.events = events;
      return snapshot;
    }
    function sanitizeHistory(value, limit = HISTORY_LIMIT) {
      let raw = value;
      if (typeof raw === 'string') {
        try { raw = JSON.parse(raw); } catch (e) { return []; }
      }
      if (!Array.isArray(raw)) return [];
      const max = Number.isFinite(Number(limit)) && Number(limit) >= 1
        ? Math.floor(Number(limit)) : HISTORY_LIMIT;
      const byAsOf = new Map();
      raw.forEach((entry) => {
        const norm = normalizeSnapshotEntry(entry);
        if (norm) byAsOf.set(norm.asOf, norm);
      });
      const list = Array.from(byAsOf.values())
        .sort((a, b) => Date.parse(a.asOf) - Date.parse(b.asOf));
      return list.length > max ? list.slice(list.length - max) : list;
    }
    // «Одинаковое показание» сравниваем только по показанию: метаданные
    // источников/оценок не должны плодить точки на графике.
    function snapshotsShareReading(a, b) {
      if (!a || !b) return false;
      return a.seconds === b.seconds
        && a.shift === b.shift
        && a.baseSeconds === b.baseSeconds
        && a.confidence === b.confidence
        && a.index === b.index
        && a.direction === b.direction
        && a.status === b.status
        && a.modelVersion === b.modelVersion;
    }
    function snapshotFromClockResult(result, baseSeconds) {
      if (!result || typeof result !== 'object') return null;
      const assessment = assessmentFromClockResult(result);
      return normalizeSnapshotEntry({
        schemaVersion: 1,
        asOf: result.asOf,
        seconds: result.seconds,
        shift: result.shift,
        confidence: result.confidence,
        baseSeconds: baseSeconds === undefined ? BASE_SECONDS : baseSeconds,
        significantCount: result.significantCount,
        totalCount: result.totalCount,
        index: assessment ? assessment.index : null,
        direction: assessment ? assessment.direction : 0,
        status: assessment ? assessment.status : 'no_data',
        modelVersion: assessment ? assessment.modelVersion : MODEL_VERSION
      });
    }
    function computeThreatTrend(history, options) {
      const opts = options || {};
      const windowDays = typeof opts.windowDays === 'number' &&
        Number.isFinite(opts.windowDays) && opts.windowDays > 0 ? opts.windowDays : 7;
      const minDelta = typeof opts.minDelta === 'number' &&
        Number.isFinite(opts.minDelta) && opts.minDelta >= 0 ? opts.minDelta : 1;
      const list = sanitizeHistory(history || [], HISTORY_LIMIT)
        .filter((s) => s.modelVersion === MODEL_VERSION &&
          typeof s.index === 'number' && Number.isFinite(s.index));
      if (list.length === 0) {
        return {
          status: 'no_data', direction: 0, delta: 0,
          fromIndex: null, toIndex: null, sampleCount: 0,
          windowDays: windowDays, asOf: null
        };
      }
      const latest = list[list.length - 1];
      const cutoff = Date.parse(latest.asOf) - windowDays * 86400000;
      const inWindow = list.filter((s) => Date.parse(s.asOf) >= cutoff);
      if (inWindow.length < 2) {
        return {
          status: 'insufficient_history', direction: 0, delta: 0,
          fromIndex: latest.index, toIndex: latest.index, sampleCount: 1,
          windowDays: windowDays, asOf: latest.asOf
        };
      }
      const base = inWindow[0];
      const delta = Math.round((latest.index - base.index) * 10) / 10;
      const direction = delta >= minDelta ? 1 : (delta <= -minDelta ? -1 : 0);
      return {
        status: 'ok', direction: direction, delta: delta,
        fromIndex: base.index, toIndex: latest.index, sampleCount: inWindow.length,
        windowDays: windowDays, asOf: latest.asOf
      };
    }
    // При совпадении показания новая точка не добавляется, но метаданные
    // существующего снимка (полнота источников, счётчики ИИ, кризисы, векторы)
    // освежаются. Возвращает обновлённую копию или null, если метаданных нет.
    function refreshSnapshotMeta(base, incoming) {
      const metaKeys = ['sources', 'sourcesComplete', 'aiScored', 'crisisCounts', 'vectors', 'checkedAt', 'events'];
      const hasMeta = metaKeys.some((key) => Object.prototype.hasOwnProperty.call(incoming, key));
      if (!hasMeta) return null;
      const merged = Object.assign({}, base);
      metaKeys.forEach((key) => {
        if (Object.prototype.hasOwnProperty.call(incoming, key)) merged[key] = incoming[key];
        else delete merged[key];
      });
      return merged;
    }

    function appendHistorySnapshot(history, snapshot, limit = HISTORY_LIMIT) {
      const max = Number.isFinite(Number(limit)) && Number(limit) >= 1
        ? Math.floor(Number(limit)) : HISTORY_LIMIT;
      const list = sanitizeHistory(history, max);
      const entry = normalizeSnapshotEntry(snapshot);
      if (!entry) return list;

      const sameIndex = list.findIndex((s) => s.asOf === entry.asOf);
      if (sameIndex >= 0) {
        if (snapshotsShareReading(list[sameIndex], entry)) {
          const merSame = refreshSnapshotMeta(list[sameIndex], entry);
          if (!merSame) return list;
          const replacedSame = list.slice();
          replacedSame[sameIndex] = merSame;
          return replacedSame;
        }
        const replaced = list.slice();
        replaced[sameIndex] = entry;
        replaced.sort((a, b) => Date.parse(a.asOf) - Date.parse(b.asOf));
        return replaced.length > max ? replaced.slice(replaced.length - max) : replaced;
      }

      const last = list[list.length - 1];
      if (last && snapshotsShareReading(last, entry)) {
        const merged = refreshSnapshotMeta(last, entry);
        if (!merged) return list;
        const refreshed = list.slice();
        refreshed[refreshed.length - 1] = merged;
        return refreshed;
      }
      const next = list.concat([entry]);
      next.sort((a, b) => Date.parse(a.asOf) - Date.parse(b.asOf));
      return next.length > max ? next.slice(next.length - max) : next;
    }

    if (typeof module !== 'undefined' && module.exports) {
      module.exports = {
        THREAT_CATEGORIES, BASE_SECONDS, ITEM_DELTA_CAP, ITEM_DELTA_SOFT,
        AI_SCORE_SOFT, NEWS_HALF_LIFE_DAYS, CLOCK_SOFTNESS, RANGE_TOWARD, RANGE_AWAY,
        CONFIDENCE_ITEMS, SIGNIFICANT_DELTA, MODEL_VERSION, EVENT_SCHEMA_VERSION,
        analyzeArticle, normalizeEventTime, normalizeEvent, normalizeEvents,
        buildCrisisStates, sourceWeight, aiDelta, itemContribution,
        computeClock, assessmentFromClockResult, computeThreatAssessment,
        defconLevelForIndex, mergeNewsItems, newsIdentityKeys, newsClusterKeys,
        HISTORY_LIMIT, normalizeSnapshotEntry, sanitizeHistory, snapshotsShareReading,
        snapshotFromClockResult, appendHistorySnapshot, computeThreatTrend,
        newsTimestampMs, eventTimestampMs, eventIsFuture
      };
    }
