// BudgetFork Basket — service worker.
//
// Only the BudgetFork web app can talk to it (manifest externally_connectable,
// re-checked here by origin). It answers "hello" with its store adapters, and
// on a "basket-fill" port fills ONE approved store basket in the user's own
// store tab, reporting each line back. It keeps nothing of its own,
// sends nothing outside the store's site, and stops at the store's cart page.

import { adapterFor, ADAPTERS } from './adapters/index.js';
import { runFill, signinNotice } from './core.js';
import { showNotice } from './notice.js';

const VERSION = chrome.runtime.getManifest().version;

const ALLOWED_ORIGINS = new Set(
  (chrome.runtime.getManifest().externally_connectable?.matches ?? []).map((m) => new URL(m.replace('/*', '/')).origin),
);

function allowed(sender) {
  return Boolean(sender?.origin && ALLOWED_ORIGINS.has(sender.origin));
}

chrome.runtime.onMessageExternal.addListener((msg, sender, sendResponse) => {
  if (!allowed(sender)) return false;
  if (msg?.type === 'hello') {
    const all = Object.values(ADAPTERS);
    sendResponse({
      ok: true,
      version: VERSION,
      adapters: all.map((a) => a.store),
      unverified: all.filter((a) => !a.verified).map((a) => a.store),
      signinCheck: true,
    });
    return false;
  }
  // Before a fill: is the user signed in there? Opens the store in a background
  // tab when none is open (a store's sign-in can only be read in its own page).
  // "signin-open" brings that tab to the front, with a notice saying why.
  if (msg?.type === 'signin-check' || msg?.type === 'signin-open') {
    const adapter = adapterFor(msg.store);
    if (!adapter || running) {
      sendResponse({ ok: false });
      return false;
    }
    const work = msg.type === 'signin-check' ? checkSignin(adapter) : openSignin(adapter);
    work.then(sendResponse, () => sendResponse({ ok: false }));
    return true; // answered later
  }
  return false;
});

let running = false; // one basket at a time: the user watches one store tab

chrome.runtime.onConnectExternal.addListener((port) => {
  if (port.name !== 'basket-fill' || !allowed(port.sender)) {
    port.disconnect();
    return;
  }
  let cancelled = false;
  let connected = true;
  port.onDisconnect.addListener(() => {
    connected = false;
    cancelled = true;
  });
  const post = (m) => {
    if (connected) port.postMessage(m);
  };

  port.onMessage.addListener(async (msg) => {
    if (msg?.type === 'cancel') {
      cancelled = true;
      return;
    }
    if (msg?.type !== 'fill') return;
    if (running) {
      post({ type: 'error', message: 'another basket is being filled; wait for it to finish' });
      return;
    }
    const basket = msg.basket;
    const adapter = adapterFor(basket?.store);
    if (!adapter) {
      post({ type: 'error', message: `no adapter for ${basket?.store}` });
      return;
    }
    running = true;
    try {
      await runFill(basket, chromeDeps(adapter, post, () => cancelled));
    } finally {
      running = false;
    }
  });
});

async function checkSignin(adapter) {
  const tabId = await storeTab(adapter, false);
  const r = await inPage(tabId, adapter.ready);
  return { ok: true, signedIn: r.signedIn === true, note: r.note };
}

async function openSignin(adapter) {
  const tabId = await storeTab(adapter, true);
  const { windowId } = await chrome.tabs.get(tabId);
  await chrome.windows.update(windowId, { focused: true });
  const r = await inPage(tabId, adapter.ready).catch(() => ({ signedIn: false }));
  if (!r.signedIn) await notify(tabId, signinNotice(r.note, 'Then go back to BudgetFork to fill your basket.')).catch(() => {});
  return { ok: true, signedIn: r.signedIn === true, note: r.note };
}

/** The store's tab: the one already open, or a new one. Focused when active. */
async function storeTab(adapter, active) {
  const existing = await chrome.tabs.query({ url: adapter.hosts.map((h) => `https://${h}/*`) });
  const tab = existing[0] ?? (await chrome.tabs.create({ url: adapter.startUrl, active }));
  if (active) await chrome.tabs.update(tab.id, { active: true });
  await waitComplete(tab.id);
  return tab.id;
}

// A page function that cannot run (syntax, CSP, tab gone) comes back with no
// result: that is an error, never "not signed in".
async function inPage(tabId, func, args = []) {
  const [res] = await chrome.scripting.executeScript({ target: { tabId }, world: 'MAIN', func, args });
  if (res?.error) throw new Error(`store page script failed: ${res.error.message ?? res.error}`);
  if (res?.result === undefined || res?.result === null) throw new Error('store page script did not run');
  return res.result;
}

const notify = (tabId, text) => chrome.scripting.executeScript({ target: { tabId }, func: showNotice, args: [text] });

function chromeDeps(adapter, post, cancelled) {
  return {
    adapter,
    post,
    cancelled,
    now: () => Date.now(),
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    openStoreTab: () => storeTab(adapter, true),
    notify,
    async tabUrl(tabId) {
      return (await chrome.tabs.get(tabId)).url ?? '';
    },
    ready: (tabId) => inPage(tabId, adapter.ready),
    addLine: (tabId, line) => inPage(tabId, adapter.addLine, [line]),
    showCart: adapter.showCart
      ? async (tabId) => {
          await new Promise((r) => setTimeout(r, 1500)); // let the page's app mount
          return inPage(tabId, adapter.showCart);
        }
      : undefined,
    async navigate(tabId, url) {
      await chrome.tabs.update(tabId, { url, active: true });
      await waitComplete(tabId);
    },
  };
}

function waitComplete(tabId, timeoutMs = 30000) {
  return new Promise((resolve) => {
    const timer = setTimeout(done, timeoutMs);
    function done() {
      clearTimeout(timer);
      chrome.tabs.onUpdated.removeListener(onUpd);
      resolve();
    }
    function onUpd(id, info) {
      if (id === tabId && info.status === 'complete') done();
    }
    chrome.tabs.onUpdated.addListener(onUpd);
    chrome.tabs.get(tabId).then((t) => {
      if (t.status === 'complete') done();
    }, done); // tab gone: the next step reports it
  });
}
