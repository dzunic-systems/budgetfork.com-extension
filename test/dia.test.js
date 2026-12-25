// The Dia adapter's page functions in Node, with a fetch shaped like Dia's
// cart service (PUT sets the quantity) and its cart analytics read.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { dia } from '../src/adapters/dia.js';

let puts, qty, stock, logged, lag;

beforeEach(() => {
  puts = [];
  qty = {};
  stock = 20;
  logged = true;
  lag = 0;
  globalThis.fetch = async (url, init = {}) => {
    if (url === '/api/v1/checkout-insight/initial_analytics/cart') {
      const shown = { ...qty };
      if (lag > 0) { lag--; for (const k of Object.keys(shown)) shown[k] = Math.max(0, shown[k] - 1); }
      const analytics = Object.fromEntries(Object.entries(shown).filter(([, q]) => q > 0).map(([k, q]) => [k, { item_id: k, quantity: q }]));
      return { status: 200, ok: true, json: async () => ({ initial_datalayer: { user_logged: logged }, page_product_analytics: analytics }) };
    }
    if (url === '/api/v1/cart/current/item' && init.method === 'PUT') {
      if (!logged) return { status: 401, ok: false, json: async () => ({}) };
      const b = JSON.parse(init.body);
      puts.push(b);
      if (b.sku_id === '404404') return { status: 206, ok: true, json: async () => ({ code: 206, message: { unavailable: true }, type: 'VALIDATION_ERROR' }) };
      if (b.quantity > stock) return { status: 206, ok: true, json: async () => ({ code: 206, message: { max_quantity_in_stock: stock }, type: 'VALIDATION_ERROR' }) };
      qty[b.sku_id] = b.quantity;
      return { status: 204, ok: true, json: async () => ({}) };
    }
    return { status: 404, ok: false, json: async () => ({}) };
  };
});

const line = (over = {}) => ({ store_product_id: '110226', packs: 2, by_weight: false, ...over });

test('ready: user_logged from the cart analytics', async () => {
  assert.deepEqual(await dia.ready(), { signedIn: true });
  logged = false;
  assert.equal((await dia.ready()).signedIn, false);
});

test('addLine: sets current + packs, keeping the owner\'s own units', async () => {
  assert.deepEqual(await dia.addLine(line()), { status: 'added' });
  assert.deepEqual(puts.at(-1), { sku_id: '110226', quantity: 2 });
  qty['110226'] = 5;
  assert.deepEqual(await dia.addLine(line({ packs: 1 })), { status: 'added' });
  assert.equal(qty['110226'], 6);
});

test('addLine: a lagging cart read is re-read', async () => {
  lag = 1;
  assert.deepEqual(await dia.addLine(line({ packs: 1 })), { status: 'added' });
});

test('addLine: unavailable → out_of_stock; stock cap → qty_limited at the cap', async () => {
  assert.equal((await dia.addLine(line({ store_product_id: '404404' }))).status, 'out_of_stock');
  stock = 3;
  qty['110226'] = 2;
  const r = await dia.addLine(line({ packs: 4 }));
  assert.equal(r.status, 'qty_limited');
  assert.equal(qty['110226'], 3);
  qty['110226'] = 3;
  assert.equal((await dia.addLine(line({ packs: 1 }))).status, 'out_of_stock');
});

test('addLine: weighed, bad id, signed out', async () => {
  assert.equal((await dia.addLine(line({ by_weight: true }))).status, 'not_supported');
  assert.equal((await dia.addLine(line({ store_product_id: 'x' }))).status, 'not_found');
  logged = false;
  assert.equal((await dia.addLine(line())).authLost, true);
});
