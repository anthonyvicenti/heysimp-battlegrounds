import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { test } from 'node:test'
import { checkLiveFrame, packModule, replayModule, validateModule } from '@heysimp/module-sdk'
import { BattlegroundsPowerLogParser } from '../src/powerLog.ts'
import { findLatestPowerLog } from '../src/powerLogWatcher.ts'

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
