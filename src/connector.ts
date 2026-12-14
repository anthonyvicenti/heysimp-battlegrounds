import { createInterface } from 'node:readline'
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

const PROTOCOL = 1

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function emit(payload: Record<string, unknown>): void {
  if (process.stdout.destroyed || process.stdout.writableEnded) return
  process.stdout.write(JSON.stringify({ protocol: PROTOCOL, ...payload }) + '\n')
}

let handle: ReturnType<typeof watchPowerLog> | undefined
let stopped = false

function shutdown(code = 0): void {
  if (stopped) return
  stopped = true
  handle?.stop()
  handle = undefined
  rl.close()
  process.exit(code)
}

emit({ type: 'ready', name: 'Hearthstone · Game Log (Power.log)', version: '1.4.0' })

const rl = createInterface({ input: process.stdin, crlfDelay: Infinity })
rl.on('line', (line) => {
  if (!line.trim()) return
  let msg: unknown
  try {
    msg = JSON.parse(line)
  } catch {
    return
  }
  if (!isRecord(msg) || typeof msg.type !== 'string') return
  if (msg.type === 'start' && !handle && !stopped) {
    const config = isRecord(msg.config) ? msg.config : {}
    const logsDir = typeof config.logsDir === 'string' ? config.logsDir : undefined
    const configPath = typeof config.configPath === 'string' ? config.configPath : undefined
    const clientConfigPath = typeof config.clientConfigPath === 'string' ? config.clientConfigPath : undefined
    const pollMs = typeof config.pollMs === 'number' && config.pollMs >= 20 ? config.pollMs : undefined
    const debounceMs = typeof config.debounceMs === 'number' && config.debounceMs >= 20 ? config.debounceMs : undefined
    const maxInitialAgeMs = typeof config.maxInitialAgeMs === 'number' && config.maxInitialAgeMs >= 0 ? config.maxInitialAgeMs : undefined
    const runId = typeof msg.runId === 'string' ? msg.runId : 'run-1'
    const sourceId = typeof msg.sourceId === 'string' ? msg.sourceId : 'powerlog'
    const generation = typeof msg.generation === 'number' ? msg.generation : 1
    let sequence = 0

    handle = watchPowerLog({
      runId,
      sourceId,
      generation,
      logsDir,
      configPath,
      clientConfigPath,
      pollMs,
      debounceMs,
      maxInitialAgeMs,
      now: () => Date.now(),
      allowed: () => !stopped,
      deliver(candidate, extraContext) {
        const notes = candidate.rows ? cardNotesForRows(candidate.rows) : []
        emit({
          type: 'frame',
          sequence: ++sequence,
          atMs: candidate.atMs,
          facts: candidate.facts,
          ...(candidate.rows ? { rows: candidate.rows } : {}),
          ...(extraContext ? { extraContext } : {}),
          ...(notes.length ? { notes } : {}),
        })
      },
      stale(message) {
        emit({ type: 'stale', message })
      },
      status(message) {
        emit({ type: 'status', message: message ?? null })
      },
    })
  } else if (msg.type === 'stop') {
    shutdown(0)
  }
})
rl.on('close', () => shutdown(0))
