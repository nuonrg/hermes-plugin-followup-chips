"""Tests for the 1.4.2 outbound guard (stdlib unittest, no deps).

Run: python3 -m unittest discover tests
"""

from __future__ import annotations

import time
import unittest

from outbound import transform_reply

CLEAN = 'Antwoord.\n\n::followups{q1="Optie A?" q2="Optie B?" other="true"}'


class TestNoTouch(unittest.TestCase):
    def test_plain_text_untouched(self):
        self.assertIsNone(transform_reply("Helemaal geen directive.", platform="telegram"))

    def test_clean_directive_desktop_passthrough(self):
        self.assertIsNone(transform_reply(CLEAN, platform="desktop"))

    def test_empty(self):
        self.assertIsNone(transform_reply("", platform="desktop"))
        self.assertIsNone(transform_reply(None, platform="telegram"))

    def test_unclosed_brace_not_touched(self):
        # No closing brace at all: the parser already shows it as text;
        # inventing a repair here could eat prose.
        self.assertIsNone(transform_reply('::followups{q1="a"', platform="telegram"))


class TestRepair(unittest.TestCase):
    def test_early_close_label_outside(self):
        text = 'X\n::followups{q1="a?" q2="b?"} label="1:duur:~10 min"'
        out = transform_reply(text, platform="desktop")
        self.assertEqual(out, 'X\n::followups{q1="a?" q2="b?" label="1:duur:~10 min"}')

    def test_early_close_with_stray_closing_brace(self):
        text = '::followups{q1="a?"} label="2:nieuw"}'
        out = transform_reply(text, platform="desktop")
        self.assertEqual(out, '::followups{q1="a?" label="2:nieuw"}')

    def test_multiple_stray_pairs(self):
        text = '::followups{q1="a?"} q2="b?" other="true"}'
        out = transform_reply(text, platform="desktop")
        self.assertEqual(out, '::followups{q1="a?" q2="b?" other="true"}')

    def test_prose_after_stray_attrs_survives(self):
        # The contract says nothing follows the directive line; if a model
        # writes prose anyway, the repair must not eat it.
        text = '::followups{q1="a?"} label="1:x"\n\nNaschrift.'
        out = transform_reply(text, platform="desktop")
        self.assertIn('::followups{q1="a?" label="1:x"}', out)
        self.assertIn("Naschrift.", out)

    def test_colon_inside_attr_value(self):
        text = '::followups{q1="a?"} d1="over 1:30 uur"'
        out = transform_reply(text, platform="desktop")
        self.assertEqual(out, '::followups{q1="a?" d1="over 1:30 uur"}')

    def test_double_closing_brace(self):
        # Live case (local-316ee909, 16-12): model emitted `...q3="..."}}`.
        text = 'X\n::followups{q1="a?" q2="b?" q3="c?"}}'
        out = transform_reply(text, platform="desktop")
        self.assertEqual(out, 'X\n::followups{q1="a?" q2="b?" q3="c?"}')

    def test_multiple_stray_braces(self):
        text = '::followups{q1="a?"}}}'
        out = transform_reply(text, platform="desktop")
        self.assertEqual(out, '::followups{q1="a?"}')

    def test_stray_brace_with_space(self):
        text = '::followups{q1="a?"} }'
        out = transform_reply(text, platform="desktop")
        self.assertEqual(out, '::followups{q1="a?"}')

    def test_braces_on_both_sides_of_stray_attributes(self):
        for text in (
            '::followups{q1="a?"} label="1:n"}}',
            '::followups{q1="a?"}} label="1:n"',
            '::followups{q1="a?"}} label="1:n"}}',
        ):
            with self.subTest(text=text):
                self.assertEqual(
                    transform_reply(text, platform="desktop"),
                    '::followups{q1="a?" label="1:n"}',
                )
        self.assertEqual(
            transform_reply('::followups{q1="a?"} } }', platform="desktop"),
            '::followups{q1="a?"}',
        )

    def test_long_brace_run_no_attribute_is_fast(self):
        # A long run of closing braces with no attribute after it must fold
        # to one brace in linear time (the old `(?:\s*}+)+` backtracked
        # exponentially: 24 braces ~1.4s, 30+ over a minute).
        text = '::followups{q1="a?"}' + "}" * 5000
        start = time.perf_counter()
        out = transform_reply(text, platform="desktop")
        elapsed = time.perf_counter() - start
        self.assertEqual(out, '::followups{q1="a?"}')
        self.assertLess(elapsed, 0.5)

    def test_desktop_session_with_mobile_turn_renders_list(self):
        # A phone tap on a desktop-origin session: renderer present, but the
        # person reading cannot see chips -> text form wins (1.4.5).
        text = 'X\n::followups{q1="a?" q2="b?"}'
        out = transform_reply(text, platform="desktop", mobile=True)
        self.assertEqual(out, "X\n1. a?\n2. b?")

    def test_desktop_without_mobile_still_passthrough(self):
        text = '::followups{q1="a?" q2="b?"}'
        self.assertIsNone(transform_reply(text, platform="desktop", mobile=False))

    def test_mobile_flag_on_text_platform_unchanged(self):
        text = '::followups{q1="a?"}'
        out = transform_reply(text, platform="telegram", mobile=True)
        self.assertEqual(out, "1. a?")


