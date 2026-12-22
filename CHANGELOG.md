# Changelog

All notable changes to followup-chips are documented here.
Format based on [Keep a Changelog](https://keepachangelog.com/); dates in Europe/Amsterdam.

## [1.4.8] - 2026-12-22

### Fixed
- **Brace-run guard no longer backtracks exponentially**: `_BRACE_RUN` in `outbound.py` was `(?:\s*}+)+`, which can split a run of `}` in many ways; a long run with no attribute after it doubled runtime per brace (24 braces ≈1.4 s, 30+ over a minute) on every reply containing a directive. Now `(?:\s*\})+` — linear, 5,000 braces folds in under a millisecond. Added a regression test with a 5,000-brace run. (review @teknium1 on catalog pin #173364)

## [1.4.7] - 2026-12-19

### Fixed
- **Brace guard, any order**: stray closing braces and `key="value"` pairs glued after a directive are now folded back into the body in whatever order the model produced them (`...q3="x"} label="1:n"}}`, `...}} label="1:n"`), not only attributes followed by a brace. (PR #18, @apoapostolov)
- **Send never steers**: the Send button in `kind="multi"` and `kind="answer"` blocks was bound directly to `sendAll`, so the click event leaked through as a truthy `forceSteer` and Send could steer a busy conversation. Send now calls `sendAll(false)` and the steer path requires `forceSteer === true`; tests pin the busy-chat difference between Send and Steer.

### Changed
- Removed the routine per-turn client/degradation logging from the agent half; only warnings remain.

## [1.4.6] - 2026-12-17

### Added
- **Anti-mimicry emit rule**: after history compaction, earlier chip blocks can read in the transcript as plain `1. 2. 3.` lines (degraded for phone/text turns). Models were observed imitating that output instead of the source syntax, silently ending replies without a directive. The emit rules and the skill now state explicitly: the list is output, keep emitting `::followups{...}`.

### Changed
- The outbound guard now trusts the submitting client over the pipeline's platform label: a turn submitted by a `kind: desktop`/`webapp` client keeps chips whatever label the platform pipeline carries (observed drifting in the 2026-12-17 core update). Degradations log the platform and client that caused them.

## [1.4.5] - 2026-12-16

### Added
- **Mobile-aware outbound guard**: a turn submitted from a mobile app client (`ctx.turn_client()` kind `mobile`, or an android/ios client name) now gets the plain numbered list even when it runs inside a desktop-origin session. The chip renderer lives in the desktop app, but the person typing on a phone reads the reply on a screen that cannot draw chips — this matches the reply to the device that asked. Verified live against `hermes-mobile-android` 1.0.0. Typing on the desktop keeps chips, unchanged.

## [1.4.4] - 2026-12-16

### Added
- A small **Steer** button beside the send key in `kind="multi"` and `kind="answer"` blocks (PR #16, @apoapostolov). It sends the composed selection into the running turn through `session.steer`, without the queue fallback the plain send path uses. A refused steer warns and leaves the block unsent; with no turn running it starts a normal turn. Plain chips are unchanged.

## [1.4.3] - 2026-12-16

### Fixed
- Outbound guard now also consumes stray closing braces glued after a directive (`...q3="..."}}`, seen live the same day 1.4.2 shipped): a bare `}` (or several) following the closing brace is stripped instead of leaking as loose text under the chips. Attribute folding from 1.4.2 is unchanged.

## [1.4.2] - 2026-12-16

### Added
- **Outbound guard** (`transform_llm_output` hook in the agent half, `outbound.py`): deterministic, model-error-shaped post-processing of every reply before delivery.
  - **Repair** (all platforms): attributes stranded after a premature `}` (`::followups{q1="..."} label="1:nieuw"}`) are folded back into the brace body, so the early-close emit error no longer leaks as raw text under the chips - on the desktop transcript too. Fires only on the plugin's own directive name.
  - **Text render** (every platform except the desktop app): the directive is replaced by a plain numbered list (`title` kept as a heading; display-only `dN`/`label` dropped), so Telegram, WhatsApp, Discord, cron, TUI and CLI replies end in clean options instead of directive source text.
  - Fail-safe: anything without a well-formed `::followups{...}` body returns unchanged; an internal error logs and delivers the original reply. No `hold_stream`, so streaming is unaffected. Desktop replies pass through untouched unless a repair fired.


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
