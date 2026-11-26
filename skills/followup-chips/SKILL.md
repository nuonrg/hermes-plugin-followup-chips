---
name: followup-chips
description: Next-step chips for Hermes desktop replies.
version: 1.3.0
---

# followup-chips

End replies where a concrete next step exists with a `::followups` directive on its own final line. The desktop plugin (desktop-plugins/followup-chips/plugin.js) renders each `qN` as a clickable chip that sends the question as the next user turn.

## Rules

- Syntax, alone on the last line: `::followups{q1="..." q2="..." q3="..."}` — 2–3 questions; the renderer accepts q1..qN with no hard limit, but keep it ≤5.
- ALL attributes — including `title`, `other`, `otherLabel` — inside the same brace pair. Anything after the closing `}` becomes prose (visible as a literal `other=...` text). Full form: `::followups{title="..." q1="..." q2="..." other="true" otherLabel="..."}`.
- One `::followups` directive per reply. Two stacked blocks is an emit bug, not a plugin feature.
- **No prose echo.** The chips ARE the next-steps list: never also write a numbered/bulleted prose list of the same options in the same reply - one representation, prose OR chips, never both (every option then shows twice). If `title` is set, do not also write a prose heading. A short lead-in ("Three options:") is fine; a full enumerated list is not.

### Default-on: combineer attributen (1.3.0)
Eén directive per reply draagt ALLES wat past: `title` + `label`/badges + `dN`-subtitels + `other` + `carry`. De losse demo's waren een testmatrix, geen productmodi. Uitzonderingen: `kind="multi"`/`kind="answer"` zijn interactiemodi (geen plain-chips ernaast) en `other` rendert NIET samen met `kind` (`if (free && !kind)`) — combineer die dus niet.

### Badge-attribuut `label` (1.3.0)
`label="1:duur:~10 min; 3:nieuw"` — entries `;`-gescheiden, per entry `index:kind:tekst`, tekst mag `:` bevatten. Kleur via keyword-vocabulaire (risk/destructief/duur/traag/best/aanbevolen/nieuw/new/...), onbekend kind → accent, faalveilig. Tekst in de taal van de vraag (agent bepaalt), plugin mapt alleen kleur. Max 1 badge/chip, display-only, nooit meegeklikt. `risky="1"` blijft compat-alias; gebruik `label` in nieuw werk.

### Subtitle-use rule (dN)
Gebruik `dN`-subtitels alléén als ze écht verduidelijken: consequentie, tijdsduur of het opheffen van ambiguïteit. Nooit decoratief, nooit een echo/herformulering van de chip-tekst zelf. Bij twijfel: weglaten.
- Optional attrs, both opt-in: `title="Next steps"` draws a small label above the chips, `other="true"` appends one free-text row ("Other…", Enter sends it) for a remark the chips don't cover. Use them only when they add something.
- Context-specific next steps from this conversation, never generic ("Anything else?"). Long questions wrap.
- Skip for one-line answers, pure Q&A, and mid-task progress notes. Nothing after the directive, and no prose list of the same options before it.

## Reply types: kind="multi" and kind="answer" (v1.2.0)

Besides the default one-click chips, the plugin supports two interaction modes selected via the `kind` attribute. Choose based on WHAT the user must do with the items — never on language or topic; the attribute keys are language-neutral ASCII and `q`/`title` values are written in the language of the reply.

| End of the reply | directive | what the user sees |
|---|---|---|
| follow-up question, a single answer suffices | `::followups{q1="…"}` (as always) | one click sends |
| items the user answers per item ("Concretely:", "Next steps" with choices) | `… kind="answer" title="Concretely" q1="…" q2="…"` | checkbox + reply field per item; Send posts `1. <item>: <answer>` lines |
| items the user only selects from ("do 1 and 3") | `… kind="multi" q1="…" q2="…"` | checkboxes + one Send button |

Rules:

- Semantic trigger, never a literal word: "the reply ends with items the user can respond to per item" → `answer`. The lead-in phrase ("Concretely:", "Specifically") goes in `title=`, not as prose above it — otherwise it appears twice.
- Without `kind` (or an unknown value): exactly the old one-click behaviour. Fail-safe, never a blocker.
- In `answer`/`multi` blocks, items without typed text are sent as the bare numbered item — quick selection is never blocked.
- Keep items short: the directive body has a hard 2048-char limit (`DIRECTIVE_BODY_MAX`); longer lists are silently truncated.
- One interaction mode per block; do not combine `other="true"` with `kind` unless it truly adds value.

