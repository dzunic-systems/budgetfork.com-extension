import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isForbiddenUrl, runFill, validateBasket } from '../src/core.js';

const adapter = { store: 'mercadona', hosts: ['tienda.mercadona.es'], cartUrl: 'https://tienda.mercadona.es/cart' };
const basket = {
  store: 'mercadona',
  lines: [
    { store_product_id: 'a', packs: 1 },
    { store_product_id: 'b', packs: 2 },
  ],
};

function fakeDeps(over = {}) {
  const posted = [];
  const navigated = [];
  let t = 0;
  const deps = {
    adapter,
    post: (m) => posted.push(m),
    cancelled: () => false,
    now: () => t,
    sleep: async (ms) => {
      t += ms;
    },
    openStoreTab: async () => 7,
    tabUrl: async () => 'https://tienda.mercadona.es/categories',
    ready: async () => ({ signedIn: true }),
    addLine: async (_tab, line) => ({ status: 'added', line }),
    navigate: async (_tab, url) => navigated.push(url),
    ...over,
  };
  return { deps, posted, navigated };
}

test('forbidden URLs: checkout and payment, never the cart', () => {
  assert.equal(isForbiddenUrl('https://tienda.mercadona.es/checkout/delivery'), true);
  assert.equal(isForbiddenUrl('https://www.dia.es/compra-online/pago'), true);
  // Magento: exactly the cart page under /checkout/ is allowed, nothing else there.
  assert.equal(isForbiddenUrl('https://www.unioncoop.ae/checkout/cart/'), false);
  assert.equal(isForbiddenUrl('https://www.unioncoop.ae/checkout/cart'), false);
  assert.equal(isForbiddenUrl('https://www.unioncoop.ae/checkout/'), true);
  assert.equal(isForbiddenUrl('https://www.unioncoop.ae/checkout/index/index/'), true);
  assert.equal(isForbiddenUrl('https://www.unioncoop.ae/checkout/cart/add/product/1/'), true);
  assert.equal(isForbiddenUrl('https://www.unioncoop.ae/checkout/cart/?next=checkout'), true);
  assert.equal(isForbiddenUrl('https://www.unioncoop.ae/checkout/#payment'), true);
  assert.equal(isForbiddenUrl('https://x.ae/en/payment?x=1'), true);
  assert.equal(isForbiddenUrl('not a url'), true);
  assert.equal(isForbiddenUrl('https://tienda.mercadona.es/cart'), false);
  assert.equal(isForbiddenUrl('https://tienda.mercadona.es/product/10504/leche'), false);
});

test('validateBasket rejects malformed baskets', () => {
  assert.equal(validateBasket(basket), null);
  assert.match(validateBasket({ store: 'x', lines: [] }), /no lines/);
  assert.match(validateBasket({ store: 'x', lines: [{ store_product_id: 'a', packs: 0 }] }), /pack count/);
  assert.match(validateBasket({ store: 'x', lines: [{ store_product_id: 'a', packs: 99 }] }), /pack count/);
  // A weighed line with no weight is the adapter's "add by hand", not a refusal.
  assert.equal(validateBasket({ store: 'x', lines: [{ store_product_id: 'a', by_weight: true }] }), null);
  assert.match(validateBasket({ store: 'x', lines: [{ store_product_id: 'a', by_weight: true, buy_qty: -5 }] }), /weight/);
  assert.match(validateBasket({ store: 'x', lines: [{ store_product_id: 'a', by_weight: true, buy_qty: 'x' }] }), /weight/);
  assert.equal(validateBasket({ store: 'x', lines: [{ store_product_id: 'a', by_weight: true, buy_qty: 450 }] }), null);
  assert.match(validateBasket({ lines: [{}] }), /no store/);
});

test('a normal run adds every line, reports progress, ends on the cart', async () => {
  const { deps, posted, navigated } = fakeDeps();
  const out = await runFill(basket, deps, { paceMs: 1 });
  assert.deepEqual(out.lines, [
    { store_product_id: 'a', status: 'added' },
    { store_product_id: 'b', status: 'added' },
  ]);
  assert.deepEqual(posted.map((m) => m.type), ['progress', 'progress', 'done']);
  assert.equal(posted.at(-1).cart_url, adapter.cartUrl);
  assert.deepEqual(navigated, [adapter.cartUrl]);
});

test('not signed in: asks, waits, then continues', async () => {
  let calls = 0;
  const { deps, posted } = fakeDeps({ ready: async () => ({ signedIn: ++calls >= 3, note: 'sign in' }) });
  const out = await runFill(basket, deps, { paceMs: 1, signinPollMs: 10 });
  assert.equal(posted[0].type, 'needs_signin');
  assert.equal(out.lines.length, 2);
  assert.equal(calls, 4); // two "yes" in a row: signing in reloads the page
});

test('signing in through pages that cannot be read: keeps waiting, with a notice in the store tab', async () => {
  const answers = [false, 'throw', true, 'throw', true, true];
  const notices = [];
  const { deps } = fakeDeps({
    ready: async () => {
      const a = answers.shift();
      if (a === 'throw') throw new Error('Cannot access contents of the page');
      return { signedIn: a, note: 'Sign in to x in this tab.' };
    },
    notify: async (_tab, text) => notices.push(text),
  });
  const out = await runFill(basket, deps, { paceMs: 1, signinPollMs: 1 });
  assert.equal(out.error, undefined);
  assert.equal(out.lines.length, 2);
  assert.match(notices[0], /^Sign in to x in this tab\. Your basket/);
  assert.equal(notices.at(-1), '');
});

