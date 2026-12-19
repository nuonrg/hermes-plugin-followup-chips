import { describe, it, expect, beforeEach } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { JSDOM } from 'jsdom'
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'

import { host, lastSubmission, resetSubmissionLog, makeCtx, setBusy, resetBusy, requestLog, resetRequestLog, setRequestResult } from './sdk-stub.js'

// The REAL plugin, unmodified - the vite alias resolves its SDK import to the stub.
const pluginModule = await import('../plugin.js')
const plugin = pluginModule.default

function newSession() {
  const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/' })
  global.document = dom.window.document
  global.window = dom.window
  const rootInstance = createRoot(dom.window.document.getElementById('root'))
  return { dom, rootInstance }
}

function renderBlock(attrs, source, sharedCtx) {
  /* One ctx per test (like real Hermes): carry-state and choices live in ONE
     persistent store for the session, not a fresh one per block. */
  const ctx = sharedCtx || makeCtx()
  plugin.register(ctx)
  const contrib = ctx.registered[ctx.registered.length - 1]
  return contrib.data.render({ attrs, source, sessionId: 'sess-1' })
}

function mount(el, s) {
  act(() => {
    s.rootInstance.render(el)
  })
  return s.dom.window.document.getElementById('root')
}

/** The AnswerBlock send button: never a chip (chips are never disabled). */
function sendBtnIn(root) {
  return Array.from(root.querySelectorAll('button')).find((b) => !b.disabled && !b.className.includes('fu-chip'))
}

function click(s, el) {
  act(() => {
    el.dispatchEvent(new s.dom.window.MouseEvent('click', { bubbles: true }))
  })
}

beforeEach(() => {
  resetSubmissionLog()
  resetRequestLog()
  resetBusy()
})

describe('plain chips (no kind)', () => {
  it('renders one chip per qN and clicking submits that question', () => {
    const s = newSession()
    const root = mount(renderBlock({ q1: 'Ship it?', q2: 'Add tests?' }, 'src'), s)
    const chips = Array.from(root.querySelectorAll('button')).filter((b) => b.className.includes('fu-chip'))
    expect(chips.length).toBe(2)
    expect(chips[0].textContent).toContain('Ship it?')
    click(s, chips[0])
    expect(lastSubmission().text).toBe('Ship it?')
  })

  it('falls back to plain mode on unknown kind: no checkboxes', () => {
    const s = newSession()
    const root = mount(renderBlock({ kind: 'wat', q1: 'A' }, 'src'), s)
    expect(root.querySelectorAll('input[type=checkbox]').length).toBe(0)
  })

  it('accepts an uppercase kind VALUE (keys arrive pre-lowercased from the parser)', () => {
    const s = newSession()
    const root = mount(renderBlock({ kind: 'ANSWER', q1: 'A', q2: 'B' }, 'src'), s)
    expect(root.querySelectorAll('input[type=checkbox]').length).toBe(2)
  })
})

describe('kind="multi"', () => {
  it('composes bare numbered items for checked rows without text', () => {
    const s = newSession()
    const root = mount(renderBlock({ kind: 'multi', q1: 'Alpha', q2: 'Beta' }, 'src'), s)
    const boxes = root.querySelectorAll('input[type=checkbox]')
    expect(boxes.length).toBe(2)
    act(() => {
      boxes[1].click()
    })
    const btn = sendBtnIn(root)
    expect(btn).toBeTruthy()
    click(s, btn)
    expect(lastSubmission().text).toBe('2. Beta')
  })
})

describe('kind="answer"', () => {
  it('composes numbered item:answer lines; typing auto-picks the row', () => {
    const s = newSession()
    const root = mount(renderBlock({ kind: 'answer', q1: 'Deploy?', q2: 'Tag?' }, 'src'), s)
    const texts = root.querySelectorAll('input[type=text]')
    expect(texts.length).toBe(2)
    expect(sendBtnIn(root)).toBeUndefined() // nothing picked yet
    const input = texts[0]
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(s.dom.window.HTMLInputElement.prototype, 'value').set
      setter.call(input, 'yes, at 16:00')
      input.dispatchEvent(new s.dom.window.Event('input', { bubbles: true }))
      input.dispatchEvent(new s.dom.window.FocusEvent('focusin', { bubbles: true }))
    })
    const btn = sendBtnIn(root)
    expect(btn).toBeTruthy()
    click(s, btn)
    expect(lastSubmission().text).toBe('1. Deploy?: yes, at 16:00')
  })
})

