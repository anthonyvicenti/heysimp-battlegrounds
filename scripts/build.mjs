import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { packModule } from '@heysimp/module-sdk';
import { build } from 'esbuild';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
mkdirSync(join(root, 'dist'), { recursive: true });

// 1. Validate schema, verify scripted replays, and pack deterministic canonical .heymod
const packed = packModule(readFileSync(join(root, 'module.json')));
const moduleId = String(packed.document.moduleId);
const heymodPath = join(root, 'dist', `${moduleId}.heymod`);
writeFileSync(heymodPath, packed.bytes);
console.log(`Packed ${packed.bytes.length} bytes -> ${heymodPath} (${packed.qualifiedId} v${packed.document.edition})`);

// 2. Bundle self-contained Connector Protocol v1 executable (runs with ELECTRON_RUN_AS_NODE=1 or node)
await build({
  entryPoints: [join(root, 'src', 'connector.ts')],
  outfile: join(root, 'dist', `${moduleId}-connector.cjs`),
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  logLevel: 'info',
});
