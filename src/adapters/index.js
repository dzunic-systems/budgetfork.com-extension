// Store adapters, by BudgetFork store slug. Add one per store whose cart we
// can fill; every other store gets the web app's handoff list instead.
// UAE stores (feat/uae-store slugs: spinneys, unioncoop, choithrams,
// carrefour-ae, lulu, kibsons) are added as plan A ships them.

import { mercadona } from './mercadona.js';

export const ADAPTERS = { [mercadona.store]: mercadona };

export function adapterFor(store) {
  return Object.prototype.hasOwnProperty.call(ADAPTERS, store) ? ADAPTERS[store] : null;
}
