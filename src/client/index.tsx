import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type { ShortcutCatalogEntry } from '@deepseek-ai/dsh-client-shortcuts/client'
import type { ShortcutConfigSnapshot } from '@deepseek-ai/dsh-client-shortcuts/protocol'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type {} from '@deepseek-ai/dsh-client-ui-plugin-manager/client'
import { Button, IconKeyboardOutlineMedium, Input, ShortcutKeys, StateDot } from '@deepseek-ai/dsh-client-ui-primitives'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { KnobRow, KnobsPanel } from '@miorin/dsh-plugin-knobs-ui'
import { useId, useState } from 'react'
import { LABELS, type LabelKey } from './labels.js'
import { createPairs, samePair, type CommandPair } from './pairs.js'
import { inspectSwap, NS, PACKAGE_NAME, swapCurrentBindings, type SwapResult } from './swap.js'

const BUNDLE_CONFIG = 'plugins.bundle.config'
const GENERAL_INTERACTION = 'settings.general.group.interaction.item'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    [NS]: LabelKey
  }
}

interface SwapInjected {
  readonly hooks: {
    readonly config: ObservableSnapshot<ShortcutConfigSnapshot>
    readonly catalog: ObservableSnapshot<readonly ShortcutCatalogEntry[]>
    readonly pairs: ObservableSnapshot<readonly CommandPair[]>
  }
  readonly save: (pairs: readonly CommandPair[]) => boolean
  readonly swap: (pair: CommandPair) => Promise<SwapResult>
}

type SwapProps = PropsLocale<typeof NS> & InjectFace<SwapInjected>

const PAIR_CSS = `
  .dsh-sss-pair { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; }
  .dsh-sss-entry { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 6px; min-width: 0; overflow-wrap: anywhere; }
  .dsh-sss-entry .dsh-sss-badge { display: inline-flex; justify-content: center; align-items: center; box-sizing: border-box; min-height: 22px; padding: 0 8px; border-radius: 8px; background: var(--dsw-alias-bg-module-platform); color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 16px; white-space: nowrap; }
  .dsh-sss-entry .dsh-sss-badge[data-unbound] { color: var(--dsw-alias-label-tertiary); }
  .dsh-sss-arrow { color: var(--dsw-alias-label-tertiary); user-select: none; }
  .dsh-sss-actions { display: flex; flex-wrap: wrap; gap: 8px; }
  @container (max-width: 440px) { .dsh-sss-pair { flex-direction: column; align-items: flex-start; gap: 4px; } .dsh-sss-arrow { display: none; } }
`

const EDITOR_CSS = `${PAIR_CSS}
  .dsh-sss-editor { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto; align-items: center; gap: 8px; }
  .dsh-sss-editor .dsh-sss-input { box-sizing: border-box; width: 100%; height: 32px; min-width: 0; }
  @container (max-width: 520px) { .dsh-sss-editor { grid-template-columns: minmax(0, 1fr); justify-items: start; } }
  @media (pointer: coarse) { .dsh-sss-editor input { font-size: 16px; } }
`

const GENERAL_CSS = `${PAIR_CSS}
  .dsh-sss-general { min-width: 0; container-type: inline-size; padding: 16px 0; color: var(--dsw-alias-label-primary); font-size: 14px; line-height: 22px; }
  .dsh-sss-general-inner { display: flex; align-items: center; justify-content: space-between; gap: 8px 20px; margin-top: 12px; }
  .dsh-sss-general-text { flex: 1 1 200px; min-width: 0; font-size: 13px; }
  .dsh-sss-general p { margin: 4px 0 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary); overflow-wrap: anywhere; }
  .dsh-sss-general p[role='alert'] { color: var(--dsw-alias-state-error-primary); }
  .dsh-sss-general .dsh-sss-general-button { flex-shrink: 0; height: 36px; min-width: 90px; }
  @container (max-width: 440px) { .dsh-sss-general-inner { flex-wrap: wrap; align-items: flex-start; } .dsh-sss-general-text { flex-basis: 100%; } }
`

