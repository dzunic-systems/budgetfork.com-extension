// Carrefour ES (www.carrefour.es/supermercado, Spain) — the shop's "one cart"
// service under /cloud-api/one-cart-api.
//
// Discovery 2026-12-25 (owner's account, signed in, over a Spanish line), from
// the site's own calls and one test item that was added and removed again
// (cart left empty, as found):
//   add       POST /cloud-api/one-cart-api/v1/carts/current/items/<sku>
//             ?quantity=N&site=food&added_from=product&product_id=<R-id>
//             (form content type, header X-XSRF-TOKEN = the XSRF-TOKEN cookie)
//             The cookie is often absent (after clearing the browser, even when
//             signed in) and the add works without it: checked live 2026-12-28.
//             ADDS N and answers {"result_quantity": <new line quantity>}
//             (2 → +1 → 3 → +2 → 5). Anything it refuses (unknown sku, our
//             R-id in place of the sku) answers {} with status 200.
//   set       PUT on the same URL SETS the quantity; quantity=0 removes.
//   header    GET /cloud-api/header/v1 → {cart: {food: {amount, lines}},
//             user: {email, name, …}} (user fields empty when signed out).
// <sku> is NOT our id: BudgetFork stores the R-<id> of the product URL
// (521005130, VC4AECOMM-144074, prod1070668). The sku (2349550000) is the
// "sku" of the product page's schema.org Product JSON, read per line from
// /supermercado/<slug>/R-<id>/p (~90 KB, under a second; any slug works).
// Weighed lines are left to the user, as on the other stores.
//
// Page functions run INSIDE the store page (world MAIN), self-contained, as
// `name: function name() {}` (see mercadona.js). They never send anything to
// BudgetFork, and never touch checkout.

export const carrefourEs = {
  store: 'carrefour-es',
  verified: true,
  hosts: ['www.carrefour.es'],
  startUrl: 'https://www.carrefour.es/supermercado/',
  cartUrl: 'https://www.carrefour.es/MiCarrito',

  /** In page: signed in? The header service then returns the user's email. */
  ready: async function ready() {
    try {
      const r = await fetch('/cloud-api/header/v1', { credentials: 'include', headers: { Accept: 'application/json, text/plain, */*' } });
      const j = await r.json();
      if (j?.user?.email) return { signedIn: true };
    } catch {
      // fall through
    }
    return { signedIn: false, note: 'Sign in to carrefour.es in this tab.' };
  },

  /** In page: add line.packs of the line's product (sku from its own page). */
  addLine: async function addLine(line) {
    if (line.by_weight) return { status: 'not_supported', note: 'sold by weight: add it by hand' };
    const rid = String(line.store_product_id).trim().replace(/^R-/, '');
    if (!/^[\w-]{3,40}$/.test(rid)) return { status: 'not_found', note: 'no Carrefour product id' };

    let path = `/supermercado/p/R-${rid}/p`;
    try {
      const u = new URL(String(line.store_url || ''));
      if (u.host === globalThis.location.host && u.pathname.endsWith(`/R-${rid}/p`)) path = u.pathname;
    } catch {
      // keep the built path
    }

    let sku = null;
    try {
      const r = await fetch(path, { credentials: 'include' });
      if (r.status === 404 || r.status === 410) return { status: 'not_found', note: 'no longer on Carrefour' };
      // A product that is gone (or not sold to this postcode) redirects to its category page,
      // which lists OTHER products: never take a sku from there.
      if (r.redirected && !new URL(r.url).pathname.endsWith(`/R-${rid}/p`)) {
        return { status: 'not_found', note: 'no longer sold at Carrefour for this postcode' };
      }
      const t = await r.text();
      const m = t.match(/"@type"\s*:\s*"Product"[\s\S]{0,1500}?"sku"\s*:\s*"(\d{4,})"/);
      sku = m ? m[1] : null;
    } catch {
      sku = null;
    }
    if (!sku) return { status: 'not_found', note: 'could not find it on its Carrefour page' };

    const xsrf = (globalThis.document?.cookie ?? '').split('; ').find((c) => c.startsWith('XSRF-TOKEN='));
    const token = xsrf ? decodeURIComponent(xsrf.slice('XSRF-TOKEN='.length)) : '';

    const qs = new URLSearchParams({ quantity: String(line.packs), site: 'food', added_from: 'product', product_id: rid }).toString();
    const r = await fetch(`/cloud-api/one-cart-api/v1/carts/current/items/${sku}?${qs}`, {
      method: 'POST',
      credentials: 'include',
      headers: { Accept: 'application/json, text/plain, */*', 'Content-Type': 'application/x-www-form-urlencoded', ...(token ? { 'X-XSRF-TOKEN': token } : {}) },
    });
    if (r.status === 401 || r.status === 403) return { status: 'error', note: 'signed out', authLost: true };
    if (!r.ok) return { status: 'error', note: `add failed (${r.status})` };
    const j = await r.json().catch(() => null);
    const now = Number(j?.result_quantity);
    if (!Number.isFinite(now)) return { status: 'not_found', note: 'Carrefour refused it (not sold to this postcode?)' };
    // result_quantity is the line's new total; the line may already have held some.
    if (now >= line.packs) return { status: 'added' };
    if (now > 0) return { status: 'qty_limited', note: `only ${now} in the cart` };
    return { status: 'out_of_stock', note: 'out of stock at Carrefour' };
  },
};
