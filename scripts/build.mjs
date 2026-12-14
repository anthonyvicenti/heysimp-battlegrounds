import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function canonicalize(value) {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value !== null && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value).sort()) {
      if (value[key] !== undefined) out[key] = canonicalize(value[key]);
    }
    return out;
  }
  return value;
}

mkdirSync(join(root, 'dist'), { recursive: true });

// 1. Pack deterministic .heymod
const doc = JSON.parse(readFileSync(join(root, 'module.json'), 'utf8'));
const bytes = Buffer.from(JSON.stringify(canonicalize(doc)), 'utf8');
const heymodPath = join(root, 'dist', `${doc.moduleId}.heymod`);
writeFileSync(heymodPath, bytes);
console.log(`Packed ${bytes.length} bytes -> ${heymodPath}`);

// 2. Bundle self-contained Connector Protocol v1 executable (runs with ELECTRON_RUN_AS_NODE=1 or node)
await build({
  entryPoints: [join(root, 'src', 'connector.ts')],
  outfile: join(root, 'dist', 'battlegrounds-connector.cjs'),
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  logLevel: 'info',
});
