import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  assertEightLocaleParity,
  createObservableSource,
  createTestContext,
  loadClientBundle,
} from '@miorin/dsh-plugin-test-kit'
import React from 'react'
import TestRenderer, { act } from 'react-test-renderer'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const PACKAGE = '@miorin/dsh-shortcut-swap'
const NS = 'dsh-shortcut-swap'
const bundle = loadClientBundle(new URL('../client.js', import.meta.url), {
  expectedId: PACKAGE,
  primitiveOverrides: {
    ShortcutKeys({ keys, className }) {
      return React.createElement('span', { className, 'data-keys': keys.join(' ') }, ...keys.map((k, i) => React.createElement('kbd', { key: i }, k)))
    },
  },
})
const { plugin } = bundle
const LEFT = 'sidebar.left.toggle'
const RIGHT = 'sidebar.right.toggle'
const FIRST = 'workspace.choose'
const SECOND = 'session.search'
const PAIRS = `${PACKAGE}/pairs.v1`
const leftKey = { code: 'KeyB', modifiers: ['meta'] }
const rightKey = { code: 'KeyB', modifiers: ['meta', 'alt'] }
const customKey = { code: 'KeyK', modifiers: ['meta', 'shift'] }
const chordKey = { code: 'KeyF', secondCode: 'KeyG', modifiers: [] }

const formatKeys = b => !b ? [] : [...b.modifiers.map(m => ({ meta: '⌘', alt: '⌥', shift: '⇧', control: '⌃' }[m] ?? m)), b.code.replace(/^Key/, ''), ...(b.secondCode ? [b.secondCode.replace(/^Key/, '')] : [])]

function fixture({ overrides = {}, status: initialStatus = 'ready', missing = false, issue = null, conflicts = [], failAt = 0, failRollback = false, staleAt = 0, beforeStale, beforeFailure, pauseEdit } = {}) {
  let rev = 0
  let prefs = { ...overrides }
  let status = initialStatus
  const makeConfig = () => ({ status, revision: `r${rev}`, sequence: rev, error: status === 'unreadable' ? 'invalid' : null, usingDefaults: !Object.keys(prefs).length, document: { schemaVersion: 2, profiles: { 'desktop:macos': { ...prefs } } } })
  const makeCatalog = () => (missing ? [LEFT] : [LEFT, RIGHT, FIRST, SECOND]).map((id, i) => {
    const modified = Object.hasOwn(prefs, id)
    const binding = modified ? prefs[id] : [leftKey, rightKey, customKey, chordKey][i]
    const label = ['Toggle left sidebar', 'Toggle right sidebar', 'Choose workspace', 'Search sessions'][i]
    return { id, label, aliases: [], keys: formatKeys(binding), aria: undefined, binding, modified, issue: i === 0 ? issue : null, conflicts: i === 0 ? conflicts : [] }
  })
  const configSource = createObservableSource(makeConfig())
  const catalogSource = createObservableSource(makeCatalog())
  const emit = () => { configSource.publish(makeConfig()); catalogSource.publish(makeCatalog()) }

  const calls = []
  const shortcuts = {
    runtime: 'desktop', platform: 'macos',
    config: configSource, catalog: catalogSource,
    async edit(op, expected) {
      if (pauseEdit) await pauseEdit(calls.length + 1)
      calls.push(op)
      if (expected !== `r${rev}`) return { status: 'stale', snapshot: configSource.getSnapshot() }
      if (calls.length === staleAt) { prefs = beforeStale?.(prefs) ?? prefs; rev += 1; emit(); return { status: 'stale', snapshot: configSource.getSnapshot() } }
      if (calls.length === failAt) { prefs = beforeFailure?.(prefs) ?? prefs; rev += 1; emit(); return { status: 'write-failed', snapshot: configSource.getSnapshot() } }
      if (failRollback && failAt > 0 && calls.length > failAt) return { status: 'write-failed', snapshot: configSource.getSnapshot() }
      if (op.type === 'reset') delete prefs[op.id]
      else prefs[op.id] = op.binding
      rev += 1
      emit()
      return { status: 'saved', snapshot: configSource.getSnapshot() }
    },
  }

  const ctx = createTestContext({ services: { shortcuts } })
  plugin.apply(ctx)

  const injected = (name = 'plugins.bundle.config') => ctx.slots.require(name).options.inject()
  const render = (name, extra = {}, locale = 'en') => {
    if (ctx.locale.getSnapshot().active !== locale) {
      act(() => { ctx.locale.setLocale(locale) })
    }
    const entry = ctx.slots.require(name)
    let renderer
    act(() => {
      renderer = TestRenderer.create(bundle.createSlotElement(entry, { locale: ctx.locale, ownerProps: extra }))
    })
    return renderer
  }

  return {
    calls, ctx, configSource, catalogSource, injected, render,
    current: () => ({ ...prefs }),
    effective: () => {
      const catalog = catalogSource.getSnapshot()
      return { left: catalog[0]?.binding ?? null, right: catalog[1]?.binding ?? null }
    },
    setPrefs(next) { prefs = { ...next }; rev += 1; emit() },
    dispose() {
      ctx.disposeSync()
      ctx.assertClean([configSource, catalogSource])
    },
  }
}

