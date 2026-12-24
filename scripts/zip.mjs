// Packs the extension for the Chrome Web Store: a store manifest + src/ +
// icons/, nothing else. The store manifest is the dev manifest without the
// dev "key" (it pins the unpacked extension's id; the Web Store assigns its
// own) and without localhost in externally_connectable (only the production
// web app may talk to the published extension). Packing refuses if either is
// still there, so a dev build can never be uploaded by mistake.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { storeManifest } from './store-manifest.mjs';

const dev = JSON.parse(readFileSync('manifest.json', 'utf8'));
const store = storeManifest(dev);

const stage = 'dist/stage';
rmSync(stage, { recursive: true, force: true });
mkdirSync(stage, { recursive: true });
writeFileSync(`${stage}/manifest.json`, JSON.stringify(store, null, 2) + '\n');
cpSync('src', `${stage}/src`, { recursive: true });
cpSync('icons', `${stage}/icons`, { recursive: true });

const out = `budgetfork-basket-${store.version}.zip`;
rmSync(`dist/${out}`, { force: true });
execFileSync('zip', ['-qr', `../${out}`, '.'], { cwd: stage, stdio: 'inherit' });
console.log(`dist/${out}`);