## "Next steps" lists are NEVER prose

A reply that ends with a next-steps list (a `**Next steps**` heading + bullets) renders as dead text — the plugin only draws directives. Emit instead:

`::followups{title="Next steps" q1="…" q2="…" q3="…"}`

The `title` attr IS the heading, and each item becomes a clickable option. Same for a reply that ends in follow-up questions: directive, not prose.

## Division of labour with the native clarify tool

Hermes already renders genuine multiple-choice questions with clickable options (the `clarify` tool: choices + an "Other" free-text row). Keep those there — do NOT rebuild them in the plugin. The plugin covers exactly one thing: the reply's own next-step fork. That keeps it single-directive and unbloated.

## Layout (fixed in plugin.js, do not re-tweak)

Chips stack vertically, left-aligned, `fit-content` width, wrap on long text, no ellipsis truncation. Corner radius follows the app theme token: `var(--radius-md, 12px)` on chips/carry/inputs and `calc(var(--radius-md, 12px) + 0.125rem)` on the arc wrapper — NEVER a hardcoded `12px`, or the plugin looks off in any theme whose `--radius-scalar` differs. Badges/pills (RISKY) stay pill-shaped (`999px`), matching the app's own badges.

## Hover idiom (fixed in plugin.js)

Hover runs the Hermes `arc-border` travelling-light ring — TWO layers, exactly like the app's styles.css: `.fu-arc` masked-ring wrapper (inset -0.125rem, padding 0.078125rem, mask-composite xor) + `.fu-arc::before` 240% gradient translated by keyframes. NEVER merge both onto one pseudo: `inset` + `width:240%` on one element makes the ring pump large→small. Colors via `--arc-c1/c2` keyed to `--dt-primary`. Theme vars only.

## jsx runtime pitfall

See the `hermes-agent` skill's desktop-plugins reference: `jsx()`'s 3rd arg is the key, children go in `props.children`, never pass null props. The arc is pure CSS `.fu-chip::after` — no extra element.

## Choice state machine (fixed in plugin.js)

Click = chosen (✓, primary tint; others dim 72%) + running: arc spins until the session's `message.complete` gateway event (via ctx.onEvent) settles it to resting-chosen. `message.start` also settles stuck states. Never pass null as jsx props; children go in props.

## Per-block state keys

State key = `<sessionId>::<source>` — the render args' `source` (raw directive text) is the unique block id, exactly like the app keys directive instances. WITHOUT it, `chosen` leaks from one followups block into the next (looks pre-selected). Settle handlers prefix-match `sid::` across all groups.

## Single active arc

Only the MOST RECENT choice runs its arc (module `activeKey`; `setActive()` stops running on all other groups + re-emits so they re-render resting). Older blocks keep ✓ chosen style but never arc. Settle clears activeKey.

## Persistence

Choices survive reload via `ctx.storage` (sync, namespaced `hermes.plugin.<id>.*`): bind it in register, `storage.get('choices', {})` on hydrate, `persistChoice()` on every click. `running` is transient - never persisted. Verified: storage lands in Local Storage leveldb as `hermes.plugin.followup-chips.choices`.

## Trigger shape (test questions)

Chips appear when the answer solves something and a natural next fork exists. Strong triggers: "help me set up X", "can you build X", "walk me through X", multi-step how-to. Weak (correctly NO chips): one-word answers, pure factual Q&A, opinion questions, "what is X". Model test-recipe: fresh session + strong-trigger question; no directive after a strong answer = that model's emit discipline is the problem, not the plugin.

## Model-agnosticism — VERIFIED grok 4.7 (nov 12)

Zero model/provider coupling in the plugin: the ONLY model-dependent part is the directive emit (Rules section) = prompt discipline. Verified live: grok-4.7 emits ::followups on follow-up turns; first answer in a fresh session may skip it (no fork context yet) - correct per rules, not a bug. Renderer/composer/gateway events are app-layer, model-blind.

## Deployment (both halves, every profile)

