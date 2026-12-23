// Packs the extension for the Chrome Web Store (or sideloading): manifest +
// src/, nothing else. The Web Store ignores and replaces "key".
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';

const { version } = JSON.parse(readFileSync('manifest.json', 'utf8'));
mkdirSync('dist', { recursive: true });
const out = `dist/budgetfork-basket-${version}.zip`;
execFileSync('zip', ['-qr', out, 'manifest.json', 'src'], { stdio: 'inherit' });
console.log(out);
