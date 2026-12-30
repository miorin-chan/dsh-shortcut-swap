import { openPackage, q, type Pilot } from '@miorin/dsh-plugin-shots'

const pilot: Pilot = {
  locales: ['zh', 'en'],
  scenes: [{
    id: 'main',
    async capture(page, context) {
      await openPackage(page, '@miorin/dsh-shortcut-swap', context.locale)
      const finder = q('[data-dsh-shortcut-swap-settings]')
      await page.waitFor(`!!${q('[data-dsh-shortcut-swap-button]:enabled')}`)
      const witness = await page.waitFor(`${finder}?.innerText.trim()`)
      return { finder, padding: 16, isolate: true, witness }
    },
  }],
}

export default pilot
