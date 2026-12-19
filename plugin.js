// followup-chips: clickable follow-up question chips inside the transcript.
// The agent ends a reply with a paragraph alone on its own line:
//   ::followups{q1="..." q2="..." q3="..."}
// Each qN renders as a chip; click sends it as the next user turn.
// Optional attrs: title="Vervolgstappen" (a small label above the chips, so a
// next-steps list needs no prose heading) and other="true" (appends one
// free-text row for a remark the chips don't cover — same door as a chip).
import { TRANSCRIPT_DIRECTIVE_AREA, host } from '@hermes/plugin-sdk'
import { useState, useEffect, useRef } from 'react'
import { jsx } from 'react/jsx-runtime'

function ensureArcStyle() {
  if (typeof document === 'undefined' || document.getElementById('followup-chips-arc-style')) return
  const style = document.createElement('style')
  style.id = 'followup-chips-arc-style'
  /* Mirrors the app's .arc-border pair: a masked ring wrapper (.fu-arc) plus a
     240% gradient ::before translated by keyframes. Two layers, never merged —
     merging puts inset and width:240% on one element and the ring pumps. */
  style.textContent = [
    '@keyframes fu-arc-border{0%{transform:translate(0,0)}100%{transform:translate(-50%,-50%)}}',
    '.fu-chip{position:relative}',
    '.fu-chip .fu-arc{pointer-events:none;position:absolute;overflow:hidden;',
    'border-radius:calc(var(--radius-md, 12px) + 0.125rem);inset:-0.125rem;padding:0.078125rem;',
    'opacity:0;transition:opacity 160ms ease;',
    /* arc-c0/c1/c2 come from the block root via inheritance (runtime-resolved
       accent); declaring them here on .fu-arc would beat the inherited value. */
    '--arc-c0:var(--arc-c0,transparent);',
    'mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);',
    '-webkit-mask-composite:xor;mask-composite:exclude;}',
    '.fu-chip:hover .fu-arc,.fu-chip.fu-running .fu-arc{opacity:1}',
    '.fu-chip.fu-chosen:not(.fu-running):not(:hover) .fu-arc{opacity:0}',
    '.fu-chip .fu-arc::before{content:"";position:absolute;top:0;left:0;width:240%;height:240%;',
    'background:repeating-linear-gradient(160deg,transparent 0%,transparent 18.75%,',
    'var(--arc-c1,#f59e0b) 25%,var(--arc-c2,transparent) 31.25%,',
    'transparent 43.75%,transparent 50%);',
    'will-change:transform;animation:fu-arc-border 2.23s linear infinite;}',
  ].join('')
  document.head.appendChild(style)
}

/* Per-session chip state: which chip was chosen, and whether the agent is still
   answering that session (arc keeps running until message.complete). Backed by
   ctx.storage so choices survive window reloads. */
const groups = new Map()

let storage = null /* bound in register */
/* Only the most recent choice may run its arc; every older block keeps its
   ✓ but rests. */
let activeKey = null

function setActive(key) {
  activeKey = key
  groups.forEach(function (g, k) {
    if (k !== key && g.running) g.running = false
  })
}

function persistChoice(key, g) {
  if (!storage) return
  try {
    const all = storage.get('choices', {}) || {}
    all[key] = { chosen: g.chosen, answered: !!g.answered }
    storage.set('choices', all)
  } catch (e) {
    /* persistence is best-effort */
  }
}

function hydrate() {
  if (!storage) return
  try {
    const all = storage.get('choices', null)
    if (all && typeof all === 'object') {
      Object.keys(all).forEach(function (key) {
        const v = all[key]
        const g = group(key)
        if (v && typeof v === 'object') {
          if (v.chosen != null) g.chosen = v.chosen
          if (v.answered) g.answered = true
        }
      })
    }
  } catch (e) {
    /* start fresh on corrupt state */
  }
}

