import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { test } from 'node:test'
import { checkLiveFrame, packModule, replayModule, validateModule } from '@heysimp/module-sdk'
import { cardNotesForRows } from '../src/notes.ts'
import { BattlegroundsPowerLogParser } from '../src/powerLog.ts'
import { findHearthstoneLogsDir, findLatestPowerLog, isHearthstonePowerLogEnabled, watchPowerLog } from '../src/powerLogWatcher.ts'

const SAMPLE_BG_LOG = [
  'D 18:40:00.001 GameState.DebugPrintPower() - CREATE_GAME',
  'D 18:40:00.002 GameState.DebugPrintPower() -     GameEntity EntityID=1',
  'D 18:40:00.003 GameState.DebugPrintPower() -         tag=GAME_TYPE value=23',
  'D 18:40:00.004 GameState.DebugPrintPower() -         tag=TURN value=3',
  'D 18:40:00.005 GameState.DebugPrintPower() -         tag=BOARD_VISUAL_STATE value=1',
  'D 18:40:00.006 GameState.DebugPrintPower() -     Player EntityID=2 PlayerID=1 GameAccountId=[hi=144115198130930503 lo=12345]',
  'D 18:40:00.007 GameState.DebugPrintPower() -         tag=HERO_ENTITY value=60',
  'D 18:40:00.008 GameState.DebugPrintPower() -         tag=RESOURCES value=4',
  'D 18:40:00.009 GameState.DebugPrintPower() -         tag=RESOURCES_USED value=0',
  'D 18:40:00.010 GameState.DebugPrintPower() -         tag=PLAYER_TECH_LEVEL value=1',
  'D 18:40:00.011 GameState.DebugPrintPower() -     Player EntityID=3 PlayerID=2 GameAccountId=[hi=0 lo=0]',
  'D 18:40:00.012 GameState.DebugPrintPower() -         tag=HERO_ENTITY value=90',
  'D 18:40:00.013 GameState.DebugPrintGame() - PlayerID=1, PlayerName=Potatoe#1234',
  'D 18:40:00.014 GameState.DebugPrintGame() - PlayerID=2, PlayerName=Bob',
  'D 18:40:00.015 GameState.DebugPrintPower() - FULL_ENTITY - Updating [entityName=Shudderwock id=60 zone=PLAY zonePos=0 cardId=TB_BaconShop_HERO_23 player=1] CardID=TB_BaconShop_HERO_23',
  'D 18:40:00.016 GameState.DebugPrintPower() -     tag=CARDTYPE value=HERO',
  'D 18:40:00.017 GameState.DebugPrintPower() -     tag=HEALTH value=30',
  'D 18:40:00.018 GameState.DebugPrintPower() - FULL_ENTITY - Updating [entityName=Alleycat id=70 zone=PLAY zonePos=1 cardId=CFM_315 player=1] CardID=CFM_315',
  'D 18:40:00.019 GameState.DebugPrintPower() -     tag=CARDTYPE value=MINION',
  'D 18:40:00.020 GameState.DebugPrintPower() -     tag=ZONE value=PLAY',
  'D 18:40:00.021 GameState.DebugPrintPower() -     tag=CONTROLLER value=1',
  'D 18:40:00.022 GameState.DebugPrintPower() -     tag=ATK value=1',
  'D 18:40:00.023 GameState.DebugPrintPower() -     tag=HEALTH value=1',
].join('\n')

test('Power.log parser extracts Battlegrounds turn, gold, tier, and warband cleanly', () => {
  const parser = new BattlegroundsPowerLogParser()
  parser.feedChunk(SAMPLE_BG_LOG)
  const snap = parser.snapshot({ runId: 'r1', sourceId: 's1', generation: 1, sequence: 1, atMs: 1000 })
  assert.ok(snap)
  assert.equal(snap.candidate.facts.phase, 'recruit')
  assert.equal(snap.candidate.facts.turn, 2)
  assert.equal(snap.candidate.facts.gold, 4)
  assert.equal(snap.candidate.facts.tier, 1)
  assert.deepEqual(snap.candidate.rows?.warband, ['Alleycat 1/1'])
  assert.match(snap.extraContext, /Shudderwock/)
})

