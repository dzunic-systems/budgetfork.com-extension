# Chrome Web Store submission: BudgetFork Basket

Prepared 2026-12-25 for the first (**unlisted**) upload of `extension/`. Nothing has been uploaded:
the owner registers, uploads the zip, and submits.

Two rules for this document:

- **Public listing text and the privacy page name no store.** The supported stores live only in the
  manifest's `host_permissions`, so adding a store later is an extension update and needs no listing or
  privacy-policy rewrite.
- **Developer-dashboard answers are private to reviewers.** The permission justifications below name
  each host because Google asks about each host individually; that text is not shown on the public
  listing.

**Web Store item id (draft saved 2026-12-27): `pndaloekjeddkjnklfbddhpllbfpgfdp`.** The production client must be
built with it BEFORE submitting for review, or the reviewer sees no Fill button.

## Owner steps (Claude cannot do these)

1. **Register** a Chrome Web Store developer account at <https://chrome.google.com/webstore/devconsole>.
   Registration has a one-time fee and accepts the developer agreement there. Use the account that
   should own BudgetFork's listing.
2. **Approve the privacy policy wording** in `client-web/src/components/PrivacyPage.svelte`
   — **done 2026-12-25** (route `https://app.budgetfork.com/privacy`). The listing's privacy-policy URL
   points there. The page ships with the 27–28 Dec
   deploy; it must be live **before** submitting the extension for review.
3. **Build and check the package:**
   `cd extension && npm test && scripts/build-webstore.sh` (or `npm run build:webstore`). It writes
   `dist/budgetfork-basket-<version>.zip`, with the version taken from `manifest.json`, the dev `key`
   and localhost origin removed from the manifest, and only `manifest.json`, `src/` and `icons/`
   inside (never `test/` or `node_modules/`). The script refuses to write the zip if the dev key or a
   localhost origin is still present.
4. **Upload:** Developer Dashboard → Items → **New item** → upload the zip. Fill in the tabs from the
   sections below. Set **Visibility: Unlisted**. Submit for review. Reviews usually take a few days to
   about a week, longer over the holidays — upload by **27 Dec** (with the 27–28 Dec deploy window).
5. **Before review** the production client build needs
   `VITE_BASKET_EXTENSION_ID=pndaloekjeddkjnklfbddhpllbfpgfdp` (the Web Store id, not the dev id
   `imegelgempnhjgpkdmcbdlcopgmiifmk`). **After approval** add the listing link as
   `VITE_BASKET_EXTENSION_URL=https://chromewebstore.google.com/detail/pndaloekjeddkjnklfbddhpllbfpgfdp`, then rebuild and
   redeploy the client (`docs/DEPLOY-RUNBOOK.md` §5 and §15). The store build accepts only
   `https://app.budgetfork.com` in `externally_connectable`; if production is served from another
   origin, change `manifest.json` first and rebuild.
6. **Reviewer test account:** create a dedicated BudgetFork account for the review team (e.g.
   `scripts/create-judges-account.sh --email <reviewer address> --credit 10`), and put its sign-in
   details in the dashboard's private **Test instructions** field. Never commit credentials or
   passwords to this repository.

## Store listing tab

**Name:** BudgetFork Basket

**Short description** (max 132 characters; 125 characters as written):
> Fills your supermarket cart with the basket you approved in BudgetFork. It stops at the cart: you check out and pay yourself.

**Category:** Shopping

**Language:** English

**Long description** (no store names, by owner decision 2026-12-24):

> BudgetFork plans your meals around real supermarket prices. Once you approve a plan's shopping
> basket, BudgetFork Basket adds those products to your own cart on the store's website, in the
> browser where you are already signed in to that store.
>
> WHAT IT DOES
> - Opens the store's website in a tab and adds each product of your approved basket to your cart.
> - Reports back which items were added, and which were unavailable or need adding by hand.
> - Stops at the cart. You review it, check out and pay at the store yourself.
>
> WHAT IT NEVER DOES
> - It never checks out, never pays, and never sees or stores card details.
> - It never reads or stores your store password. It uses the session you are already signed in with.
> - It works only when you start it from BudgetFork, and only on the supported stores' websites.
>
> SUPPORTED STORES
> It works on the supermarket websites BudgetFork supports for basket filling. BudgetFork shows which
> ones when you approve a basket, and new stores arrive with extension updates.
>
> Requires a BudgetFork account: https://budgetfork.com

