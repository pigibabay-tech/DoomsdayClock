# DoomsdayClock — Doomsday Clock Monitor

An online "Doomsday Clock" monitor: it shows how many symbolic seconds remain until
"midnight" and recalculates that time from a feed of world news.

**A threat monitor and dynamic assessment of threats from world news.**

A static site in HTML/CSS/JS: no build step. Runs in the browser and as an
installable PWA with an offline mode; the server side is used only for AI
scoring and the shared reading history.

- Live version: https://pigibabay-tech.github.io/DoomsdayClock/
- Version: 1.6.1 (December 2026)
- Описание на русском: [README.md](README.md)

## Features

- The model's own threat index 0–100 and its direction; the conditional seconds
  scale is shown for reference from the Bulletin mark.
- A dial and a threat-level indicator (DEFCON).
- Five threat vectors: nuclear threat, conflicts, climate, technology, biology.
- The main clock reading is the shared server calculation over a fixed set of
  sources (refreshed in the background); if the server is unavailable, a local
  calculation from the loaded news is shown. Under the dial you always see whose
  calculation it is, its time and whether the data is complete.
- A world-news feed (UN, BBC, Reddit) refreshed every 5 minutes.
- News scoring by a language model; a keyword dictionary as a fallback.
- Interface, news and AI scoring reasons in Russian, English and Chinese.
- A "Text analyzer" for checking a single phrase against the model.
- Reading history and a mini-chart of changes: when the shared server history is
  available it is shown (labelled "shared (server)"); local browser history is the
  fallback.
- PWA installation, offline mode.

## How to use it

Open https://pigibabay-tech.github.io/DoomsdayClock/, or download the repository and
open `index.html` in your browser. When opened from a file (`file://`), online news
loading is unavailable (a browser restriction), but the starter list and the
calculation still work.

### Screen

- **Threat index** — the model's main output: 0–100, where 50 is the neutral
  centre, above is escalation, below is de-escalation, plus its direction. With
  too little significant data it says “not enough data”, not “calm”.
- **Reading source** — the label next to the telemetry: “Server calculation
  (shared) · checked time” means the shared server snapshot, the same for every
  visitor, and the time is when the server last checked the feed. If the check is
  long overdue, the label adds “stale data”; if the server missed some sources,
  it adds “data incomplete”. “Local calculation · time” is the fallback when the
  shared history is not loaded yet or is unavailable.
- **Dial and digital time** — a conditional scale from the Bulletin reference
  mark: seconds remaining until midnight (for example, `70 seconds to midnight`
  → `23:58:20`). Not the official Clock and not a probability.
- **Threat level** — from `DEFCON 1` (collapse) to `DEFCON 5` (stable).
- **Five threat vectors** — bars per category; each one shows how many seconds it
  moved the hand.
- **Reading history** — a mini-chart of the threat index: each point is a saved
  index value, the latest one is highlighted in red. The main source is the
  shared server history (labelled “shared (server)”); it is the same on every
  device. If the server is unavailable, the local history from this browser is
  shown (labelled “local”). The two are never merged; snapshots from an older
  model version are not shown. Fictional scenarios are not written to the
  history, and removing a news item by hand does not add a point to the chart.
- **News list** — the feed in this browser; the shared server clock reading is calculated separately from the server's own events (the local calculation uses this feed).

### Interface language

The switcher is in the header, next to the "Sound" button (a globe icon and the
language name). On first load the language is detected from the browser; the choice
is remembered. The interface, the news and AI scoring reasons are translated; when
the language changes, the reasons are requested again in the selected language.
The clock does not depend on the language: the analysis always runs on the original
text.

### News list

- Clicking a card (or `Enter` while focused) opens the news window: headline,
  category, date, source, score and reason, contribution to the calculation.
- Foreign headlines and descriptions are translated automatically; the card shows a
  "🌐 translated" badge, and the news window shows the original text. If translation
  fails, the window keeps a "🌐 Translate" button.
- By default only news that affects the clock is shown; neutral items are hidden and
  can be revealed with "👁 Show neutral". The list is sorted by impact.
- The `✕` button on a card removes the item from the calculation.
- The category filter shows only the selected vector.
- If an item has a source link, the window shows an "🔗 Open source" button.

### Controls

- **🔄 Load news online** — refreshes the feed manually (all sources at once,
  repeats of the same story are not counted twice). On page load the news is
  fetched automatically and then refreshed every 5 minutes while the tab is open.
- **🤖 AI: on / off** — turns scoring of the news by the language model on and off.
  When AI is off or unavailable, the dictionary runs — its score is approximate,
  and the app says so under the dial.
- **🧪 Text analyzer** — shows how the model would score the phrase you type:
  category, reason and contribution. Nothing is added to the news list or the
  calculation.
- **📲 Install app** — installs a PWA shortcut on your desktop or phone.
- **How it works?** — an explanation of the calculation.

## How it works

The app scores each news item and folds the scores into the position of the hand.

