// The Spinneys adapter's page functions in Node, with a fake page (inline
// csrf_token script, header) and a fetch shaped like its basket web-api.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { spinneys } from '../src/adapters/spinneys.js';

let calls, qty, cap, header;

beforeEach(() => {
  calls = [];
  qty = {};
  cap = Infinity;
  header = 'Shop|Your Account|0';
  globalThis.document = {
    title: 'Spinneys',
    scripts: [{ src: '', text: "var csrf_token = 'TOK123';" }],
    querySelector: () => null,
    querySelectorAll: (s) => (s === 'a' ? header.split('|').map((t) => ({ textContent: t, getAttribute: () => (t === 'Your Account' ? '/en-ae/accounts/profile/' : '#') })) : []),
  };
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url, init });
    const m = /^\/en-ae\/basket\/web-api\/add\/(\d+)\/$/.exec(url);
    if (!m || m[1] === '404404') return { status: 404, ok: false, json: async () => { throw new Error('html'); } };
    const before = qty[m[1]] ?? 0;
    if (before < cap) qty[m[1]] = before + 1;
    return { status: 200, ok: true, json: async () => ({ product_id: m[1], before_quantity: String(before), quantity: String(qty[m[1]] ?? 0) }) };
  };
});

const line = (over = {}) => ({ store_product_id: '57148', packs: 2, by_weight: false, ...over });

test('ready: "Your Account" in the header means signed in', async () => {
  assert.deepEqual(await spinneys.ready(), { signedIn: true });
  header = 'Shop|Sign In|0';
  assert.equal((await spinneys.ready()).signedIn, false);
});

test('addLine: one call per pack with the page CSRF token and region', async () => {
  assert.deepEqual(await spinneys.addLine(line()), { status: 'added' });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].init.headers['X-CSRFToken'], 'TOK123');
  assert.equal(calls[0].init.headers['region-id'], 'AE');
  assert.equal(qty['57148'], 2);
});

test('addLine: a cap → qty_limited; nothing kept → not_found; 404 → not_found', async () => {
  cap = 1;
  assert.equal((await spinneys.addLine(line())).status, 'qty_limited');
  cap = 0;
  qty = {};
  assert.equal((await spinneys.addLine(line({ store_product_id: '7' }))).status, 'not_found');
  assert.equal((await spinneys.addLine(line({ store_product_id: '404404' }))).status, 'not_found');
});

test('addLine: weighed, bad id, no token', async () => {
  assert.equal((await spinneys.addLine(line({ by_weight: true }))).status, 'not_supported');
  assert.equal((await spinneys.addLine(line({ store_product_id: 'x' }))).status, 'not_found');
  globalThis.document.scripts = [];
  assert.equal((await spinneys.addLine(line())).authLost, true);
});
