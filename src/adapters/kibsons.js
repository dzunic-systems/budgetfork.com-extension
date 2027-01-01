// Kibsons (www.kibsons.com, UAE) — a Next.js shop over a JSON API at
// api.kibsons.com/ecomapi (CORS-open to the shop's own pages).
//
// Discovery 2026-12-24 (owner's account, signed in, delivery address saved),
// from the page's own requests and read-only calls; the test item was added
// and removed again (cart left empty, as found):
//   session   localStorage 'user-store' → {state: {UserToken, UserDocNo, …}};
//             every API call carries Authorization: Bearer {UserToken} and
//             posts JSON with {language: 'en', deviceType: 'WEB'}.
//   address   localStorage 'address-store' → {state: {selectedAddress}}.
//   cart      POST MyCart/ViewMyCartv2 {} → data.myCartList[] with stockCode,
//             stockCartQty, stockMinimumOrder, stockMaximumOrder, stockUnits.
//   add       POST mycart/addcartitem {StockCode, ShopSource: '', UserAgent,
//             RouteSource: 'myorders', CartType: 'CRT'} ADDS ONE per call
//             (1 then 2) and answers {status: 1, data: {action: 'AddItem',
//             itemQty}}; the page's "+" is mycart/qtycartitem StockQtyType 1,
//             "−" is StockQtyType 0, the last "−" is MyCart/DelCartItem.
//   refusals  an unknown code is {status: 400}; status 0 carries a message.
// StockCode is the product code BudgetFork stores as store_product_id (upper
// case; a few slugs were stored in lower case, so it is upper-cased here).
// Weighed lines are left to the user, as on the other stores.
//
// Page functions run INSIDE the store page (world MAIN), self-contained, as
// `name: function name() {}` (see mercadona.js). They never send anything to
// BudgetFork, and never touch checkout.

export const kibsons = {
  store: 'kibsons',
  verified: true,
  hosts: ['www.kibsons.com'],
  startUrl: 'https://www.kibsons.com/en',
  cartUrl: 'https://www.kibsons.com/en/cart',

  /** In page: signed in (a token that the cart API accepts) with an address? */
  ready: async function ready() {
    let st = null;
    try {
      st = JSON.parse(globalThis.localStorage.getItem('user-store') || 'null')?.state ?? null;
    } catch {
      st = null;
    }
    if (!st?.UserToken) return { signedIn: false, note: 'Sign in to kibsons.com in this tab.' };
    try {
      const r = await fetch('https://api.kibsons.com/ecomapi/Mycart/GetMyQty', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: `Bearer ${st.UserToken}` },
        body: JSON.stringify({ language: 'en', deviceType: 'WEB' }),
      });
      if (r.status === 401 || r.status === 403) return { signedIn: false, note: 'Your Kibsons sign-in has expired: sign in again in this tab.' };
    } catch {
      /* a courtesy check: if it fails, let the add answer */
    }
    let addr = null;
    try {
      addr = JSON.parse(globalThis.localStorage.getItem('address-store') || 'null')?.state?.selectedAddress ?? null;
    } catch {
      addr = null;
    }
    if (!addr) return { signedIn: false, note: 'Kibsons needs a delivery address: choose one at the top of the page.' };
    return { signedIn: true };
  },

  /** In page: the cart is its own page (cartUrl); nothing to open. */
  showCart: function showCart() {
    return true;
  },

  /** In page: add line.packs of line.store_product_id to the cart. */
  addLine: async function addLine(line) {
    let st = null;
    try {
      st = JSON.parse(globalThis.localStorage.getItem('user-store') || 'null')?.state ?? null;
    } catch {
      st = null;
    }
    if (!st?.UserToken) return { status: 'error', note: 'signed out', authLost: true };
    if (line.by_weight) return { status: 'not_supported', note: 'sold by weight: add it by hand' };

    const code = String(line.store_product_id).toUpperCase();
    const api = 'https://api.kibsons.com/ecomapi/';
    const post = async (path, body) => {
      const r = await fetch(api + path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: `Bearer ${st.UserToken}` },
        body: JSON.stringify({ ...body, language: 'en', deviceType: 'WEB' }),
      });
      if (r.status === 401 || r.status === 403) return { authLost: true };
      return { httpStatus: r.status, j: await r.json().catch(() => null) };
    };
    const readQty = async () => {
      const c = await post('MyCart/ViewMyCartv2', {});
      if (c.authLost) return { authLost: true };
      const list = c.j?.data?.myCartList;
      if (!Array.isArray(list)) return { qty: null };
      const got = list.find((l) => String(l?.stockCode ?? '').toUpperCase() === code);
      return { qty: got ? Number(got.stockCartQty ?? 0) : 0, max: got ? Number(got.stockMaximumOrder ?? NaN) : NaN };
    };

    const before = await readQty();
    if (before.authLost) return { status: 'error', note: 'signed out', authLost: true };
    const had = Number.isFinite(before.qty) ? before.qty : 0;

    // addcartitem adds one per call: send it once per pack.
    let qty = had;
    for (let i = 0; i < line.packs; i++) {
      const a = await post('mycart/addcartitem', { StockCode: code, ShopSource: '', UserAgent: 'WEB', RouteSource: 'myorders', CartType: 'CRT' });
      if (a.authLost) return { status: 'error', note: 'signed out', authLost: true };
      const ok = a.httpStatus >= 200 && a.httpStatus < 300 && a.j?.status === 1;
      if (!ok) {
        const msg = String(a.j?.message ?? '').slice(0, 160);
        if (i > 0) return { status: 'qty_limited', note: msg || `only ${qty - had} added` };
        if (/stock|sold out|unavailable/i.test(msg)) return { status: 'out_of_stock', note: 'out of stock at Kibsons' };
        if (a.httpStatus === 400 || a.j?.status === 400 || /not (found|available)|invalid/i.test(msg)) return { status: 'not_found', note: 'not sold at Kibsons right now' };
        if (/max|limit|allowed/i.test(msg)) return { status: 'qty_limited', note: msg };
        return { status: 'error', note: msg || `add failed (${a.httpStatus})` };
      }
      const q = Number(a.j?.data?.itemQty);
      if (Number.isFinite(q)) {
        // Out of stock: the line is kept in the cart greyed out, with quantity 0 in this answer (live 2027-01-01).
        if (q === 0) return { status: 'out_of_stock', note: 'out of stock at Kibsons' };
        if (q <= qty) return { status: 'qty_limited', note: `Kibsons kept ${q}` };
        qty = q;
      } else {
        qty += 1;
      }
    }

    const after = await readQty();
    if (Number.isFinite(after.qty)) {
      if (after.qty === 0) return { status: 'not_found', note: 'Kibsons did not keep it in the cart' };
      if (after.qty < had + line.packs) return { status: 'qty_limited', note: `only ${after.qty} allowed` };
    }
    return { status: 'added' };
  },
};