Scoring is done by a language model by default: it takes into account the direction
of an event ("troops withdrawn" — de-escalation, "ceasefire broken" — escalation),
the scale (death toll, reach) and the difference between an event and a mention
("a strike is discussed" is not a strike). If the model is unavailable, a keyword
dictionary across five threat vectors runs instead; it is simpler, infers direction
from cue words and therefore sometimes errs.

The overall position is computed as follows:

- only significant items count — neutral ones do not dilute the picture;
- fresh news counts more and older news counts less over time;
- with few significant items the estimate stays closer to the neutral centre, so
  a single headline cannot sharply move the hand;
- escalation and de-escalation are treated equally, with no hidden boost for
  either side;
- "confidence" under the dial is a measure of how much data there is, not a
  probability of catastrophe; the source time shows when the server last checked
  the feed (or when the reading was recalculated locally).

The main clock reading is the shared server snapshot: every 30 minutes the server
fetches fresh feeds, scores the news and stores the result for everyone. The page
shows that snapshot and refreshes it in the background while the tab is open. If
the server is unavailable, the local calculation from the loaded news remains —
it is labelled separately so the sources are not confused.

The Bulletin reference mark is 85 seconds to midnight (the value for January
2026; updated once a year). It is used only for the conditional seconds scale;
the main output is the model's own threat index. Formulas and constants are in
[DEVELOPMENT.md](DEVELOPMENT.md).

### AI analysis

On by default. News headlines and descriptions are sent to an external
language-model service, which assesses whether an event brings catastrophe closer
or pushes it away, assigns a threat topic and briefly explains the score. The
assessment moves the hand under the same general rules as the dictionary score.
Only an event that has actually happened counts: appeals, statements, plans,
routine humanitarian aid and talks without a concrete step are treated as neutral.

If the service is unavailable or the quota is exhausted, the app falls back to the
dictionary — the score becomes approximate, and the app says so under the dial.
Items scored by the model show a short reason in the card (for example, "troops
withdrawn — de-escalation") in the interface language; the full reason is in the
news window. Technical details are in [DEVELOPMENT.md](DEVELOPMENT.md).

### Privacy and data

- Settings (language, sound, whether AI is on), translations and history in the
  browser are stored on your device.
- To score the news, feed headlines and descriptions, as well as text entered in
  the Text Analyzer, are sent to an external language-model service (AI is on by
  default). The “🤖 AI” button turns scoring off; the news is then scored by the
  dictionary on your device.
- Auto-translation sends headlines and descriptions to a translation service; it
  keeps working when AI is off.
- The in-browser feed is loaded from news sources through third-party RSS gateways
  (rss2json, AllOrigins) and Reddit; these services, like the shared-reading
  server, receive your IP address and technical request headers. No personal data
  or account is required.

### DEFCON and threat level

| Threat index | DEFCON | Level |
|---|---|---|
| ≥ 80 | 1 | Catastrophic (collapse) |
| 65…79.9 | 2 | Critical (pre-threshold) |
| 50…64.9 | 3 | High (high alert) |
| 40…49.9 | 4 | Elevated tension |
| < 40 | 5 | Stable |
| no significant data | — | No data (not “stable”) |

## Limitations

- The real Doomsday Clock has no formula: the Bulletin sets the time once a year by
  a decision of an expert board. The algorithm here is the project's own model.
- A language model can err, and its answer is not bit-for-bit reproducible.
- The dictionary mode does not understand context: its score is approximate, and
  where there is no cue word, the sign can be wrong.
- The model's numbers are an initial setting; they are refined as data accumulates.
- The threat index is a relative estimate from news, not a probability of
  catastrophe or a scientific forecast; probabilistic forecasting needs separate
  calibration.
- Machine translation is imperfect: wording and proper names can be inaccurate.
- The analysis works best on Russian and English text.
- The scenario simulator is temporarily hidden from the interface until the model is revisited.
- The server calculation relies on a fixed set of sources (UN News in Russian and
  BBC World in English); if some of them are unavailable, the snapshot is marked
  “data incomplete”.
- The starter list is a snapshot of 11–12 December 2026; it goes stale over time.

## For developers

Formulas, constants, internal mechanics, model diagnostics and deploying the AI
layer are in [DEVELOPMENT.md](DEVELOPMENT.md).

## Requirements

Any modern browser. Loading online news requires internet access and opening the
page over `http(s)://` (not `file://`).

## Author

The project is made and maintained by
**[pigibabay-tech](https://github.com/pigibabay-tech)**.

- Profile and other projects: https://github.com/pigibabay-tech
- Source code: https://github.com/pigibabay-tech/DoomsdayClock
- Report an issue: [Issues](https://github.com/pigibabay-tech/DoomsdayClock/issues)

The "Doomsday Clock" is a concept of the *Bulletin of the Atomic Scientists*; this
app is an independent hobby implementation and is not affiliated with the Bulletin.

## License

The code is released under the **MIT** license — the full text is in
[LICENSE](LICENSE). Use, modification and distribution are permitted provided the
license text and the author's name are kept. The app is provided "as is", without
warranty.

The license does not cover the news texts shown from external feeds (UN, BBC,
Reddit): they belong to their sources and are opened via links, not distributed with
the code.
