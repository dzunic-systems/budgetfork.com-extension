// Every adapter's page functions must survive the trip Chrome makes them take:
// chrome.scripting.executeScript ships func.toString() to the store page and
// calls it there. Method shorthand (`ready() {}`) is not a function expression,
// so it never runs — the bug the first live fill hit (2026-12-23).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ADAPTERS } from '../src/adapters/index.js';

for (const a of Object.values(ADAPTERS)) {
  for (const name of ['ready', 'addLine', 'showCart'].filter((n) => a[n])) {
    test(`${a.store}.${name} runs after toString() (as executeScript sends it)`, () => {
      const src = a[name].toString();
      const fn = new Function(`return (${src});`)();
      assert.equal(typeof fn, 'function');
    });
  }
  test(`${a.store} has hosts, start and cart URLs on those hosts`, () => {
    for (const u of [a.startUrl, a.cartUrl]) assert.ok(a.hosts.includes(new URL(u).hostname), u);
  });
}
