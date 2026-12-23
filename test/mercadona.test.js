// The Mercadona adapter's page functions, run in Node with a fake
// localStorage and fetch. The request/response shapes here are the EXPECTED
// ones (adapter is unverified): update them from the discovery recording.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mercadona } from '../src/adapters/mercadona.js';

let store;
let calls;
let cart;
let putStatus;

beforeEach(() => {
  store = { 'MO-user': JSON.stringify({ customerId: 'c-1', token: 'tkn' }) };
  globalThis.localStorage = { getItem: (k) => store[k] ?? null };
  calls = [];
  cart = { id: 'cart-1', version: 3, lines: [{ product_id: '3333', quantity: 1 }] };
  putStatus = [200];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url, method: init.method ?? 'GET', body: init.body ? JSON.parse(init.body) : undefined, headers: init.headers });
    if ((init.method ?? 'GET') === 'GET') return resp(200, cart);
    const status = putStatus.shift() ?? 200;
    if (status !== 200) return resp(status, {});
    const sent = JSON.parse(init.body);
    cart = { ...cart, version: cart.version + 1, lines: sent.lines };
    return resp(200, cart);
  };
});

function resp(status, body) {
  return { status, ok: status >= 200 && status < 300, json: async () => body };
}

test('ready: signed in only with a customer and a token', () => {
  assert.deepEqual(mercadona.ready(), { signedIn: true });
  store = {};
  assert.equal(mercadona.ready().signedIn, false);
});

test('addLine: new product is appended; existing quantities are kept', async () => {
  const r = await mercadona.addLine({ store_product_id: '10504', packs: 2 });
  assert.deepEqual(r, { status: 'added' });
  const put = calls.find((c) => c.method === 'PUT');
  assert.equal(put.url, '/api/customers/c-1/cart/');
  assert.equal(put.headers.Authorization, 'Bearer tkn');
  assert.deepEqual(put.body, {
    id: 'cart-1',
    version: 3,
    lines: [
      { quantity: 1, product_id: '3333', sources: [] },
      { quantity: 2, product_id: '10504', sources: [] },
    ],
  });
});

test('addLine: a product already in the cart gets the packs added on top', async () => {
  await mercadona.addLine({ store_product_id: '3333', packs: 2 });
  const put = calls.find((c) => c.method === 'PUT');
  assert.equal(put.body.lines[0].quantity, 3);
});

test('addLine: a version conflict re-reads once', async () => {
  putStatus = [409, 200];
  const r = await mercadona.addLine({ store_product_id: '10504', packs: 1 });
  assert.equal(r.status, 'added');
  assert.equal(calls.filter((c) => c.method === 'GET').length, 2);
});

test('addLine: signed out, unknown product, by-weight', async () => {
  putStatus = [401];
  assert.equal((await mercadona.addLine({ store_product_id: '1', packs: 1 })).authLost, true);
  putStatus = [404];
  assert.equal((await mercadona.addLine({ store_product_id: '1', packs: 1 })).status, 'not_found');
  assert.equal((await mercadona.addLine({ store_product_id: '1', by_weight: true, buy_qty: 300 })).status, 'not_supported');
  store = {};
  assert.equal((await mercadona.addLine({ store_product_id: '1', packs: 1 })).authLost, true);
});

test('the adapter never targets checkout', () => {
  assert.doesNotMatch(mercadona.cartUrl, /checkout|pago|payment/);
  assert.equal(mercadona.verified, false, 'flip to true only after discovery confirms the endpoints');
});
