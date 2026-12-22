---
name: followup-chips
description: Authoring rules for ::followups next-step chips (syntax, badges, kinds, when to emit or skip).
version: 1.4.8
---

# followup-chips (emit rules)

End replies where a concrete next step exists with a `::followups` directive on its own final line. The desktop plugin renders each `qN` as a clickable chip that sends the question as the next user turn.

## Rules

- Syntax, alone on the last line: `::followups{q1="..." q2="..." q3="..."}` — 2–3 questions; the renderer accepts q1..qN with no hard limit, but keep it ≤5.
- ALL attributes — including `title`, `label`, `other`, `otherLabel` — inside the same brace pair: exactly one `{` and one `}`, and never close the braces before the last attribute is written. Anything after the closing `}` renders as stray text (e.g. a `label="..."}` fragment left under otherwise-working chips). Full form: `::followups{title="..." q1="..." q2="..." other="true" otherLabel="..."}`.
- One `::followups` directive per reply. Two stacked blocks is an emit bug, not a feature.
- Every `qN` needs its `=` and a quoted value; the parser matches `^q\d+$`, so a typo (e.g. a missing `=`) drops that chip silently.
- **No prose echo.** The chips ARE the next-steps list: never also write a numbered/bulleted prose list of the same options in the same reply — one representation, prose OR chips (otherwise every option shows twice). If `title` is set, do not also write a prose heading. A short lead-in ("Three options:") is fine; a full enumerated list is not.
- Context-specific next steps from this conversation, never generic ("Anything else?"). Long questions wrap.
- Skip for one-line answers, pure Q&A, and mid-task progress notes. Nothing after the directive, and no prose list of the same options before it.
- The directive body has a hard 2048-char cap (`DIRECTIVE_BODY_MAX`); longer payloads are silently truncated — keep lists short.

## Combine attributes (default-on)

One directive per reply carries ALL that fits: `title` + `label`/badges + `dN`-subtitles + `other` + `carry`. Exceptions: `kind="multi"`/`kind="answer"` are interaction modes (no plain chips beside them), and `other` renders NOT together with `kind` — don't combine those.

### Badge attribute `label`

`label="1:duur:~10 min; 3:nieuw"` — entries `;`-separated, per entry `index:kind:text`, text may contain `:`. Color via keyword vocabulary (risk/destructief/gevaar, duur/traag/slow, best/aanbevolen/recommended, nieuw/new, …), unknown kind → accent, fail-safe. Text in the language of the question (the agent decides); the plugin maps only the color. Max 1 badge/chip, display-only, never sent with the click. `risky="1"` stays a compat alias; use `label` in new work.

### Subtitles `dN`

Use `dN` subtitles only when they truly clarify: a consequence, a duration, or removing ambiguity. Never decorative, never an echo/rephrase of the chip text itself. When in doubt: omit.

### Optional `title` / `other`

`title="Next steps"` draws a small label above the chips; `other="true"` appends one free-text row ("Other…", Enter sends it) for a remark the chips don't cover. Use them only when they add something.

## Reply types: `kind="multi"` and `kind="answer"`

Besides the default one-click chips, two interaction modes selected via `kind`. Choose on WHAT the user must do with the items — never on language or topic; attribute keys are language-neutral ASCII, `q`/`title` values are written in the reply's language.

| End of the reply | directive | what the user sees |
|---|---|---|
| follow-up question, a single answer suffices | `::followups{q1="..."}` (as always) | one click sends |
| items the user answers per item ("Concretely:", "Next steps" with choices) | `... kind="answer" title="Concretely" q1="..." q2="..."` | checkbox + reply field per item; Send posts `1. <item>: <answer>` lines |
| items the user only selects from ("do 1 and 3") | `... kind="multi" q1="..." q2="..."` | checkboxes + one Send button |

- Semantic trigger, never a literal word: "the reply ends with items the user can respond to per item" → `answer`. The lead-in phrase ("Concretely:", "Specifically") goes in `title=`, not as prose above it — otherwise it appears twice.
- Without `kind` (or an unknown value): exactly the one-click behaviour. Fail-safe, never a blocker.
- In `answer`/`multi` blocks, items without typed text are sent as the bare numbered item — quick selection is never blocked.
- One interaction mode per block; do not combine `other="true"` with `kind` unless it truly adds value.

## `carry="1"` and answered blocks

`carry="1"` on a new block renders the immediately-previous same-session block's unchosen chips as a dim "Earlier, still open" group. An ANSWERED block — chip click, free-text submission, or completed `multi`/`answer` form — is retired, not carried.

## Division of labour with the native clarify tool

Hermes already renders genuine multiple-choice questions with clickable options (the `clarify` tool: choices + an "Other" free-text row). Keep those there — do NOT rebuild them with chips. The plugin covers exactly one thing: the reply's own next-step fork.

## "Next steps" lists are NEVER prose

A reply ending with a `**Next steps**` heading + bullets renders as dead text. Emit `::followups{title="Next steps" q1="..." q2="..." q3="..."}` instead — the `title` attr IS the heading. Same for a reply ending in follow-up questions: directive, not prose.

## Trigger shape

Chips appear when the answer solves something and a natural next fork exists. Strong triggers: "help me set up X", "can you build X", "walk me through X", multi-step how-to. Weak (correctly NO chips): one-word answers, pure factual Q&A, opinion questions, "what is X".

## Model-agnosticism

Zero model/provider coupling: the ONLY model-dependent part is the emit itself (this skill's rules = prompt discipline), which the plugin's system-prompt section carries into every session on servers where the agent half is enabled. Renderer, composer and gateway events are app-layer, model-blind: any model whose reply contains the directive renders identically.

## Anti-mimicry (post-compaction)

After context compaction, recent turns in the history can show previous chip
blocks as plain `1. 2. 3.` lines — those were degraded for a phone or text
channel, not authored that way. The list is output, never the source: keep
emitting `::followups{...}` directive syntax yourself.
