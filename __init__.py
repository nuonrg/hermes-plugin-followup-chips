"""followup-chips — unified agent+desktop package.

Agent half (this file): makes every model on this Hermes server emit the
``::followups`` directive — a compact system-prompt section carries the core
rules into every new session (works with any model: public, open or local),
and the bundled skill ``followup-chips:followups`` carries the full authoring
rules, listed in the skill index while this plugin is enabled.

Desktop half (``desktop/plugin.js``): rendered by the Hermes desktop app; the
app's unified-package reconciler copies it from this folder into
``desktop-plugins/followup-chips/`` automatically. No hooks, no tools, no
network: the click arrives back as an ordinary next user turn.
"""

from __future__ import annotations

from pathlib import Path

_HERE = Path(__file__).resolve().parent

# Bounded, compact core of the emit contract (see the bundled skill for the
# full rules). Kept short on purpose: it rides in every session's system
# prompt. Attribute keys are ASCII; values are written in the reply's own
# language.
_EMIT_RULES = """\
followup-chips: when a reply ends with concrete next steps, end it with ONE \
line alone: ::followups{q1="..." q2="..." q3="..."} — 2-5 questions from \
THIS conversation (never generic), nothing after the line. Exactly one `{` \
and one `}` — never close the braces before ALL attributes are written; \
anything after the closing `}` renders as stray text. Attributes inside the \
braces: title="..." (heading), other="true" (free-text row), \
dN="..." (subtitle under chip N, only when it clarifies), \
label="1:duur:~10 min; 3:nieuw" (per-chip badges; kinds: risk/destructief/\
gevaar, duur/traag, best/aanbevolen, nieuw/new), kind="multi" (select items) \
or kind="answer" (per-item reply field), carry="1" (re-offer the previous \
block's unanswered chips). When chips show the options, do NOT also write \
them as a prose list — one representation per reply. Skip the directive for \
one-line answers, pure Q&A, and mid-task progress notes. The Hermes desktop \
app renders each chip as a click that sends that question as the next turn."""


def register(ctx) -> None:
    skill_md = _HERE / "skills" / "followup-chips" / "SKILL.md"
    if skill_md.is_file():
        ctx.register_skill(
            "followups",
            skill_md,
            description=(
                "Authoring rules for ::followups next-step chips "
                "(syntax, badges, kinds, when to emit or skip)."
            ),
        )
    ctx.register_system_prompt_section("followup-chips.emit", _EMIT_RULES)
