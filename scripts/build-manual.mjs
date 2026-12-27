// Packs the download for installing by hand (Load unpacked), offered at
// https://app.budgetfork.com/extension while the Web Store listing is not
// published, and as a fallback after. Same code as the Web Store package; the
// manifest also keeps the "key" (see store-manifest.mjs). The files sit at the
// top of the zip, so unpacking gives one folder that can be loaded directly.
//
//   node scripts/build-manual.mjs [output.zip]     (default dist/budgetfork-basket.zip)
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { manualManifest } from './store-manifest.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(process.argv[2] ?? join(root, 'dist/budgetfork-basket.zip'));
const manifest = manualManifest(JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8')));
const stage = mkdtempSync(join(tmpdir(), 'budgetfork-manual-'));
try {
  writeFileSync(join(stage, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  for (const d of ['src', 'icons']) cpSync(join(root, d), join(stage, d), { recursive: true });
  mkdirSync(dirname(out), { recursive: true });
  rmSync(out, { force: true });
  execFileSync('zip', ['-qrX', out, 'manifest.json', 'src', 'icons', '-x', '*.DS_Store'], { cwd: stage, stdio: 'inherit' });
} finally {
  rmSync(stage, { recursive: true, force: true });
}
console.log(out);
