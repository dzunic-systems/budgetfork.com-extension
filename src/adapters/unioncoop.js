// Union Coop (www.unioncoop.ae, UAE) — Magento 2 with an Algolia listing.
// The site answers only UAE addresses ("405 Not allowed" elsewhere), which is
// where its shoppers are.
//
// Discovery 2026-12-24 (owner's Chrome on a UAE line), from the product page's
// own add-to-cart form and Magento's customer-data sections:
//   session   GET /customer/section/load/?sections=customer,cart with
//             X-Requested-With: XMLHttpRequest → {customer: {firstname, …}
//             when signed in, cart: {summary_count, items: [{product_id,
//             qty, item_id, …}]}}.
//   add       POST /checkout/cart/add/product/<id>/ (form-urlencoded:
//             product, qty, form_key) — the page's form. <id> is Magento's
//             entity id, which BudgetFork stores as store_product_id.
//   form_key  the form_key cookie Magento sets for the session (the forms
//             carry the same value).
// A refused add answers 200 with nothing kept, so the cart is read again
// after the add and its quantity decides the result.
// Verified live 2026-12-24 (owner signed in, address set, cart empty): 2 × Union
// Fresh Full Fat Milk 2 L (231357) → "added", cart qty "2" (a string); an
// unknown id → 200 [] with nothing kept → not_found; the test line was removed
// (POST /checkout/sidebar/removeItem {item_id, form_key} → {success: true}).
//
// Page functions run INSIDE the store page (world MAIN), self-contained, as
// `name: function name() {}` (see mercadona.js). They never send anything to
// BudgetFork, and never touch checkout.

export const unioncoop = {
  store: 'unioncoop',
  verified: true,
  hosts: ['www.unioncoop.ae'],
  startUrl: 'https://www.unioncoop.ae/',
  cartUrl: 'https://www.unioncoop.ae/checkout/cart/',

  /** In page: signed in to the Magento customer session? */
  ready: async function ready() {
    try {
      const r = await fetch('/customer/section/load/?sections=customer&force_new_section_timestamp=true', {
        headers: { 'X-Requested-With': 'XMLHttpRequest', Accept: 'application/json' },
        credentials: 'include',
      });
      if (r.status === 405 || r.status === 403) return { signedIn: false, note: 'Union Coop opens only from the UAE.' };
      const j = await r.json().catch(() => null);
      if (!j?.customer?.firstname && !j?.customer?.fullname) return { signedIn: false, note: 'Sign in to unioncoop.ae in this tab.' };
    } catch {
      return { signedIn: false, note: 'Sign in to unioncoop.ae in this tab.' };
    }
    return { signedIn: true };
  },

  /** In page: the cart is its own page (cartUrl); nothing to open. */
  showCart: function showCart() {
    return true;
  },

  /** In page: add line.packs of line.store_product_id to the cart. */
  addLine: async function addLine(line) {
    // Loose items (the scraper's "sold by weight": a "/100g" step on the
    // card) take a weight in kg (checked live 2026-12-24: qty 0.1 = AED 1.10
    // for "AED 1.10 /100g"). The listed size (pack_qty: 100, 200, 250, 500 g or
    // 1 kg) is the least the shop sells and its step; any other weight is
    // dropped without a word (2026-12-28). buy_qty is in grams.
    let add = line.packs;
    if (line.by_weight) {
      if (line.pack_unit !== 'g' && line.pack_unit !== 'kg') return { status: 'not_supported', note: 'sold by weight: add it by hand' };
      if (!(line.buy_qty > 0)) return { status: 'not_supported', note: 'sold by weight: add it by hand' };
      const grams = line.pack_unit === 'kg' ? line.buy_qty * 1000 : line.buy_qty;
      const listed = line.pack_unit === 'kg' ? line.pack_qty * 1000 : line.pack_qty;
      const step = listed > 0 ? listed : 100;
      add = Math.round(Math.max(1, Math.ceil(grams / step - 1e-9)) * step) / 1000;
    }
    const id = String(line.store_product_id).trim();
    if (!/^\d+$/.test(id)) return { status: 'not_found', note: 'no Union Coop product id' };

    const section = async () => {
      const r = await fetch('/customer/section/load/?sections=customer%2Ccart&force_new_section_timestamp=true', {
        headers: { 'X-Requested-With': 'XMLHttpRequest', Accept: 'application/json' },
        credentials: 'include',
      });
      if (!r.ok) return null;
      return r.json().catch(() => null);
    };
    const qtyIn = (j) => {
      const items = j?.cart?.items;
      if (!Array.isArray(items)) return null;
      return items.filter((i) => String(i?.product_id ?? '') === id).reduce((n, i) => n + Number(i?.qty ?? 0), 0);
    };

    const before = await section();
    if (!before?.customer?.firstname && !before?.customer?.fullname) return { status: 'error', note: 'signed out', authLost: true };
    const had = qtyIn(before) ?? 0;

    const m = /(?:^|;\s*)form_key=([^;]+)/.exec(globalThis.document?.cookie ?? '');
    const formKey = m ? decodeURIComponent(m[1]) : globalThis.document?.querySelector?.('input[name="form_key"]')?.value;
    if (!formKey) return { status: 'error', note: 'no form key on the page: reload unioncoop.ae' };

    const body = new URLSearchParams({ product: id, qty: String(add), form_key: formKey });
    const r = await fetch(`/checkout/cart/add/product/${id}/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'X-Requested-With': 'XMLHttpRequest', Accept: 'application/json' },
      body: body.toString(),
      credentials: 'include',
    });
    if (r.status === 404) return { status: 'not_found', note: 'not sold at Union Coop right now' };
    if (!r.ok && r.status !== 302) return { status: 'error', note: `add failed (${r.status})` };
    const reply = await r.json().catch(() => null);

    // The cart section can lag the add by a moment (the first full fill,
    // 2026-12-24, reported an onion "not added" that was in the cart):
    // read it again, up to 4 times a second apart, before deciding.
    let now = null;
    for (let i = 0; i < 4; i++) {
      if (i > 0) await new Promise((res) => setTimeout(res, 1000));
      now = qtyIn(await section().catch(() => null));
      if (now !== null && now >= had + add - 1e-6) break;
    }
    if (now === null) return { status: 'error', note: 'could not read the cart after adding' };
    if (now <= had) {
      const msg = String(reply?.message ?? reply?.messages ?? '');
      if (/stock|available/i.test(msg)) return { status: 'out_of_stock', note: 'out of stock at Union Coop' };
      return { status: 'not_found', note: 'Union Coop did not keep it in the cart' };
    }
    if (now < had + add - 1e-6) return { status: 'qty_limited', note: `only ${+(now - had).toFixed(3)} added` };
    return { status: 'added' };
  },
};