/* Resolve the theme accent from the LIVE document: theme overrides and
     inline applyTheme() styles beat any guessed var name. CSS var chain stays
     as fallback for first paint. */
  function probeVarChain(chain) {
    try {
      const probe = document.createElement('span')
      probe.style.color = chain
      probe.style.display = 'none'
      document.documentElement.appendChild(probe)
      const c = getComputedStyle(probe).color
      probe.remove()
      if (c && c !== 'rgba(0, 0, 0, 0)' && c !== 'transparent') return c
    } catch (e) {}
    return null
  }
  function resolveAccent() {
    /* Redesigned shell (:root[data-shell='portal']): rows take NO accent tint
       (bridge clears the accent mixes), so active-row tokens resolve neutral.
       The redesign's accent IS the brand: --portal-surface-brand (the
       data-portal-accent pick), root-scoped -> a probe resolves it. Portal
       tokens exist only under the portal shell, so a portal-first chain is
       safe in the classic shell too. */
    const portal = probeVarChain(
      'var(--portal-surface-brand, var(--portal-text-brand, rgba(0, 0, 0, 0)))'
    )
    if (portal) return portal
    /* Classic shell: --sidebar-accent and --ui-control-active-background are
       :root-scoped (styles.css) and themes write their overrides inline on
       the root, so a documentElement probe reads exactly what the sidebar's
       selected row paints — getComputedStyle resolves the color-mix to an
       rgb. No app-DOM querying needed (and the validator refuses it). */
    return probeVarChain(
      'var(--sidebar-accent, var(--ui-control-active-background, var(--ui-accent, var(--dt-accent, var(--accent, silver)))))'
    )
  }

function group(key) {
  let g = groups.get(key)
  if (!g) {
    g = { chosen: null, running: false, listeners: new Set() }
    groups.set(key, g)
  }
  return g
}

function emit(key) {
  const g = groups.get(key)
  if (g) g.listeners.forEach(function (fn) { fn() })
}

function subscribe(key, fn) {
  const g = group(key)
  g.listeners.add(fn)
  return function () {
    g.listeners.delete(fn)
  }
}

function snapshot(key) {
  const g = groups.get(key)
  return g ? g.chosen : null
}

function running(key) {
  const g = groups.get(key)
  return g ? g.running : false
}

/* risky="2 4": 1-based indices of chips that carry a consequence; the pill is
   pure information and never changes click behaviour. dN: a dim subtitle under
   chip N — displayed only, never part of the sent text. Both attr keys arrive
   lowercased; values are free text, parsed on whitespace. */

/* label="1:duur:~10 min; 3:nieuw": per-chip badge. Text comes from the directive
   (language of the question, not ours); the plugin only maps the COLOR via a
   small keyword vocabulary. Unknown kind -> accent. First entry per chip wins,
   max one badge per chip, garbage silently ignored, display-only. */
var LABEL_COLORS = {
  risk: 'var(--dt-destructive, #cf2d56)',
  destructive: 'var(--dt-destructive, #cf2d56)',
  destructief: 'var(--dt-destructive, #cf2d56)',
  gevaar: 'var(--dt-destructive, #cf2d56)',
  danger: 'var(--dt-destructive, #cf2d56)',
  duur: 'var(--dt-warning, #d19a66)',
  traag: 'var(--dt-warning, #d19a66)',
  slow: 'var(--dt-warning, #d19a66)',
  expensive: 'var(--dt-warning, #d19a66)',
  best: 'var(--ui-accent, var(--dt-primary, var(--accent, var(--foreground))))',
  aanbevolen: 'var(--ui-accent, var(--dt-primary, var(--accent, var(--foreground))))',
  recommended: 'var(--ui-accent, var(--dt-primary, var(--accent, var(--foreground))))',
  nieuw: 'var(--dt-accent, var(--accent, var(--foreground)))',
  new: 'var(--dt-accent, var(--accent, var(--foreground)))',
}
function parseLabels(value, count) {
  if (typeof value !== 'string' || !value.trim()) return null
  const map = {}
  value.split(';').forEach(function (entry) {
    const parts = entry.trim().split(':')
    if (parts.length < 2) return
    const n = parseInt(parts[0], 10)
    if (!(n >= 1 && n <= count)) return
    if (map[n]) return
    const kind = (parts[1] || '').trim().toLowerCase()
    if (!kind) return
    const text = (parts[2] || parts[1]).trim()
    map[n] = { text: text, color: LABEL_COLORS[kind] || 'var(--dt-accent, var(--accent, var(--foreground)))' }
  })
  return Object.keys(map).length ? map : null
}