test('registers slots and 8 locales with zero writes on enable and cleans up on dispose', () => {
  assert.deepEqual([...plugin.inject], ['shortcuts', 'locale', 'slots'])
  const f = fixture()
  assert.deepEqual(f.calls, [])
  assert.equal(f.ctx.slots.get('plugins.bundle.config').options.key, PACKAGE)
  assert.equal(f.ctx.slots.get('settings.general.group.interaction.item').options.order, 25)
  assertEightLocaleParity(f.ctx.locale.getNamespace(NS))
  f.dispose()
})

test('swaps live shortcuts back and forth and adapts to later custom edits without state', async () => {
  const other = { code: 'KeyG', modifiers: ['meta'] }
  const f = fixture({ overrides: { 'other.command': other } })
  const r = f.render('plugins.bundle.config', { view: 'page' }, 'zh')
  const btn = () => r.root.findByProps({ 'data-dsh-shortcut-swap-button': '' })
  const keys = () => r.root.findAll(n => n.props['data-keys'] !== undefined).map(n => n.props['data-keys'])

  assert.deepEqual(keys(), ['⌘ B', '⌘ ⌥ B'])
  await act(async () => { btn().props.onClick() })
  assert.deepEqual(f.calls, [{ type: 'set', id: LEFT, binding: null }, { type: 'set', id: RIGHT, binding: leftKey }, { type: 'set', id: LEFT, binding: rightKey }])
  assert.deepEqual(keys(), ['⌘ ⌥ B', '⌘ B'])
  assert.equal(r.root.findByProps({ role: 'status' }).children.join(''), '已交换快捷键。')

  await act(async () => { btn().props.onClick() })
  assert.deepEqual(f.effective(), { left: leftKey, right: rightKey })

  // External edit clears notice; next click swaps the new live values.
  act(() => { f.setPrefs({ 'other.command': other, [LEFT]: customKey, [RIGHT]: rightKey }) })
  assert.equal(r.root.findAllByProps({ role: 'status' }).length, 0)
  await act(async () => { btn().props.onClick() })
  assert.deepEqual(f.effective(), { left: rightKey, right: customKey })
  assert.deepEqual(f.current()['other.command'], other)
  act(() => r.unmount())
  f.dispose()
})

test('swaps one-side-unbound pairs in 2 steps and preserves two-key chords', async () => {
  const f1 = fixture({ overrides: { [RIGHT]: null } })
  assert.equal((await f1.injected().swap([LEFT, RIGHT])).ok, true)
  assert.deepEqual(f1.calls, [{ type: 'set', id: LEFT, binding: null }, { type: 'set', id: RIGHT, binding: leftKey }])
  assert.deepEqual(f1.effective(), { left: null, right: leftKey })
  f1.calls.length = 0
  assert.equal((await f1.injected().swap([LEFT, RIGHT])).ok, true)
  assert.deepEqual(f1.calls, [{ type: 'set', id: RIGHT, binding: null }, { type: 'set', id: LEFT, binding: leftKey }])
  assert.deepEqual(f1.effective(), { left: leftKey, right: null })
  f1.dispose()

  const f2 = fixture({ overrides: { [LEFT]: chordKey } })
  assert.equal((await f2.injected().swap([LEFT, RIGHT])).ok, true)
  assert.deepEqual(f2.effective(), { left: rightKey, right: chordKey })
  f2.dispose()
})

test('disables swap with zero writes when loading, unreadable, unbound, identical, or conflicted', async () => {
  for (const [opts, alert] of [
    [{ status: 'loading' }, false],
    [{ missing: true }, true],
    [{ status: 'unreadable' }, true],
    [{ overrides: { [LEFT]: null, [RIGHT]: null } }, false],
    [{ overrides: { [LEFT]: leftKey, [RIGHT]: leftKey } }, false],
    [{ conflicts: [RIGHT] }, true],
    [{ conflicts: ['other.command'] }, true],
    [{ issue: 'reserved' }, true],
  ]) {
    const f = fixture(opts)
    const r = f.render('settings.general.group.interaction.item')
    assert.equal(r.root.findByProps({ 'data-dsh-shortcut-swap-button': '' }).props.disabled, true)
    assert.equal(r.root.findAllByProps({ role: 'alert' }).length > 0, alert)
    assert.equal((await f.injected().swap([LEFT, RIGHT])).ok, false)
    assert.deepEqual(f.calls, [])
    act(() => r.unmount())
    f.dispose()
  }
})

