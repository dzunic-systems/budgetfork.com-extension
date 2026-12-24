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
  store = { 'MO-user': JSON.stringify({ uuid: 'c-1', token: 'tkn', refreshToken: 'r', userUuid: 'c-1' }) };
  globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } };
  globalThis.document = { cookie: '__mo_ui=x; __mo_da=' + encodeURIComponent(JSON.stringify({ postalCode: '08023', warehouse: 'bcn1' })) };
  calls = [];
  cart = { id: 'cart-1', version: 3, lines: [{ product: { id: '3333', limit: 999 }, quantity: 1, sources: ['+SA'], version: 1 }] };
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

test('ready: signed in only with a customer, a token and a delivery area', () => {
  assert.deepEqual(mercadona.ready(), { signedIn: true });
  globalThis.document = { cookie: '__mo_ui=x' };
  assert.match(mercadona.ready().note, /postcode/);
  store = {};
  assert.equal(mercadona.ready().signedIn, false);
});

test('addLine: new product is appended; existing quantities are kept', async () => {
  const r = await mercadona.addLine({ store_product_id: '10504', packs: 2 });
  assert.deepEqual(r, { status: 'added' });
  const put = calls.find((c) => c.method === 'PUT');
  assert.equal(put.url, '/api/customers/c-1/cart/?lang=es&wh=bcn1');
  assert.equal(put.headers.Authorization, 'Bearer tkn');
  assert.deepEqual(put.body, {
    id: 'cart-1',
    version: 3,
    lines: [
      { quantity: 1, product_id: '3333', sources: ['+SA'] },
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
  assert.equal(mercadona.verified, true);
});

test('addLine keeps the page\'s local MO-cart copy in step', async () => {
  await mercadona.addLine({ store_product_id: '10504', packs: 2 });
  const local = JSON.parse(store['MO-cart']);
  assert.equal(local.id, 'cart-1');
  assert.equal(local.version, 4);
  assert.deepEqual(local.lines.map((l) => [l.product_id, l.quantity]), [['3333', 1], ['10504', 2]]);
});

test('addLine: a product Mercadona silently drops is reported not_found', async () => {
  globalThis.fetch = async (url, init = {}) =>
    (init.method ?? 'GET') === 'GET' ? resp(200, cart) : resp(200, { ...cart, version: 4 });
  const r = await mercadona.addLine({ store_product_id: '999999999', packs: 1 });
  assert.equal(r.status, 'not_found');
});

test('addLine: kept in the cart but unavailable is out_of_stock, not added', async () => {
  globalThis.fetch = async (url, init = {}) => {
    if ((init.method ?? 'GET') === 'GET') return resp(200, cart);
    const sent = JSON.parse(init.body);
    return resp(200, {
      ...cart,
      version: 4,
      lines: sent.lines.map((l) => ({
        quantity: l.quantity,
        sources: l.sources,
        product: { id: l.product_id, status: l.product_id === '7031' ? 'temporarily_unavailable' : null, published: l.product_id !== '7031' },
      })),
    });
  };
  assert.equal((await mercadona.addLine({ store_product_id: '7031', packs: 1 })).status, 'out_of_stock');
  assert.equal((await mercadona.addLine({ store_product_id: '4040', packs: 1 })).status, 'added');
});

test('the run ends on a real page and opens the cart drawer', () => {
  assert.equal(new URL(mercadona.cartUrl).pathname, '/');
  let clicked = false;
  globalThis.document = { querySelector: (q) => (q === '[data-testid="cart-button"]' ? { click: () => (clicked = true) } : null) };
  assert.equal(mercadona.showCart(), true);
  assert.equal(clicked, true);
});