function indexSet(value) {
  if (typeof value === 'number') value = String(value)
  if (typeof value !== 'string') return null
  const set = new Set()
  value.split(/[\s,]+/).forEach(function (tok) {
    const n = parseInt(tok, 10)
    if (n >= 1) set.add(n)
  })
  return set
}

function subtitleFor(attrs, i) {
  const d = attrs['d' + (i + 1)]
  return typeof d === 'string' && d ? d : ''
}

function Chip(props) {
  const q = props.q
  const idx = props.idx
  const sessionKey = props.sessionKey
  const onSend = props.onSend
  const risky = !!props.risky
  const label = props.label || null
  const subtitle = props.subtitle || ''
  const subRef = useRef(null)
  ensureArcStyle()
  const chosen = useGroupState(sessionKey)
  const isChosen = chosen === idx
  const isRunning = isChosen && runningState(sessionKey)
  const [hover, setHover] = useState(false)
  const primary = 'var(--ui-accent, var(--dt-primary, var(--accent, var(--foreground))))'
  const className =
    'fu-chip' + (isChosen ? ' fu-chosen' : '') + (isRunning ? ' fu-running' : '')
  return jsx(
    'button',
    {
      type: 'button',
      className: className,
      onClick: function () {
        onSend(q, idx)
      },
      onMouseEnter: function () {
        setHover(true)
      },
      onMouseLeave: function () {
        setHover(false)
      },
      title: q,
      style: {
        cursor: 'pointer',
        border: isChosen
          ? '1px solid color-mix(in srgb, ' + primary + ' 55%, transparent)'
          : hover
            ? '1px solid color-mix(in srgb, ' + primary + ' 55%, transparent)'
            : '1px solid var(--ui-stroke-secondary, var(--border))',
        borderRadius: 'var(--radius-md, 12px)',
        background: isChosen
          ? 'color-mix(in srgb, ' + primary + ' 7%, transparent)'
          : hover
            ? 'color-mix(in srgb, ' + primary + ' 7%, transparent)'
            : 'transparent',
        color: isChosen || hover ? primary : 'var(--ui-text-secondary, var(--foreground))',
        opacity: isChosen ? 1 : chosen != null ? 0.72 : 1,
        padding: '5px 12px',
        fontSize: '0.9em',
        textAlign: 'left',
        width: 'fit-content',
        maxWidth: '100%',
        lineHeight: 1.35,
        transition: 'border-color 160ms ease, background 160ms ease, color 160ms ease, opacity 160ms ease',
      },
      children: [
        jsx(
          'span',
          {
            key: 'lbl',
            style: { display: 'flex', alignItems: 'center', gap: '6px' },
            children: [
              (isChosen ? '✓ ' : '') + q,
              /* RISKY pill: pure information, never changes click behaviour. */
              label || risky
                ? jsx(
                    'span',
                    {
                      key: 'badge',
                      style: {
                        fontSize: '0.68em',
                        fontWeight: 600,
                        letterSpacing: '0.04em',
                        padding: '1px 6px',
                        borderRadius: '999px',
                        /* `color` MUST live inside style: as a top-level prop React
                           renders it as a stray HTML attribute and it does nothing,
                           so every badge fell back to the destructive colour. */
                        border: '1px solid color-mix(in srgb, currentColor 45%, transparent)',
                        color: label
                          ? label.color
                          : 'var(--dt-destructive, #e5c07b)',
                      },
                      children: label
                        ? label.text
                        : 'RISKY',
                    },
                  )
                : null,
            ],
          },
        ),
        /* dN subtitle: dim second line, displayed only — never sent. */
        subtitle
          ? jsx(
              'span',
              {
                key: 'sub',
                ref: subRef,
                style: {
                  display: 'block',
                  fontSize: '0.8em',
                  color: 'var(--ui-text-tertiary, var(--muted-foreground))',
                },
                children: subtitle,
              },
            )
          : null,
        jsx('span', { key: 'arc', className: 'fu-arc', 'aria-hidden': 'true' }),
      ],
    },
    'chip' + idx
  )
}

/* Re-render hook: subscribes the component to its session's chip state. */
function useGroupState(key) {
  const [, force] = useState(0)
  useEffect(
    function () {
      return subscribe(key, function () {
        force(function (n) {
          return n + 1
        })
      })
    },
    [key]
  )
  return snapshot(key)
}

