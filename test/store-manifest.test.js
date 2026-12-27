import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { manualManifest, storeManifest } from '../scripts/store-manifest.mjs';

test('store manifest drops the dev key and localhost, keeps the app origin', () => {
  const dev = JSON.parse(readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));
  assert.ok(dev.key, 'the dev manifest keeps its key (pins the unpacked id)');
  const m = storeManifest(dev);
  assert.equal(m.key, undefined);
  assert.ok(!JSON.stringify(m).includes('localhost'));
  assert.deepEqual(m.externally_connectable.matches, ['https://app.budgetfork.com/*']);
  assert.deepEqual(m.permissions, ['scripting', 'tabs']);
  assert.ok(dev.key, 'the dev manifest object is not mutated');
});

test('store manifest refuses a dev-only origin list', () => {
  assert.throws(() => storeManifest({ icons: { 16: 'a', 48: 'b', 128: 'c' }, externally_connectable: { matches: ['http://localhost:5173/*'] } }), /no web app origin/);
});

test('manual manifest: the store manifest plus the key, so the id is the one the web app knows', () => {
  const dev = JSON.parse(readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));
  const { key, ...rest } = manualManifest(dev);
  assert.deepEqual(rest, storeManifest(dev));
  const hex = createHash('sha256').update(Buffer.from(key, 'base64')).digest('hex').slice(0, 32);
  const id = [...hex].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join('');
  assert.equal(id, 'imegelgempnhjgpkdmcbdlcopgmiifmk');
  assert.throws(() => manualManifest({ ...dev, key: undefined }), /no key/);
});
