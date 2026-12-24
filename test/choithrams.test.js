// The Choithrams adapter's page functions in Node, with a fake localStorage
// and fetch shaped like the API seen 2026-12-24.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { choithrams } from '../src/adapters/choithrams.js';

let store, calls, cart, addresses, addReply;

beforeEach(() => {
  store = { currentUser: JSON.stringify({ customer_id: 42, store_id: 1, access_token: 'tkn', expires_at_utc: new Date(Date.now() + 3600e3).toISOString() }) };
  globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } };
  calls = [];
  cart = [];
  addresses = [{ address_id: 7 }];
  addReply = null;
  globalThis.fetch = async (url, init = {}) => {
    const method = init.method ?? 'GET';
    calls.push({ url, method, body: init.body ? JSON.parse(init.body) : undefined, auth: init.headers?.Authorization });
    if (url.startsWith('/api/websf/customer/address/getall')) return resp(200, { data: { records: addresses }, is_success: true });
    if (url.startsWith('/api/websf/cart/getall')) return resp(200, { data: { records: cart, records_total: cart.length }, is_success: true });
    if (url === '/api/websf/cart/addcart') {
      if (addReply) return resp(addReply.status, addReply.body);
      const b = JSON.parse(init.body);
      cart.push({ product_id: Number(b.product_id), cart_item_quantity: b.quantity });
      return resp(200, { is_success: true });
    }
    return resp(404, {});
  };
});

function resp(status, body) {
  return { status, ok: status >= 200 && status < 300, json: async () => body };
}

test('ready: needs a session, an unexpired token and a saved address', async () => {
  assert.deepEqual(await choithrams.ready(), { signedIn: true });
  addresses = [];
  assert.match((await choithrams.ready()).note, /delivery address/);
  store.currentUser = JSON.stringify({ customer_id: 42, access_token: 't', expires_at_utc: '2020-01-01T00:00:00Z' });
  assert.match((await choithrams.ready()).note, /expired/);
  store = {};
  assert.equal((await choithrams.ready()).signedIn, false);
});

test('addLine posts the site body with the bearer token and checks the cart', async () => {
  const r = await choithrams.addLine({ store_product_id: 64654, packs: 2 });
  assert.deepEqual(r, { status: 'added' });
  const add = calls.find((c) => c.method === 'POST');
  assert.deepEqual(add.body, { store_id: 1, customer_id: 42, product_id: '64654', quantity: 2 });
  assert.equal(add.auth, 'Bearer tkn');
});

test('addLine adds on top of a line already in the cart (addcart sets)', async () => {
  cart = [{ product_id: 64654, cart_item_quantity: 1 }];
  globalThis.fetch = ((inner) => async (url, init = {}) => {
    if (url === '/api/websf/cart/addcart') {
      const b = JSON.parse(init.body);
      calls.push({ url, method: 'POST', body: b });
      cart = [{ product_id: 64654, cart_item_quantity: b.quantity }];
      return resp(200, { is_success: true });
    }
    return inner(url, init);
  })(globalThis.fetch);
  const r = await choithrams.addLine({ store_product_id: 64654, packs: 2 });
  assert.deepEqual(r, { status: 'added' });
  assert.equal(calls.find((c) => c.method === 'POST').body.quantity, 3);
});

test('addLine maps refusals and weighed items', async () => {
  assert.equal((await choithrams.addLine({ store_product_id: 1, packs: 1, by_weight: true })).status, 'not_supported');
  addReply = { status: 400, body: { is_success: false, message: 'Currently stock is not available for this product.' } };
  assert.equal((await choithrams.addLine({ store_product_id: 2, packs: 1 })).status, 'out_of_stock');
  addReply = { status: 400, body: { is_success: false, message: 'This product is currently not available.' } };
  assert.equal((await choithrams.addLine({ store_product_id: 2, packs: 1 })).status, 'not_found');
  addReply = { status: 401, body: {} };
  assert.equal((await choithrams.addLine({ store_product_id: 3, packs: 1 })).authLost, true);
});

test('addLine: accepted but missing from the cart is not_found', async () => {
  addReply = { status: 200, body: { is_success: true } };
  assert.equal((await choithrams.addLine({ store_product_id: 9, packs: 1 })).status, 'not_found');
});