test('findLatestPowerLog ignores older session when a fresh Hearthstone session has no Power.log yet', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'bg-sessions-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const oldSub = join(dir, 'Hearthstone_2026_12_13_19_00_00')
  const newSub = join(dir, 'Hearthstone_2026_12_13_22_30_00')
  mkdirSync(oldSub, { recursive: true })
  mkdirSync(newSub, { recursive: true })
  writeFileSync(join(oldSub, 'Power.log'), SAMPLE_BG_LOG, 'utf8')
  writeFileSync(join(newSub, 'Hearthstone.log'), '', 'utf8')
  assert.equal(findLatestPowerLog(dir), undefined)
  writeFileSync(join(newSub, 'Power.log'), SAMPLE_BG_LOG, 'utf8')
  assert.equal(findLatestPowerLog(dir), join(newSub, 'Power.log'))
})

test('bundled battlegrounds-connector.cjs streams Connector Protocol v1 frames over stdio', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'bg-connector-e2e-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const logsDir = join(dir, 'Logs')
  const sessionDir = join(logsDir, 'Hearthstone_2026_12_14_00_05_00')
  mkdirSync(sessionDir, { recursive: true })
  writeFileSync(join(dir, 'Hearthstone.exe'), '', 'utf8')
  writeFileSync(join(sessionDir, 'Power.log'), SAMPLE_BG_LOG + '\n', 'utf8')

  const child = spawn(process.execPath, [resolve('dist/battlegrounds-connector.cjs')], {
    stdio: ['pipe', 'pipe', 'pipe'],
  })
  t.after(() => { try { child.kill() } catch {} })

  const messages: Record<string, unknown>[] = []
  const rl = createInterface({ input: child.stdout })
  const gotFrame = new Promise<void>((resolveFrame, rejectFrame) => {
    const timer = setTimeout(() => rejectFrame(new Error('Timed out waiting for connector frame')), 5000)
    rl.on('line', (line) => {
      const msg = JSON.parse(line) as Record<string, unknown>
      messages.push(msg)
      if (msg.type === 'frame') {
        clearTimeout(timer)
        resolveFrame()
      }
    })
  })

  child.stdin.write(JSON.stringify({
    protocol: 1,
    type: 'start',
    runId: 'e2e-1',
    sourceId: 'powerlog',
    generation: 1,
    config: {
      logsDir,
      configPath: join(dir, 'log.config'),
      clientConfigPath: join(dir, 'client.config'),
      pollMs: 25,
      debounceMs: 25,
    },
  }) + '\n')

  await gotFrame
  child.stdin.write(JSON.stringify({ protocol: 1, type: 'stop' }) + '\n')
  await new Promise<void>((res) => child.once('exit', () => res()))

  assert.equal(messages[0]?.type, 'ready')
  const frame = messages.find((m) => m.type === 'frame') as Record<string, unknown>
  assert.ok(frame)
  assert.equal((frame.facts as Record<string, unknown>).turn, 2)
  assert.equal((frame.facts as Record<string, unknown>).gold, 4)
  assert.match(String(frame.extraContext ?? ''), /Shudderwock/)
  // Default connector start is strictly read-only: never edits log.config or client.config without opt-in.
  assert.equal(existsSync(join(dir, 'log.config')), false)
  assert.equal(existsSync(join(dir, 'client.config')), false)

  const validated = validateModule(readFileSync('module.json'))
  const warnings = checkLiveFrame(validated.document, {
    facts: frame.facts as Record<string, number | boolean | string | null>,
    rows: frame.rows as Record<string, (string | null)[]>,
  })
  assert.deepEqual(warnings, [])
})

