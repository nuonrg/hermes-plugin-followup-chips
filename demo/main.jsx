// Showcase: renders the REAL plugin.js against the SDK stub, one block per
// feature — this page doubles as the store-listing screenshot source. The
// stub's composer log is the source of truth for what would be sent — no prop
// mutation, one React root, created once.
import { useState, useEffect, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'

import plugin from '../plugin.js'
import { lastSubmission } from '../test/sdk-stub.js'

// Register once; the plugin pushes its transcript-directive contribution here.
const contributions = []
// Working storage so carry="1" actually finds the previous block's chips.
const store = new Map()
plugin.register({
  onEvent() {},
  register(c) {
    contributions.push(c)
  },
  storage: {
    get: (key, fallback) => (store.has(key) ? store.get(key) : fallback),
    set: (key, value) => store.set(key, value),
  },
})
const renderDirective = contributions[0].data.render

const variants = [
  [
    'Complete kit — title, badges, subtitles, free-text row',
    {
      title: 'Release v1.4.0 — next step?',
      q1: 'Ship it: push + tag',
      label: '1:best:recommended; 2:duur:~10 min; 4:risk:rewrites history; 5:nieuw',
      d1: 'CI publishes the GitHub release',
      q2: 'Watch the pipeline',
      d2: 'slow but hands-off',
      q3: 'Bump the version first',
      q4: 'Force-push over history',
      d4: 'affects everyone',
      q5: 'What did I just install?',
      other: 'true',
      otherLabel: 'Type your own…',
    },
  ],
  ['Plain chips — one click sends the question', { q1: 'Ship this?', q2: 'Add tests first?', q3: 'Write a demo?' }],
  [
    'kind="multi" — tick several, send once',
    { kind: 'multi', title: 'Pick what to clean up', q1: 'Old branches', q2: 'Stale screenshots', q3: 'Scratch files' },
  ],
  ['kind="answer" — one reply field per item', { kind: 'answer', title: 'Your call', q1: 'Deploy at 16:00?', q2: 'Tag v1.4.0?' }],
  ['carry="1" — re-offers the previous block’s unanswered chips', { carry: '1', title: 'Anything still open?', q1: 'Run the test suite again' }],
]

function App() {
  const [log, setLog] = useState('— nothing yet —')
  useEffect(function subscribe() {
    const timer = setInterval(function () {
      const last = lastSubmission()
      setLog(last && last.text ? last.text : '— nothing yet —')
    }, 300)
    return function () {
      clearInterval(timer)
    }
  }, [])

    const blocks = variants.map(function ([label, attrs], i) {
    return h('section', { key: label, style: { padding: '8px 12px' } }, [
      h('h2', { key: 'h' }, label),
      renderDirective({ attrs, source: label, sessionId: 'demo' }),
    ])
  })

  return h('div', null, [
    h('h1', { key: 'title' }, 'followup-chips showcase'),
    h('p', { key: 'intro' }, 'Every variant, rendered by the real plugin.js — click anything; what the composer receives is logged below.'),
    ...blocks,
    h('h2', { key: 'logH' }, 'Composer received'),
    // Text only via React — no raw HTML, no injection surface.
    h('pre', { key: 'log', className: 'sent' }, log),
  ])
}

createRoot(document.getElementById('root')).render(h(App))
