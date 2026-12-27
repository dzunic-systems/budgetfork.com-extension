// manualManifest is the same production manifest for people who install the
// download from https://app.budgetfork.com/extension by hand (Load unpacked):
// it keeps the "key", so the id is the same on every computer and the web app
// can find it.
export function manualManifest(dev) {
  if (!dev.key) throw new Error('manual manifest: the dev manifest has no key, so the id would differ per computer');
  return { ...storeManifest(dev), key: dev.key };
}

// storeManifest turns the dev manifest into the one uploaded to the Chrome
// Web Store (see zip.mjs). Pure, so test/store-manifest.test.js covers it.
export function storeManifest(dev) {
  const m = structuredClone(dev);
  delete m.key;
  if (m.externally_connectable?.matches) {
    m.externally_connectable.matches = m.externally_connectable.matches.filter((u) => !/^https?:\/\/(localhost|127\.0\.0\.1)(:|\/)/.test(u));
  }
  const text = JSON.stringify(m);
  if (m.key || /localhost|127\.0\.0\.1/.test(text)) throw new Error('store manifest still has the dev key or a localhost origin');
  if (!m.externally_connectable?.matches?.length) throw new Error('store manifest: no web app origin left in externally_connectable');
  for (const size of ['16', '48', '128']) {
    if (!m.icons?.[size]) throw new Error(`store manifest: icon ${size} missing`);
  }
  return m;
}
