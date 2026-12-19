"""Outbound reply transform for the ``::followups`` directive (agent half).

Two deterministic jobs, both model-error and channel shaped, run through the
gateway's ``transform_llm_output`` hook BEFORE a reply is delivered/persisted:

1. **Repair** — models sometimes close the brace before ALL attributes are
   written (``::followups{q1="..."} label="1:nieuw"`` or even ``... label="x"}``).
   The desktop parser's body never contains braces, so the stray pairs would
   leak as raw text under the chips. Fold them back into the brace body here,
   so the repair holds on EVERY surface (desktop, tests, stored transcript),
   without an upstream parser change.
2. **Text render** — only the desktop app draws chips. On every other platform
   (Telegram, WhatsApp, Discord, cron, TUI, CLI...) the directive would arrive
   as raw directive text; render it as a plain numbered list instead.

Fail-safe by construction: any reply without a well-formed ``::followups{...}``
body, or any unexpected shape, returns unchanged. The repair fires only on the
plugin's own directive name, so nobody else's text is ever touched.
"""

from __future__ import annotations

import re

# The one directive this plugin claims. Body excludes braces by design (same
# bound as the desktop parser's SEGMENT_RE); the 2048 cap is enforced by the
# parser, not re-imposed here — we only move text around the closing brace.
_DIRECTIVE_RE = re.compile(r"::followups\{([^{}]*)\}")

# Stray closing braces and `key="value"` pairs glued after a directive, in any
# order: the model can close early, add attributes, then close again
# (`... q3="x"} label="1:n"}}`, `...}} label="1:n"`).
_BRACE_RUN = r"(?:\s*}+)+"
_ATTR_PAIR = r'\s+[a-zA-Z][A-Za-z0-9_-]*="[^"]*"'
_TRAILING_ATTRS_RE = re.compile(
    rf"((?:{_BRACE_RUN})?(?:{_ATTR_PAIR})+(?:{_BRACE_RUN})?|{_BRACE_RUN})"
)

# `key="value"` pair inside a brace body.
_ATTR_RE = re.compile(r'([a-zA-Z][A-Za-z0-9_-]*)="([^"]*)"')

_QNUM_RE = re.compile(r"q(\d+)\Z")

# Platforms that render chips themselves. Everything else gets the text form.
_RENDER_CHIPS_PLATFORMS = frozenset({"desktop"})


def _fold_trailing(text: str) -> tuple[str, int]:
    """Fold `"key"="value"` pairs stranded after a directive's `}` back into
    the brace body. Returns (repaired_text, n_repairs)."""
    repairs = 0
    parts: list[str] = []
    pos = 0
    for m in _DIRECTIVE_RE.finditer(text):
        trail = _TRAILING_ATTRS_RE.match(text, m.end())
        if not trail:
            continue
        # Rebuild the pairs instead of stripping braces by hand: a brace can
        # sit before, between or after attributes, and never inside a value.
        attrs = " ".join(f'{k}="{v}"' for k, v in _ATTR_RE.findall(trail.group(1)))
        body = m.group(1)
        joined = f"{body} {attrs}".strip()
        parts.append(text[pos:m.start()])
        parts.append(f"::followups{{{joined}}}")
        pos = trail.end()
        repairs += 1
    if not repairs:
        return text, 0
    parts.append(text[pos:])
    return "".join(parts), repairs


def _parse_attrs(body: str) -> dict[str, str]:
    return {k.lower(): v for k, v in _ATTR_RE.findall(body)}


def _render_text(body: str) -> str:
    """Plain-text form of a directive for platforms without a chip renderer.
    Display-only attributes (dN, label, risky) drop out — they were never part
    of the sent text anyway."""
    attrs = _parse_attrs(body)
    questions: list[tuple[int, str]] = []
    for key, value in attrs.items():
        m = _QNUM_RE.match(key)
        if m:
            questions.append((int(m.group(1)), value))
    if not questions:
        return ""
    questions.sort()
    lines: list[str] = []
    title = attrs.get("title")
    if title:
        lines.append(title)
    lines.extend(f"{i}. {value}" for i, value in questions)
    return "\n".join(lines)


def transform_reply(text: str | None, platform: str = "", mobile: bool = False) -> str | None:
    """The outbound guard. Returns the rewritten reply, or None to leave it
    exactly as emitted (the hook's no-change signal).

    ``mobile`` marks a turn submitted from a mobile app client (per-turn fact
    from ``ctx.turn_client()``, kind ``mobile``): even on a desktop-origin
    session, the person who typed the turn reads it on a phone that cannot
    draw chips, so the reply gets the text form too.
    """
    if not text or "::followups{" not in text:
        return None
    repaired, _ = _fold_trailing(text)
    if platform in _RENDER_CHIPS_PLATFORMS and not mobile:
        # Desktop renders chips: the repair alone may change the text.
        return repaired if repaired != text else None
    # No chip renderer here: replace every directive with its text form.
    # A directive without questions renders empty -> keep it raw, never blank
    # out the reply.
    rendered = _DIRECTIVE_RE.sub(lambda m: _render_text(m.group(1)) or m.group(0), repaired)
    if rendered == repaired:
        return None  # e.g. no qN found at all: leave the raw text as-is
    return rendered
