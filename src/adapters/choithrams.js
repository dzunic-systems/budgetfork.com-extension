// Choithrams (www.choithrams.com, UAE) — an Angular shop over a JSON API.
//
// Discovery 2026-12-24 (owner's account, signed in, phone verified, NO saved
// address yet), from the site's own code and read-only calls:
//   session   localStorage currentUser {customer_id, store_id, access_token,
//             expires_at_utc, …}; every API call carries
//             Authorization: Bearer {access_token}.
//   cart      GET  /api/websf/cart/getall?customer_id=&store_id=&page_index=1
//                  &page_size=100&shopping_cart_type=ShoppingCart
//             → {data: {records, records_total, …}, is_success}
//   add       POST /api/websf/cart/addcart
//             {store_id, customer_id, product_id, quantity}
//             (the page first posts a device log, best-effort: errors are
//             swallowed and it times out after 1.5 s, so we skip it)
//   addresses GET  /api/websf/customer/address/getall?customer_id=&store_id=
//             → {data: {records, …}}
// The site refuses to add anything until the account has a delivery address
// ("To proceed with your order, please add a delivery address…", then a
// redirect to /profile/addresses). We follow that rule: ready() reports it
// and the fill does not start. Weighed items (unit KG/GR) count quantity in
// grams on Choithrams; BudgetFork's lines count packs, so those are left to
// the user, as on Mercadona.
//
// Verified live 2026-12-24 (owner's account, address saved, branch 101):
//   - the page's own Add posts exactly {store_id, customer_id,
//     product_id: "8842", quantity: 1}; the session's store_id is the
//     BRANCH chosen from the delivery address (1 before an address, 101 after),
//     so stock is per branch;
//   - addcart SETS the line's quantity (1 then 3 → 3, not 4), so an item
//     already in the cart is sent as its current quantity + the basket's packs;
//   - cart records carry product_id (number), cart_item_quantity and
//     maximum_quantity;
//   - refusals are 400 {is_success:false, message}: "Currently stock is not
//     available for this product." (out of stock at this branch) and "This
//     product is currently not available." (unknown or not sold here).
//
// Page functions run INSIDE the store page (world MAIN), self-contained, as
// `name: function name() {}` (see mercadona.js). They never send anything to
// BudgetFork, and never touch checkout.

export const choithrams = {
  store: 'choithrams',
  verified: true,
  hosts: ['www.choithrams.com'],
  startUrl: 'https://www.choithrams.com/',
  cartUrl: 'https://www.choithrams.com/cart',

  /** In page: signed in, token not expired, and a delivery address saved? */
  ready: async function ready() {
    let u = null;
    try {
      u = JSON.parse(globalThis.localStorage.getItem('currentUser') || 'null');
    } catch {
      u = null;
    }
    if (!u?.customer_id || !u?.access_token) return { signedIn: false, note: 'Sign in to choithrams.com in this tab.' };
    if (u.expires_at_utc && Date.parse(u.expires_at_utc) <= Date.now()) {
      return { signedIn: false, note: 'Your Choithrams sign-in has expired: sign in again in this tab.' };
    }
    try {
      const q = `customer_id=${encodeURIComponent(u.customer_id)}&store_id=${encodeURIComponent(u.store_id ?? 1)}`;
      const r = await fetch(`/api/websf/customer/address/getall?${q}`, { headers: { Authorization: `Bearer ${u.access_token}` } });
      if (r.status === 401 || r.status === 403) return { signedIn: false, note: 'Sign in to choithrams.com again in this tab.' };
      const j = await r.json().catch(() => null);
      const records = j?.data?.records ?? (Array.isArray(j?.data) ? j.data : null);
      if (Array.isArray(records) && records.length === 0) {
        return { signedIn: false, note: 'Choithrams needs a delivery address before anything can go in the cart: add one under My Profile → Saved Addresses.' };
      }
    } catch {
      /* the address check is a courtesy: if it fails, let the add answer */
    }
    return { signedIn: true };
  },

  /** In page: the cart is its own page (cartUrl); nothing to open. */
  showCart: function showCart() {
    return true;
  },

  /** In page: add line.packs of line.store_product_id to the cart. */
  addLine: async function addLine(line) {
    let u = null;
    try {
      u = JSON.parse(globalThis.localStorage.getItem('currentUser') || 'null');
    } catch {
      u = null;
    }
    if (!u?.customer_id || !u?.access_token) return { status: 'error', note: 'signed out', authLost: true };
    if (line.by_weight) return { status: 'not_supported', note: 'sold by weight: add it by hand' };

    const customer = parseInt(u.customer_id, 10);
    const storeId = parseInt(u.store_id ?? 1, 10);
    const id = String(line.store_product_id);
    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${u.access_token}` };
    const cartUrl = `/api/websf/cart/getall?customer_id=${customer}&store_id=${storeId}&page_index=1&page_size=200&shopping_cart_type=ShoppingCart`;
    const pid = (r) => String(r?.product_id ?? '');
    const qty = (r) => Number(r?.cart_item_quantity ?? r?.quantity ?? NaN);

    const readCart = async () => {
      const r = await fetch(cartUrl, { headers });
      if (r.status === 401 || r.status === 403) return { authLost: true };
      if (!r.ok) return { records: null };
      const j = await r.json().catch(() => null);
      return { records: Array.isArray(j?.data?.records) ? j.data.records : null };
    };

    const before = await readCart();
    if (before.authLost) return { status: 'error', note: 'signed out', authLost: true };
    // addcart sets the quantity: add on top of what is already there.
    const existing = before.records?.find((r) => pid(r) === id);
    const had = existing ? qty(existing) : 0;
    if (existing && !Number.isFinite(had)) return { status: 'not_supported', note: 'already in your cart: check its quantity there' };
    const want = had + line.packs;

    const add = await fetch('/api/websf/cart/addcart', {
      method: 'POST',
      headers,
      body: JSON.stringify({ store_id: storeId, customer_id: customer, product_id: id, quantity: want }),
    });
    if (add.status === 401 || add.status === 403) return { status: 'error', note: 'signed out', authLost: true };
    const res = await add.json().catch(() => null);
    const msg = String(res?.message ?? '').slice(0, 160);
    if (!add.ok || res?.is_success === false) {
      if (/address/i.test(msg)) return { status: 'error', note: 'Choithrams needs a delivery address first', authLost: true };
      if (/stock/i.test(msg)) return { status: 'out_of_stock', note: 'out of stock at your Choithrams branch' };
      if (add.status === 404 || /not available|not found|invalid product/i.test(msg)) return { status: 'not_found', note: 'not sold at your Choithrams branch right now' };
      if (/max|limit|allowed/i.test(msg)) return { status: 'qty_limited', note: msg };
      return { status: 'error', note: msg || `add failed (${add.status})` };
    }

    const after = await readCart();
    if (after.records) {
      const got = after.records.find((r) => pid(r) === id);
      if (!got) return { status: 'not_found', note: 'Choithrams did not keep it in the cart' };
      const q = qty(got);
      if (Number.isFinite(q) && q < want) return { status: 'qty_limited', note: `only ${q} allowed` };
    }
    return { status: 'added' };
  },
};