function PairEditor({ catalog, pairs, onSave, t }: {
  catalog: readonly ShortcutCatalogEntry[]
  pairs: readonly CommandPair[]
  onSave: SwapInjected['save']
  t: SwapProps['t']
}) {
  const optionsId = useId()
  const statusId = useId()
  const [first, setFirst] = useState('')
  const [second, setSecond] = useState('')
  const pair: CommandPair = [first.trim(), second.trim()]
  const complete = pair.every(Boolean)
  const issue = !complete ? undefined
    : pair[0] === pair[1] ? 'sameCommand'
    : !pair.every(id => catalog.some(entry => entry.id === id)) ? 'missing'
    : pairs.some(other => samePair(other, pair)) ? 'duplicate' : undefined
  const disabled = !complete || !!issue
  return (
    <KnobRow icon={<IconKeyboardOutlineMedium size={16} />} title={t('addTitle')} description={t('description')}
      feedback={issue && { id: statusId, text: t(issue), tone: 'alert' }}
      below={
        <div className="dsh-sss-editor">
          <datalist id={optionsId}>
            {catalog.map(entry => <option key={entry.id} value={entry.id} label={entry.label} />)}
          </datalist>
          <Input className="dsh-sss-input" list={optionsId} autoComplete="off" spellCheck={false}
            aria-label={t('first')} placeholder={t('first')} aria-describedby={issue && statusId}
            value={first} onChange={e => setFirst(e.currentTarget.value)} />
          <Input className="dsh-sss-input" list={optionsId} autoComplete="off" spellCheck={false}
            aria-label={t('second')} placeholder={t('second')} aria-describedby={issue && statusId}
            value={second} onChange={e => setSecond(e.currentTarget.value)} />
          <Button variant="outline" size="sm" disabled={disabled} data-sss-add="" onClick={() => {
            if (!disabled && onSave([...pairs, pair])) { setFirst(''); setSecond('') }
          }}>{t('add')}</Button>
        </div>
      }
    />
  )
}

function PairRows({ props, editable }: { props: SwapProps; editable: boolean }) {
  const { useConfig, useCatalog, usePairs, t, save, swap } = props
  const config = useConfig(s => s)
  const catalog = useCatalog(s => s)
  const pairs = usePairs(s => s)
  const groupId = useId()
  const [busy, setBusy] = useState<CommandPair>()
  const [notice, setNotice] = useState<{ pair: CommandPair; result: SwapResult }>()
  const [saveError, setSaveError] = useState(false)
  const onSave = (next: readonly CommandPair[]) => {
    const saved = save(next)
    setSaveError(!saved)
    if (saved) setNotice(undefined)
    return saved
  }
  return <>
    {pairs.map((pair, index) => {
      const { left, right, reason } = inspectSwap(config, catalog, pair)
      const statusId = `${groupId}-${index}`
      const active = busy && samePair(pair, busy)
      const message = busy ? undefined : reason ?? (notice && samePair(pair, notice.pair) && notice.result.revision === config.revision
        ? notice.result.ok ? 'swapped' : 'failed' : undefined)
      const tone = message === 'failed' || message === 'blocked' || message === 'missing' ? 'alert' : 'status'
      const disabled = !!busy || !!reason
      const names = `${left?.label ?? pair[0]} ⇄ ${right?.label ?? pair[1]}`
      const entry = (item: ShortcutCatalogEntry | undefined, id: string) => (
        <span className="dsh-sss-entry" title={id}>
          {item?.label ?? id}
          {item && (item.keys.length ? <ShortcutKeys keys={item.keys} className="dsh-sss-badge" />
            : <span className="dsh-sss-badge" data-unbound="">{t('unbound')}</span>)}
        </span>
      )
      const preview = <span className="dsh-sss-pair" data-dsh-shortcut-swap-pair="">
        {entry(left, pair[0])}<span className="dsh-sss-arrow" aria-hidden="true">⇄</span>{entry(right, pair[1])}
      </span>
      const button = <Button variant="outline" size="sm" className={editable ? undefined : 'dsh-sss-general-button'}
        disabled={disabled} aria-describedby={message && statusId} aria-label={`${t('swap')} · ${names}`}
        data-dsh-shortcut-swap-button="" onClick={async () => {
          if (disabled) return
          setBusy(pair)
          setNotice(undefined)
          try { setNotice({ pair, result: await swap(pair) }) } finally { setBusy(undefined) }
        }}>{active && <StateDot state="ongoing" size={12} />}{t('swap')}</Button>
      const key = JSON.stringify(pair)
      if (!editable) return <div className="dsh-sss-general-inner" key={key} aria-busy={active}>
        <div className="dsh-sss-general-text">{preview}{message && <p id={statusId} role={tone}>{t(message)}</p>}</div>
        {button}
      </div>
      return <KnobRow key={key} wrap="wide" title={preview} description={pair.join(' ⇄ ')} aria-busy={active}
        feedback={message && { id: statusId, text: t(message), tone }}
        control={<div className="dsh-sss-actions">
          {button}
          <Button variant="outline" size="sm" disabled={!!busy} aria-label={`${t('remove')} · ${names}`}
            data-sss-remove="" onClick={() => onSave(pairs.filter(item => item !== pair))}>{t('remove')}</Button>
        </div>} />
    })}
    {editable && <PairEditor catalog={catalog} pairs={pairs} onSave={onSave} t={t} />}
    {editable && saveError && <p role="alert" className="knobs-feedback">{t('saveError')}</p>}
  </>
}

