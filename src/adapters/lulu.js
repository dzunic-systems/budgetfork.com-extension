// Lulu (gcc.luluhypermarket.com/en-ae, UAE) — an Akinon shop behind Next.js.
//
// Discovery 2026-12-24 (owner's account, signed in, Dubai delivery area set),
// from the page's own requests and calls in that tab; the owner's own cart
// line was read but never touched, the test item was removed again:
//   session   cookies (httpOnly); GET /api/client/users/profile/ is 200 when
//             signed in. Writes carry x-csrftoken = the csrftoken cookie.
//   cart      GET  /api/client/baskets/v2/basket/scheduled/
//             → {basket: {basketitem_set: [{product: {pk, sku}, quantity,
//               max_quantity}], total_quantity}}
//   add       POST /api/client/baskets/v2/basket/?options={"contentType":
//             "application/json"} {product: <pk>, quantity, attributes: {},
//             namespace: 'scheduled'} ADDS quantity to the line (2 + 1 → 3);
//             PUT sets it (0 removes). Without the options query: 415.
//   refusals  400 {product: ["Invalid pk …"]} (unknown product);
//             400 {non_fields_error: ["You can add at most 6 …"],
//             quantity_limit: {limit, allowed_to_add}}.
//             406 {non_field_errors: "This product cannot be purchased more
//             than 0 piece(s).", error_code: "basket_300_3"}: out of stock
//             (seen live 2027-01-01).
// The cart wants the product pk; BudgetFork stores Lulu's SKU (the scraper's
// listing key, which product slugs are built on). The pk is read from the
// product's own page (the line's store_url, fetched as an RSC payload, ~300
// KB): it holds {"pk":N,"name":…,"sku":"<sku>"}. 6 of 6 resolved on
// 2026-12-24; the short /p/<sku>/ URL did not (1 of 3), so store_url it is.
//
// Page functions run INSIDE the store page (world MAIN), self-contained, as
// `name: function name() {}` (see mercadona.js). They never send anything to
// BudgetFork, and never touch checkout.

export const lulu = {
  store: 'lulu',
  verified: true,
  hosts: ['gcc.luluhypermarket.com'],
  startUrl: 'https://gcc.luluhypermarket.com/en-ae/',
  cartUrl: 'https://gcc.luluhypermarket.com/en-ae/baskets/basket/',

  /** In page: signed in? */
  ready: async function ready() {
    try {
      const r = await fetch('/api/client/users/profile/', { headers: { Accept: 'application/json' } });
      if (r.status === 200) return { signedIn: true };
      return { signedIn: false, note: 'Sign in to luluhypermarket.com in this tab.' };
    } catch {
      return { signedIn: false, note: 'Lulu did not answer: reload the tab and sign in.' };
    }
  },

  /** In page: the cart is its own page (cartUrl); nothing to open. */
  showCart: function showCart() {
    return true;
  },

  /** In page: add line.packs of the line's product to the cart. */
  addLine: async function addLine(line) {
    if (line.by_weight) return { status: 'not_supported', note: 'sold by weight: add it by hand' };
    const sku = String(line.store_product_id);

    // The product's pk, from its own page.
    let path = null;
    try {
      const u = new URL(String(line.store_url || ''));
      if (u.host === globalThis.location.host && u.pathname.includes('/p/')) path = u.pathname;
    } catch {
      path = null;
    }
    if (!path) return { status: 'not_found', note: 'no Lulu product page for this item' };
    let pk = null;
    try {
      const r = await fetch(path, { headers: { RSC: '1' } });
      if (r.status === 404) return { status: 'not_found', note: 'no longer on Lulu' };
      const t = await r.text();
      const esc = sku.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const m =
        t.match(new RegExp('"pk":(\\d+),"name":"(?:[^"\\\\]|\\\\.)*","sku":"' + esc + '"')) ||
        t.match(new RegExp('\\\\"pk\\\\":(\\d+),\\\\"name\\\\":\\\\"(?:[^"\\\\]|\\\\.)*?\\\\",\\\\"sku\\\\":\\\\"' + esc + '\\\\"'));
      pk = m ? Number(m[1]) : null;
    } catch {
      pk = null;
    }
    if (!pk) return { status: 'not_found', note: 'could not find it on its Lulu page' };

    const readQty = async () => {
      const r = await fetch('/api/client/baskets/v2/basket/scheduled/', { headers: { Accept: 'application/json' } });
      if (r.status === 401 || r.status === 403) return { authLost: true };
      const j = await r.json().catch(() => null);
      const items = j?.basket?.basketitem_set;
      if (!Array.isArray(items)) return { qty: null };
      const it = items.find((i) => Number(i?.product?.pk) === pk);
      return { qty: it ? Number(it.quantity ?? 0) : 0 };
    };
    const before = await readQty();
    if (before.authLost) return { status: 'error', note: 'signed out', authLost: true };
    const had = Number.isFinite(before.qty) ? before.qty : 0;

    const csrf = decodeURIComponent((globalThis.document?.cookie ?? '').match(/(?:^|;\s*)csrftoken=([^;]*)/)?.[1] ?? '');
    const add = await fetch('/api/client/baskets/v2/basket/?options=' + encodeURIComponent('{"contentType":"application/json"}'), {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'x-csrftoken': csrf },
      body: JSON.stringify({ product: pk, quantity: line.packs, attributes: {}, namespace: 'scheduled' }),
    });
    if (add.status === 401 || add.status === 403) return { status: 'error', note: 'signed out', authLost: true };
    const res = await add.json().catch(() => null);
    if (!add.ok) {
      const msg = String(res?.non_fields_error?.[0] ?? res?.non_field_errors ?? res?.detail ?? '').slice(0, 160);
      const cap = /more than (\d+) piece/i.exec(msg);
      if (cap && Number(cap[1]) === 0) return { status: 'out_of_stock', note: 'out of stock at Lulu' };
      if (cap) return { status: 'qty_limited', note: msg };
      if (res?.product) return { status: 'not_found', note: 'not sold at Lulu right now' };
      if (res?.quantity_limit) {
        const n = Number(res.quantity_limit.allowed_to_add);
        return { status: 'qty_limited', note: msg || `Lulu allows ${Number.isFinite(n) ? n : 'no'} more` };
      }
      if (/stock|unavailable|not available/i.test(msg)) return { status: 'out_of_stock', note: 'out of stock at Lulu' };
      return { status: 'error', note: msg || `add failed (${add.status})` };
    }

    const after = await readQty();
    if (Number.isFinite(after.qty)) {
      if (after.qty === 0) return { status: 'not_found', note: 'Lulu did not keep it in the cart' };
      if (after.qty < had + line.packs) return { status: 'qty_limited', note: `only ${after.qty} allowed` };
    }
    return { status: 'added' };
  },
};
