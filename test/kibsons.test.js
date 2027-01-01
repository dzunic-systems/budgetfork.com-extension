// The Kibsons adapter's page functions in Node, with a fake localStorage
// and fetch shaped like the API seen 2026-12-24.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { kibsons } from '../src/adapters/kibsons.js';

const API = 'https://api.kibsons.com/ecomapi/';
let store, calls, cart, addReply;

beforeEach(() => {
  store = {
    'user-store': JSON.stringify({ state: { UserToken: 'tkn', UserDocNo: '9' } }),
    'address-store': JSON.stringify({ state: { selectedAddress: { addrDocno: 1 } } }),
  };
  globalThis.localStorage = { getItem: (k) => store[k] ?? null };
  calls = [];
  cart = [];
  addReply = null;
  globalThis.fetch = async (url, init = {}) => {
    const body = init.body ? JSON.parse(init.body) : {};
    calls.push({ url, body, auth: init.headers?.Authorization });
    if (url === API + 'Mycart/GetMyQty') return resp(200, { status: 1 });
    if (url === API + 'MyCart/ViewMyCartv2') return resp(200, { status: 1, data: { myCartList: cart } });
    if (url === API + 'mycart/addcartitem') {
      if (addReply) return resp(addReply.status, addReply.body);
      let l = cart.find((c) => c.stockCode === body.StockCode);
      if (!l) cart.push((l = { stockCode: body.StockCode, stockCartQty: 0, stockMaximumOrder: 100 }));
      l.stockCartQty += 1;
      return resp(200, { status: 1, data: { action: 'AddItem', itemQty: l.stockCartQty } });
    }
    return resp(404, {});
  };
});

function resp(status, body) {
  return { status, ok: status >= 200 && status < 300, json: async () => body };
}

test('ready: needs a token and a selected address', async () => {
  assert.deepEqual(await kibsons.ready(), { signedIn: true });
  delete store['address-store'];
  assert.match((await kibsons.ready()).note, /address/);
  store = {};
  assert.equal((await kibsons.ready()).signedIn, false);
});

test('addLine sends one addcartitem per pack, upper-cased, with the bearer token', async () => {
  const r = await kibsons.addLine({ store_product_id: 'gryplgrmp100s1', packs: 3 });
  assert.deepEqual(r, { status: 'added' });
  const adds = calls.filter((c) => c.url.endsWith('addcartitem'));
  assert.equal(adds.length, 3);
  assert.equal(adds[0].body.StockCode, 'GRYPLGRMP100S1');
  assert.equal(adds[0].body.CartType, 'CRT');
  assert.equal(adds[0].auth, 'Bearer tkn');
  assert.equal(cart[0].stockCartQty, 3);
});

test('addLine adds on top of a line already in the cart', async () => {
  cart = [{ stockCode: 'ABC1', stockCartQty: 2, stockMaximumOrder: 100 }];
  assert.deepEqual(await kibsons.addLine({ store_product_id: 'ABC1', packs: 1 }), { status: 'added' });
  assert.equal(cart[0].stockCartQty, 3);
});

test('addLine maps refusals, weighed items and lost sign-in', async () => {
  assert.equal((await kibsons.addLine({ store_product_id: 'X', packs: 1, by_weight: true })).status, 'not_supported');
  addReply = { status: 400, body: { status: 400 } };
  assert.equal((await kibsons.addLine({ store_product_id: 'NOPE', packs: 1 })).status, 'not_found');
  addReply = { status: 200, body: { status: 0, message: 'Item is out of stock' } };
  assert.equal((await kibsons.addLine({ store_product_id: 'X', packs: 1 })).status, 'out_of_stock');
  addReply = { status: 401, body: {} };
  assert.equal((await kibsons.addLine({ store_product_id: 'X', packs: 1 })).authLost, true);
});

test('addLine: stops at the shop limit', async () => {
  cart = [{ stockCode: 'LIM', stockCartQty: 1, stockMaximumOrder: 1 }];
  addReply = { status: 200, body: { status: 1, data: { itemQty: 1 } } };
  assert.equal((await kibsons.addLine({ store_product_id: 'LIM', packs: 2 })).status, 'qty_limited');
});

test('addLine: an answer of quantity 0 is out of stock (live 2027-01-01)', async () => {
  addReply = { status: 200, body: { status: 1, data: { itemQty: 0 } } };
  assert.equal((await kibsons.addLine({ store_product_id: 'HALTHKEXX30GA2', packs: 1 })).status, 'out_of_stock');
});