test('summary view returns null and general settings row triggers swap', async () => {
  const f = fixture()
  const summary = f.render('plugins.bundle.config', { view: 'summary' })
  assert.equal(summary.toJSON(), null)
  act(() => summary.unmount())

  const general = f.render('settings.general.group.interaction.item')
  await act(async () => { general.root.findByProps({ 'data-dsh-shortcut-swap-button': '' }).props.onClick() })
  assert.deepEqual(f.effective(), { left: rightKey, right: leftKey })
  act(() => general.unmount())
  f.dispose()
})

test('retries harmless stale once, aborts on changed sidebar bindings, and rolls back safely', async () => {
  const harmless = fixture({ staleAt: 1 })
  assert.equal((await harmless.injected().swap([LEFT, RIGHT])).ok, true)
  assert.equal(harmless.calls.length, 4)
  harmless.dispose()

  const changed = fixture({ staleAt: 1, beforeStale: p => ({ ...p, [LEFT]: customKey }) })
  const r = changed.render('settings.general.group.interaction.item')
  await act(async () => { r.root.findByProps({ 'data-dsh-shortcut-swap-button': '' }).props.onClick() })
  assert.equal(changed.calls.length, 1)
  assert.equal(r.root.findAllByProps({ role: 'alert' }).length, 1)
  act(() => r.unmount())
  changed.dispose()

  // Rollback defaults via reset; custom via set; never clobber concurrent user edits.
  const def = fixture({ failAt: 3 })
  assert.equal((await def.injected().swap([LEFT, RIGHT])).ok, false)
  assert.deepEqual(def.calls.slice(3), [{ type: 'reset', id: RIGHT }, { type: 'reset', id: LEFT }])
  assert.deepEqual(def.current(), {})
  def.dispose()

  const custom = fixture({ overrides: { [LEFT]: customKey }, failAt: 3 })
  assert.equal((await custom.injected().swap([LEFT, RIGHT])).ok, false)
  assert.deepEqual(custom.calls.slice(3), [{ type: 'reset', id: RIGHT }, { type: 'set', id: LEFT, binding: customKey }])
  assert.deepEqual(custom.current(), { [LEFT]: customKey })
  custom.dispose()

  const concRight = fixture({ failAt: 2, beforeFailure: p => ({ ...p, [RIGHT]: customKey }) })
  assert.equal((await concRight.injected().swap([LEFT, RIGHT])).ok, false)
  assert.deepEqual(concRight.calls.slice(2), [{ type: 'reset', id: LEFT }])
  assert.deepEqual(concRight.current(), { [RIGHT]: customKey })
  concRight.dispose()

  const concLeft = fixture({ failAt: 2, beforeFailure: p => ({ ...p, [LEFT]: customKey }) })
  assert.equal((await concLeft.injected().swap([LEFT, RIGHT])).ok, false)
  assert.equal(concLeft.calls.length, 2)
  assert.deepEqual(concLeft.current(), { [LEFT]: customKey })
  concLeft.dispose()

  // Coalesce overlapping clicks while in flight.
  let release
  const gate = new Promise(done => { release = done })
  const overlap = fixture({ pauseEdit: async n => { if (n === 1) await gate } })
  const p1 = overlap.injected().swap([LEFT, RIGHT]), p2 = overlap.injected().swap([LEFT, RIGHT])
  assert.equal(p1, p2)
  release()
  assert.equal((await p1).ok, true)
  assert.equal(overlap.calls.length, 3)
  overlap.dispose()
})

function withPairs(t, initial = null, legacy = null) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window')
  let stored = initial
  const writes = []
  const localStorage = {
    getItem(key) {
      if (key === '@miorin/dsh-sidebar-shortcut-swap/pairs.v1') return legacy
      assert.equal(key, PAIRS)
      return stored
    },
    setItem(key, value) { assert.equal(key, PAIRS); writes.push(value); stored = value },
  }
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { localStorage } })
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'window', previous)
    else delete globalThis.window
  })
  return { localStorage, writes, read: () => JSON.parse(stored) }
}

test('reads old pairs without writes and keeps an empty new list across restarts', t => {
  const storage = withPairs(t, null, JSON.stringify([[FIRST, SECOND]]))
  const f = fixture()
  assert.deepEqual(f.injected().hooks.pairs.getSnapshot(), [[FIRST, SECOND]])
  assert.deepEqual(storage.writes, [])
  assert.equal(f.injected().save([]), true)
  assert.deepEqual(storage.read(), [])
  assert.deepEqual(f.calls, [])
  f.dispose()
  const restarted = fixture()
  assert.deepEqual(restarted.injected().hooks.pairs.getSnapshot(), [])
  restarted.dispose()
})