describe('risky pill and dN subtitles', () => {
  it('renders RISKY pill on exactly the indexed chips; click still sends bare qN', () => {
    const s = newSession()
    const root = mount(renderBlock({ q1: 'Ship', q2: 'Force push', q3: 'Wait', risky: '2' }, 'src'), s)
    const chips = Array.from(root.querySelectorAll('button')).filter((b) => b.className.includes('fu-chip'))
    expect(chips.length).toBe(3)
    expect(chips[0].textContent).not.toContain('RISKY')
    expect(chips[1].textContent).toContain('RISKY')
    expect(chips[2].textContent).not.toContain('RISKY')
    click(s, chips[1])
    // pill is display-only: exactly the qN text is sent, no RISKY, no subtitle
    expect(lastSubmission().text).toBe('Force push')
  })

  it('tolerates garbage risky values silently', () => {
    const s = newSession()
    const root = mount(renderBlock({ q1: 'A', q2: 'B', risky: 'x,,9' }, 'src'), s)
    const chips = Array.from(root.querySelectorAll('button')).filter((b) => b.className.includes('fu-chip'))
    expect(chips.length).toBe(2)
    expect(root.textContent).not.toContain('RISKY')
  })

  it('shows dN subtitle under chip N, never in the sent text', () => {
    const s = newSession()
    const root = mount(renderBlock({ q1: 'Deploy', d1: 'runs migrations, ~2 min' }, 'src'), s)
    expect(root.textContent).toContain('runs migrations, ~2 min')
    const chip = Array.from(root.querySelectorAll('button')).find((b) => b.className.includes('fu-chip'))
    click(s, chip)
    expect(lastSubmission().text).toBe('Deploy')
  })

  it('no dN / no risky: chip renders exactly as before', () => {
    const s = newSession()
    const root = mount(renderBlock({ q1: 'Plain' }, 'src'), s)
    expect(root.textContent).not.toContain('RISKY')
    expect(root.textContent).not.toContain('undefined')
  })
})

