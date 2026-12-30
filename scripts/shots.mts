import { openPackage, q, type Pilot } from '@miorin/dsh-plugin-shots'

const pilot: Pilot = {
  locales: ['zh', 'en'],
  scenes: [{
    id: 'main',
    async capture(page, context) {
      await openPackage(page, '@miorin/dsh-sidebar-shortcut-swap', context.locale)
      const finder = q('[data-dsh-sidebar-shortcut-swap-settings]')
      await page.waitFor(`!!${q('[data-dsh-sidebar-shortcut-swap-button]:enabled')}`)
      const witness = await page.waitFor(`${finder}?.innerText.trim()`)
      return { finder, padding: 16, isolate: true, witness }
    },
  }],
}

export default pilot
