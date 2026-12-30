import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { clickControl, openPackage, q } from '../../../packages/dsh-plugin-shots/dist/index.js'
import { nativeSetBundleEnabled } from '../../../tools/atlas-leaf-pilot/standalone-env.mts'
import { runDisposableWebProfile } from '../../../tools/dsh-web-drive/lib/harness.mts'
import { byText, dismissWelcomeNotice } from '../../../tools/dsh-web-drive/lib/page.mts'

const owner = '@miorin/dsh-sidebar-shortcut-swap'
const plugin = fileURLToPath(new URL('../', import.meta.url))
const editor = '.dsh-sss-editor'
const rows = `document.querySelectorAll('[data-dsh-sidebar-shortcut-swap-pair]')`
const buttons = `document.querySelectorAll('[data-dsh-sidebar-shortcut-swap-button]')`
const prefs = `localStorage.getItem('dsh.keybindings.v1')`
const savedPairs = `JSON.parse(localStorage.getItem('${owner}/pairs.v1'))`
const keys = `[...${rows}[1].querySelectorAll('.dsh-sss-badge')].map(el => el.textContent)`

for (const [theme, locale] of [['light', 'zh'], ['dark', 'en']] as const) {
  await runDisposableWebProfile({ plugins: [plugin], theme, locale }, async ({ page }) => {
    await dismissWelcomeNotice(page)
    await openPackage(page, owner, locale)
    await page.waitFor(`${rows}.length === 1 && !${buttons}[0].disabled`)
    await clickControl(page, q('[data-plugin-detail] [role=tab][id$="-overview"]'), 'overview')
    await page.waitFor(`[...document.querySelectorAll('[data-plugin-detail="${owner}"] img')].some(image => image.alt.includes('${locale === 'zh' ? '命令配对' : 'Command IDs'}') && image.naturalWidth > 0)`)
    await clickControl(page, q('[data-plugin-detail] [role=tab][id$="-settings"]'), 'settings')
    await page.waitFor(`${rows}.length === 1`)
    assert.equal(await page.eval(savedPairs), null)
    const initial = await page.eval(prefs)
    const other = await page.eval(`[...document.querySelectorAll('${editor} option')].map(el => el.value).find(id => !id.startsWith('sidebar.'))`)
    assert.equal(typeof other, 'string')
    const first = 'sidebar.left.toggle'
    await page.typeInto(`${editor} .dsh-sss-input:first-of-type input`, first)
    await page.typeInto(`${editor} .dsh-sss-input:last-of-type input`, String(other))
    await clickControl(page, q('[data-sss-add]'), 'add command pair')
    await page.waitFor(`${rows}.length === 2 && !${buttons}[1].disabled`)
    assert.deepEqual(await page.eval(`${savedPairs}[1]`), [first, other])
    assert.equal(await page.eval(prefs), initial)
    const before = await page.eval(keys) as string[]
    assert.equal(before.length, 2)
    await clickControl(page, `${buttons}[1]`, 'swap new command pair')
    await page.waitFor(`!${buttons}[1].disabled && !!document.querySelector('[data-dsh-sidebar-shortcut-swap-settings] [role=status]')`)
    assert.deepEqual(await page.eval(keys), before.toReversed())
    const swapped = await page.eval(prefs)
    assert.notEqual(swapped, initial)
    await nativeSetBundleEnabled(page, owner, false)
    await page.waitFor(`${rows}.length === 0`)
    assert.equal(await page.eval(prefs), swapped)
    await nativeSetBundleEnabled(page, owner, true)
    await page.waitFor(`${rows}.length === 2 && !${buttons}[1].disabled`)
    assert.equal(await page.eval(prefs), swapped)
    await clickControl(page, q('button[data-signed-out=true][aria-haspopup=menu]'), 'account menu')
    await clickControl(page, byText(locale === 'zh' ? '设置' : 'Settings', '[role=menuitem]'), 'general settings')
    const general = q('[data-dsh-sidebar-shortcut-swap-general]')
    await page.waitFor(`${general}?.querySelectorAll('button').length === 2`)
    await page.eval(`${general}.querySelectorAll('button')[1].focus()`)
    await page.key('Enter')
    await page.waitFor(`!!${general}.querySelector('[role=status]')`)
    await page.key('Escape')
    await page.waitFor(`!${general} && ${rows}.length === 2`)
    await page.waitFor(`JSON.stringify(${keys}) === ${JSON.stringify(JSON.stringify(before))}`)
    await clickControl(page, `document.querySelectorAll('[data-sss-remove]')[1]`, 'remove command pair')
    await page.waitFor(`${rows}.length === 1 && ${savedPairs}.length === 1`)
    await page.session.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 850, deviceScaleFactor: 1, mobile: false })
    await page.waitFor(`${q(editor)}?.clientWidth > 0 && ${q(editor)}.clientWidth < 390`)
    await page.eval(`${q(editor)}.scrollIntoView({block: 'center', behavior: 'instant'})`)
    await page.waitFor(`['${editor}', '[data-dsh-sidebar-shortcut-swap-settings]'].every(selector => {
      const el = document.querySelector(selector)
      const box = el.getBoundingClientRect()
      return box.width > 0 && box.left >= 0 && box.right <= innerWidth && el.scrollWidth <= el.clientWidth + 1
    })`)
    await page.waitFor(`[...document.querySelectorAll('${editor} input')].every(input => {
      const box = input.getBoundingClientRect()
      return document.elementFromPoint(box.left + 5, box.top + box.height / 2) === input
    })`)
    console.log(`${theme} ${locale}: saved pair, swapped live bindings, toggled without writes, swapped back by keyboard, removed pair, checked narrow layout`)
  })
}