test('keeps a cleared legacy list empty', t => {
  withPairs(t, null, '[]')
  const f = fixture()
  assert.deepEqual(f.injected().hooks.pairs.getSnapshot(), [])
  f.dispose()
})

function editor(f) {
  const page = f.render('plugins.bundle.config', { view: 'page' })
  const controls = attr => page.root.findAll(n => n.type === 'button' && n.props[attr] !== undefined)
  const add = () => controls('data-sss-add')[0]
  const remove = index => act(() => { controls('data-sss-remove')[index].props.onClick() })
  function enter(...ids) {
    act(() => page.root.findAllByType('input').forEach((field, i) => field.props.onChange({ currentTarget: { value: ids[i] } })))
    return add().props.disabled
  }
  return { page, enter, add, remove, close: () => act(() => page.unmount()) }
}

test('pairs persist only IDs across restarts, update both slots, and swap only the clicked live commands', async t => {
  const storage = withPairs(t)
  const f = fixture()
  const general = f.render('settings.general.group.interaction.item')
  const swaps = () => general.root.findAll(n => n.type === 'button' && n.props['data-dsh-shortcut-swap-button'] !== undefined)
  const ui = editor(f)
  assert.equal(storage.writes.length, 0)
  assert.equal(swaps().length, 1)
  assert.equal(ui.enter(` ${FIRST} `, SECOND), false)
  act(() => { ui.add().props.onClick() })
  assert.deepEqual(storage.read(), [[LEFT, RIGHT], [FIRST, SECOND]])
  assert.equal(swaps().length, 2)
  assert.deepEqual(f.calls, [])
  act(() => f.setPrefs({ [FIRST]: null }))
  await act(async () => { await swaps()[1].props.onClick() })
  assert.deepEqual(f.current(), { [SECOND]: null, [FIRST]: chordKey })
  assert.equal(storage.writes.length, 1)
  ui.remove(0)
  assert.equal(swaps().length, 1)
  assert.deepEqual(storage.read(), [[FIRST, SECOND]])
  ui.close()
  act(() => general.unmount())
  f.dispose()
  assert.equal(f.calls.length, 2)
  assert.equal(storage.writes.length, 2)

  const second = fixture()
  assert.deepEqual(second.injected().hooks.pairs.getSnapshot(), [[FIRST, SECOND]])
  const next = editor(second)
  next.remove(0)
  next.close()
  second.dispose()
  assert.deepEqual(storage.read(), [])
  assert.deepEqual(second.calls, [])
  const empty = fixture()
  assert.deepEqual(empty.injected().hooks.pairs.getSnapshot(), [])
  assert.equal((await empty.injected().swap([LEFT, RIGHT])).ok, false)
  empty.dispose()
  assert.deepEqual(empty.calls, [])
})

test('rejects incomplete, fixed or missing, repeated and reversed pairs, and keeps draft on storage failure', t => {
  const storage = withPairs(t)
  const f = fixture()
  const ui = editor(f)
  for (const [a, b] of [[FIRST, ' '], [FIRST, 'fixed.stop'], [FIRST, FIRST], [LEFT, RIGHT], [RIGHT, LEFT]]) {
    assert.equal(ui.enter(a, b), true)
    act(() => { ui.add().props.onClick() })
  }
  assert.equal(storage.writes.length, 0)
  storage.localStorage.setItem = () => { throw new Error('Quota exceeded') }
  assert.equal(ui.enter(FIRST, SECOND), false)
  act(() => { ui.add().props.onClick() })
  assert.match(ui.page.root.findByProps({ role: 'alert' }).children.join(''), /Could not save/)
  assert.deepEqual(ui.page.root.findAllByType('input').map(input => input.props.value), [FIRST, SECOND])
  assert.deepEqual(f.injected().hooks.pairs.getSnapshot(), [[LEFT, RIGHT]])
  ui.close()
  f.dispose()
  assert.deepEqual(f.calls, [])
})

test('sanitizes stored pairs without automatic rewrites and isolates overlapping swaps across slots', async t => {
  const storage = withPairs(t, JSON.stringify([[FIRST, SECOND], [SECOND, FIRST], null, [1, 2], [FIRST, FIRST], [LEFT, RIGHT]]))
  let release
  const gate = new Promise(resolve => { release = resolve })
  const f = fixture({ pauseEdit: async n => { if (n === 1) await gate } })
  assert.deepEqual(f.injected().hooks.pairs.getSnapshot(), [[FIRST, SECOND], [LEFT, RIGHT]])
  const first = f.injected().swap([FIRST, SECOND])
  assert.equal((await f.injected('settings.general.group.interaction.item').swap([LEFT, RIGHT])).ok, false)
  release()
  assert.equal((await first).ok, true)
  assert.deepEqual(f.current(), { [FIRST]: chordKey, [SECOND]: customKey })
  f.dispose()
  assert.deepEqual(storage.writes, [])
})