Two independent halves: the plugin renders chips (user-side UI only — the agent never sees the click, it just arrives as the next user turn); the agent emits `::followups` only because THIS skill tells it to. Installing one without the other yields nothing. Each Hermes profile is its own install root, so cover `desktop-plugins/followup-chips/plugin.js` AND the skill copy in the root profile and in every `profiles/<name>/` on the host, then verify per copy by md5 (see the `hermes-agent` skill's desktop-plugins reference, "Profile fan-out"). `ctx.storage` choices are per-profile — expected, not a bug.

### Copying to the Windows render host

SSH into the Windows render host is intermittent — its sshd drops in and out of the network window, so a probe that succeeds once may time out on the next call. Do NOT loop on `ssh`/`scp`. Verify the transfer by md5 computed ON the Windows box (`Get-FileHash … -Algorithm MD5`), never by "the file exists on the Epyc". When the SSH window is closed, use the HTTP route instead: serve the built plugin from the Epyc and fetch it on Windows — a one-liner in PowerShell:

```powershell
New-Item -Force -ItemType Directory "$env:LOCALAPPDATA\hermes\desktop-plugins\followup-chips" | Out-Null
curl.exe -s -o "$env:LOCALAPPDATA\hermes\desktop-plugins\followup-chips\plugin.js" http://<epyc-ip>:<port>/plugin.js
(Get-FileHash "$env:LOCALAPPDATA\hermes\desktop-plugins\followup-chips\plugin.js" -Algorithm MD5).Hash
```

A remote `scp` path must be drive-letter-free (`%LOCALAPPDATA%/...`, no `C:`) or the colon breaks the path. After a verified copy, reload desktop plugins in the app.

The render host discovers plugin.js from SEVERAL locations (`desktop-plugins/<id>/`, `desktop-plugins/<repo>/`, `desktop-plugins/<repo>/desktop/`, `plugin-repos/<repo>/`, `plugin-repos/<repo>/desktop/`) and loads whichever it finds first — a stale copy in ANY of them silently shadows the new build, so a fresh install renders the old UI with no error. Write ALL of them and md5-verify EACH on the box before claiming the deploy landed.

## Contest film pipeline

See the `demo-video` skill for the reusable record → edge-tts VO → ffmpeg-montage pipeline and its pitfalls (window-rect gdigrab take, background recording job, ffprobe verify, scratch-prune warning). This plugin's contest film: 54s, window-only capture, en-US-AndrewNeural VO, 1920x1080 pillarbox. User X-handle: nuonrg.

## Catalog CI quirks (learned during submission)

New contributors: the `Repository guards` check wants a `contributors/emails/<email>` mapping file (one line: login) - add it ON the PR branch as an extra commit. The first push after a head-change may need a rebase; the bot may merge main into your branch (harmless). Fork PR checks sit at `action_required` until a maintainer approves workflows - just wait, optionally leave a polite PR comment pointing at the fix.

## git state pitfalls (the Windows host)

No global git config: pass `-c user.name/-c user.email` on every commit/rebase. A worktree rebase blocks `branch -f` - use `reset --hard <sha>`. The fork copy inside the scratch cache dies on scratch-prune; the plugin repo under %LOCALAPPDATA% persists.

## Parser lesson: attr names are lowercased

The desktop parser (`parseAttrs` in transcript-directives.ts) does `attrs[key.toLowerCase()]` — `otherLabel="x"` arrives as `otherlabel`. Attribute lookups in plugin.js must accept both spellings (`attrs.otherLabel || attrs.otherlabel`) or use the lowercase key directly. camelCase attrs fail silently as undefined, no error.

## Release gate (VERPLICHT): Wilco test ZELF eerst — niets naar GitHub vóór zijn groenlicht

Volgorde is hard: (1) alles lokaal klaarzetten (bump, hero, catalog-yaml als working-tree wijziging), (2) **stop en rapporteer** — geen push, geen tag, geen PR, (3) Wilco test op de render-host (alle varianten — plain/title/other/multi/answer — echo-prompt + klikcheck op de samengestelde string), (4) pas dan tag op die exacte commit (nooit verplaatsen), push, en pas daarna catalog-PR met pin op de getagde SHA.

- Een catalog-PR of zelfs een docs/asset-commit is óók publiceren: wacht op zijn expliciete "groenlicht". Vraagt hij om een branch/PR-voorstel, lever dan het voorstel + de exacte commando's, niet de uitvoering.
- Wordt hij halverwege onderbroken met "nog niets deployen": eerst `git status --short` en `git log --oneline origin/main..HEAD` in beide repo's tonen als bewijs dat er niets de deur uit is, dan pas verder praten.
- Headless CI/playground telt NIET als eindtest — die bewijst alleen string-compositie, niet de echte SDK/composer/theme.
- Catalog-yaml met oude SHA + nieuwe versie = inconsistency (404-end, verkeerde install); pin pas na verificatie. Geen PR openen met een ongeverifieerde pin.

## Tag hygiene: never move a published tag

A tag with a GitHub Release attached is immutable. A post-release fix = patch bump (1.1.0 stays; the fix becomes 1.1.1). The v1.1.0 tag was force-moved twice during that release — do not repeat that; release.sh runs tag/validate/release only after render verification.

## Release flow v2 (nov 2026)

Build host: the epyc box, project dir `~/projects/followup-chips/` — containing `hermes-plugin-followup-chips/` (this repo), `hermes-agent-catalog/` (shallow clone of upstream for the pin) and `release.sh` (bump → validate → push → catalog-branch → PR; gh lives in `~/.local/bin`, token via `gh auth login --with-token`). Windows stays the render/test host: after every release copy plugin.js to `%LOCALAPPDATA%/hermes/desktop-plugins/followup-chips/` + reload desktop plugins. v1.1.0: repo `6aff2a1`, pin-PR #157831 (clean single commit, MERGEABLE), tag `v1.1.0`. The fork's main lags upstream — release.sh therefore branches from upstream's `origin/main`, not the fork.

## Contest submission (Nov 2026) — MERGED 🎉

PR #154186 merged 12 Nov 10:59 UTC by Nous into main. The plugin is officially catalog-listed: plugin-catalog/followup-chips.yaml on main (pin 3e44fa9, maintainer nuonrg). Installable via `hermes plugins install followup-chips`; the docs page /docs/plugins/followup-chips is generated automatically. Repo: github.com/nuonrg/hermes-plugin-followup-chips. Contest result: pending.

## Store-listing presentatie (hero + catalog-yaml)

Zie `references/store-listing.md` voor de yaml-vorm, pin-regels en hero-recept.

Kern: **de hero moet de ECHTE werking tonen** — een render uit de draaiende Hermes-app met zichtbare chips (arc-state), nooit een witte playground-pagina of een nagemaakte mockup. Wilco verwerpt een hero zonder echte plugin-output. Screenshots en image-URLs pinnen op de release-**tag** (`.../raw.githubusercontent.com/<repo>/<tag>/...`), nooit op `main` — anders wijst de listing naar een veranderende boom.

Licentie & naam (staand besluit): **MIT houden** — catalogus-plugins zijn de facto MIT en relicenseren breekt bestaande installs; monetisatie ooit alleen via open-core/losse Pro of Sponsors, nooit via de plugin zelf (de listing is promotie). De plugin-`id` **nooit hernoemen**: die is install-naam, repo, pin en docs-URL — hernoemen orphaned bestaande installs. Een pakkende `title:` in de catalog-yaml mag wel, de id niet.

Concurrentie-ijkpunt: een nagemaakte plugin met meer installs/likes is een **distributie- en presentatie-probleem**, niet een functie-gat — antwoord met betere listing (echte hero + scherpe description) en unieke features, niet met een naam- of licentie-wijziging.

## Catalog repo layout (submission doc)

A pinned tree MUST have a `plugin.yaml` manifest (name/label/version/author/homepage/description/tags — cf hermes-official-plugins/accent-picker) + entrypoint at `desktop/plugin.js`. Validate first: `hermes plugins validate <dir> --install-deps`. The PR adds ONE file `plugin-catalog/<name>.yaml` to NousResearch/hermes-agent; fork+branch, never push directly.


## Display-only attrs: risky / dN, and carry-forward

- `risky="2 4"` — 1-based chip indices get an amber RISKY pill. Display-only: the click still sends the bare `qN`. Malformed values no-op silently.
- `dN="..."` — dim subtitle under chip N. Display-only, never part of the sent text.
- `carry="1"` on the NEW block renders the immediately-previous same-session block's unchosen chips as a dim "Earlier, still open" group; dismiss (✕) persists per prev-block+idx, and the block registry is pruned to the last 3 per session.
- Carry semantics to encode in tests: block N inherits from N−1 only, and every block leaves its OWN unchosen chips behind — so a carried group reappears under the following block. A fully-dismissed predecessor is the only way to get no group; assert on the specific dismissed chip disappearing, not on the group vanishing.

Harness details for these (shared ctx, unique source keys) live in `references/testing.md`.

### Authoring: qN-attributen exact
Parser matcht `q1..qN` via `^q\d+$`; een typo als `q2Gewone push` (vergeten `=`) verdwijnt Stil — de chip ontbreekt dan zomaar. Directive altijd checken op: elke `qN` heeft `=`, waarde tussen quotes.
