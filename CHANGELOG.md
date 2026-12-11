# Changelog

All notable changes to followup-chips are documented here.
Format based on [Keep a Changelog](https://keepachangelog.com/); dates in Europe/Amsterdam.

## [1.4.1] - 2026-12-11

### Fixed
- Emit contract hardened against a stray brace: the shipped rules (`__init__.py` system-prompt section + bundled skill) now state explicitly that a directive has exactly one `{` and one `}`, and that braces must never close before every attribute is written. A premature `}` after the last `qN` previously left trailing attributes (e.g. `label="3:aanbevolen"}`) rendered as stray text under otherwise-working chips. Renderer behaviour is unchanged — the parser stays strict-by-design; only the emit guidance we ship with the package was tightened.

## [1.4.0] - 2026-12-08

### Highlights
- **One store package, two halves**: `hermes plugins install followup-chips` installs the agent half (emission rules, so any model ships the directives) and the desktop half (the chip renderer) in one go - a full plugin, not a skill. After one opt-in toggle (the app's security posture for installed packages) chips render under every reply.

### Fixed
- Badge colour followed the kind at last: `color` was passed as a top-level JSX prop next to `style`, so React emitted a stray HTML attribute and every badge rendered destructive-red. Colour now lives inside `style`, and the pill border derives from `currentColor` so border and text always match the kind.

### Added
- Full-feature English showcase (`demo/`): one page renders every mode through the real plugin - complete kit (title, badges, subtitles, free-text row), plain chips, `multi`, `answer`, `carry` - with a live composer log, styled in the redesigned shell navy theme.
- Store assets: `thumbnail.png`, `showcase.png`, `screenshot-en.png` (chosen state + free-text row in the live redesigned shell), narrated walkthrough `demo-1.4.0.mp4` (every mode, English voice-over), and `STORE-COPY.md` with the listing copy.
- Agent-side package `__init__.py` (emission rules) is now versioned; `__pycache__/` is ignored.

### Changed
- The playground storage stub is a working store, so `carry="1"` re-offers the previous block inside the demo just like in the app.
- Docs, comments and release notes are English throughout; runtime strings stay language-of-conversation.

## [1.3.0] - 2026-11-26

### Added
- `label="1:duur:~10 min; 3:nieuw"`: per-chip badge, text from the directive (any language), color from a small keyword vocabulary (risk/destructief/duur/traag/aanbevolen/best/nieuw/...), unknown kind falls back to accent; max one badge per chip, display-only. `risky="1"` remains as a compat alias
- Token hardening: arc glow and all accent colors chain from `var(--ui-accent, ...)` — the glow now follows the active theme's accent (silver in the current theme) instead of a pinned primary

### Fixed
- Carry dismiss (✕) was a no-op: the carried list was frozen in props, so dismissing stored the choice but never re-rendered; the block now recomputes from storage
- Free-text, multi and answered blocks now mark the block answered explicitly (`answered` flag): an answered block no longer carries, its choice persists across reload

### Tests
- 17 tests, including carry-on-chip-answer, no-carry-after-free-text/multi, and a token regression guard (arc must lead with `--ui-accent`, never a pinned chain)

## [1.2.0] - 2026-11-19

### Added
- `kind="multi"`: checkbox rows + one send button — compose a selection ("do 1 and 3") as the next turn
- `kind="answer"`: checkbox + reply field per item; send composes `1. <item>: <answer>` lines — react per point without typing numbered lists
- Both are opt-in via the directive; plain `::followups{q1..qN}` behaviour is unchanged (one click sends)
- Skill section documenting the reply-type table, the semantic (language-neutral) trigger, and the 2048-char directive body limit

### Fixed
- Send key (↵) aligns with the input column edge instead of floating at window width

## [1.1.1] - 2026-11-19

### Fixed
- `otherLabel` placeholder crashed the contrib boundary (`ReferenceError: attrs is not defined`); the label now arrives via `props` and also works combined with `title`
- Attribute names are matched case-insensitively: the app's parser lowercases every attr key (`otherLabel` arrives as `otherlabel`), so the old lookup silently missed

### Note
- v1.1.0 was tagged and released before these fixes landed on main; the tag is immutable, so both fixes ship in this patch

## [1.1.0] - 2026-11-19

### Added
- `title` attr: optional label above the chips — next-steps / follow-up question lists now render as the directive instead of prose
- `other="true"`: opt-in free-text row below the chips (Enter sends the text as the next turn) — for a remark that is not a chip
- `otherLabel` attr: custom placeholder for the free-text row (language-neutral, defaults to `…`)

## [1.0.0] - 2026-11-12

### Added
- `::followups{q1..qN}` transcript directive: clickable question chips under assistant replies; clicking sends the question as the next turn
- Hermes `arc-border` hover idiom; arc runs while the agent answers, rests on ✓ once chosen
- Per-block choice state (`<sessionId>::<source>`), persisted via `ctx.storage` across reloads
- Single-block `running` state: only the most recent choice animates
- First release in the plugin catalog (`plugin-catalog/followup-chips.yaml`, pin `3e44fa9`)
