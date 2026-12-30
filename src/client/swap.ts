import type { ShortcutCatalogEntry, Shortcuts } from '@deepseek-ai/dsh-client-shortcuts/client'
import type {
  ShortcutBinding,
  ShortcutCommandId,
  ShortcutConfigSnapshot,
  ShortcutEdit,
  ShortcutRevision,
} from '@deepseek-ai/dsh-client-shortcuts/protocol'
import type { CommandPair } from './pairs.js'

export const PACKAGE_NAME = '@miorin/dsh-sidebar-shortcut-swap'
export const NS = 'dsh-sidebar-shortcut-swap'

type ProfileKey = `${Shortcuts['runtime']}:${Shortcuts['platform']}`
type Override = { readonly has: false } | { readonly has: true; readonly binding: ShortcutBinding | null }
export type SwapResult = { readonly ok: boolean; readonly revision: ShortcutRevision }

function sameBinding(a: ShortcutBinding | null | undefined, b: ShortcutBinding | null | undefined): boolean {
  if (a == null || b == null) return a === b
  return a.code === b.code && a.secondCode === b.secondCode && a.modifiers.join(',') === b.modifiers.join(',')
}

function readOverride(snapshot: ShortcutConfigSnapshot, profile: ProfileKey, id: ShortcutCommandId): Override {
  const table = snapshot.document.profiles[profile]
  return table && Object.hasOwn(table, id) ? { has: true, binding: table[id] ?? null } : { has: false }
}

const sameOverride = (a: Override, b: Override) => a.has && b.has ? sameBinding(a.binding, b.binding) : a.has === b.has

export function inspectSwap(config: ShortcutConfigSnapshot, catalog: readonly ShortcutCatalogEntry[], pair: CommandPair) {
  const left = catalog.find(row => row.id === pair[0])
  const right = catalog.find(row => row.id === pair[1])
  const reason = config.status === 'loading' ? 'loading'
    : !left || !right ? 'missing'
    : config.status !== 'ready' || left.issue || right.issue || left.conflicts.length || right.conflicts.length ? 'blocked'
    : sameBinding(left.binding, right.binding) ? 'identical' : undefined
  return { left, right, reason } as const
}

/**
 * Swap the current effective bindings of two editable commands.
 * Holds no persistent state; releases an occupied key before reassigning it and
 * rolls partial writes back to each command's exact pre-click override unless superseded.
 */
export async function swapCurrentBindings(shortcuts: Shortcuts, pair: CommandPair, isDisposed: () => boolean): Promise<SwapResult> {
  const profile: ProfileKey = `${shortcuts.runtime}:${shortcuts.platform}`
  const start = shortcuts.config.getSnapshot()
  const { left, right, reason } = inspectSwap(start, shortcuts.catalog.getSnapshot(), pair)
  if (reason || !left || !right) return { ok: false, revision: start.revision }

  const [source, destination] = left.binding ? [left, right] : [right, left]
  const steps: ShortcutEdit[] = [
    { type: 'set', id: source.id, binding: null },
    { type: 'set', id: destination.id, binding: source.binding },
  ]
  if (destination.binding) steps.push({ type: 'set', id: source.id, binding: destination.binding })

  const edit = async (op: ShortcutEdit, revision: ShortcutRevision) => {
    try { return await shortcuts.edit(op, revision) }
    catch (error) { console.warn(`${NS}: shortcut preferences could not be updated`, error); return undefined }
  }

  let accepted = start
  let latest = start
  let saved = 0
  let retried = false

  for (let i = 0; i < steps.length;) {
    if (isDisposed()) break
    const res = await edit(steps[i], accepted.revision)
    if (res?.snapshot) latest = res.snapshot
    if (res?.status === 'saved') { accepted = res.snapshot; saved += 1; i += 1; continue }
    if (saved === 0 && res?.status === 'stale' && !retried && !isDisposed()) {
      retried = true
      const next = shortcuts.config.getSnapshot()
      const nextSnap = next.sequence > latest.sequence ? next : latest
      const check = inspectSwap(nextSnap, shortcuts.catalog.getSnapshot(), pair)
      if (!check.reason && sameBinding(check.left?.binding, left.binding) && sameBinding(check.right?.binding, right.binding)
        && [left, right].every(({ id }) => sameOverride(readOverride(nextSnap, profile, id), readOverride(start, profile, id)))) {
        accepted = nextSnap
        continue
      }
    }
    if (saved > 0) console.warn(`${NS}: shortcuts were not swapped (${res?.status ?? 'error'})`)
    break
  }

  if (saved === steps.length) return { ok: true, revision: accepted.revision }

  // Only a successful final step can edit the source twice, and it needs no rollback.
  for (const { id } of [source, destination].slice(0, saved).reverse()) {
    const live = shortcuts.config.getSnapshot()
    const current = live.sequence > latest.sequence ? live : latest
    if (current.status !== 'ready' || !sameOverride(readOverride(current, profile, id), readOverride(accepted, profile, id))) continue
    const before = readOverride(start, profile, id)
    const op: ShortcutEdit = before.has ? { type: 'set', id, binding: before.binding } : { type: 'reset', id }
    const res = await edit(op, current.revision)
    if (res?.snapshot) latest = res.snapshot
    if (res?.status !== 'saved') console.warn(`${NS}: could not restore the intermediate shortcut edit (${res?.status ?? 'error'})`)
  }

  const end = shortcuts.config.getSnapshot()
  return { ok: false, revision: (end.sequence > latest.sequence ? end : latest).revision }
}