function runningState(key) {
  return running(key)
}

function Chips(props) {
  const attrs = (props && props.attrs) || {}
  const sessionId = props && props.sessionId
  /* Unique per directive block: session + the raw directive source text. Each
     followups block starts blank; a chosen state never leaks into the next one. */
  const source = (props && props.source) || ''
  const groupKey = (sessionId || 'current') + '::' + source
  /* Any count: q1..qN in numeric order, no hard limit. */
  const qs = Object.keys(attrs)
    .filter(function (k) {
      return /^q\d+$/.test(k)
    })
    .sort(function (a, b) {
      return parseInt(a.slice(1), 10) - parseInt(b.slice(1), 10)
    })
    .map(function (k) {
      return attrs[k]
    })
    .filter(function (q) {
      return typeof q === 'string' && q.length > 0
    })
  if (qs.length === 0) return null

  /* kind="multi": checkboxes + one send button. kind="answer": per-item reply
     field, sent as "N. punt: antwoord" lines. No kind (or unknown): the
     original one-click chips, unchanged. Attr keys arrive lowercase. */
  const kindRaw = typeof attrs.kind === 'string' ? attrs.kind.toLowerCase() : ''
  const kind = kindRaw === 'multi' || kindRaw === 'answer' ? kindRaw : ''
  const primary = 'var(--ui-accent, var(--dt-primary, var(--accent, var(--foreground))))'


  function sendText(text, markAnswered, forceSteer) {
    var submit = host && host.composer && host.composer.submit
    var sid = sessionId != null && sessionId !== '' ? sessionId : null
    function markSent() {
      const g = group(groupKey)
      g.running = true
      /* multi/answer paths pass answered=true: a completed form IS an answer */
      if (markAnswered) g.answered = true
      setActive(groupKey)
      persistChoice(groupKey, g)
      emit(groupKey)
      groups.forEach(function (_, k) {
        if (k !== groupKey) emit(k)
      })
    }
    function ordinary() {
      var sent = typeof submit === 'function' ? submit(sid != null ? sid : null, text) : false
      if (sent) markSent()
      else if (host && host.notify) host.notify({ kind: 'warning', message: 'Open that chat to continue' })
    }
    /* Steer is per click: on a busy chat it addresses the live turn and never
       degrades to a queued follow-up. With no turn running, a normal submit. */
    if (forceSteer !== true || sid === null || !host || typeof host.request !== 'function') {
      ordinary()
      return true
    }
    var busy = false
    try {
      var atom = host.state && host.state.busyBySession
      busy = Boolean(atom && typeof atom.get === 'function' && atom.get()[sid])
    } catch (e) {
      busy = false
    }
    if (!busy) {
      ordinary()
      return true
    }
    function refuse() {
      if (host && host.notify) host.notify({ kind: 'warning', message: 'That turn would not take a steer' })
    }
    try {
      Promise.resolve(host.request('session.steer', { session_id: sid, text: text }))
        .then(function (res) {
          if (res && res.status === 'queued' && res.delivered !== false) markSent()
          else refuse()
        })
        .catch(function () {
          refuse()
        })
    } catch (e) {
      refuse()
    }
    return true
  }

  function send(q, idx) {
    const g = group(groupKey)
    if (idx == null) {
      /* free-text answer: explicit answered flag, no chip to highlight */
      g.answered = true
    } else {
      g.chosen = idx
    }
    persistChoice(groupKey, g)
    return sendText(q)
  }

  /* Optional label above the chips (e.g. "Vervolgstappen") and one free-text
     row, both opt-in via attrs — nothing changes for a plain qN directive. */
  const title = typeof attrs.title === 'string' && attrs.title ? attrs.title : ''
  const free = attrs.other === 'true' || attrs.other === '1' || attrs.free === 'true'
  /* carry="1": also show the previous block's unchosen chips ("earlier, still
     open"). Opt-in per reply; silent no-op without storage. */
  const carry = attrs.carry === '1' || attrs.carry === 'true'
  const carried = carry && sessionId ? carriedFrom(sessionId, groupKey) : null
  recordBlock(sessionId, groupKey, qs)

  const children = []
  if (title) {
    children.push(
      jsx('div', {
        key: 'title',
        style: {
          fontSize: '0.78em',
          fontWeight: 600,
          color: 'var(--ui-text-tertiary, var(--muted-foreground))',
        },
        children: title,
      })
    )
  }
  /* With a valid kind, the AnswerBlock IS the interface — no plain chips above
     it (double render). Plain chips only in the default path. */
  if (kind) {
    children.push(jsx(AnswerBlock, { key: 'kindblock', kind: kind, qs: qs, groupKey: groupKey, onSendText: sendText, primary: primary, attrs: attrs }))
  } else {
    /* risky="2 4": 1-based, matching the visible order — same numbering the
       agent wrote in the directive. Silent no-op on garbage. */
    const riskySet = indexSet(attrs.risky)
    const labelMap = parseLabels(attrs.label, qs.length)
    qs.forEach(function (q, i) {
      children.push(
        jsx(Chip, {
          key: String(i) + ':' + q,
          q: q,
          idx: i,
          sessionKey: groupKey,
          onSend: send,
          risky: riskySet ? riskySet.has(i + 1) : false,
          label: labelMap ? labelMap[i + 1] || null : null,
          subtitle: subtitleFor(attrs, i),
        })
      )
    })
  }
  if (free && !kind) {
    children.push(jsx(FreeText, { key: 'free', onSend: send, otherLabel: attrs.otherLabel || attrs.otherlabel }))
  }
  /* Carried group LAST and visually dim/separate, so one reply never reads as
     two stacked directives. */
  if (carried) {
    children.push(jsx(CarryBlock, { key: 'carry', prev: carried, onSendText: sendText, sessionId: sessionId }))
  }

  /* Runtime-resolved accent: beats any guessed token (theme overrides,
     inline applyTheme styles, scope quirks). CSS var chain stays as fallback. */
  const resolved = resolveAccent()
  const arcVars = resolved
    ? {
        '--arc-c1': resolved,
        '--arc-c0': 'color-mix(in srgb, ' + resolved + ' 0%, transparent)',
        '--arc-c2': 'color-mix(in srgb, ' + resolved + ' 45%, transparent)',
      }
    : {}
  return jsx('div', {
    style: {
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'flex-start',
      gap: '6px',
      margin: '6px 0 2px 0',
      ...arcVars,
    },
    children: children,
  })
}

