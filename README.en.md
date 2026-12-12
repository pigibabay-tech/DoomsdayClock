# DoomsdayClock — Doomsday Clock Monitor

**Language:** English · [Русский](README.md)

An online "Doomsday Clock" monitor: it shows how many symbolic seconds remain
until "midnight" (the collapse of civilization) and recalculates that time in
real time from a list of world news.

It is a static site (HTML + CSS + JavaScript, no build step, no server).
It runs directly in the browser and also works as an installable PWA with an
offline mode.

**Live version:** https://pigibabay-tech.github.io/DoomsdayClock/
**Version:** 1.2.2 (December 2026) — full localization (interface and news in three
languages), a "Text analyzer" instead of manually adding news items, and the MIT
license.

---

## What it is and why

The **Doomsday Clock** is a project of the *Bulletin of the Atomic Scientists*,
created in 1947 by the makers of the first atomic bomb. Midnight on the clock
stands for a civilization-scale catastrophe, and the seconds remaining are a
metaphor for the level of global danger.

This app is a hobby implementation of the same idea: it takes a list of news
items, scores each one across five threat vectors, and "moves the hand" toward
midnight or away from it.

## How to use it

### 1. Open it

The easiest way is to open the published version:
https://pigibabay-tech.github.io/DoomsdayClock/

Alternatively, download the repository and open `index.html` in your browser.
Fresh news is loaded automatically when the page opens. When the page is opened
directly from a file (`file://`), online loading is unavailable (a browser
restriction on network requests), but the starter news list and the whole
calculation still work.

### 2. What you see on screen

- **Dial and digital time** — how many seconds remain until midnight
  (for example, `70 seconds to midnight` → `23:58:20`).
- **DEFCON indicator and threat level** — from `DEFCON 1` (collapse) to
  `DEFCON 5` (stable).
- **Five threat vectors** — progress bars per category: nuclear threat,
  geopolitical conflicts, climate, technology (AI/cyber), biological threats.
  Next to each one you can see how many seconds it moved the hand.
- **News list** — the events currently taken into account.

### 3. Interface language

The app is fully translated into three languages: **Russian**, **English** and
**Chinese (Simplified)**. The language switcher is in the header, next to the
"Sound" button (a globe icon plus the language name).

- On the first visit the language is detected from the browser
  (`navigator.language`): `ru-*` → Russian, `zh-*` → Chinese, otherwise English.
- The chosen language is stored in `localStorage` and applied on the next visit.
- **Both the interface and the news** are translated into the chosen language:
  labels, the help text, messages, and the headlines/descriptions of news coming
  from foreign-language feeds.
- The clock does not depend on the language: the analysis always runs on the
  **original** text of a news item, so switching the language does not change
  the time.

### 4. Working with the news list

- **Clicking a card** (or `Enter` while a card is focused) opens a window with
  the full text of the news item: headline, category, date, source, the keywords
  that matched, and the item's contribution to the calculation
  (escalation/de-escalation).
- **Automatic news translation.** The feeds deliver news in different languages
  (BBC and Reddit in English, UN News in Russian), so the app translates
  headlines and descriptions into the selected interface language itself: the
  card gets a **"🌐 translated"** badge, and the original text is shown below in
  the news window for comparison. If the translation fails (no network or the
  service is unavailable), the window keeps a **"🌐 Translate"** button for a
  retry. Translation never affects the clock — the analysis always runs on the
  original text.
- If a news item has a link to the original, the window shows an
  **"🔗 Open source"** button so you can read the full article. Links exist both
  for the starter set and for news loaded from the internet.
- **Significance filter:** by default the list shows only news that affects the
  clock. Neutral items (contribution `±0`) are hidden — you can reveal them with
  the **"👁 Show neutral"** button. The list is sorted by impact
  (the most significant on top).
- **The `✕` button** on a card removes the news item from the calculation
  (the hand is recalculated).
- **The category filter** above the list shows only the selected vector.

### 5. Controls

- **🔄 Load news online** — manually refreshes the feed: **all** sources are
  queried (UN RSS, BBC World, Reddit r/worldnews) and duplicates by headline are
  filtered out. Foreign-language headlines are translated into the selected
  language automatically. Fresh news is loaded automatically when the page
  opens anyway; the button is useful if you keep the page open for a long time.
- **🧪 Text analyzer** — checks your own text against the model's keywords.
  Type a headline or a phrase and the app shows the category, which keywords
  matched, and what the item **would** contribute. **Nothing is added** to the
  news list or the calculation: it is only a hands-on way to see how the model
  works.
- **Scenarios** — ready-made sets of events for illustration:
  "Caribbean Crisis 2.0", "Cyber collapse & AI", "Glacier collapse",
  "Peace treaty", "Reset to baseline".
- **📲 Install app** — installs a PWA shortcut on your desktop/phone.
- **How it works?** — a plain-language explanation of the calculation
  (button at the top and a link in the footer).

## How the time is calculated

The algorithm is deterministic (the same news always gives the same result).

### Step 1. Scoring a single news item

The text of the news item (headline + description) is lowercased (ё → е) and
split into words. For each of the five categories, the number of matched
"escalation" and "de-escalation" keywords is counted. Single words are matched as
the **beginning of a word**, but short keys (fewer than 4 characters: "ии", "ai",
"war") are matched only in full, so they do not catch "lines", "air" or
"warning". Multi-word phrases are matched as consecutive words.

```
category_weight:  nuclear 2.5 · climate 2.0 · technology 2.0 · biology 1.5 · conflicts 1.5

score = Σ_categories  weight × (escalation − 1.5 × de-escalation)
delta = 4 × tanh(score / 4)          // contribution of one item, |delta| ≤ 4 seconds
```

