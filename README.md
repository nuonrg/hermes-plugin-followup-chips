# followup-chips

![Follow-up chips in the redesigned Hermes shell — chosen chip with ✓, dim subtitles, free-text row](screenshot-en.png)

Label badges and a chosen chip, live in a Dutch conversation (runtime strings follow the conversation language):

![label badges in use](screenshot.png)

Clickable follow-up suggestion chips for Hermes desktop replies. One click sends that question as the next user turn — no typing. Demos: `demo.mp4` (54 s, contest entry) and `demo-new.mp4` (theme-variant proof: the glow follows the shell's accent — blue / silver / green).

## What it does

End any reply with a directive:

```
::followups{q1="First suggestion?" q2="Second one?" q3="Third?"}
```

Each `qN` renders as a clickable chip under the message. Works with any model — the plugin never talks to the model; the bundled skill makes the agent emit the directives.

## Directive reference

One directive per reply carries **all** attributes that fit, inside the same brace pair. Anything after the closing `}` becomes prose. Attribute names arrive lowercased by the host parser; unknown attributes are ignored (a newer emitter never breaks an older renderer).

### Interaction modes (exclusive — one per block)

| Mode | Syntax | Behaviour |
|---|---|---|
| chips (default) | `q1..qN` | one click sends that question |
| multi-select | `kind="multi" q1..qN` | checkboxes + one send button; sends everything ticked as one message |
| per-item answers | `kind="answer" q1..qN` | a reply field under each question (input sits below the label, Tab cycles inputs, Enter sends); composed as numbered `N. point: answer` lines |

![kind="multi" checkboxes](screenshot-multi.png)
![kind="answer" reply fields](screenshot-answer.png)

### Decoration & extras (stack freely on chips)

| Attribute | Effect |
|---|---|
| `title="Next steps"` | small heading above the chips (it IS the heading — never also write a prose heading/list) |
| `d1="…"`, `d2="…"` | dim subtitle under chip N; display-only, never sent. A `label=` typed inside a subtitle renders as plain text, not a badge |
| `label="1:duur:~10 min; 3:nieuw"` | per-chip badge; `;`-separated `index:kind:text`, max one per chip. Colour vocabulary: `risk`/`destructive`/`gevaar` (red), `duur`/`traag`/`slow`/`expensive` (amber), `best`/`recommended`/`aanbevolen` (accent), `nieuw`/`new` (accent). Unknown kind → accent. Badge text is in the language of the question; the plugin only maps the colour |
| `other="true"` + `otherLabel="Own answer…"` | one free-text row under the chips (Enter sends). Use when the chips can't cover the remark |
| `carry="1"` | re-offers the previous same-session block's unchosen chips as a dim "Earlier, still open" group; answered blocks are retired, not carried. Silent no-op when nothing is open |
| count | `q1..qN`, parsed numerically, no hard limit (≤5 stays readable) |

### Deprecated (render for old transcripts only — never emit)

- `risky="2 4"` — legacy alias of `label` with a risk kind; use `label`.
- `free="true"` — undocumented alias of `other`; use `other`.

### Don't mix

`kind="multi"` / `kind="answer"` own the block: no plain chips beside them and no `other` row. Two stacked directives in one reply are an emit bug, not a feature. Genuine mid-task multiple-choice questions belong to the native clarify mechanism, which already renders clickable options — chips cover exactly one thing: the reply's own next-step fork.

## Interaction model

- **Hover** — Hermes' signature `arc-border` travelling-light ring (two-layer masked ring), themed to the live accent: the redesigned shell's brand colour (`--portal-surface-brand`) or the classic sidebar accent, with `--ui-accent`/`--dt-primary` fallbacks. Subtle tint on border/background, 160 ms fades. Never a plain box-shadow.
- **Chosen, while the agent answers** — the arc keeps running on the chosen chip; the chip shows `✓` and unchosen chips dim. ![chosen, running](screenshot-running.png)
- **Answer complete** — the arc rests (driven by real `message.complete` / `message.start` gateway events, no timers).
- **One active arc** — only the most recent choice ever runs; older blocks keep their ✓ but rest.
- **Persistent** — choices survive window reloads via `ctx.storage` (keyed `hermes.plugin.followup-chips.choices`).
- **Per-block isolation** — every block is keyed `sessionId::directive-source`; a new block always starts blank.

## Install

```sh
hermes plugins install followup-chips
```

This installs the unified package: the agent half (prompt section + bundled skill, so any model emits the directives) and the desktop half (the renderer).

> **Since the December 2026 desktop security policy (GHSA-mcfc-hp25-cjv7):** unified packages start **opt-in**. If no chips appear, open **Plugins → "Runs in the app" → Follow-up chips** and toggle it on — no restart; older messages redraw immediately.

### Try each variant

Ask your model to reply with exactly one of these lines:

```
::followups{title="Try me" q1="First chip?" q2="Second chip?"}
```

```
::followups{q1="Run it" label="1:duur:~10 min; 2:nieuw" q2="Inspect first" d2="read-only, safe" q3="Cancel" }
```

```
::followups{kind="multi" title="Pick some" q1="Option A" q2="Option B" q3="Option C"}
```

```
::followups{kind="answer" title="Your call" q1="Deploy at 16:00?" q2="Tag v1.4.0?"}
```

## Why a plugin (and not a prompt/skill)

A skill can emit text; it cannot render interactive UI in the transcript, wire click→composer-submit, host a state machine per directive instance, subscribe to gateway events, or persist UI state across reload. This is transcript-directive rendering + session-scoped state — desktop-plugin territory.

## Files

- `plugin.js` / `desktop/plugin.js` — the entire renderer (single file, default export `{ id, register }`; the two copies are md5-identical, enforced by CI)
- `__init__.py` + `skills/followup-chips/` — the agent half: emit rules for every model on the server
- `demo.mp4` — 54 s demo, 1920×1080, English VO (contest entry); `demo-new.mp4` — theme-variant proof
- `thumbnail.png` — store tile; `showcase.png` — every variant in one page (demo/?portal=simulates shell accents); `screenshot-en.png` — store hero; `screenshot.png` — badges in a live Dutch conversation, `screenshot-answer.png`, `screenshot-running.png` — captured in the live redesigned shell

## For contributors: preview without Hermes, tests, CI

```sh
npm install
npm run dev        # playground: every variant, clickable, mock composer log
npm test           # headless suite (vitest + jsdom, SDK stubbed)
```

`npm run dev` serves `demo/` — plain chips, `title`, `dN`, `label` badges, `other`, `kind="multi"`, `kind="answer"` — showing exactly what would be sent. Append `?portal=blue` (or `green`/`violet`) to simulate the redesigned shell's accent the way the real app sets it. CI runs the suite on every push.

## Catalog entry (plugin-catalog/followup-chips.yaml)

The public listing lives in the Hermes catalog repo and pins one commit SHA; a release reaches the store only after a catalog PR is merged. The pinned tree ships `plugin.yaml` + `desktop/plugin.js`.

## Language policy

All docs, comments, commit messages and PR text in this repo are English; runtime strings (`q`/`title` values) are written by the emitting model in the language of the conversation. Keep it that way — the audience is global.

## Credits

Built by **@nuonrg** for the Hermes Agent Plugin Hackathon (Nous Research, Nov 2026).