/* Carry-forward. Opt-in per reply: the NEW directive carries carry="1" and the
   block then also renders the UNCHOSEN chips of the previous block of the same
   session as a dim, clearly separate group — never a second lookalike directive.
   Honest label: the plugin can only know a chip was not clicked, so the header
   says "earlier, still open", never "unanswered". Blocks are pruned to the
   last 3 per session; dismissals persist and prune with their block. */
const CARRY_MAX_BLOCKS = 3

function carryBlocks(sid) {
  if (!storage) return {}
  try {
    return storage.get('carryBlocks', {}) || {}
  } catch (e) {
    return {}
  }
}

function recordBlock(sid, key, qs) {
  if (!storage || !sid || !qs.length) return
  try {
    const all = storage.get('carryBlocks', {}) || {}
    const list = (all[sid] || []).filter(function (e) {
      return e.key !== key
    })
    list.push({ key: key, qs: qs, t: Date.now() })
    all[sid] = list.slice(-CARRY_MAX_BLOCKS)
    storage.set('carryBlocks', all)
  } catch (e) {
    /* best-effort */
  }
}

function carriedFrom(sid, key) {
  const list = carryBlocks(sid)[sid] || []
  const prev = list
    .slice()
    .reverse()
    .find(function (e) {
      return e.key !== key
    })
  if (!prev) return null
  let dismissed = []
  try {
    dismissed = ((storage && storage.get('carryDismissed', {})) || {})[prev.key] || []
  } catch (e) {}
  const prevGroup = groups.get(prev.key)
  if (prevGroup && prevGroup.answered) return null
  const chosenIdx = snapshot(prev.key)
  const items = []
  prev.qs.forEach(function (q, i) {
    if (chosenIdx === i) return
    if (dismissed.indexOf(i) !== -1) return
    items.push({ q: q, idx: i })
  })
  return items.length ? { key: prev.key, items: items } : null
}

