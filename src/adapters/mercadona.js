// Mercadona (tienda.mercadona.es) — a JS shop over a JSON API.
//
// STATUS: UNVERIFIED. The cart endpoint, payload and auth below are the
// expected shape and must be confirmed in discovery (README › Adapter
// discovery) with the owner signed in to a test account: record what the
// page sends on "Añadir" and on a quantity change, then fix this file and its
// test fixture. Until then `verified` is false and the web app shows it.
//
// ready() and addLine() run INSIDE the store page (chrome.scripting,
// world MAIN), using the page's own session. They must be self-contained:
// no imports, no closures over module scope. They never send anything to
// BudgetFork, and never touch checkout.

export const mercadona = {
  store: 'mercadona',
  verified: false,
  hosts: ['tienda.mercadona.es'],
  startUrl: 'https://tienda.mercadona.es/',
  cartUrl: 'https://tienda.mercadona.es/cart',

  /** In page: is a customer signed in? */
  ready() {
    try {
      const raw = globalThis.localStorage.getItem('MO-user');
      const u = raw ? JSON.parse(raw) : null;
      const customer = u?.customerId ?? u?.customer_id ?? u?.uuid;
      const token = u?.token ?? u?.access_token;
      if (customer && token) return { signedIn: true };
      return { signedIn: false, note: 'Sign in to tienda.mercadona.es in this tab (and set your postcode).' };
    } catch (e) {
      return { signedIn: false, note: 'Could not read the Mercadona session.' };
    }
  },

  /** In page: add line.packs of line.store_product_id to the cart. */
  async addLine(line) {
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

    const url = `/api/customers/${encodeURIComponent(customer)}/cart/`;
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
      const got = after?.lines?.find((l) => String(l.product_id ?? l.product?.id) === id);
      if (after && !got) return { status: 'out_of_stock', note: 'the store dropped it from the cart' };
      const want = (existing ? existing.quantity : line.packs);
      if (got && got.quantity < want) return { status: 'qty_limited', note: `only ${got.quantity} allowed` };
      return { status: 'added' };
    }
    return { status: 'error', note: 'cart kept changing; try again' };
  },
};