**Icon:** `icons/icon128.png` (already in the zip). The dashboard may ask for it again as a separate
upload.

**Small promo tile** (440×280): optional for an unlisted item; skip it.

**Screenshots** — 5 shots, each **1280×800** PNG (Chrome Web Store recommends 1280×800; minimum 1,
maximum 5). Take them from the real product with the test account and a clean store cart. Never show
checkout or payment, never show a password, email address, delivery address or real card; redact
personal data in the account header before uploading. Use the production origin `https://app.budgetfork.com`
(or a local build that looks identical) and captions that avoid store names:

| # | File | What to show (1280×800) | Overlay caption |
|---|---|---|---|
| 1 | `screenshot-1.png` | The BudgetFork web app with an approved plan's basket panel open: the one-shop/split comparison, the per-store basket card and its **Fill basket at …** button. Use a short basket so the lines are readable. | **Approve a plan's basket in BudgetFork** |
| 2 | `screenshot-2.png` | Mid-fill: the extension's progress line in the BudgetFork panel ("Adding to your … cart… n of m") and, beside it or as a cut, the store tab open in the user's already signed-in session with a product added to the cart. Show the real extension, not a mock-up. | **Fills your own signed-in store tab, line by line** |
| 3 | `screenshot-3.png` | The store's own cart page/drawer after the fill, showing the basket's items and total, with the cart page URL visible and **no checkout page**. | **Stops at the cart — you check out and pay at the store** |
| 4 | `screenshot-4.png` | The fill report in the panel: "n of m added" with per-line statuses (added, out of stock, add by hand). A line that needs a hand is useful to show the honest reporting. | **Tells you what was added — and what needs a hand** |
| 5 | `screenshot-5.png` | The comparison with more than one store option (one shop, split, chosen shops), each with its basket card and **Fill basket** button; show that several stores are supported without naming them in the caption. | **One shop or a split — fill each basket the same way** |

Do not upload screenshots that show a store's checkout, "Place order" or payment step, or any personal
data. Store names and logos inside the store's own page are fine; the listing copy itself names none.

## Privacy practices tab

The dashboard has **one** field for all host permissions (max 1,000 characters). Use this there; the per-host
lines below are the detail behind it:

> The extension fills the user's own cart on the supermarket they chose in BudgetFork, so it needs access to exactly these supported store sites: tienda.mercadona.es, www.dia.es, compraonline.condis.es, www.carrefour.es, www.choithrams.com, www.kibsons.com (and api.kibsons.com, the cart API its own pages call), gcc.luluhypermarket.com, www.unioncoop.ae, www.spinneys.com. On the one store being filled it checks that the user is signed in, adds the approved products through that store's own cart, reads the cart back to report each line, and stops at the cart. It runs only after the user clicks Fill basket in BudgetFork, never opens checkout or payment, and accesses no other sites.

### Single purpose

> Add the products of a shopping basket the user approved in BudgetFork to the user's own cart on the
> supermarket's website, and report which products were added.

### Permission justifications

Copy each line into the matching dashboard justification field.

- **`scripting`** — Runs the add-to-cart step inside the store's own page, using the store's own cart
  API/form and the session the user is already signed in with. The function adds only the approved
  basket's lines and reads the cart to report each line's status; it never navigates to checkout or
  payment.
- **`tabs`** — Opens the supported store's website in a tab, focuses it so the user can see and sign in
  themselves, tracks the tab so the fill stops if it leaves the store or reaches a checkout/payment
  page, and brings the tab to the cart when the fill ends.
- **Host permission — `https://tienda.mercadona.es/*`** — Mercadona's storefront (`tienda.mercadona.es`):
  reads the existing signed-in session/delivery area, adds the approved basket lines through the
  page's own cart API, and opens the cart drawer on the storefront. No other host is accessed.
- **Host permission — `https://www.choithrams.com/*`** — Choithrams' storefront
  (`www.choithrams.com`): checks the existing signed-in session and saved delivery address, adds the
  approved basket lines through the site's own cart API, and ends on the cart page. No other host is
  accessed.
- **Host permission — `https://www.kibsons.com/*`** — Kibsons' storefront (`www.kibsons.com`): checks
  the existing signed-in session and selected delivery address, adds the approved basket lines
  through the store's own cart API, and ends on the cart page. No other host is accessed.
