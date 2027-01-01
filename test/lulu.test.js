// The Lulu adapter's page functions in Node, with fake fetch/location/cookie
// shaped like the site seen 2026-12-24.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { lulu } from '../src/adapters/lulu.js';

const HOST = 'gcc.luluhypermarket.com';
const URL1 = `https://${HOST}/en-ae/tomato-uae-500-g/p/1469649-ea/`;
let calls, basket, addReply, profile, page;

beforeEach(() => {
  globalThis.location = { host: HOST };
  globalThis.document = { cookie: 'a=1; csrftoken=CSRF1; b=2' };
  calls = [];
  basket = [{ product: { pk: 47880, sku: '1589502' }, quantity: 1 }];
  addReply = null;
  profile = 200;
  page = `x 1:["$","div",{"product":{"pk":55977,"name":"Tomato UAE 500 g","sku":"1469649_EA","price":"2.44"}}]`;
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url, method: init.method ?? 'GET', headers: init.headers ?? {}, body: init.body ? JSON.parse(init.body) : undefined });
    if (url === '/api/client/users/profile/') return resp(profile, {});
    if (url === '/en-ae/tomato-uae-500-g/p/1469649-ea/') return { status: 200, ok: true, text: async () => page };
    if (url === '/api/client/baskets/v2/basket/scheduled/') return resp(200, { basket: { basketitem_set: basket } });
    if (url.startsWith('/api/client/baskets/v2/basket/?options=')) {
      if (addReply) return resp(addReply.status, addReply.body);
      const b = JSON.parse(init.body);
      const it = basket.find((i) => i.product.pk === b.product);
      if (it) it.quantity += b.quantity;
      else basket.push({ product: { pk: b.product }, quantity: b.quantity });
      return resp(200, { basket: { basketitem_set: basket } });
    }
    return resp(404, {});
  };
});

function resp(status, body) {
  return { status, ok: status >= 200 && status < 300, json: async () => body, text: async () => JSON.stringify(body) };
}

test('ready follows the profile call', async () => {
  assert.deepEqual(await lulu.ready(), { signedIn: true });
  profile = 401;
  assert.equal((await lulu.ready()).signedIn, false);
});

test('addLine reads the pk from the product page and posts it with the CSRF token', async () => {
  const r = await lulu.addLine({ store_product_id: '1469649_EA', store_url: URL1, packs: 2 });
  assert.deepEqual(r, { status: 'added' });
  const add = calls.find((c) => c.method === 'POST');
  assert.deepEqual(add.body, { product: 55977, quantity: 2, attributes: {}, namespace: 'scheduled' });
  assert.equal(add.headers['x-csrftoken'], 'CSRF1');
  assert.equal(basket.find((i) => i.product.pk === 47880).quantity, 1, 'the other line is untouched');
});

test('addLine finds the pk in an escaped RSC string too', async () => {
  page = String.raw`5:T1a,{\"pk\":55977,\"name\":\"Tomato \\\"UAE\\\" 500 g\",\"sku\":\"1469649_EA\"}`;
  assert.deepEqual(await lulu.addLine({ store_product_id: '1469649_EA', store_url: URL1, packs: 1 }), { status: 'added' });
});

test('addLine refuses foreign or missing URLs and unknown pages', async () => {
  assert.equal((await lulu.addLine({ store_product_id: 'X', store_url: 'https://evil.example/p/1/', packs: 1 })).status, 'not_found');
  assert.equal((await lulu.addLine({ store_product_id: 'X', packs: 1 })).status, 'not_found');
  assert.equal((await lulu.addLine({ store_product_id: 'OTHER_SKU', store_url: URL1, packs: 1 })).status, 'not_found');
  assert.equal(calls.filter((c) => c.method === 'POST').length, 0);
});

test('addLine maps refusals and weighed items', async () => {
  assert.equal((await lulu.addLine({ store_product_id: 'X', packs: 1, by_weight: true })).status, 'not_supported');
  addReply = { status: 400, body: { non_fields_error: ['You can add at most 6 of this product.'], quantity_limit: { limit: 6, allowed_to_add: 0 } } };
  const lim = await lulu.addLine({ store_product_id: '1469649_EA', store_url: URL1, packs: 9 });
  assert.equal(lim.status, 'qty_limited');
  assert.match(lim.note, /at most 6/);
  addReply = { status: 400, body: { product: ['Invalid pk'] } };
  assert.equal((await lulu.addLine({ store_product_id: '1469649_EA', store_url: URL1, packs: 1 })).status, 'not_found');
  for (const [n, want] of [[0, 'out_of_stock'], [3, 'qty_limited']]) {
    addReply = { status: 406, body: { non_field_errors: `This product cannot be purchased more than ${n} piece(s).`, error_code: 'basket_300_3' } };
    assert.equal((await lulu.addLine({ store_product_id: '1469649_EA', store_url: URL1, packs: 4 })).status, want);
  }
  addReply = { status: 403, body: {} };
  assert.equal((await lulu.addLine({ store_product_id: '1469649_EA', store_url: URL1, packs: 1 })).authLost, true);
});