describe('carry-forward', () => {
  it('with carry="1": previous block unchosen chips render dim under new block; click sends them', () => {
    const s = newSession()
    const ctx = makeCtx() // one shared store, like the real app
    const first = mount(renderBlock({ q1: 'Alpha', q2: 'Beta' }, 'first', ctx), s)
    const chips1 = Array.from(first.querySelectorAll('button')).filter((b) => b.className.includes('fu-chip'))
    click(s, chips1[0]) // choose Alpha in block 1
    const root = mount(renderBlock({ q1: 'New', carry: '1' }, 'second', ctx), s)
    const text = root.textContent
    expect(text).toContain('Earlier, still open')
    expect(text).toContain('Beta')
    expect(text).not.toContain('Alpha') // chosen chip is not carried
    // clicking a carried chip sends its bare text
    const carryBtn = Array.from(root.querySelectorAll('button')).find((b) => b.textContent.includes('Beta'))
    click(s, carryBtn)
    expect(lastSubmission().text).toBe('Beta')
  })

it('free-text answer marks block answered: no highlight, no carry', () => {
    const s = newSession()
    const ctx = makeCtx()
    const first = mount(renderBlock({ q1: 'Alpha', q2: 'Beta', other: '1' }, 'ft-first', ctx), s)
    const input = first.querySelector('input')
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(s.dom.window.HTMLInputElement.prototype, 'value').set
      setter.call(input, 'custom plan')
      input.dispatchEvent(new s.dom.window.Event('input', { bubbles: true }))
      input.dispatchEvent(new s.dom.window.FocusEvent('focusin', { bubbles: true }))
      input.dispatchEvent(new s.dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    expect(lastSubmission().text).toBe('custom plan')
    const root = mount(renderBlock({ q1: 'New', carry: '1' }, 'ft-second', ctx), s)
    const text = root.textContent
    expect(text).not.toContain('Earlier, still open')
    expect(text).not.toContain('Beta') // answered block does not carry
  })

it('multi answer marks block answered: no carry afterwards', () => {
    const s = newSession()
    const ctx = makeCtx()
    const first = mount(renderBlock({ kind: 'multi', q1: 'Alpha', q2: 'Beta' }, 'ma-first', ctx), s)
    const boxes = Array.from(first.querySelectorAll('input[type=checkbox]'))
    click(s, boxes[0])
    const btn = sendBtnIn(first)
    click(s, btn)
    const root = mount(renderBlock({ q1: 'New', carry: '1' }, 'ma-second', ctx), s)
    expect(root.textContent).not.toContain('Earlier, still open')
  })

  it('chip answer still carries the passed-over chips', () => {
    const s = newSession()
    const ctx = makeCtx()
    const first = mount(renderBlock({ q1: 'Alpha', q2: 'Beta' }, 'cc-first', ctx), s)
    const chips = Array.from(first.querySelectorAll('button')).filter((b) => b.className.includes('fu-chip'))
    click(s, chips[0])
    const root = mount(renderBlock({ q1: 'New', carry: '1' }, 'cc-second', ctx), s)
    expect(root.textContent).toContain('Earlier, still open')
    expect(root.textContent).toContain('Beta')
  })

  it('dismissed carried chips stay hidden on re-render', () => {
    const s = newSession()
    const ctx = makeCtx() // shared store, like the real app
    /* unique sources: groups+storage are module-level, so test 1's choices
       would leak into a reused 'first' key */
    mount(renderBlock({ q1: 'A', q2: 'B' }, 'dismiss-first', ctx), s)
    const root = mount(renderBlock({ q1: 'New', carry: '1' }, 'dismiss-second', ctx), s)
    const xBtns = Array.from(root.querySelectorAll('button')).filter((b) => b.textContent === '✕')
    expect(xBtns.length).toBe(2)
    click(s, xBtns[0])
    /* one dismissal left one carried item: group persists with 1 row */
    const rootMid = mount(renderBlock({ q1: 'Mid', carry: '1' }, 'dismiss-mid', ctx), s)
    expect(rootMid.textContent).toContain('Earlier, still open')
    const xBtns2 = Array.from(rootMid.querySelectorAll('button')).filter((b) => b.textContent === '✕')
    expect(xBtns2.length).toBe(1)
    click(s, xBtns2[0])
    /* now the mid block's carry (from 'dismiss-second') was dismissed; the next
       block carries from 'dismiss-mid' whose Mid row was dismissed in rootMid?
       No - rootMid carried from dismiss-second. Assert the dismissed 'New' row
       stays gone while later blocks still carry their own predecessor. */
    const root2Text = mount(renderBlock({ q1: 'Again', carry: '1' }, 'dismiss-third', ctx), s).textContent
    expect(root2Text).not.toContain('New') // dismissal persisted
    expect(root2Text).toContain('Mid') // dismiss-mid's unchosen chip still carried
  })

  it('without carry attr: nothing changes, no carried group', () => {
    const s = newSession()
    mount(renderBlock({ q1: 'A', q2: 'B' }, 'first'), s)
    const root = mount(renderBlock({ q1: 'New' }, 'second'), s)
    expect(root.textContent).not.toContain('Earlier, still open')
  })
})

describe('steer button', () => {
  function buttonsWithLabels(root) {
    return {
      send: root.querySelector('button[aria-label="Send"]'),
      steer: root.querySelector('button[aria-label="Steer"]'),
    }
  }

  it('draws Steer beside the existing send key, disabled until a row is picked', () => {
    const s = newSession()
    const root = mount(renderBlock({ kind: 'multi', q1: 'Alpha', q2: 'Beta' }, 'src'), s)
    const btn = buttonsWithLabels(root)
    expect(btn.send).toBeTruthy()
    expect(btn.steer).toBeTruthy()
    expect(btn.send.textContent).toBe('↵')
    expect(btn.steer.textContent).toBe('Steer')
    expect(btn.steer.disabled).toBe(true)
    act(() => {
      root.querySelectorAll('input[type=checkbox]')[1].click()
    })
    expect(btn.steer.disabled).toBe(false)
  })

  it('busy: Steer reaches the live turn and sends no composer submission', async () => {
    setBusy(true)
    const s = newSession()
    const root = mount(renderBlock({ kind: 'multi', q1: 'Alpha', q2: 'Beta' }, 'src'), s)
    act(() => {
      root.querySelectorAll('input[type=checkbox]')[1].click()
    })
    click(s, buttonsWithLabels(root).steer)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(requestLog()).toEqual([
      { method: 'session.steer', params: { session_id: 'sess-1', text: '2. Beta' } },
    ])
    expect(lastSubmission()).toBeNull()
    resetBusy()
  })

  it('busy: a refused steer warns and leaves the block unsent', async () => {
    setBusy(true)
    setRequestResult(() => Promise.resolve({ status: 'rejected', delivered: false }))
    const s = newSession()
    const root = mount(renderBlock({ kind: 'multi', q1: 'Alpha', q2: 'Beta' }, 'src'), s)
    act(() => {
      root.querySelectorAll('input[type=checkbox]')[0].click()
    })
    click(s, buttonsWithLabels(root).steer)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(requestLog().map((r) => r.method)).toEqual(['session.steer'])
    expect(lastSubmission().notify.message).toBe('That turn would not take a steer')
    expect(buttonsWithLabels(root).send.disabled).toBe(false)
    resetBusy()
    setRequestResult(null)
  })

  it('idle: Steer starts a normal turn', async () => {
    const s = newSession()
    const root = mount(renderBlock({ kind: 'answer', q1: 'Deploy?', q2: 'Tag?' }, 'src'), s)
    act(() => {
      root.querySelectorAll('input[type=checkbox]')[1].click()
    })
    click(s, buttonsWithLabels(root).steer)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(requestLog()).toEqual([])
    expect(lastSubmission().text).toBe('2. Tag?')
  })

  it('Send passes forceSteer=false to onSendText (click event never leaks as forceSteer)', () => {
    const s = newSession()
    const calls = []
    const root = mount(
      createElement(pluginModule.AnswerBlock, {
        kind: 'multi',
        qs: ['Alpha', 'Beta'],
        groupKey: 'send-force-steer',
        onSendText: (text, answered, forceSteer) => calls.push({ text, answered, forceSteer }),
        primary: '#fff',
        attrs: {},
      }),
      s
    )
    act(() => {
      root.querySelectorAll('input[type=checkbox]')[1].click()
    })
    click(s, root.querySelector('button[aria-label="Send"]'))
    expect(calls).toEqual([{ text: '2. Beta', answered: true, forceSteer: false }])
  })

  function blockSendText(source) {
    const el = pluginModule.Chips({
      attrs: { kind: 'multi', q1: 'Alpha', q2: 'Beta' },
      sessionId: 'sess-1',
      source,
    })
    return el.props.children.find((c) => c && c.props && typeof c.props.onSendText === 'function').props.onSendText
  }

  it('busy: truthy-but-not-true forceSteer (e.g. a click event) does an ordinary submit, no steer', async () => {
    setBusy(true)
    blockSendText('guard-force-steer')('2. Beta', true, { type: 'click', target: {} })
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(requestLog()).toEqual([])
    expect(lastSubmission().text).toBe('2. Beta')
    resetBusy()
  })

  it('busy: forceSteer===true through the same seam calls session.steer', async () => {
    setBusy(true)
    blockSendText('guard-force-steer-true')('2. Beta', true, true)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(requestLog()).toEqual([
      { method: 'session.steer', params: { session_id: 'sess-1', text: '2. Beta' } },
    ])
    expect(lastSubmission()).toBeNull()
    resetBusy()
  })

  it('busy: Send queues a normal submission and never calls session.steer', async () => {
    setBusy(true)
    const s = newSession()
    const root = mount(renderBlock({ kind: 'multi', q1: 'Alpha', q2: 'Beta' }, 'src'), s)
    act(() => {
      root.querySelectorAll('input[type=checkbox]')[1].click()
    })
    click(s, buttonsWithLabels(root).send)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(requestLog()).toEqual([])
    expect(lastSubmission().text).toBe('2. Beta')
    resetBusy()
  })

  it('the Enter key in an answer field still sends normally', async () => {
    const s = newSession()
    const root = mount(renderBlock({ kind: 'answer', q1: 'Deploy?' }, 'src'), s)
    act(() => {
      root.querySelectorAll('input[type=checkbox]')[0].click()
      const field = root.querySelector('input[type=text]')
      field.dispatchEvent(new s.dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(requestLog()).toEqual([])
    expect(lastSubmission().text).toBe('1. Deploy?')
  })
})

describe('host contract', () => {
it('accent tokens are theme-driven: arc glow leads with --ui-accent', () => {
    const src = fs.readFileSync(path.join(import.meta.dirname, '..', 'plugin.js'), 'utf8')
    /* stylesheet must NOT pin --arc-c1: it would beat the runtime-resolved
       inline value inherited from the block root */
    const arcDef = src.split('\n').find((l) => l.includes("'--arc-c1': resolved"))
    expect(arcDef).toBeTruthy()
    expect(src).toContain("color-mix(in srgb, ' + resolved")
    /* geen enkele component pinning meer op dt-primary-first chain */
    expect(src.includes("'var(--dt-primary, var(--accent")).toBe(false)
  })

  it('composer.submit returns true and records the text', () => {
    expect(host.composer.submit('sess-1', 'hello')).toBe(true)
    expect(lastSubmission().text).toBe('hello')
  })
})