- **Host permission — `https://api.kibsons.com/*`** — The cart API host that Kibsons' own pages call
  (`api.kibsons.com/ecomapi`) for cart reads and adds. The extension needs this host permission so its
  in-page cart requests match the store's own API while filling and can re-check the cart quantity
  after an add. No other host is accessed.
- **Host permission — `https://gcc.luluhypermarket.com/*`** — Lulu's UAE storefront
  (`gcc.luluhypermarket.com`): checks the existing signed-in session, reads the product page to resolve
  each approved line's product id, adds the approved lines through the store's own basket API, and
  ends on the basket page. No other host is accessed.
- **Host permission — `https://www.unioncoop.ae/*`** — Union Coop's storefront
  (`www.unioncoop.ae`): checks the existing signed-in Magento session, adds the approved basket lines
  (including loose lines by weight in kg) through the page's own cart form, and re-reads the cart to
  confirm each line. It ends on the cart page `/checkout/cart/`; nothing else under `/checkout` is
  allowed. No other host is accessed.
- **Host permission — `https://www.spinneys.com/*`** — Spinneys' UAE storefront
  (`www.spinneys.com`): checks the existing signed-in session, adds the approved basket lines through
  the page's own basket web API, and opens the basket drawer at the end. No other host is accessed.
- **Host permission — `https://www.dia.es/*`** — Dia's storefront (`www.dia.es`): checks that the user
  is signed in, reads the quantity already in the cart, sets each approved line through the site's own cart
  API (keeping units the user already had), and ends on the cart page. No other host is accessed.
- **Host permission — `https://compraonline.condis.es/*`** — Condis' storefront
  (`compraonline.condis.es`): checks that the user is signed in, adds the approved basket lines through the
  site's own cart actions, and opens the cart drawer at the end. No other host is accessed.
- **Host permission — `https://www.carrefour.es/*`** — Carrefour Spain's storefront (`www.carrefour.es`):
  checks that the user is signed in, reads each product's own page to find the cart item id, adds the
  approved lines through the site's own cart API, and ends on the cart page. No other host is accessed.
- **`externally_connectable` — `https://app.budgetfork.com/*`** — Only the BudgetFork web app can
  start a fill (`chrome.runtime.sendMessage` / `connect`); the background service worker re-checks the
  sender's origin and rejects every other page.

Host permissions are the ten exact hosts listed in `manifest.json`'s `host_permissions`; the
extension does not request `<all_urls>`, broad match patterns, optional hosts, or any host outside the
supported stores. Adding a store adds its host in an extension update, which goes through review
again.

### Data-use answers

The extension collects and transmits **no** data to BudgetFork or anyone else. On the privacy-practices
"Data usage" form:

- Tick **Authentication information** (it reads the store session token in the store's page and sends it back
  to that same store with each cart request) and **Website content** (it reads the store's cart and returns the
  per-line result to the BudgetFork tab). Decided 2026-12-27: declaring both matches the privacy page's "What the
  extension reads"; ticking nothing would contradict it.
- Leave the others unticked: personally identifiable information, health, financial and payment, personal
  communications, location, web history, user activity.
- **Remote code:** No. All code ships in the package; nothing is fetched or eval'd and no remote script
  is loaded.
- **Certification:** tick all three — not sold to third parties; not used for unrelated purposes; not
  used for creditworthiness or lending.
- **Free-text explanation (if the form asks):** The extension reads the approved basket from the
  BudgetFork web app only when the user starts a fill, runs inside the supported store's page in the
  user's own signed-in tab to add those lines, and sends nothing outside that store's own site. Where a
  store keeps its sign-in in a cookie or local storage, the extension reads it in the page for that
  store's own cart calls. It never sees a password, keeps nothing of its own, never checks out, and returns only a local result report (BudgetFork
  product ids and line statuses, no personal data) to the BudgetFork tab that started the fill.

**Privacy policy URL:** `https://app.budgetfork.com/privacy` (deploy first — see
step 2 above).

## Test instructions for reviewers

