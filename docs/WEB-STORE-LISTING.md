# Chrome Web Store listing: BudgetFork Basket

Everything to paste into the Chrome Web Store developer dashboard for the first (unlisted) upload.
Written so no text names a store: the stores live only in the manifest's host_permissions, so each
update that adds a store needs no listing or privacy change. Owner decision 2026-12-24: register and
upload once all planned UAE stores are in.

## Owner steps (Claude can't do these)

1. **Register** a Chrome Web Store developer account at <https://chrome.google.com/webstore/devconsole>.
   Registration has a one-time fee, and you accept the developer agreement there. Use the account that
   should own BudgetFork's listing.
2. **Approve the privacy page changes** in the section "Privacy page: proposed additions" below, and
   publish them on budgetfork.com/privacy. The listing links to that page, and Google checks that it
   covers the extension.
3. **Build the zip:** `cd extension && npm test && npm run zip`. It produces
   `dist/budgetfork-basket-<version>.zip`. The script removes the dev `key` and the localhost origin,
   and refuses to pack if either is still there.
4. **Upload:** Items → New item → upload the zip. Then fill in the tabs as below, and set
   **Visibility: Unlisted**. Submit for review. Reviews usually take from a few days to about a week,
   so upload by 27 Dec.
5. **After approval:** the Web Store assigns a NEW extension id (not the dev id `imegelgempnhjgpkdmcbdlcopgmiifmk`).
   Put it in the production web app's `VITE_BASKET_EXTENSION_ID` and redeploy the client. The production
   app must be served from `https://app.budgetfork.com`, the only origin the store build accepts. If
   the deploy uses another host, change `externally_connectable` in `manifest.json` first and rebuild.

## Store listing tab

**Name:** BudgetFork Basket

**Summary** (max 132 characters):
> Fills your supermarket cart with the basket you approved in BudgetFork. It stops at the cart: you check out and pay yourself.

**Category:** Shopping

**Language:** English

**Description:**
> BudgetFork plans your meals around real supermarket prices. Once you approve a plan's shopping basket,
> BudgetFork Basket adds those products to your own cart on the store's website, in the browser where
> you are already signed in to that store.
>
> What it does
> - Opens the store's website in a tab, and adds each product of your approved basket to your cart.
> - Reports back which items were added, and which were unavailable or need adding by hand.
> - Stops at the cart. You review it, check out and pay at the store yourself.
>
> What it never does
> - It never checks out, never pays, and never sees or stores card details.
> - It never reads or stores your store password. It uses the session you are already signed in with.
> - It works only when you start it from BudgetFork, and only on the supported stores' websites.
>
> It works on the supermarket websites BudgetFork supports for basket filling; BudgetFork shows
> which ones when you approve a basket, and new stores arrive with extension updates.
>
> Requires a BudgetFork account: https://budgetfork.com

**Icon:** `icons/icon128.png`, which is in the zip. The store may ask for it again as a separate upload.

**Screenshots** (at least 1, 1280×800 or 640×400; owner or Claude can take them from a real fill):
1. The BudgetFork basket panel with the approved basket and the "Fill basket" button.
2. The panel after a fill, with ✓ next to each item that was added.
3. The store's cart drawer with the items in it.

**Small promo tile** (440×280): optional for an unlisted item; skip it.

## Privacy practices tab

**Single purpose:**
> Add the products of a shopping basket the user approved in BudgetFork to the user's own cart on the
> supermarket's website, and report which products were added.

**Permission justifications:**
- `scripting`: runs the add-to-cart step inside the store's page, using the store's own cart API and
  the session the user is already signed in with.
- `tabs`: opens the store's website in a tab and brings it to the cart when the fill ends.
- Host permissions: one per supported supermarket website (the list is `host_permissions` in the
  manifest of the version under review), and no other site. The extension acts only on those
  websites, and only when a fill was started from BudgetFork. Adding a store adds its host in an
  update, which goes through review again; this text stays the same.
- `externally_connectable` (`https://app.budgetfork.com/*`): only the BudgetFork web app can start a fill.

**Remote code:** No. All code ships in the package; nothing is fetched and run.

**Data usage:** tick **none** of the "collects" categories. The extension stores nothing, and sends
nothing to BudgetFork or anyone else. It sends a result report (which lines were added) back to the
BudgetFork tab that started the fill. That report contains BudgetFork's own product ids and statuses,
and no personal data.

Certify all three: not sold to third parties; not used for unrelated purposes; not used for
creditworthiness or lending.

**Privacy policy URL:** `https://budgetfork.com/privacy` (after step 2).

## Privacy page: proposed additions (owner approval needed)

The current page (last updated 8 Nov 2026) predates credits, plan watch and the extension. Three of its
statements are no longer accurate:

1. "there is nothing to pay for": credits are bought with a card through Stripe.
2. Not mentioned: plan watch (stored watches, and emails when a price changes).
3. Not mentioned: the basket extension and basket runs.
4. "It is not sold, shared or used to train anything": chat messages are sent to the AI model providers
   that answer them (through OpenRouter). The page should say so.

Proposed text, to be inserted under "What is stored" and "Where it lives":

> **Credits.** Your credit balance and the history of top-ups and usage. Card payments are handled by
> Stripe; BudgetFork never sees or stores card details.
>
> **Plan watches.** Plans you ask BudgetFork to watch, and the emails it sends you when their prices
> change. Stop a watch at any time; deleting your account deletes them.
>
> **Basket runs.** When you use the BudgetFork Basket browser extension, the basket you approved and
> which items were added to your cart at the supermarket's website, whichever supported store it is. The extension itself stores nothing and never sees your
> store password or payment details; you check out at the store.
>
> **AI processing.** To answer your messages, BudgetFork sends the conversation to an AI model provider
> (through OpenRouter). They process it to produce the answer; BudgetFork does not let them use it for
> training where the provider offers that choice.

Before publishing, check the last sentence against the OpenRouter account's data-policy settings: it
should claim only what those settings actually guarantee.
