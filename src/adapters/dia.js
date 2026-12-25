// Dia (www.dia.es, Spain) — the shop's own cart service under /api/v1/cart.
//
// Discovery 2026-12-25 (owner's account, signed in, over a Spanish line), from
// the site's own cart store (ADD_UNIT_TO_CART / ADD_UNITS_TO_CART /
// DELETE_UNITS_TO_CART) and one test item that was added and deleted again
// (cart left empty, as found):
//   set qty   PUT /api/v1/cart/current/item {sku_id, quantity} → 204. It SETS
//             the line's quantity (1 → PUT 2 → 2) and creates a missing line.
//             POST does the same. Refusals are 206 VALIDATION_ERROR with
//             message {unavailable: true} (not sold to this postcode) or
//             {max_quantity_in_stock: 20} (nothing changed).
//   remove    DELETE /api/v1/cart/current/item/<sku> → 204.
//   read      GET /api/v1/checkout-insight/initial_analytics/cart (what the
//             cart page loads): page_product_analytics {<sku>: {quantity}},
//             initial_datalayer.user_logged. /api/v1/cart/current/reduced has
//             only total_units/total_amount (amount includes delivery).
// <sku> is the /p/<sku> of the product URL, which BudgetFork stores as
// store_product_id. Because the cart SETS quantities, the line's current
// quantity is read first, so the owner's own units are kept.
//
// Page functions run INSIDE the store page (world MAIN), self-contained, as
// `name: function name() {}` (see mercadona.js). They never send anything to
// BudgetFork, and never touch checkout.

export const dia = {
  store: 'dia',
  verified: true,
  hosts: ['www.dia.es'],
  startUrl: 'https://www.dia.es/',
  cartUrl: 'https://www.dia.es/cart',

  /** In page: signed in? Dia's cart analytics says user_logged. */
  ready: async function ready() {
    try {
      const r = await fetch('/api/v1/checkout-insight/initial_analytics/cart', { credentials: 'include', headers: { Accept: 'application/json' } });
      if (r.status === 401 || r.status === 403) return { signedIn: false, note: 'Sign in to dia.es in this tab.' };
      const j = await r.json();
      if (j?.initial_datalayer?.user_logged === true) return { signedIn: true };
    } catch {
      // fall through
    }
    return { signedIn: false, note: 'Sign in to dia.es in this tab.' };
  },

  /** In page: raise line.store_product_id by line.packs units. */
  addLine: async function addLine(line) {
    if (line.by_weight) return { status: 'not_supported', note: 'sold by weight: add it by hand' };
    const sku = String(line.store_product_id).trim();
    if (!/^\d+$/.test(sku)) return { status: 'not_found', note: 'no Dia product id' };

    const qtyOf = async () => {
      const r = await fetch('/api/v1/checkout-insight/initial_analytics/cart', { credentials: 'include', headers: { Accept: 'application/json' } });
      if (r.status === 401 || r.status === 403) return { auth: true };
      if (!r.ok) return null;
      const j = await r.json().catch(() => null);
      if (!j || j.initial_datalayer?.user_logged === false) return { auth: true };
      const q = Number(j.page_product_analytics?.[sku]?.quantity ?? 0);
      return Number.isFinite(q) ? { q } : null;
    };

    const before = await qtyOf().catch(() => null);
    if (before?.auth) return { status: 'error', note: 'signed out', authLost: true };
    if (!before) return { status: 'error', note: 'could not read the Dia cart' };
    const want = before.q + line.packs;

    const r = await fetch('/api/v1/cart/current/item', {
      method: 'PUT',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ sku_id: sku, quantity: want }),
    });
    if (r.status === 401 || r.status === 403) return { status: 'error', note: 'signed out', authLost: true };
    if (r.status === 206) {
      const j = await r.json().catch(() => null);
      const msg = j?.message ?? {};
      if (msg.unavailable) return { status: 'out_of_stock', note: 'not available at Dia for this postcode' };
      const max = Number(msg.max_quantity_in_stock);
      if (Number.isFinite(max) && max > before.q) {
        const r2 = await fetch('/api/v1/cart/current/item', {
          method: 'PUT',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ sku_id: sku, quantity: max }),
        });
        if (r2.status === 204) return { status: 'qty_limited', note: `only ${max - before.q} added (stock)` };
      }
      return Number.isFinite(max) ? { status: 'out_of_stock', note: 'no more in stock at Dia' } : { status: 'not_found', note: 'Dia refused it' };
    }
    if (!r.ok) return { status: 'error', note: `add failed (${r.status})` };

    for (let i = 0; i < 4; i++) {
      if (i > 0) await new Promise((res) => setTimeout(res, 1000));
      const now = await qtyOf().catch(() => null);
      if (now && !now.auth && now.q >= want) return { status: 'added' };
      if (i === 3 && now && !now.auth && now.q > before.q) return { status: 'qty_limited', note: `only ${now.q - before.q} added` };
    }
    return { status: 'error', note: 'could not confirm the Dia cart' };
  },
};
