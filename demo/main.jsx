// Playground: renders the REAL plugin.js against the SDK stub, one block per
// variant. The stub's composer log is the source of truth for what would be
// sent — no prop mutation, one React root, created once.
import { useState, useEffect, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'

import plugin from '../plugin.js'
import { lastSubmission } from '../test/sdk-stub.js'

// Register once; the plugin pushes its transcript-directive contribution here.
const contributions = []
plugin.register({
  onEvent() {},
  register(c) {
    contributions.push(c)
  },
  storage: { get: () => ({}), set: () => {} },
})
const renderDirective = contributions[0].data.render

const variants = [
  ['Combined: title + badge + subtitle + free field', { title: 'Release 1.3.0', q1: 'Force-push release branch', label: '1:duur:herschrijft history', d1: 'kan refs van anderen wijzigen', q2: 'Gewone push', q3: 'Eerst de diff zien', other: 'true', otherlabel: 'Something else…' }],
  ['Default chips (one click sends)', { q1: 'Ship this?', q2: 'Add tests first?', q3: 'Write a demo?' }],
  ['kind="multi" — select several', { kind: 'multi', q1: 'Refactor the parser', q2: 'Bump the pin', q3: 'Leave it' }],
  ['kind="answer" — reply per item', { kind: 'answer', title: 'Concretely', q1: 'Deploy at 16:00?', q2: 'Tag v1.3.0?' }],
  ['carry="1" — vorige onbeantwoorde chips', { q1: 'Nog een laatste check?', carry: '1' }],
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

  const themes = ['theme-blue', 'theme-silver', 'theme-green']
  const blocks = variants.map(function ([label, attrs], i) {
    return h('section', { key: label, className: themes[i % 3], style: { padding: '8px 12px' } }, [
      h('h2', { key: 'h' }, label),
      renderDirective({ attrs, source: label, sessionId: 'demo' }),
    ])
  })

  return h('div', null, [
    h('h1', { key: 'title' }, 'followup-chips playground'),
    h('p', { key: 'intro' }, 'Click anything. What the composer receives is logged below. This is the real plugin.js — Hermes not required.'),
    ...blocks,
    h('h2', { key: 'logH' }, 'Composer received'),
    // Text only via React — no raw HTML, no injection surface.
    h('pre', { key: 'log', className: 'sent' }, log),
  ])
}

createRoot(document.getElementById('root')).render(h(App))