function dismissCarried(prevKey, idx) {
  if (!storage) return
  try {
    const all = storage.get('carryDismissed', {}) || {}
    const arr = all[prevKey] || []
    if (arr.indexOf(idx) === -1) arr.push(idx)
    all[prevKey] = arr
    storage.set('carryDismissed', all)
  } catch (e) {}
}

function CarryBlock(props) {
  const prev = props.prev
  const sendText = props.onSendText
  const sid = props.sessionId
  const [, force] = useState(0)
  const [hoverIdx, setHoverIdx] = useState(-1)
  /* Recompute visible items HERE, not from props: dismiss() mutates storage and
     bumps this component only — props.prev.items was frozen in the parent render
     and would never change, so the ✕ looked dead. */
  let items = prev.items
  try {
    const dismissedAll = (storage && storage.get('carryDismissed', {})) || {}
    const dismissed = dismissedAll[prev.key] || []
    items = prev.items.filter(function (it) {
      return dismissed.indexOf(it.idx) === -1
    })
  } catch (e) {}
  if (!items.length) return null
  const primary = 'var(--ui-accent, var(--dt-primary, var(--accent, var(--foreground))))'
  const dim = 'var(--ui-text-tertiary, var(--muted-foreground))'
  function sendCarried(item) {
    const g = group(prev.key)
    g.chosen = item.idx
    persistChoice(prev.key, g)
    emit(prev.key)
    sendText(item.q)
    force(function (n) {
      return n + 1
    })
  }
  function dismiss(item) {
    dismissCarried(prev.key, item.idx)
    force(function (n) {
      return n + 1
    })
  }
  const rows = items.map(function (item, i) {
    const chosen = snapshot(prev.key) === item.idx
    return jsx(
      'div',
      {
        key: 'c' + item.idx,
        style: { display: 'flex', alignItems: 'center', gap: '6px', width: '100%', maxWidth: '420px' },
        children: [
          jsx(
            'button',
            {
              type: 'button',
              onClick: function () {
                sendCarried(item)
              },
              onMouseEnter: function () {
                setHoverIdx(i)
              },
              onMouseLeave: function () {
                setHoverIdx(-1)
              },
              style: {
                cursor: 'pointer',
                flex: 1,
                textAlign: 'left',
                border:
                  '1px solid ' +
                  (chosen || hoverIdx === i
                    ? 'color-mix(in srgb, ' + primary + 45 + '%, transparent)'
                    : 'var(--ui-stroke-secondary, var(--border))'),
                borderRadius: 'var(--radius-md, 12px)',
                background: 'transparent',
                color: chosen || hoverIdx === i ? primary : 'var(--ui-text-secondary, var(--foreground))',
                opacity: chosen ? 1 : 0.85,
                padding: '4px 12px',
                fontSize: '0.85em',
                lineHeight: 1.35,
              },
              children: (chosen ? '✓ ' : '') + item.q,
            },
            'carry' + item.idx,
          ),
          jsx(
            'button',
            {
              type: 'button',
              'aria-label': 'dismiss',
              onClick: function () {
                dismiss(item)
              },
              style: {
                cursor: 'pointer',
                border: 'none',
                background: 'transparent',
                color: dim,
                fontSize: '0.9em',
                padding: '2px',
              },
              children: '✕',
            },
            'x' + item.idx,
          ),
        ],
      },
      'crow' + i,
    )
  })
  return jsx(
    'div',
    {
      style: {
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-start',
        gap: '4px',
        marginTop: '2px',
        paddingTop: '4px',
        borderTop: '1px dashed var(--ui-stroke-secondary, var(--border))',
        width: '100%',
      },
      children: [
        jsx(
          'div',
          {
            key: 'carrylabel',
            style: { fontSize: '0.72em', color: dim },
            children: 'Earlier, still open',
          },
          'carrylabel',
        ),
      ].concat(rows),
    },
    'carryblock',
  )
}

/* kind="multi" / kind="answer" block: checkbox per item, optional reply field,
   one Send button composing "N. punt: antwoord" lines. Checked items without
   text send the bare numbered point, so a quick select never blocks. */
