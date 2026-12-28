// The Carrefour ES adapter's page functions in Node, with a fetch shaped like
// its product pages (schema.org sku) and one-cart service (POST adds).
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { carrefourEs } from '../src/adapters/carrefour-es.js';

let calls, cart, cap, user;

const page = (sku) => `<script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"Sal","image":"x.jpg","sku":"${sku}","gtin13":"8431876010541"}</script>`;
const SKUS = { '521005130': '2349550000', 'VC4AECOMM-144074': '1440740000' };

beforeEach(() => {
  calls = [];
  cart = {};
  cap = Infinity;
  user = { email: 'x', name: 'y' };
  globalThis.location = { host: 'www.carrefour.es' };
  globalThis.document = { cookie: 'a=1; XSRF-TOKEN=tok%3D1; b=2' };
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url, init });
    if (url === '/cloud-api/header/v1') return { status: 200, ok: true, json: async () => ({ user, cart: {} }) };
    const p = /\/R-([\w-]+)\/p$/.exec(url);
    if (p) {
      if (!SKUS[p[1]]) return { status: 404, ok: false, text: async () => '' };
      return { status: 200, ok: true, text: async () => page(SKUS[p[1]]) };
    }
    const m = /^\/cloud-api\/one-cart-api\/v1\/carts\/current\/items\/(\d+)\?(.*)$/.exec(url);
    if (m && init.method === 'POST') {
      if (document.cookie.includes('XSRF')) assert.equal(init.headers['X-XSRF-TOKEN'], 'tok=1');
      const q = new URLSearchParams(m[2]);
      if (!Object.values(SKUS).includes(m[1])) return { status: 200, ok: true, json: async () => ({}) };
      cart[m[1]] = Math.min(cap, (cart[m[1]] ?? 0) + Number(q.get('quantity')));
      if (cart[m[1]] === 0) return { status: 200, ok: true, json: async () => ({}) };
      return { status: 200, ok: true, json: async () => ({ result_quantity: cart[m[1]] }) };
    }
    return { status: 404, ok: false, json: async () => ({}), text: async () => '' };
  };
});

const line = (over = {}) => ({ store_product_id: '521005130', store_url: 'https://www.carrefour.es/supermercado/sal/R-521005130/p', packs: 2, by_weight: false, ...over });

test('ready: the header service shows the user when signed in', async () => {
  assert.deepEqual(await carrefourEs.ready(), { signedIn: true });
  user = {};
  assert.equal((await carrefourEs.ready()).signedIn, false);
});

test('addLine: sku from the product page, then one POST that adds', async () => {
  assert.deepEqual(await carrefourEs.addLine(line()), { status: 'added' });
  assert.equal(cart['2349550000'], 2);
  const post = calls.find((c) => c.init.method === 'POST');
  assert.match(post.url, /items\/2349550000\?quantity=2&site=food&added_from=product&product_id=521005130$/);
  assert.equal(calls[0].url, '/supermercado/sal/R-521005130/p');
});

test('addLine: no store_url → built path; VC ids work', async () => {
  assert.deepEqual(await carrefourEs.addLine(line({ store_product_id: 'VC4AECOMM-144074', store_url: '' })), { status: 'added' });
  assert.equal(calls[0].url, '/supermercado/p/R-VC4AECOMM-144074/p');
  assert.equal(cart['1440740000'], 2);
});

test('addLine: gone page → not_found; cap → qty_limited / out_of_stock', async () => {
  assert.equal((await carrefourEs.addLine(line({ store_product_id: '111', store_url: '' }))).status, 'not_found');
  cap = 1;
  assert.equal((await carrefourEs.addLine(line())).status, 'qty_limited');
  cap = 0;
  cart = {};
  assert.equal((await carrefourEs.addLine(line())).status, 'not_found');
});

test('addLine: weighed, bad id; no XSRF cookie still adds', async () => {
  assert.equal((await carrefourEs.addLine(line({ by_weight: true }))).status, 'not_supported');
  assert.equal((await carrefourEs.addLine(line({ store_product_id: 'a b' }))).status, 'not_found');
  globalThis.document.cookie = 'a=1';
  assert.deepEqual(await carrefourEs.addLine(line()), { status: 'added' });
  assert.equal('X-XSRF-TOKEN' in calls.at(-1).init.headers, false);
});

test('addLine: a gone product redirects to its category → not_found, nothing added', async () => {
  const inner = globalThis.fetch;
  let to = 'https://www.carrefour.es/supermercado/frescos/hierbas/cat1/c';
  globalThis.fetch = async (url, init) => {
    if (!/\/p$/.test(url)) return inner(url, init);
    return { status: 200, ok: true, redirected: true, url: to, text: async () => page('2349550000') };
  };
  assert.equal((await carrefourEs.addLine(line())).status, 'not_found');
  assert.deepEqual(cart, {});
  // A redirect to the same product under a new name is still that product.
  to = 'https://www.carrefour.es/supermercado/sal-fina/R-521005130/p';
  assert.equal((await carrefourEs.addLine(line())).status, 'added');
});