De-escalation weighs 1.5× more than escalation — "good" news is harder to earn.
The item's category is the one with the largest absolute contribution (unless the
category is set explicitly).

### Step 2. Recalculating the overall clock

```
freshness = 0.5 ^ (age_days / 30)                    // the freshest item = 1
average   = Σ(delta × freshness) / Σ(freshness)      // weighted-average contribution
range     = 60 if average ≥ 0, else 120
shift     = tanh(average / 5) × range
time      = clamp(baseline − shift, 10 … 600 seconds)
```

- **Baseline** — the official position of the clock: **85 seconds** to midnight
  (set by the Bulletin on 27 January 2026; updated once a year).
- **Freshness:** fresh news counts more, older news fades with a 30-day
  half-life (measured from the freshest date in the list). Items without a date
  (scenarios, manual entries) count as "fresh".
- **Weighted-average contribution:** the average across news items is used, so
  the size of the list does not speed the clock up (a hundred ordinary news items
  do not move the hand more than ten).
- A positive shift (escalation) moves the hand **toward** midnight; a negative
  one (de-escalation) moves it **away**.
- `tanh` is a saturation function: large changes are smoothed out, there are no
  sharp jumps, and the time cannot fly off to infinity.
- The `60 / 120` asymmetry: moving toward midnight is "easier" than moving back.

### DEFCON and threat level

| Seconds to midnight | DEFCON | Level |
|---|---|---|
| ≤ 30 s | 1 | Catastrophic (collapse) |
| ≤ 60 s | 2 | Critical (pre-threshold) |
| ≤ 100 s | 3 | High (high alert) |
| ≤ 200 s | 4 | Elevated tension |
| > 200 s | 5 | Stable |

### Example

The starter list of 8 real news items gives a weighted-average contribution of
**+1.7 s**, hence a shift of **+20.2 s** and a final time of
**85 − 20.2 ≈ 65 s** (23:58:55), `DEFCON 3`.

## Honest limitations of the model

The model is transparent and reproducible, but it is a simplified toy, not
science:

- **The real Doomsday Clock has no formula.** The Bulletin of the Atomic
  Scientists sets the time once a year by a decision of an expert board (the
  Science and Security Board) — a qualitative judgement, not a calculation. So
  there is no method to "copy": the algorithm above is our own, explicitly
  described model.
- Keywords are matched by word beginning and were chosen by hand — the model does
  not "understand" the meaning of the text.
- The category weights and constants (`4`, `1.5`, `5`, `60`, `120`, `30`) are set
  by eye; they can be calibrated.
- The baseline (85 seconds) is the real Bulletin value for January 2026; it has to
  be updated by hand once a year (the `BASE_SECONDS` constant).
- The starter list holds real news (a snapshot of 11–12 December 2026) with links
  to the sources; over time it goes stale, but when the page opens the list is
  refreshed with fresh news from the internet.
- Machine translation is imperfect: wording can be inaccurate and proper names
  are sometimes rendered differently than in the press. That is why the original
  text is always available in the news window.
- Translation uses free public APIs (`translate.googleapis.com`,
  `api.mymemory.translated.net`): only the headline and description texts are
  sent to them. If both services are unavailable, the item is shown in its
  original language.
- The model's keywords are Russian (plus a small share of English technical
  terms). This means the analysis works best on Russian- and English-language
  news: Chinese text is recognized worse and more often lands in the "neutral"
  bucket.
- Localization covers three languages; new ones are added with a single entry in
  the `I18N` dictionary inside `index.html`.

Still, for the same set of news the result is stable and reproducible.

## Repository structure

```
index.html      all the app logic and markup (a monolith: HTML + CSS + JS)
sw.js           service worker: offline cache of the app shell (PWA)
manifest.json   PWA manifest (name, icon, colors)
README.md       description (Russian)
README.en.md    description (English)
LICENSE         MIT license
```

There is no build step: the files live in the repository root and are published
as-is via GitHub Pages.

## Technologies

- Plain HTML / CSS / JavaScript (no frameworks, no bundlers).
- Canvas for drawing the dial.
- Web App Manifest + Service Worker for PWA (offline, shortcut installation).
- External news APIs: `api.rss2json.com`, `api.allorigins.win`, `reddit.com`.
- Translation: `translate.googleapis.com` (primary),
  `api.mymemory.translated.net` (fallback), with a translation cache in
  `localStorage`.
- Interface localization: the `I18N` string dictionary (RU / EN / ZH) inside
  `index.html`, language choice in `localStorage`.

## Requirements

Any modern browser. Loading online news requires internet access and opening the
page over `http(s)://` (not `file://`).

## Author

The project is made and maintained by
**[pigibabay-tech](https://github.com/pigibabay-tech)**.

- Profile and other projects: https://github.com/pigibabay-tech
- Source code: https://github.com/pigibabay-tech/DoomsdayClock
- Report an issue or suggest an idea:
  [Issues](https://github.com/pigibabay-tech/DoomsdayClock/issues)

The "Doomsday Clock" is a concept of the *Bulletin of the Atomic Scientists*;
this app is an independent hobby implementation and is not affiliated with the
Bulletin.

## License

The project's code is released under the **MIT** license — the full text is in
the [`LICENSE`](LICENSE) file.

In plain words: **you may do anything** — use it, copy it, modify it, embed it in
your own projects, publish it and sell it. The only condition is to keep the
license text and the author's name. The app is provided **"as is", without
warranty**: the author is not liable if something breaks (which matters here —
this is a toy model of the clock, not a decision-making tool).

What the license does **not** cover: the news texts the app shows from external
feeds (UN, BBC, Reddit) — they belong to their sources and are opened via links,
not distributed with the code.