test('bundled battlegrounds-connector.cjs updates Hearthstone configs only when autoConfigure is explicitly true', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'bg-connector-optin-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const logsDir = join(dir, 'Logs')
  const sessionDir = join(logsDir, 'Hearthstone_2026_12_14_00_05_00')
  mkdirSync(sessionDir, { recursive: true })
  writeFileSync(join(dir, 'Hearthstone.exe'), '', 'utf8')
  writeFileSync(join(sessionDir, 'Power.log'), SAMPLE_BG_LOG + '\n', 'utf8')

  const child = spawn(process.execPath, [resolve('dist/battlegrounds-connector.cjs')], {
    stdio: ['pipe', 'pipe', 'pipe'],
  })
  t.after(() => { try { child.kill() } catch {} })

  const rl = createInterface({ input: child.stdout })
  const gotFrame = new Promise<void>((resolveFrame, rejectFrame) => {
    const timer = setTimeout(() => rejectFrame(new Error('Timed out waiting for opt-in connector frame')), 5000)
    rl.on('line', (line) => {
      const msg = JSON.parse(line) as Record<string, unknown>
      if (msg.type === 'frame') {
        clearTimeout(timer)
        resolveFrame()
      }
    })
  })

  child.stdin.write(JSON.stringify({
    protocol: 1,
    type: 'start',
    runId: 'e2e-optin',
    sourceId: 'powerlog',
    generation: 1,
    config: {
      logsDir,
      configPath: join(dir, 'log.config'),
      clientConfigPath: join(dir, 'client.config'),
      autoConfigure: true,
      pollMs: 25,
      debounceMs: 25,
    },
  }) + '\n')

  await gotFrame
  child.stdin.write(JSON.stringify({ protocol: 1, type: 'stop' }) + '\n')
  await new Promise<void>((res) => child.once('exit', () => res()))

  assert.match(readFileSync(join(dir, 'log.config'), 'utf8'), /FilePrinting=true/)
  assert.match(readFileSync(join(dir, 'client.config'), 'utf8'), /FileSizeLimit\.Int=-1/)
})

test('module.json passes host-parity SDK validation, scripted replays, and matches dist/battlegrounds.heymod', () => {
  const raw = readFileSync('module.json')
  const validated = validateModule(raw)
  const trace = replayModule(validated)
  assert.ok(trace.length > 0)
  for (const step of trace) {
    assert.equal(step.ok, true, `examples[${step.example}].steps[${step.step}]: ${step.reason}`)
  }
  const packed = packModule(raw)
  assert.deepEqual(readFileSync('dist/battlegrounds.heymod'), packed.bytes)
})

test('cardNotesForRows resolves golden minion effect text for both [golden] badges and Golden prefix', () => {
  const plainNotes = cardNotesForRows({ warband: ['Brann Bronzebeard 2/4'] })
  const goldenBadgeNotes = cardNotesForRows({ warband: ['Brann Bronzebeard 4/8 [golden, taunt]'] })
  const goldenPrefixNotes = cardNotesForRows({ warband: ['Golden Brann Bronzebeard 4/8'] })
  assert.equal(plainNotes.length, 1)
  assert.equal(goldenBadgeNotes.length, 1)
  assert.equal(goldenPrefixNotes.length, 1)
  assert.match(plainNotes[0], /^Brann Bronzebeard:.*twice/i)
  assert.match(goldenBadgeNotes[0], /^Golden Brann Bronzebeard:.*three times/i)
  assert.equal(goldenBadgeNotes[0], goldenPrefixNotes[0])
})

test('Power.log parser emits empty arrays for cleared phase rows and parses CHANGE_ENTITY transforms', () => {
  const parser = new BattlegroundsPowerLogParser()
  parser.feedChunk(SAMPLE_BG_LOG)
  // Empty shop & hand should be emitted explicitly as [] during recruit (never omitted).
  const initial = parser.snapshot({ runId: 'r1', sourceId: 's1', generation: 1, sequence: 1, atMs: 1000 })
  assert.ok(initial)
  assert.deepEqual(initial.candidate.rows?.shop, [])
  assert.deepEqual(initial.candidate.rows?.hand, [])
  assert.deepEqual(initial.candidate.rows?.warband, ['Alleycat 1/1'])

  // CHANGE_ENTITY transforms entity 70 into a Golden Brann Bronzebeard.
  parser.feedChunk([
    'D 18:40:05.001 GameState.DebugPrintPower() - CHANGE_ENTITY - Updating Entity=[entityName=Alleycat id=70 zone=PLAY zonePos=1 cardId=CFM_315 player=1] CardID=TB_BaconUps_045',
    'D 18:40:05.002 GameState.DebugPrintPower() -     tag=PREMIUM value=1',
    'D 18:40:05.003 GameState.DebugPrintPower() -     tag=ATK value=4',
    'D 18:40:05.004 GameState.DebugPrintPower() -     tag=HEALTH value=8',
  ].join('\n'))
  const transformed = parser.snapshot({ runId: 'r1', sourceId: 's1', generation: 1, sequence: 2, atMs: 2000 })
  assert.ok(transformed)
  assert.deepEqual(transformed.candidate.rows?.warband, ['Golden Brann Bronzebeard 4/8'])
  const goldenNotes = cardNotesForRows(transformed.candidate.rows!)
  assert.match(goldenNotes[0] ?? '', /^Golden Brann Bronzebeard:.*three times/i)
})

