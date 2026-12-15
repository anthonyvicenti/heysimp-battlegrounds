import { runConnector } from '@heysimp/module-sdk'
import { cardSet, lookupCard } from './cards.ts'
import type { Rows } from './contracts.ts'
import { watchPowerLog } from './powerLogWatcher.ts'

function cardNotesForRows(rows: Rows): string[] {
  const version = cardSet(rows)
  const seen = new Set<string>()
  const notes: string[] = []
  for (const key of ['choices', 'shop', 'warband', 'hand', 'opponent']) {
    for (const slot of rows[key] ?? []) {
      if (!slot) continue
      const name = slot.replace(/^Golden\s+/i, '').replace(/\s+\d+\/\d+.*$/, '').replace(/\s*\[[^\]]*\]$/, '').trim()
      if (!name || seen.has(name)) continue
      seen.add(name)
      const card = lookupCard(name, version)
      if (card?.effect) notes.push(`${card.name}: ${card.effect}`)
      if (notes.length >= 12) return notes
    }
  }
  return notes
}

runConnector({
  name: 'Hearthstone · Game Log (Power.log)',
  version: '2.0.0',
  start(ctx) {
    const config = ctx.config
    const logsDir = typeof config.logsDir === 'string' ? config.logsDir : undefined
    const configPath = typeof config.configPath === 'string' ? config.configPath : undefined
    const clientConfigPath = typeof config.clientConfigPath === 'string' ? config.clientConfigPath : undefined
    const pollMs = typeof config.pollMs === 'number' && config.pollMs >= 20 ? config.pollMs : undefined
    const debounceMs = typeof config.debounceMs === 'number' && config.debounceMs >= 20 ? config.debounceMs : undefined
    const maxInitialAgeMs = typeof config.maxInitialAgeMs === 'number' && config.maxInitialAgeMs >= 0 ? config.maxInitialAgeMs : undefined
    const autoConfigure = config.autoConfigure === true
    let active = true

    const handle = watchPowerLog({
      runId: ctx.runId,
      sourceId: ctx.sourceId,
      generation: ctx.generation,
      logsDir,
      configPath,
      clientConfigPath,
      autoConfigure,
      pollMs,
      debounceMs,
      maxInitialAgeMs,
      now: () => Date.now(),
      allowed: () => active,
      deliver(candidate, extraContext) {
        const notes = candidate.rows ? cardNotesForRows(candidate.rows) : []
        const rows = candidate.rows
          ? Object.fromEntries(Object.entries(candidate.rows).map(([k, v]) => [k, [...v]]))
          : undefined
        ctx.frame({
          atMs: candidate.atMs,
          facts: { ...candidate.facts },
          ...(rows ? { rows } : {}),
          ...(extraContext ? { extraContext } : {}),
          ...(notes.length ? { notes } : {}),
        })
      },
      stale(message) {
        ctx.stale(message)
      },
      status(message) {
        ctx.status(message ?? null)
      },
    })

    return () => {
      active = false
      handle.stop()
    }
  },
})