function AnswerBlock(props) {
  const kind = props.kind
  const qs = props.qs
  const primary = props.primary || 'var(--ui-accent, var(--dt-primary, var(--accent, var(--foreground))))'
  const [picked, setPicked] = useState(function () {
    return qs.map(function () {
      return false
    })
  })
  const [texts, setTexts] = useState(function () {
    return qs.map(function () {
      return ''
    })
  })
  const anyPicked = picked.some(function (p) {
    return p
  })
  if (!anyPicked) {
    /* Nothing picked: rows are plain selectable chips - one click checks. */
  }
  function toggle(i) {
    setPicked(function (prev) {
      const next = prev.slice()
      next[i] = !next[i]
      return next
    })
  }
  function setText(i, v) {
    setTexts(function (prev) {
      const next = prev.slice()
      next[i] = v
      return next
    })
  }
  function sendAll(forceSteer) {
    const lines = []
    qs.forEach(function (q, i) {
      if (!picked[i]) return
      const t = (texts[i] || '').trim()
      lines.push(String(i + 1) + '. ' + q + (t ? ': ' + t : ''))
    })
    if (lines.length === 0) return

    props.onSendText(lines.join('\n'), true, forceSteer)
  }
  const rowStyle = {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: '5px',
    width: '100%',
    maxWidth: '520px',
  }
  /* Checkbox (15px) + row gap (8px): inputs indent exactly to the label's
     left edge, so they sit under the question, not under the checkmark. */
  const LABEL_INDENT = '23px'
  const boxStyle = {
    cursor: 'pointer',
    accentColor: primary,
    width: '15px',
    height: '15px',
    flexShrink: 0,
  }
  const inputStyle = {
    boxSizing: 'border-box',
    flex: 1,
    minWidth: 0,
    border: '1px solid var(--ui-stroke-secondary, var(--border))',
    borderRadius: 'var(--radius-sm, 8px)',
    background: 'transparent',
    color: 'var(--ui-text-secondary, var(--foreground))',
    padding: '4px 10px',
    fontSize: '0.9em',
    outline: 'none',
  }
  const rows = []
  qs.forEach(function (q, i) {
    const rowChildren = [
      jsx(
        'div',
        {
          key: 'head',
          style: { display: 'flex', alignItems: 'center', gap: '8px' },
          children: [
            jsx('input', {
              key: 'box',
              type: 'checkbox',
              tabIndex: -1,
              checked: picked[i],
              onChange: function () {
                toggle(i)
              },
              style: boxStyle,
            }),
            jsx('span', {
              key: 'label',
              onClick: function () {
                toggle(i)
              },
              style: { cursor: 'pointer', fontSize: '0.9em', color: 'var(--ui-text-secondary, var(--foreground))' },
              children: String(i + 1) + '. ' + q,
            }),
          ],
        },
      ),
    ]
    if (kind === 'answer') {
      rowChildren.push(
        jsx('input', {
          key: 'ans',
          type: 'text',
          value: texts[i],
          placeholder: '…',
          spellCheck: false,
          onChange: function (e) {
            setText(i, e.target.value)
          },
          onFocus: function () {
            if (!picked[i]) toggle(i)
          },
          onKeyDown: function (e) {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              sendAll()
            }
          },
          style: Object.assign({}, inputStyle, { marginLeft: LABEL_INDENT }),
        })
      )
    }
    rows.push(jsx('div', { key: 'row' + i, style: rowStyle, children: rowChildren }))
  })
  return jsx('div', {
    style: { display: 'flex', flexDirection: 'column', gap: '6px', width: '100%', maxWidth: '520px' },
    children: rows.concat([
      jsx(
        'div',
        {

          key: 'finalize',
          style: { display: 'flex', justifyContent: 'flex-end', gap: '8px' },
          children: [
            jsx(
              'button',
              {
                key: 'send',
                type: 'button',
                onClick: function () {
                  sendAll(false)
                },
                disabled: !anyPicked,
                title: 'Send',
                'aria-label': 'Send',
                style: {
                  cursor: anyPicked ? 'pointer' : 'default',
                  border: '1px solid ' + (anyPicked ? 'color-mix(in srgb, ' + primary + ' 55%, transparent)' : 'var(--ui-stroke-secondary, var(--border))'),
                  borderRadius: 'var(--radius-md, 12px)',
                  background: anyPicked ? 'color-mix(in srgb, ' + primary + ' 7%, transparent)' : 'transparent',
                  color: anyPicked ? primary : 'var(--ui-text-tertiary, var(--muted-foreground))',
                  padding: '4px 14px',
                  fontSize: '0.9em',
                  opacity: anyPicked ? 1 : 0.6,
                },
                children: '↵',
              },
            ),
            jsx(
              'button',
              {
                key: 'steer',
                type: 'button',
                onClick: function () { sendAll(true) },
                disabled: !anyPicked,
                title: 'Steer the running turn instead of queueing',
                'aria-label': 'Steer',
                style: {
                  cursor: anyPicked ? 'pointer' : 'default',
                  border: '1px solid ' + (anyPicked ? 'color-mix(in srgb, ' + primary + ' 42%, transparent)' : 'var(--ui-stroke-secondary, var(--border))'),
                  borderRadius: 'var(--radius-md, 12px)',
                  background: 'transparent',
                  color: anyPicked ? primary : 'var(--ui-text-tertiary, var(--muted-foreground))',
                  padding: '4px 10px',
                  fontSize: '0.78em',
                  opacity: anyPicked ? 0.9 : 0.6,
                },
                children: 'Steer',
              },
            ),
          ],
        },
      ),
    ]),
  })
}