function BundleSwapPanel(props: PropsRuntime<typeof BUNDLE_CONFIG> & SwapProps) {
  if (props.view !== 'page') return null
  return (
    <KnobsPanel scope={PACKAGE_NAME} heading={props.t('sectionTitle')} note={props.t('localOnly')}
      styles={EDITOR_CSS} data-dsh-shortcut-swap-settings="">
      <PairRows props={props} editable />
    </KnobsPanel>
  )
}

function GeneralSwapRow(props: PropsRuntime<typeof GENERAL_INTERACTION> & SwapProps) {
  return (
    <div className="dsh-sss-general" data-dsh-shortcut-swap-general="">
      <style>{GENERAL_CSS}</style>
      {props.t('sectionTitle')}
      <p>{props.t('manage')}</p>
      <PairRows props={props} editable={false} />
    </div>
  )
}

export const inject = ['shortcuts', 'locale', 'slots'] satisfies (keyof Context)[]
type PluginContext = Pick<Context, (typeof inject)[number] | 'effect'>

export function apply(ctx: PluginContext): void {
  const pairs = createPairs()
  let disposed = false
  let pending: { pair: CommandPair; result: Promise<SwapResult> } | undefined
  const swap = (pair: CommandPair) => {
    if (pending && samePair(pending.pair, pair)) return pending.result
    if (disposed || pending || !pairs.getSnapshot().some(item => samePair(item, pair))) {
      return Promise.resolve({ ok: false, revision: ctx.shortcuts.config.getSnapshot().revision })
    }
    const result = swapCurrentBindings(ctx.shortcuts, pair, () => disposed).finally(() => { pending = undefined })
    pending = { pair, result }
    return result
  }
  const injected = (): SwapInjected => ({
    hooks: { config: ctx.shortcuts.config, catalog: ctx.shortcuts.catalog, pairs },
    save: pairs.set,
    swap,
  })
  ctx.effect(() => () => { disposed = true; pairs.dispose() }, `${NS}: lifecycle`)
  ctx.effect(() => ctx.locale.register(NS, LABELS), `${NS}: dictionaries`)
  ctx.slots.inject(BUNDLE_CONFIG, () => ctx.slots.register({ name: BUNDLE_CONFIG, key: PACKAGE_NAME, locale: NS, inject: injected }, BundleSwapPanel))
  ctx.slots.inject(GENERAL_INTERACTION, () => ctx.slots.register({ name: GENERAL_INTERACTION, id: NS, order: 25, locale: NS, inject: injected }, GeneralSwapRow))
}
