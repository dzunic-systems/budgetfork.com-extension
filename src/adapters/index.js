// Store adapters, by BudgetFork store slug. Add one per store whose cart we
// can fill; every other store gets the web app's handoff list instead.
// UAE stores (feat/uae-store slugs: spinneys, unioncoop,
// carrefour-ae, lulu, kibsons) are added as plan A ships them.

import { carrefourEs } from './carrefour-es.js';
import { choithrams } from './choithrams.js';
import { condis } from './condis.js';
import { dia } from './dia.js';
import { kibsons } from './kibsons.js';
import { lulu } from './lulu.js';
import { mercadona } from './mercadona.js';
import { spinneys } from './spinneys.js';
import { unioncoop } from './unioncoop.js';

export const ADAPTERS = { [mercadona.store]: mercadona, [choithrams.store]: choithrams, [kibsons.store]: kibsons, [lulu.store]: lulu, [unioncoop.store]: unioncoop, [spinneys.store]: spinneys, [dia.store]: dia, [condis.store]: condis, [carrefourEs.store]: carrefourEs };

export function adapterFor(store) {
  return Object.prototype.hasOwnProperty.call(ADAPTERS, store) ? ADAPTERS[store] : null;
}