class TestTextRender(unittest.TestCase):
    def test_telegram_renders_numbered_list(self):
        out = transform_reply(CLEAN, platform="telegram")
        self.assertEqual(out, "Antwoord.\n\n1. Optie A?\n2. Optie B?")

    def test_title_kept_badges_and_dn_dropped(self):
        text = '::followups{title="Volgende stappen" q1="A?" q2="B?" label="1:duur:x" d1="sub"}'
        out = transform_reply(text, platform="discord")
        self.assertEqual(out, "Volgende stappen\n1. A?\n2. B?")

    def test_out_of_order_qnumbers_sort(self):
        text = '::followups{q2="Tweede?" q1="Eerste?"}'
        out = transform_reply(text, platform="whatsapp")
        self.assertEqual(out, "1. Eerste?\n2. Tweede?")

    def test_cron_and_unknown_platform_render(self):
        for platform in ("cron", "tui", "", "signal"):
            out = transform_reply(CLEAN, platform=platform)
            self.assertEqual(out, "Antwoord.\n\n1. Optie A?\n2. Optie B?", platform)

    def test_repair_then_render(self):
        text = '::followups{q1="a?"} q2="b?" title="Keuzes"}'
        out = transform_reply(text, platform="telegram")
        self.assertEqual(out, "Keuzes\n1. a?\n2. b?")

    def test_directive_without_questions_left_as_is(self):
        # No qN at all: never blank out the reply, leave the raw text alone.
        self.assertIsNone(transform_reply("::followups{title=" '"only a title"}', platform="telegram"))


class TestRegister(unittest.TestCase):
    def test_register_wires_hook_and_section(self):
        class Ctx:
            def __init__(self):
                self.hooks = []
                self.sections = []

            def register_skill(self, *a, **k):
                pass

            def register_system_prompt_section(self, name, body):
                self.sections.append(name)

            def register_hook(self, name, cb, **k):
                self.hooks.append((name, cb))

        import __init__ as pkg  # package dir on sys.path when run via unittest

        ctx = Ctx()
        pkg.register(ctx)
        self.assertIn("followup-chips.emit", ctx.sections)
        self.assertEqual([n for n, _ in ctx.hooks], ["transform_llm_output"])
        cb = ctx.hooks[0][1]
        self.assertIsNone(cb())  # fail-safe with an empty payload
        self.assertEqual(
            cb(response_text=CLEAN, platform="telegram"),
            "Antwoord.\n\n1. Optie A?\n2. Optie B?",
        )


if __name__ == "__main__":
    unittest.main()
