// The Union Coop adapter's page functions in Node, with fake cookies and a
// fetch shaped like Magento 2's customer sections and cart/add form.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { unioncoop } from '../src/adapters/unioncoop.js';

let calls, cart, signedIn, keep, addStatus;

beforeEach(() => {
  globalThis.document = { cookie: 'PHPSESSID=x; form_key=FK123; other=1', querySelector: () => null };
  calls = [];
  cart = [];
  signedIn = true;
  keep = Infinity; // how many the shop keeps per add
  addStatus = 200;
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url, init });
    if (url.startsWith('/customer/section/load/')) {
      return resp(200, {
        customer: signedIn ? { firstname: 'A', fullname: 'A B' } : { data_id: 1 },
        cart: { summary_count: cart.length, items: cart.map((c) => ({ ...c })) },
      });
    }
    const m = /^\/checkout\/cart\/add\/product\/(\d+)\/$/.exec(url);
    if (m) {
      if (addStatus !== 200) return resp(addStatus, {});
      const p = new URLSearchParams(init.body);
      const want = Math.min(Number(p.get('qty')), keep);
      if (want > 0) {
        let l = cart.find((c) => c.product_id === m[1]);
        if (!l) cart.push((l = { product_id: m[1], qty: 0, item_id: String(cart.length + 1) }));
        l.qty += want;
      }
      return resp(200, {});
    }
    return resp(404, {});
  };
});

function resp(status, body) {
  return { status, ok: status >= 200 && status < 300, json: async () => body };
}

const line = (over = {}) => ({ store_product_id: '231357', packs: 2, by_weight: false, ...over });

test('ready: signed in only with a customer name in the section', async () => {
  assert.deepEqual(await unioncoop.ready(), { signedIn: true });
  signedIn = false;
  assert.equal((await unioncoop.ready()).signedIn, false);
});

test('addLine: posts the page form with qty and the form_key cookie', async () => {
  assert.deepEqual(await unioncoop.addLine(line()), { status: 'added' });
  const add = calls.find((c) => c.url.startsWith('/checkout/cart/add/'));
  const p = new URLSearchParams(add.init.body);
  assert.equal(add.url, '/checkout/cart/add/product/231357/');
  assert.equal(p.get('product'), '231357');
  assert.equal(p.get('qty'), '2');
  assert.equal(p.get('form_key'), 'FK123');
  assert.equal(cart[0].qty, 2);
});

test('addLine: adds on top of what is already in the cart', async () => {
  cart.push({ product_id: '231357', qty: 1, item_id: '9' });
  assert.deepEqual(await unioncoop.addLine(line()), { status: 'added' });
  assert.equal(cart[0].qty, 3);
});

test('addLine: nothing kept → not_found; fewer kept → qty_limited', async () => {
  keep = 0;
  assert.equal((await unioncoop.addLine(line())).status, 'not_found');
  keep = 1;
  assert.equal((await unioncoop.addLine(line())).status, 'qty_limited');
});

test('addLine: weighed, bad id, signed out, 404', async () => {
  assert.equal((await unioncoop.addLine(line({ by_weight: true, pack_unit: 'ud', buy_qty: 3 }))).status, 'not_supported');
  assert.equal((await unioncoop.addLine(line({ store_product_id: 'abc' }))).status, 'not_found');
  addStatus = 404;
  assert.equal((await unioncoop.addLine(line())).status, 'not_found');
  signedIn = false;
  assert.equal((await unioncoop.addLine(line())).authLost, true);
});

test('addLine: a cart section that lags the add is read again', async () => {
  const realFetch = globalThis.fetch;
  let stale = 1; // the first section read after the add still shows the old cart
  let added = false;
  globalThis.fetch = async (url, init) => {
    if (url.startsWith('/checkout/cart/add/')) added = true;
    if (added && url.startsWith('/customer/section/load/') && stale > 0) {
      stale--;
      return resp(200, { customer: { firstname: 'A' }, cart: { items: [] } });
    }
    return realFetch(url, init);
  };
  assert.deepEqual(await unioncoop.addLine(line()), { status: 'added' });
});

test('addLine: a loose line is added by weight in kg, rounded up to 100 g', async () => {
  const w = { store_product_id: '6066', packs: 0, by_weight: true, pack_unit: 'g', buy_qty: 230 };
  assert.deepEqual(await unioncoop.addLine(w), { status: 'added' });
  const add = calls.find((c) => c.url.startsWith('/checkout/cart/add/'));
  assert.equal(new URLSearchParams(add.init.body).get('qty'), '0.3');
  assert.equal(cart[0].qty, 0.3);
  calls = [];
  assert.deepEqual(await unioncoop.addLine({ ...w, buy_qty: 15 }), { status: 'added' });
  assert.equal(new URLSearchParams(calls.find((c) => c.url.startsWith('/checkout/cart/add/')).init.body).get('qty'), '0.1');
});

test('addLine: a loose line follows the shop\'s own weight step', async () => {
  for (const [pack_qty, buy_qty, want] of [[500, 100, '0.5'], [500, 700, '1'], [250, 250, '0.25'], [250, 300, '0.5'], [200, 150, '0.2']]) {
    calls = [];
    assert.deepEqual(await unioncoop.addLine({ store_product_id: '6192', packs: 0, by_weight: true, pack_unit: 'g', pack_qty, buy_qty }), { status: 'added' });
    assert.equal(new URLSearchParams(calls.find((c) => c.url.startsWith('/checkout/cart/add/')).init.body).get('qty'), want);
  }
});
