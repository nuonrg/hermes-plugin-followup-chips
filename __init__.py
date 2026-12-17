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

Outbound guard (``transform_llm_output`` hook, 1.4.2): repairs the known
early-brace model error on every platform and renders the directive as a
plain numbered list on platforms without a chip renderer (Telegram, WhatsApp,
Discord, cron, TUI, CLI...). Desktop replies pass through unchanged unless a
repair was needed. Fail-safe: anything without a well-formed directive is
never touched.
"""

from __future__ import annotations

import logging
from pathlib import Path

try:  # loaded as a package (normal plugin-loader path)
    from .outbound import transform_reply
except ImportError:  # module loaded without a package context — plain import
    from outbound import transform_reply  # type: ignore[no-redef]

logger = logging.getLogger(__name__)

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
them as a prose list — one representation per reply. After history \
compaction earlier chip blocks may read as plain `1. 2. 3.` lines — never \
mimic that; emit this directive syntax itself. Skip the directive for \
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

    # Visibility while the mobile path settles: log each distinct turn_client
    # kind seen on a chips-rendering session once (rare values, low volume).
    _seen_clients: set = set()

    def _turn_client() -> dict | None:
        try:
            return ctx.turn_client() if hasattr(ctx, "turn_client") else None
        except Exception:  # noqa: BLE001 - detection is best-effort
            return None

    def _is_mobile_turn(client, platform: str) -> bool:
        """turn_client() is the label the submitting connection announced —
        a per-TURN fact, so the same session served by the desktop renderer
        can answer a phone tap with the text form. kind 'mobile' is the
        declared signal; name hints catch apps that send no kind."""
        if not isinstance(client, dict):
            return False
        if platform in ("desktop", "local", ""):
            key = repr(sorted(client.items()))
            if key not in _seen_clients:
                _seen_clients.add(key)
                logger.info("followup-chips: turn_client seen on a %s turn: %r", platform, client)
        if str(client.get("kind", "")).lower() == "mobile":
            return True
        name = str(client.get("name", "")).lower()
        return any(h in name for h in ("android", "ios", "iphone", "ipad"))

    def _on_llm_output(*, response_text: str = "", platform: str = "", **_rest) -> str | None:
        # Fail-safe: an unexpected payload shape or internal error must never
        # swallow the user's reply — log once, deliver the original text.
        try:
            client = _turn_client()
            kind = str(client.get("kind", "")).lower() if isinstance(client, dict) else ""
            # A renderer-backed submitter (the desktop app itself, or a hosted
            # webapp) gets the chip form whatever platform label the pipeline
            # carries — the declared client outranks the label.
            effective = "desktop" if kind in ("desktop", "webapp") else platform
            out = transform_reply(response_text, platform=effective,
                                  mobile=_is_mobile_turn(client, platform))
            if out is not None:
                # A list was rendered — record why, so a misclassification is
                # one log line away (a wrong list on desktop is worse than a
                # raw brace on the phone).
                logger.info("followup-chips: degraded to list — platform=%r client=%r", platform, client)
            return out
        except Exception:  # noqa: BLE001 - the reply outranks the guard
            logger.warning("followup-chips: outbound transform failed", exc_info=True)
            return None

    ctx.register_hook("transform_llm_output", _on_llm_output)
