// Spinneys (www.spinneys.com/en-ae, UAE) — a Django shop with an Algolia
// listing. The site answers only UAE addresses (403 elsewhere), which is
// where its shoppers are.
//
// Discovery 2026-12-25 (owner's account, signed in, over a UAE line), from the
// site's own basket script (static/spinneys/js/basket.*.js) and one test item
// that was added and deleted again (basket left empty, as found):
//   add       POST /en-ae/basket/web-api/add/<product_id>/ (empty body) with
//             headers X-CSRFToken (the page's inline `csrf_token = '…'`) and
//             region-id: AE. ADDS ONE per call and answers JSON
//             {product_id, before_quantity, quantity, total_line_count, …}:
//             0 → 1, then 1 → 2.
//   remove    POST /en-ae/basket/web-api/remove/<id>/?delete=true → quantity 0.
//   refusals  an unknown id is 404 (HTML "Page Not Found").
// <product_id> is the card's data-product-id, which BudgetFork stores as
// store_product_id. Weighed lines are left to the user, as on the other stores.
//
// Page functions run INSIDE the store page (world MAIN), self-contained, as
// `name: function name() {}` (see mercadona.js). They never send anything to
// BudgetFork, and never touch checkout.

export const spinneys = {
  store: 'spinneys',
  verified: true,
  hosts: ['www.spinneys.com'],
  startUrl: 'https://www.spinneys.com/en-ae/',
  // The basket is a header drawer (a.cart), not a page (/en-ae/basket/ shows
  // the product list): end on the home page, then showCart() opens it.
  cartUrl: 'https://www.spinneys.com/en-ae/',

  /** In page: signed in? The header then links "Your Account" to
   *  /accounts/profile/ (hidden in a menu, so textContent, not innerText);
   *  signed out it shows "Sign In". */
  ready: async function ready() {
    if (/access denied|not allowed/i.test(globalThis.document?.title ?? '')) return { signedIn: false, note: 'Spinneys opens only from the UAE.' };
    const links = [...(globalThis.document?.querySelectorAll?.('a') ?? [])];
    const account = links.some((a) => /\/accounts\/profile\//.test(a.getAttribute?.('href') ?? '') || /your account/i.test(a.textContent ?? ''));
    const signIn = links.some((a) => /^\s*sign in\s*$/i.test(a.textContent ?? ''));
    if (account && !signIn) return { signedIn: true };
    return { signedIn: false, note: 'Sign in to spinneys.com in this tab.' };
  },

  showCart: function showCart() {
    const a = document.querySelector('header a.cart');
    if (!a) return false;
    a.click();
    return true;
  },

  /** In page: add line.packs of line.store_product_id, one per call. */
  addLine: async function addLine(line) {
    if (line.by_weight) return { status: 'not_supported', note: 'sold by weight: add it by hand' };
    const id = String(line.store_product_id).trim();
    if (!/^\d+$/.test(id)) return { status: 'not_found', note: 'no Spinneys product id' };

    const inline = [...(globalThis.document?.scripts ?? [])].filter((s) => !s.src).map((s) => s.text).join('\n');
    const m = /csrf_token\s*=\s*['"]([^'"]+)['"]/.exec(inline);
    const token = m ? m[1] : globalThis.document?.querySelector?.('input[name="csrfmiddlewaretoken"]')?.value;
    if (!token) return { status: 'error', note: 'no CSRF token on the page: reload spinneys.com', authLost: true };

    let added = 0;
    for (let i = 0; i < line.packs; i++) {
      const r = await fetch(`/en-ae/basket/web-api/add/${id}/`, {
        method: 'POST',
        headers: { 'X-CSRFToken': token, 'region-id': 'AE', 'X-Requested-With': 'XMLHttpRequest', Accept: 'application/json' },
        body: '',
        credentials: 'include',
      });
      if (r.status === 404) return added ? { status: 'qty_limited', note: `only ${added} added` } : { status: 'not_found', note: 'not sold at Spinneys right now' };
      if (r.status === 401 || r.status === 403) return { status: 'error', note: 'signed out', authLost: true };
      if (!r.ok) return added ? { status: 'qty_limited', note: `only ${added} added (${r.status})` } : { status: 'error', note: `add failed (${r.status})` };
      const j = await r.json().catch(() => null);
      const before = Number(j?.before_quantity);
      const now = Number(j?.quantity);
      if (!Number.isFinite(now) || !Number.isFinite(before)) {
        return { status: 'error', note: 'could not read the basket after adding' };
      }
      if (now <= before) {
        if (added) return { status: 'qty_limited', note: `only ${added} added` };
        const msg = String(j?.error ?? j?.message ?? '');
        return /stock|available/i.test(msg) ? { status: 'out_of_stock', note: 'out of stock at Spinneys' } : { status: 'not_found', note: 'Spinneys did not keep it in the basket' };
      }
      added += now - before;
    }
    return { status: 'added' };
  },
};
