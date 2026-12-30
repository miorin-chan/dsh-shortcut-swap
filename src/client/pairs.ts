import { createPreferenceField, jsonPreferenceCodec } from '@miorin/dsh-client-preferences/storage'
import { PACKAGE_NAME } from './swap.js'

// IDs may outlive their contributing plugins. Resolve to branded IDs from the live catalog before editing.
export type CommandPair = readonly [string, string]
export const samePair = ([a, b]: CommandPair, [x, y]: CommandPair) => a === x && b === y || a === y && b === x

function normalize(raw: unknown): readonly CommandPair[] {
  if (!Array.isArray(raw)) return [['sidebar.left.toggle', 'sidebar.right.toggle']]
  const pairs: CommandPair[] = []
  for (const item of raw) {
    if (!Array.isArray(item) || item.length !== 2 || !item.every(id => typeof id === 'string' && id.trim())) continue
    const pair: CommandPair = [item[0].trim(), item[1].trim()]
    if (pair[0] !== pair[1] && !pairs.some(other => samePair(other, pair))) pairs.push(pair)
  }
  return pairs
}

export function createPairs() {
  return createPreferenceField({
    key: `${PACKAGE_NAME}/pairs.v1`,
    codec: jsonPreferenceCodec(normalize),
    // Read pre-rename pairs until the first edit, including an explicitly cleared list.
    storage: {
      getItem: key => window.localStorage.getItem(key) ?? window.localStorage.getItem('@miorin/dsh-sidebar-shortcut-swap/pairs.v1'),
      setItem: (key, value) => window.localStorage.setItem(key, value),
    },
  })
}