Paste the following into the dashboard's **Test instructions** field; fill in the reviewer BudgetFork
account email (created with `scripts/create-judges-account.sh`) and how the reviewer receives the
one-time sign-in link (the address's mailbox is controlled by the owner). Do not paste passwords into
this repository.

> **What the extension does.** BudgetFork Basket fills your own supermarket cart with a basket you
> approved in BudgetFork, then stops at the store's cart page. You check out and pay at the store.
>
> **Before you start.**
> 1. Install BudgetFork Basket from this listing (or load the submitted zip via
>    `chrome://extensions` → Developer mode → **Load unpacked**).
> 2. Open `https://app.budgetfork.com`. BudgetFork is invite-only during the contest period; the
>    developer has invited the reviewer address supplied with this submission. Enter that address,
>    click **Email me a sign-in link**, and open the link sent to that mailbox. (If you need an
>    invitation email, write to eat@budgetfork.com.)
> 3. Use a clean Chrome profile with no other extensions. The extension only acts in a store tab
>    where you are signed in yourself; it never asks for or sees a store password.
>
> **Test the fill (recommended store: Mercadona, Spain).**
> 1. In the same Chrome profile, open `https://tienda.mercadona.es`, sign in with the test store
>    account you control, and set a Spanish delivery postcode (e.g. 08012). Empty the cart before
>    starting. If you do not have a store account, you can still test the sign-in gate: skip this
>    step and see **Test without a store sign-in** below.
> 2. Back in BudgetFork, ask for a short plan (e.g. "Plan 1 dinner for 1 person in Barcelona, €10 at
>    mercadona") or open an existing saved plan, then click **Shop this plan · compare shops**.
> 3. Choose **Only Mercadona**, wait for the per-store basket card, and click **Fill basket at
>    Mercadona**. The extension opens/focuses the Mercadona tab, adds each line one at a time, reports
>    progress in the BudgetFork tab, and finishes on the storefront with the cart drawer open.
> 4. Check the cart: the added lines and their quantities should match the basket. The extension
>    never opens checkout or payment. Remove the test items from the store cart afterwards.
> 5. The other supported store websites work the same way from their own basket cards. They need
>    their own signed-in test account and a delivery address in that store's country (the UAE stores
>    need a UAE address; Spinneys and Union Coop only open from a UAE IP address, and Choithrams needs
>    a saved delivery address). Mercadona is the simplest review path.
>
> **Test without a store sign-in.** Sign out of the store (or use a store you are not signed in to),
> open a basket card and click **Fill basket at …**. The extension opens the store tab and the
> BudgetFork panel says to sign in to the store in that tab; it adds nothing, asks for no password
> and keeps nothing. You can cancel/close the tab.
>
> **What to verify in the package.** The manifest requests only `scripting`, `tabs` and the ten
> store hostnames; there is no `storage`, `cookies`, `webRequest`, `history` or broad host permission;
> no remote code is loaded; checkout/payment navigation is refused in `src/core.js` and the run stops
> if the tab leaves the store. The service worker re-checks that the sender origin is
> `https://app.budgetfork.com`.

## Privacy policy page (approved by the owner 2026-12-25)

The policy for the app and extension is the client-web route **`https://app.budgetfork.com/privacy`**
(`client-web/src/components/PrivacyPage.svelte`). It states: the extension reads only the approved
basket from `app.budgetfork.com`; runs on the listed store sites in the user's own signed-in tab;
sends nothing to BudgetFork's servers or anyone else (the only messages go to the BudgetFork tab that
started the fill); reads a store's own sign-in only for that store's cart; never checks out or pays;
and keeps nothing of its own.

## Pre-submission checklist

- [ ] Wording approved (2026-12-25) and `https://app.budgetfork.com/privacy` is live
- [ ] `cd extension && npm test` passes
- [ ] `scripts/build-webstore.sh` produced `dist/budgetfork-basket-<version>.zip`; `manifest.json`
      inside has no `key`, no localhost origin, and the same version as the source manifest
- [ ] Zip contains only `manifest.json`, `src/` and `icons/` (no `test/`, no `node_modules/`)
- [ ] Listing text pasted (no store names in public text); 5 screenshots at 1280×800 uploaded
- [ ] Permission justifications pasted (one per permission/host); data-use answers: none collected,
      remote code: No, the three certifications ticked
- [ ] Reviewer BudgetFork account created and its details entered in the private Test instructions
      field (not in this repo)
- [ ] Visibility: Unlisted; submitted before 27 Dec
- [ ] After approval: new extension id set in production client env, client redeployed, listing URL
      set in `VITE_BASKET_EXTENSION_URL`