/* Optional free-text row: a remark the chips don't cover. Typing and pressing
   Enter uses the same door as a chip — the text becomes the next user turn. */
function FreeText(props) {
  const onSend = props.onSend
  const otherLabel = typeof props.otherLabel === 'string' && props.otherLabel ? props.otherLabel : ''
  const [value, setValue] = useState('')
  const [hover, setHover] = useState(false)
  const primary = 'var(--ui-accent, var(--dt-primary, var(--accent, var(--foreground))))'
  return jsx('input', {
    type: 'text',
    value: value,
    placeholder: otherLabel || '…',
    spellCheck: false,
    onChange: function (e) {
      setValue(e.target.value)
    },
    onKeyDown: function (e) {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault()
        const text = value.trim()
        if (text) {
          onSend(text, null)
          setValue('')
        }
      }
    },
    onMouseEnter: function () {
      setHover(true)
    },
    onMouseLeave: function () {
      setHover(false)
    },
    style: {
      boxSizing: 'border-box',
      width: '100%',
      maxWidth: '420px',
      border: hover
        ? '1px solid color-mix(in srgb, ' + primary + ' 55%, transparent)'
        : '1px solid var(--ui-stroke-secondary, var(--border))',
      borderRadius: 'var(--radius-md, 12px)',
      background: 'transparent',
      color: 'var(--ui-text-secondary, var(--foreground))',
      padding: '5px 12px',
      fontSize: '0.9em',
      outline: 'none',
      transition: 'border-color 160ms ease',
    },
  })
}

export { AnswerBlock, Chips }

const plugin = {
  id: 'followup-chips',
  name: 'Follow-up chips',
  description: 'Clickable follow-up question chips after assistant replies',
  register: function register(ctx) {
    storage = (ctx && ctx.storage) || null
    hydrate()
    const area =
      typeof TRANSCRIPT_DIRECTIVE_AREA === 'string' && TRANSCRIPT_DIRECTIVE_AREA
        ? TRANSCRIPT_DIRECTIVE_AREA
        : 'transcript.directives'
    if (typeof ctx.onEvent === 'function') {
      /* Settle every block of the session: keys are `<sessionId>::<source>`. */
      const settle = function (sid) {
        const prefix = (sid || 'current') + '::'
        groups.forEach(function (g, key) {
          if (key.indexOf(prefix) === 0 && g.running) {
            g.running = false
            if (activeKey === key) activeKey = null
            emit(key)
          }
        })
      }
      ctx.onEvent('message.complete', settle)
      /* A fresh user/assistant exchange also settles any stuck running state. */
      ctx.onEvent('message.start', settle)
    }
    ctx.register({
      id: 'followups',
      area: area,
      data: {
        name: 'followups',
        render: function render(args) {
          return jsx(Chips, {
            attrs: args && args.attrs,
            sessionId: args && args.sessionId,
            source: args && args.source,
          })
        },
      },
    })
  },
}

export default plugin
