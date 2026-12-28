// The fill run, free of Chrome APIs so it can be tested in Node.
//
// A run takes ONE approved store basket (from the BudgetFork web app), makes
// sure the user is signed in to that store in their own tab, adds each line
// through the store adapter, and ends on the store's cart page. It never
// checks out or pays: navigation to anything that looks like checkout or
// payment is refused, and adapters can only add lines and report the cart URL.

/** Line statuses the API accepts (internal/api/basket_store.go). */
export const LINE_STATUSES = new Set(['added', 'not_found', 'out_of_stock', 'qty_limited', 'not_supported', 'error']);

/** Paths no run may ever open, whatever the adapter says. */
const FORBIDDEN = /(checkout|payment|pago|pagar|pay\b|order-confirm|confirmar-pedido|place-order|\/order\/|tramitar)/i;

/** Magento's CART page lives under /checkout/ ("/checkout/cart/"); exactly
 *  that page is allowed, never anything below it or the checkout itself. */
const MAGENTO_CART = /^\/checkout\/cart\/?$/i;

export function isForbiddenUrl(url) {
  try {
    const u = new URL(url);
    const path = MAGENTO_CART.test(u.pathname) ? '/cart/' : u.pathname;
    return FORBIDDEN.test(path + u.search + u.hash);
  } catch {
    return true;
  }
}

/**
 * validateBasket checks the shape the web app sent. It returns an error string,
 * or null when the basket is usable. The basket was approved server-side
 * (hash-checked); this guards the extension against a malformed message.
 */
export function validateBasket(basket) {
  if (!basket || typeof basket !== 'object') return 'no basket';
  if (typeof basket.store !== 'string' || !basket.store) return 'basket has no store';
  if (!Array.isArray(basket.lines) || basket.lines.length === 0) return 'basket has no lines';
  if (basket.lines.length > 200) return 'basket is too large';
  for (const l of basket.lines) {
    if (!l || typeof l.store_product_id !== 'string' || !l.store_product_id) return 'a line has no store product id';
    if (!l.by_weight && !(Number.isInteger(l.packs) && l.packs >= 1 && l.packs <= 50)) return `bad pack count for ${l.store_product_id}`;
    // A weighed line without a usable weight is left to the adapter ("add it by
    // hand"), never a reason to refuse the whole basket (2026-12-25: a 0 g
    // garlic line stopped a Union Coop fill before it started).
    if (l.by_weight && l.buy_qty != null && !(typeof l.buy_qty === 'number' && l.buy_qty >= 0 && l.buy_qty <= 20000)) return `bad weight for ${l.store_product_id}`;
  }
  return null;
}

/** Chrome's words for a tab that no longer exists: nothing ran in it. */
const isTabGone = (e) => /no tab with id/i.test(String(e?.message ?? e));

/** The notice shown in the store tab while the user has to sign in there. */
export function signinNotice(note, then) {
  return `${String(note || 'Sign in to this store in this tab.').slice(0, 160)} ${then}`;
}

/** How often a run reopens the store tab before it takes the hint and stops. */
const MAX_REOPENS = 2;

/**
 * runFill drives one basket. deps (all async unless noted):
 *   adapter        the store adapter (src/adapters/*.js)
 *   openStoreTab() → tab id, focused on the adapter's start URL; called again
 *                  when the tab disappears during the run
 *   tabUrl(tab)    → the tab's current URL
 *   ready(tab)     → {signedIn, note?}  (runs adapter.ready in the page)
 *   addLine(tab, line) → {status, note?} (runs adapter.addLine in the page)
 *   navigate(tab, url)
 *   showCart(tab)  (optional; runs adapter.showCart in the page)
 *   notify(tab, text) (optional; shows a notice in the store tab, '' removes it)
 *   sleep(ms)
 *   post(msg)      sync: send a message to the web app's port
 *   cancelled()    sync: true once the user cancelled
 *   now()          sync: ms clock
 * Options: paceMs between lines; signinTimeoutMs to wait for a sign-in.
 */
