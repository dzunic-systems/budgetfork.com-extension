// The Condis adapter's page functions in Node, with a fake page (one script
// declaring the server actions) and a fetch shaped like Next server actions.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { condis } from '../src/adapters/condis.js';

const ADD = '7fb95a45aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const READ = '70b3b5aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const BUNDLE = `let a=(0,n.createServerReference)("${ADD}",n.callServer,void 0,n.findSourceMapURL,"addToCart");`
  + `let w=(0,n.createServerReference)("${READ}",n.callServer,void 0,n.findSourceMapURL,"fetchCartData");`;

let calls, cart, session, cap;

const rsc = (obj) => ({ status: 200, ok: true, text: async () => `0:{"a":"$@1"}\n1:${JSON.stringify(obj)}\n` });

beforeEach(() => {
  calls = [];
  cart = { '998901': 3 };
  cap = Infinity;
  session = { sessionToken: 'tok-uuid', pickingCenterId: '516', user: { sub: 'x' } };
  delete globalThis.__bfCondisActions;
  globalThis.location = { href: 'https://compraonline.condis.es/', origin: 'https://compraonline.condis.es', pathname: '/' };
  globalThis.document = { scripts: [{ src: 'https://compraonline.condis.es/_next/static/chunks/app.js' }, { src: 'https://www.googletagmanager.com/gtm.js' }, { src: '' }], querySelectorAll: () => [] };
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url, init });
    if (url === '/api/auth/session') return { status: 200, ok: true, json: async () => session };
    if (String(url).endsWith('/chunks/app.js')) return { status: 200, ok: true, text: async () => BUNDLE };
    if (String(url).includes('googletagmanager')) throw new Error('should not fetch third-party scripts');
    const args = JSON.parse(init.body);
    const items = () => Object.entries(cart).map(([k, q]) => ({ catalog_ref_id: k, quantity: q }));
    if (init.headers['next-action'] === READ) return rsc({ items: items() });
    if (init.headers['next-action'] === ADD) {
      const [, token, sku, qty, , , pc] = args;
      assert.equal(token, 'tok-uuid');
      assert.equal(pc, '516');
      if (sku === '404404') return rsc({ cartResponse: null, err: 'Unexpected error while adding to cart' });
      cart[sku] = Math.min(cap, (cart[sku] ?? 0) + qty);
      return rsc({ cartResponse: { items: items() }, err: null });
    }
    return { status: 404, ok: false, text: async () => '' };
  };
});

const line = (over = {}) => ({ store_product_id: '112010', packs: 2, by_weight: false, ...over });

test('ready: a NextAuth session with a user means signed in', async () => {
  assert.deepEqual(await condis.ready(), { signedIn: true });
  session = {};
  assert.equal((await condis.ready()).signedIn, false);
});

test('addLine: action ids from the page scripts; adds on top, other lines untouched', async () => {
  assert.deepEqual(await condis.addLine(line()), { status: 'added' });
  assert.equal(cart['112010'], 2);
  assert.equal(cart['998901'], 3);
  assert.deepEqual(await condis.addLine(line({ packs: 1 })), { status: 'added' });
  assert.equal(cart['112010'], 3);
  assert.equal(calls.filter((c) => String(c.url).endsWith('app.js')).length, 1, 'ids cached');
});

test('addLine: unknown sku → not_found; cap → qty_limited', async () => {
  assert.equal((await condis.addLine(line({ store_product_id: '404404' }))).status, 'not_found');
  cap = 1;
  assert.equal((await condis.addLine(line())).status, 'qty_limited');
});

test('addLine: weighed, bad id, signed out, no action ids', async () => {
  assert.equal((await condis.addLine(line({ by_weight: true }))).status, 'not_supported');
  assert.equal((await condis.addLine(line({ store_product_id: 'x' }))).status, 'not_found');
  session = {};
  assert.equal((await condis.addLine(line())).authLost, true);
  session = { sessionToken: 't', user: {} };
  globalThis.document.scripts = [];
  assert.equal((await condis.addLine(line())).status, 'error');
});