test('watchPowerLog warns when log.config lacks [Power] and calls stale() on mid-session 10 MB truncation', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'bg-watcher-edge-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const logsDir = join(dir, 'Logs')
  const sessionDir = join(logsDir, 'Hearthstone_2026_12_14_01_00_00')
  mkdirSync(sessionDir, { recursive: true })
  const configPath = join(dir, 'log.config')

  assert.equal(isHearthstonePowerLogEnabled(configPath), false)
  const statuses: (string | undefined)[] = []
  const stales: string[] = []
  let delivered = 0
  const handle = watchPowerLog({
    runId: 'w1',
    sourceId: 's1',
    generation: 1,
    logsDir,
    configPath,
    autoConfigure: false,
    pollMs: 20,
    debounceMs: 20,
    now: () => Date.now(),
    allowed: () => true,
    deliver: () => { delivered += 1 },
    stale: (msg) => { stales.push(msg) },
    status: (msg) => { statuses.push(msg) },
  })
  t.after(() => handle.stop())

  // Without Power.log and with log.config disabled, never claim "Connected".
  assert.ok(statuses.some((s) => /not enabled in log\.config/i.test(s ?? '')), JSON.stringify(statuses))
  assert.ok(!statuses.some((s) => /^Connected to Hearthstone/i.test(s ?? '')), JSON.stringify(statuses))

  // Start writing a live Power.log, wait for initial frame, then append mid-session 10 MB truncation banner.
  const logFile = join(sessionDir, 'Power.log')
  writeFileSync(logFile, SAMPLE_BG_LOG + '\n', 'utf8')
  await new Promise((r) => setTimeout(r, 100))
  assert.equal(delivered, 1)
  assert.equal(stales.length, 0)

  writeFileSync(
    logFile,
    SAMPLE_BG_LOG + '\nD 18:45:00.000 GameState.DebugPrintPower() - Truncating log, which has reached the size limit of 10000KB\n',
    'utf8',
  )
  await new Promise((r) => setTimeout(r, 100))
  assert.equal(stales.length, 1)
  assert.match(stales[0], /10 MB limit/i)
  assert.equal(delivered, 1)
})

test('findHearthstoneLogsDir and watchPowerLog resolve install roots, direct Logs folders, and fall back when custom path is invalid', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'bg-logsdir-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const installDir = join(dir, 'Hearthstone')
  const logsDir = join(installDir, 'Logs')
  mkdirSync(logsDir, { recursive: true })

  // Passing the install folder resolves <install>/Logs (not the install folder itself).
  assert.equal(findHearthstoneLogsDir('linux', {}, dir, installDir), logsDir)
  // Passing the Logs folder directly resolves itself.
  assert.equal(findHearthstoneLogsDir('linux', {}, dir, logsDir), logsDir)
  // Passing an invalid path falls back to standard auto-detect paths instead of locking onto a dead path.
  const wineLogs = join(dir, '.wine', 'drive_c', 'Program Files (x86)', 'Hearthstone', 'Logs')
  mkdirSync(wineLogs, { recursive: true })
  assert.equal(findHearthstoneLogsDir('linux', {}, dir, join(dir, 'does-not-exist')), wineLogs)

  // watchPowerLog also resolves an install folder path cleanly via findHearthstoneLogsDir.
  const watcher = watchPowerLog({
    runId: 'w-dir',
    sourceId: 's1',
    generation: 1,
    logsDir: installDir,
    configPath: join(dir, 'log.config'),
    autoConfigure: false,
    pollMs: 1000,
    now: () => Date.now(),
    allowed: () => true,
    deliver: () => {},
    status: () => {},
  })
  t.after(() => watcher.stop())
  assert.equal(watcher.logsDir(), logsDir)
})
