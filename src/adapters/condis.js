// Condis (compraonline.condis.es, Spain) — a Next.js shop over Oracle ATG.
// The cart is changed only through Next "server actions": a POST to the page
// with header next-action: <id> and a JSON array of arguments. The ids change
// with each Condis deploy, so they are read at run time from the page's own
// scripts, where each is declared with its name:
//   createServerReference("<id>", callServer, void 0, findSourceMapURL, "addToCart")
//
// Discovery 2026-12-25 (owner's account, signed in, over a Spanish line), from
// the site's own calls and test items that were added and removed again (cart
// left as found: only Condis's own free sample):
//   session   GET /api/auth/session → {sessionToken, pickingCenterId, user}
//             (NextAuth; empty when signed out).
//   add       addToCart ["current", sessionToken, sku, qty, "pleasepoint-cart",
//             "", pickingCenterId] ADDS qty (1 + 2 → 3) and answers
//             1:{cartResponse:{items:[{catalog_ref_id, quantity, …}]}, err}.
//             An unknown sku answers err (a string) and no cartResponse.
//   read      fetchCartData ["current", sessionToken] → 1:{items:[…]}.
//   set/remove updateCart ["current", sessionToken, sku, qty, "",
//             pickingCenterId] SETS an existing line; 0 removes it.
//   The answer is React Server Component text; line "1:" holds the JSON.
// <sku> is the /p/<sku>/ of the product URL, which BudgetFork stores as
// store_product_id. Weighed lines are left to the user, as on the other stores.
//
// Page functions run INSIDE the store page (world MAIN), self-contained, as
// `name: function name() {}` (see mercadona.js). They never send anything to
// BudgetFork, and never touch checkout.

export const condis = {
  store: 'condis',
  verified: true,
  hosts: ['compraonline.condis.es'],
  startUrl: 'https://compraonline.condis.es/',
  // The cart is a header drawer (the button showing the total).
  cartUrl: 'https://compraonline.condis.es/',

  /** In page: signed in? NextAuth's session then has a user and a token. */
  ready: async function ready() {
    try {
      const s = await (await fetch('/api/auth/session', { credentials: 'include' })).json();
      if (s?.user && s.sessionToken) return { signedIn: true };
    } catch {
      // fall through
    }
    return { signedIn: false, note: 'Sign in to compraonline.condis.es in this tab.' };
  },

  showCart: function showCart() {
    const b = [...document.querySelectorAll('header button, button')].find((x) => /^\s*\d+[.,]\d{2}\s*€\s*$|^\s*€\s*\d+[.,]\d{2}\s*$/.test(x.textContent ?? ''));
    if (!b) return false;
    b.click();
    return true;
  },

  /** In page: add line.packs of line.store_product_id. */
  addLine: async function addLine(line) {
    if (line.by_weight) return { status: 'not_supported', note: 'sold by weight: add it by hand' };
    const sku = String(line.store_product_id).trim();
    if (!/^\d+$/.test(sku)) return { status: 'not_found', note: 'no Condis product id' };

    let session;
    try {
      session = await (await fetch('/api/auth/session', { credentials: 'include' })).json();
    } catch {
      session = null;
    }
    if (!session?.user || !session.sessionToken) return { status: 'error', note: 'signed out', authLost: true };
    const pc = String(session.pickingCenterId ?? '');

    // Server-action ids, by name, from the page's own scripts (cached per page).
    let ids = globalThis.__bfCondisActions;
    if (!ids?.addToCart || !ids?.fetchCartData) {
      ids = {};
      const re = /createServerReference\)?\(\s*"([0-9a-f]{40,})",\s*\w+\.callServer,\s*void 0,\s*\w+\.findSourceMapURL,\s*"(addToCart|fetchCartData|updateCart)"\)/g;
      const srcs = [...(globalThis.document?.scripts ?? [])].map((s) => s.src).filter((s) => s && new URL(s, location.href).origin === location.origin);
      for (const src of srcs) {
        const t = await fetch(src).then((r) => r.text()).catch(() => '');
        for (const m of t.matchAll(re)) ids[m[2]] = m[1];
        if (ids.addToCart && ids.fetchCartData) break;
      }
      if (!ids.addToCart || !ids.fetchCartData) return { status: 'error', note: 'Condis changed its cart: add by hand' };
      globalThis.__bfCondisActions = ids;
    }

    const act = async (id, args) => {
      const r = await fetch(location.pathname, {
        method: 'POST',
        credentials: 'include',
        headers: { Accept: 'text/x-component', 'next-action': id, 'Content-Type': 'text/plain;charset=UTF-8' },
        body: JSON.stringify(args),
      });
      if (r.status === 401 || r.status === 403) return { auth: true };
      const text = await r.text();
      const row = text.split('\n').find((l) => l.startsWith('1:'));
      try {
        return { ok: r.ok, j: row ? JSON.parse(row.slice(2)) : null };
      } catch {
        return { ok: r.ok, j: null };
      }
    };
    const qtyIn = (cart) => {
      if (!cart || !Array.isArray(cart.items)) return null;
      const it = cart.items.find((i) => String(i.catalog_ref_id) === sku);
      return it ? Number(it.quantity) || 0 : 0;
    };

    const before = await act(ids.fetchCartData, ['current', session.sessionToken]).catch(() => null);
    if (before?.auth) return { status: 'error', note: 'signed out', authLost: true };
    const had = qtyIn(before?.j);
    if (had === null) return { status: 'error', note: 'could not read the Condis cart' };

    const res = await act(ids.addToCart, ['current', session.sessionToken, sku, line.packs, 'pleasepoint-cart', '', pc]).catch(() => null);
    if (!res) return { status: 'error', note: 'add failed' };
    if (res.auth) return { status: 'error', note: 'signed out', authLost: true };
    let now = qtyIn(res.j?.cartResponse);
    if (now === null) {
      const err = String(res.j?.err ?? '');
      if (/stock|disponib|agotad/i.test(err)) return { status: 'out_of_stock', note: 'out of stock at Condis' };
      if (err) return { status: 'not_found', note: 'not sold at Condis right now' };
      const again = await act(ids.fetchCartData, ['current', session.sessionToken]).catch(() => null);
      now = qtyIn(again?.j);
      if (now === null) return { status: 'error', note: 'could not confirm the Condis cart' };
    }
    if (now >= had + line.packs) return { status: 'added' };
    if (now > had) return { status: 'qty_limited', note: `only ${now - had} added` };
    return { status: 'not_found', note: 'Condis did not keep it in the cart' };
  },
};
