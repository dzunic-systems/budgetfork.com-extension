# BudgetFork Basket (browser extension)

Fills the user's **own** supermarket cart with a basket they approved in BudgetFork, then stops at the store's
cart page. The user checks out and pays at the store. Design: `api/docs/BASKET-FILL-PLAN.md` §5.

- Talks only to the BudgetFork web app (`externally_connectable`, origin re-checked in `src/background.js`).
- Never calls the BudgetFork API, never sees a password, keeps nothing of its own, and sends nothing outside the
  store's own site. Some stores keep the session in a cookie or local storage: the adapter reads it there, for that
  store's own cart calls (Carrefour, Union Coop), and at Mercadona updates the page's own cart copy.
- Store calls run **inside the store tab** with the page's own session (`chrome.scripting`, world `MAIN`).
- Navigation to checkout or payment pages is refused (`src/core.js` `isForbiddenUrl`), and a run stops if the
  tab leaves the store.

## Layout

| Path | What |
|---|---|
| `manifest.json` | MV3; `key` pins the dev extension id `imegelgempnhjgpkdmcbdlcopgmiifmk` |
| `src/background.js` | Service worker: `hello`, the `basket-fill` port, Chrome glue |
| `src/core.js` | The run (pure, tested): sign-in wait, per-line adds, guards, cart |
| `src/adapters/*.js` | One per store; `ready()` and `addLine()` run in the store page |
| `test/` | `npm test` (Node's built-in runner, no dependencies) |

## Protocol (web app ↔ extension)

```
sendMessage {type:"hello"} → {ok, version, adapters:[slugs], unverified:[slugs]}
sendMessage {type:"signin-check", store} → {ok, signedIn, note?}   opens the store in a background tab if needed
sendMessage {type:"signin-open", store}  → same, and shows that tab with a notice
connect "basket-fill", post {type:"fill", run_id, basket}
  ← {type:"progress", line:{store_product_id, status, note?}}   per line
  ← {type:"needs_signin", store, note?}                          user signs in in the store tab
  ← {type:"done", lines, cart_url} | {type:"error", message, lines}
post {type:"cancel"}                                             stops before the next line
```

Line statuses: `added`, `not_found`, `out_of_stock`, `qty_limited`, `not_supported`, `error`.

## Run it locally

1. `chrome://extensions` → Developer mode → **Load unpacked** → this folder. The id is
   `imegelgempnhjgpkdmcbdlcopgmiifmk` (from `key`).
2. The web app needs that id: `VITE_BASKET_EXTENSION_ID=imegelgempnhjgpkdmcbdlcopgmiifmk` (client-web
   `.env.development` sets it for `npm run dev` on `http://localhost:5173`).
3. Use a **dedicated Chrome profile** for store test accounts. Sign in to the store yourself; the extension
   never sees a password.

**Install without the Web Store** (jury, testers): `https://app.budgetfork.com/extension` offers a zip with the
steps. `npm run build:manual` builds it: the production manifest plus `key`, so the id is always
`imegelgempnhjgpkdmcbdlcopgmiifmk`. `api/deploy/ship.sh` packs it from the committed `main` and builds the web
app with both ids (Web Store and manual).

Before a Chrome Web Store upload, build the production zip with `scripts/build-webstore.sh`
(`npm run build:webstore`): it removes the dev `key` and localhost from `externally_connectable`, takes the
version from `manifest.json`, ships only `manifest.json` + `src/` + `icons/` (never `test/` or
`node_modules/`), and writes `dist/budgetfork-basket-<version>.zip`. After the Web Store assigns its own
extension id, put it in the app's production `VITE_BASKET_EXTENSION_ID` and rebuild the client. The listing
copy and reviewer steps are in `docs/WEBSTORE-LISTING.md`.

## Adapter discovery (do once per store, with the owner signed in)

1. In the test profile, open the store, sign in, set the delivery postcode or area.
2. DevTools → Network → Fetch/XHR, Preserve log. Add one product, change its quantity, remove it.
3. Record per request: method, URL, request headers that matter (auth), body, response body and status.
   Note where the page keeps its session (localStorage key, cookie only, header).
4. Note the product id the cart uses and check it equals the scraper's `store_product_id` for that product.
5. Write the adapter (or fix the draft), put the recorded shapes in its test, set `verified: true`.
6. Fill a real 3-item basket from the app; check the cart; **never** press checkout during tests. Empty the cart.

| Store | Adapter | Status |
|---|---|---|
| Mercadona | `src/adapters/mercadona.js` | **Verified live 2026-12-23**: add, add-on-top, unknown id, local copy refresh (shape in the file header) |
| Kibsons | verified 2026-12-24 | One add call per pack; weighed lines by hand |
| Lulu | verified 2026-12-24 | pk read from the product page (store_url); one add per line; weighed lines by hand |
| Union Coop | verified 2026-12-24 | Magento form add (product id + form_key); loose lines added by weight in kg, rounded up to 100 g; UAE IP only; cart page `/checkout/cart/` |
| Spinneys | verified 2026-12-25 | web-api add (one per call, answers before/after quantity); basket is a header drawer; weighed lines by hand; UAE IP only |
| Carrefour UAE (`carrefour-ae`) | — | Handoff list in the app for now |
| Dia | verified 2026-12-25 | cart service PUT sets the quantity (current quantity read first, owner's units kept); 206 = unavailable / stock cap |
| Condis | verified 2026-12-25 | Next server actions (addToCart adds; ids read from the page scripts at run time); cart is a header drawer |
| Carrefour ES | verified 2026-12-25 | one-cart POST adds (answers result_quantity); sku read from the product page's schema.org JSON (we store the R-id) |
