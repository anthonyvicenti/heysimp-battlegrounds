import { cardSet, lookupCard } from './cards.ts'
import type { Rows } from './contracts.ts'

export function cardNotesForRows(rows: Rows): string[] {
  const version = cardSet(rows)
  const seen = new Set<string>()
  const notes: string[] = []
  for (const key of ['choices', 'shop', 'warband', 'hand', 'opponent']) {
    for (const slot of rows[key] ?? []) {
      if (!slot) continue
      const isGolden = /^Golden\s+/i.test(slot) || /\[[^\]]*\bgolden\b[^\]]*\]/i.test(slot)
      const baseName = slot.replace(/^Golden\s+/i, '').replace(/\s+\d+\/\d+.*$/, '').replace(/\s*\[[^\]]*\]$/, '').trim()
      if (!baseName) continue
      const dedupeKey = `${isGolden ? 'golden:' : ''}${baseName.toLowerCase()}`
      if (seen.has(dedupeKey)) continue
      seen.add(dedupeKey)
      const card = isGolden
        ? (lookupCard(`Golden ${baseName}`, version) ?? lookupCard(baseName, version))
        : lookupCard(baseName, version)
      if (card?.effect) {
        notes.push(`${card.golden ? `Golden ${card.name}` : card.name}: ${card.effect}`)
      }
      if (notes.length >= 12) return notes
    }
  }
  return notes
}
