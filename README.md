# HeySimp Battlegrounds Module (`heysimp-battlegrounds`)

Standalone **HeySimp** activity module for **Hearthstone Battlegrounds** (`heysimp.official.battlegrounds`).

Ships two artifacts on every release:
1. **`dist/battlegrounds.heymod`** — declarative v2 module manifest (facts, rows, rules, coaching prompt context, and scripted replays).
2. **`dist/battlegrounds-connector.cjs`** — zero-dependency read-only Hearthstone `Power.log` connector speaking the [HeySimp Connector Protocol v1](https://github.com/anthonyvicenti/heysimp-module-sdk/blob/main/CONNECTOR_PROTOCOL.md) over stdio JSON-lines (strictly read-only by default — never modifies Hearthstone files unless you explicitly enable Power.log configuration in HeySimp Desktop; zero memory reading, zero game inputs).

## Install in HeySimp

1. Open **HeySimp → Modules → Install from GitHub** and enter `anthonyvicenti/heysimp-battlegrounds`, **or**
2. Download `battlegrounds.heymod` from [Releases](https://github.com/anthonyvicenti/heysimp-battlegrounds/releases) and import it via **Modules → Import**.

## Local Development

```bash
npm ci
npm run typecheck
npm run build   # Builds dist/battlegrounds.heymod and dist/battlegrounds-connector.cjs
npm test        # Runs Power.log parser/watcher + stdio connector E2E tests
```