export async function runFill(basket, deps, { paceMs = 1000, signinTimeoutMs = 5 * 60 * 1000, signinPollMs = 3000 } = {}) {
  const lines = [];
  const stop = (message) => {
    deps.post({ type: 'error', message, lines });
    return { lines, error: message };
  };

  const bad = validateBasket(basket);
  if (bad) return stop(bad);
  const { adapter } = deps;
  if (!adapter || adapter.store !== basket.store) return stop(`no adapter for ${basket.store}`);

  let tab;
  let reopens = 0;

  // The user is looking at the store tab, so the reason for waiting is shown
  // there too. Best effort: a sign-in page may be on a host we cannot touch.
  const notify = async (text) => {
    try {
      await deps.notify?.(tab, text);
    } catch {
      /* the BudgetFork tab says it as well */
    }
  };

  // Waits until the user is signed in in the store tab (they sign in
  // themselves). Returns the reason to stop, or null when ready.
  const waitReady = async () => {
    let r = await deps.ready(tab);
    if (r.signedIn) return null;
    deps.post({ type: 'needs_signin', store: basket.store, note: r.note });
    const deadline = deps.now() + signinTimeoutMs;
    // Signing in reloads the page, so one "yes" can come just before another
    // page load: two in a row are needed before anything is added.
    for (let yes = 0; yes < 2; ) {
      if (deps.cancelled()) {
        await notify('');
        return 'cancelled';
      }
      if (deps.now() > deadline) {
        await notify('');
        return `not signed in to ${adapter.hosts[0]}`;
      }
      if (!r.signedIn) await notify(signinNotice(r.note, 'Your basket is filled right after.'));
      await deps.sleep(signinPollMs);
      try {
        r = await deps.ready(tab);
      } catch (e) {
        if (isTabGone(e)) throw e;
        r = { signedIn: false, note: r.note }; // between pages, or on the store's sign-in host
      }
      yes = r.signedIn ? yes + 1 : 0;
    }
    await notify('');
    return null;
  };

  // Runs step, and when the store tab is gone (closed, or replaced by Chrome:
  // live 2026-12-27, 4 of 24 lines in) opens it again and repeats the step.
  // Safe to repeat: "no tab with id" means the step never reached the store.
  const inTab = async (step) => {
    let lost = false;
    for (;;) {
      try {
        if (lost) {
          tab = await deps.openStoreTab();
          const why = await waitReady();
          if (why) throw new Error(why);
          lost = false;
        }
        return await step();
      } catch (e) {
        if (!isTabGone(e)) throw e;
        if (deps.cancelled()) throw new Error('cancelled');
        if (reopens >= MAX_REOPENS) throw new Error('the store tab was closed; the remaining items were not added');
        reopens++;
        lost = true;
      }
    }
  };

  const guard = async () => {
    const url = await deps.tabUrl(tab);
    if (isForbiddenUrl(url)) throw new Error('the store tab is on a checkout or payment page; stopping');
    if (!adapter.hosts.some((h) => new URL(url).hostname === h)) throw new Error('the store tab left the store');
  };

  try {
    tab = await deps.openStoreTab();
    const why = await inTab(waitReady);
    if (why) return stop(why);

    for (const line of basket.lines) {
      if (deps.cancelled()) return stop('cancelled');
      const res = await inTab(async () => {
        await guard();
        try {
          return await deps.addLine(tab, line);
        } catch (e) {
          if (isTabGone(e)) throw e;
          // It may have reached the store, so it is reported, never repeated.
          const msg = String(e?.message ?? e);
          const cut = /frame with id|tab was closed/i.test(msg);
          return { status: 'error', note: cut ? 'the store tab closed while this was being added: check your cart' : msg.slice(0, 200) };
        }
      });
      const status = LINE_STATUSES.has(res?.status) ? res.status : 'error';
      const out = { store_product_id: line.store_product_id, status };
      if (res?.note) out.note = String(res.note).slice(0, 200);
      lines.push(out);
      deps.post({ type: 'progress', line: out });
      if (res?.authLost) {
        const why = !out.note || out.note === 'signed out' ? 'you are signed out there: sign in and fill again' : out.note;
        return stop(`stopped at ${adapter.hosts[0]}: ${why}`);
      }
      await deps.sleep(paceMs);
    }

    const cartUrl = adapter.cartUrl;
    if (isForbiddenUrl(cartUrl)) return stop('adapter cart URL is not allowed');
    await inTab(() => deps.navigate(tab, cartUrl));
    if (adapter.showCart && deps.showCart) {
      // Stores whose cart is a drawer, not a page: open it. Best effort.
      try {
        await deps.showCart(tab);
      } catch {
        /* the user can open the cart themselves */
      }
    }
    deps.post({ type: 'done', lines, cart_url: cartUrl });
    return { lines, cartUrl };
  } catch (e) {
    return stop(String(e?.message ?? e));
  }
}
