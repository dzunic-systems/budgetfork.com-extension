// Mercadona (tienda.mercadona.es) — a JS shop over a JSON API.
//
// Discovery 2026-12-23 (owner's account, signed in, postcode set): the page
// keeps the session in localStorage MO-user {uuid, token, …} and the delivery
// area in the cookie __mo_da {postalCode, warehouse}. Adding, changing and
// removing all PUT the WHOLE cart:
//   PUT /api/customers/{uuid}/cart/?lang=es&wh={warehouse}
//   Authorization: Bearer {token}
//   {id, version, lines: [{product_id, quantity, sources}]}
// where version is the cart's current version (from GET, same URL) and
// sources is an add/remove history the page appends to ("+SA", "-SA"); we
// keep it as it is. GET returns lines with product.id (not product_id). The
// page holds a local copy in localStorage MO-cart and reloads it from the
// server on navigation; we refresh that copy after each PUT anyway.
//
// ready() and addLine() run INSIDE the store page (chrome.scripting,
// world MAIN), using the page's own session. They must be self-contained:
// no imports, no closures over module scope, and written as `name: function
// name() {}` — Chrome ships func.toString() to the page, and method
// shorthand (`name() {}`) is not a valid function expression there
// (test/adapters.test.js checks every adapter). They never send anything to
// BudgetFork, and never touch checkout.

export const mercadona = {
  store: 'mercadona',
  verified: true,
  hosts: ['tienda.mercadona.es'],
  startUrl: 'https://tienda.mercadona.es/',
  // No cart page: the cart is a drawer on every page (/cart is a 404, seen in
  // the first live fill 2026-12-24). End on the home page, then showCart().
  cartUrl: 'https://tienda.mercadona.es/',

  /** In page: is a customer signed in? */
  ready: function ready() {
    try {
      const raw = globalThis.localStorage.getItem('MO-user');
      const u = raw ? JSON.parse(raw) : null;
      const customer = u?.customerId ?? u?.customer_id ?? u?.uuid;
      const token = u?.token ?? u?.access_token;
      const area = document.cookie.split(';').map((c) => c.trim()).find((c) => c.startsWith('__mo_da='));
      let wh = null;
      try {
        wh = area ? JSON.parse(decodeURIComponent(area.slice(8))).warehouse : null;
      } catch {
        wh = null;
      }
      if (customer && token && !wh) return { signedIn: false, note: 'Set your delivery postcode on tienda.mercadona.es.' };
      if (customer && token) return { signedIn: true };
      return { signedIn: false, note: 'Sign in to tienda.mercadona.es in this tab (and set your postcode).' };
    } catch (e) {
      return { signedIn: false, note: 'Could not read the Mercadona session.' };
    }
  },

  /** In page: open the cart drawer (Mercadona has no cart page). */
  showCart: function showCart() {
    const b = document.querySelector('[data-testid="cart-button"]');
    if (!b) return false;
    b.click();
    return true;
  },

  /** In page: add line.packs of line.store_product_id to the cart. */
  addLine: async function addLine(line) {
    let u;
    try {
      u = JSON.parse(globalThis.localStorage.getItem('MO-user') || 'null');
    } catch {
      u = null;
    }
    const customer = u?.customerId ?? u?.customer_id ?? u?.uuid;
    const token = u?.token ?? u?.access_token;
    if (!customer || !token) return { status: 'error', note: 'signed out', authLost: true };
    if (line.by_weight) return { status: 'not_supported', note: 'sold by weight: add it by hand' };

    let wh = null;
    try {
      const area = document.cookie.split(';').map((c) => c.trim()).find((c) => c.startsWith('__mo_da='));
      wh = area ? JSON.parse(decodeURIComponent(area.slice(8))).warehouse : null;
    } catch {
      wh = null;
    }
    if (!wh) return { status: 'error', note: 'no delivery postcode set', authLost: true };
    const url = `/api/customers/${encodeURIComponent(customer)}/cart/?lang=es&wh=${encodeURIComponent(wh)}`;
    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };

    for (let attempt = 0; attempt < 2; attempt++) {
      const get = await fetch(url, { headers, credentials: 'include' });
      if (get.status === 401 || get.status === 403) return { status: 'error', note: 'signed out', authLost: true };
      if (!get.ok) return { status: 'error', note: `cart read failed (${get.status})` };
      const cart = await get.json();

      // Same product already in the cart: add on top of what's there.
      const lines = (cart.lines || []).map((l) => ({
        quantity: l.quantity,
        product_id: String(l.product_id ?? l.product?.id),
        sources: l.sources || [],
      }));
      const id = String(line.store_product_id);
      const existing = lines.find((l) => l.product_id === id);
      if (existing) existing.quantity += line.packs;
      else lines.push({ quantity: line.packs, product_id: id, sources: [] });

      const put = await fetch(url, {
        method: 'PUT',
        headers,
        credentials: 'include',
        body: JSON.stringify({ id: cart.id, version: cart.version, lines }),
      });
      if (put.status === 409) continue; // cart changed under us (another tab): re-read once
      if (put.status === 401 || put.status === 403) return { status: 'error', note: 'signed out', authLost: true };
      if (put.status === 404 || put.status === 400) return { status: 'not_found', note: `product ${id} not accepted (${put.status})` };
      if (!put.ok) return { status: 'error', note: `cart update failed (${put.status})` };
      const after = await put.json().catch(() => null);
      if (after?.id) {
        // Keep the page's local copy in step so it never PUTs a stale cart over ours.
        const local = {
          id: after.id,
          version: after.version,
          lines: (after.lines || []).map((l) => ({ quantity: l.quantity, product_id: String(l.product_id ?? l.product?.id), sources: l.sources || [] })),
        };
        try {
          globalThis.localStorage.setItem('MO-cart', JSON.stringify(local));
        } catch {
          /* private mode etc.: the page reloads the cart from the server anyway */
        }
      }
      const got = after?.lines?.find((l) => String(l.product_id ?? l.product?.id) === id);
      // Mercadona answers 200 and silently drops a product it won't sell here
      // (unknown id, not in this warehouse, unavailable) — seen live 2026-12-23.
      if (after && !got) return { status: 'not_found', note: 'Mercadona did not keep it in the cart (not sold in your area right now)' };
      const want = (existing ? existing.quantity : line.packs);
      // Kept in the cart but not sellable now (live 2026-12-24: status
      // "temporarily_unavailable", published false; the drawer says
      // "Producto no disponible" and offers alternatives).
      if (got?.product && (got.product.status || got.product.published === false)) {
        return { status: 'out_of_stock', note: 'Mercadona marks it unavailable right now (see "Ver alternativas" in the cart)' };
      }
      if (got && got.quantity < want) return { status: 'qty_limited', note: `only ${got.quantity} allowed` };
      return { status: 'added' };
    }
    return { status: 'error', note: 'cart kept changing; try again' };
  },
};
