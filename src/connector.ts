import { runConnector } from '@heysimp/module-sdk'
import { cardNotesForRows } from './notes.ts'
import { watchPowerLog } from './powerLogWatcher.ts'

runConnector({
  name: 'Hearthstone · Game Log (Power.log)',
  version: '2.1.0',
  start(ctx) {
    const config = ctx.config
    const logsDir = typeof config.logsDir === 'string' && config.logsDir.trim() ? config.logsDir.trim() : undefined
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
