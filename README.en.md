# DoomsdayClock — Doomsday Clock Monitor

An online "Doomsday Clock" monitor: it shows how many symbolic seconds remain until
"midnight" and recalculates that time from a feed of world news.

**A threat monitor and dynamic assessment of threats from world news.**

A static site in HTML/CSS/JS: no build step. Runs in the browser and as an
installable PWA with an offline mode; Netlify functions are used only for AI
scoring and (once deployed) shared reading history.

- Live version: https://pigibabay-tech.github.io/DoomsdayClock/
- Version: 1.5.1 (December 2026)
- Описание на русском: [README.md](README.md)

## Features

- The model's own threat index 0–100 and its direction; the conditional seconds
  scale is shown for reference from the Bulletin mark.
- A dial and a threat-level indicator (DEFCON).
- Five threat vectors: nuclear threat, conflicts, climate, technology, biology.
- A world-news feed (UN, BBC, Reddit) refreshed every 5 minutes.
- News scoring by a language model; a keyword dictionary as a fallback.
- Interface and news in Russian, English and Chinese.
- A "Text analyzer" for checking a single phrase against the model.
- Reading history and a mini-chart of changes: local browser history is the
  fallback; when the read-only shared server history is available, the merged
  history of the current model version is shown.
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
- **Dial and digital time** — a conditional scale from the Bulletin reference
  mark: seconds remaining until midnight (for example, `70 seconds to midnight`
  → `23:58:20`). Not the official Clock and not a probability.
- **Threat level** — from `DEFCON 1` (collapse) to `DEFCON 5` (stable).
- **Five threat vectors** — bars per category; each one shows how many seconds it
  moved the hand.
- **Reading history** — a mini-chart of the threat index: each point is a saved
  index value, the latest one is highlighted in red. Local history is stored in
  this browser and cleared with site data; when the read-only shared server
  history is available it is merged with local history, and on network failure
  the local history is used. Snapshots from an older model version are not mixed
  with the current one. Fictional scenarios are not added to the history.
- **News list** — the events currently taken into account.

### Interface language

The switcher is in the header, next to the "Sound" button (a globe icon and the
language name). On first load the language is detected from the browser; the choice
is remembered. Both the interface and the news are translated. The clock does not
depend on the language: the analysis always runs on the original text.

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
  When AI is off or unavailable, the dictionary runs, and the app says so under the
  dial.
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
- fresh news counts more, and the weight of older news halves every 14 days
  (a 14-day half-life);
- with few significant items the estimate is pulled toward the neutral centre;
- in the baseline policy escalation and de-escalation are equal; asymmetry is a
  separate calibration parameter, not a hidden multiplier;
- "confidence" under the dial is a measure of how much data there is, not a
  probability of catastrophe; "updated" is the time of the latest recalculation
  from the current news list.

The Bulletin reference mark is 85 seconds to midnight (the value for January
2026; updated once a year). It is used only for the conditional seconds scale;
the main output is the model's own threat index. Formulas and constants are in
[DEVELOPMENT.md](DEVELOPMENT.md).

### AI analysis

On by default. The headline of each news item is sent to an external language-model
service, which scores the impact on global security on a scale from −5 (strong
de-escalation) to +5 (catastrophe). The clock uses the same formula as with the
dictionary — only the item's score changes.

If the service is unavailable or the quota is exhausted, the app falls back to the
dictionary and shows a warning under the dial. Items scored by the model show a
short reason in the card (for example, "troops withdrawn — de-escalation"); the full
reason is in the news window. Technical details are in
[DEVELOPMENT.md](DEVELOPMENT.md).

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
- The dictionary mode does not understand text: where there is no cue word, the sign
  can be wrong.
- The model's numbers are set by eye; they can be calibrated.
- The threat index is a relative estimate from news, not a probability of
  catastrophe or a scientific forecast; probabilistic forecasting needs separate
  calibration.
- Machine translation is imperfect: wording and proper names can be inaccurate.
- The analysis works best on Russian and English text.
- The scenario simulator is temporarily hidden from the interface until the model is revisited.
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