test('never signed in: stops with an error after the timeout, adds nothing', async () => {
  let added = 0;
  const { deps, posted } = fakeDeps({
    ready: async () => ({ signedIn: false }),
    addLine: async () => {
      added++;
      return { status: 'added' };
    },
  });
  const out = await runFill(basket, deps, { signinTimeoutMs: 100, signinPollMs: 30 });
  assert.match(out.error, /not signed in/);
  assert.equal(added, 0);
  assert.equal(posted.at(-1).type, 'error');
});

test('the store tab on a checkout page stops the run before adding', async () => {
  let added = 0;
  const { deps } = fakeDeps({
    tabUrl: async () => 'https://tienda.mercadona.es/checkout/summary',
    addLine: async () => {
      added++;
      return { status: 'added' };
    },
  });
  const out = await runFill(basket, deps, { paceMs: 1 });
  assert.match(out.error, /checkout or payment/);
  assert.equal(added, 0);
});

test('the tab leaving the store stops the run', async () => {
  const { deps } = fakeDeps({ tabUrl: async () => 'https://evil.example/' });
  const out = await runFill(basket, deps, { paceMs: 1 });
  assert.match(out.error, /left the store/);
});

test('line errors are reported per line; unknown statuses become error; auth loss stops', async () => {
  const results = [{ status: 'out_of_stock', note: 'agotado' }, { status: 'weird' }];
  const { deps } = fakeDeps({ addLine: async () => results.shift() });
  const out = await runFill(basket, deps, { paceMs: 1 });
  assert.deepEqual(out.lines, [
    { store_product_id: 'a', status: 'out_of_stock', note: 'agotado' },
    { store_product_id: 'b', status: 'error' },
  ]);

  const { deps: d2 } = fakeDeps({ addLine: async () => ({ status: 'error', authLost: true }) });
  const out2 = await runFill(basket, d2, { paceMs: 1 });
  assert.match(out2.error, /signed out/);
  assert.equal(out2.lines.length, 1);
});

test('a thrown adapter error is one failed line, not a crash', async () => {
  const { deps } = fakeDeps({
    addLine: async (_t, line) => {
      if (line.store_product_id === 'a') throw new Error('boom');
      return { status: 'added' };
    },
  });
  const out = await runFill(basket, deps, { paceMs: 1 });
  assert.deepEqual(out.lines.map((l) => l.status), ['error', 'added']);
});

test('cancel stops before the next line', async () => {
  let cancel = false;
  const { deps } = fakeDeps({
    cancelled: () => cancel,
    addLine: async () => {
      cancel = true;
      return { status: 'added' };
    },
  });
  const out = await runFill(basket, deps, { paceMs: 1 });
  assert.equal(out.error, 'cancelled');
  assert.equal(out.lines.length, 1);
});

test('a basket for another store is refused', async () => {
  const { deps } = fakeDeps();
  const out = await runFill({ ...basket, store: 'dia' }, deps);
  assert.match(out.error, /no adapter for dia/);
});

test('an adapter with a cart drawer gets showCart after the cart navigation', async () => {
  const calls = [];
  const { deps } = fakeDeps({
    adapter: { ...adapter, showCart: () => true },
    navigate: async () => calls.push('navigate'),
    showCart: async () => calls.push('showCart'),
  });
  await runFill(basket, deps, { paceMs: 1 });
  assert.deepEqual(calls, ['navigate', 'showCart']);
});

/** A store tab that Chrome loses: every call on an old tab id fails like Chrome's. */
function vanishingTab(loseBefore) {
  let current = 0;
  const added = [];
  const opened = [];
  const check = (id) => {
    if (id !== current) throw new Error(`No tab with id: ${id}.`);
  };
  return {
    added,
    opened,
    over: {
      openStoreTab: async () => {
        opened.push(++current);
        return current;
      },
      tabUrl: async (id) => {
        if (loseBefore.has(added.length) && loseBefore.delete(added.length)) current += 100;
        check(id);
        return 'https://tienda.mercadona.es/';
      },
      ready: async (id) => (check(id), { signedIn: true }),
      addLine: async (id, line) => (check(id), added.push(line.store_product_id), { status: 'added' }),
      navigate: async (id) => check(id),
    },
  };
}
const four = { store: 'mercadona', lines: ['a', 'b', 'c', 'd'].map((id) => ({ store_product_id: id, packs: 1 })) };

test('the store tab disappearing mid-run: reopened, every line added exactly once', async () => {
  const t = vanishingTab(new Set([2]));
  const { deps, posted } = fakeDeps(t.over);
  const out = await runFill(four, deps, { paceMs: 1 });
  assert.equal(out.error, undefined);
  assert.deepEqual(t.added, ['a', 'b', 'c', 'd']);
  assert.equal(t.opened.length, 2);
  assert.equal(posted.at(-1).type, 'done');
});

test('a tab that keeps disappearing stops the run in plain words', async () => {
  const t = vanishingTab(new Set([1, 2, 3]));
  const { deps } = fakeDeps(t.over);
  const out = await runFill(four, deps, { paceMs: 1 });
  assert.match(out.error, /store tab was closed/);
  assert.deepEqual(out.lines.map((l) => l.store_product_id), ['a', 'b', 'c']);
});

test('a line cut off while it was being added is reported, not repeated', async () => {
  const tries = [];
  const { deps } = fakeDeps({
    addLine: async (_t, line) => {
      tries.push(line.store_product_id);
      if (line.store_product_id === 'a') throw new Error('Frame with ID 0 was removed.');
      return { status: 'added' };
    },
  });
  const out = await runFill(basket, deps, { paceMs: 1 });
  assert.deepEqual(tries, ['a', 'b']);
  assert.match(out.lines[0].note, /check your cart/);
  assert.deepEqual(out.lines.map((l) => l.status), ['error', 'added']);
});
