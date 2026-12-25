#!/usr/bin/env bash
# Build the Chrome Web Store package: dist/budgetfork-basket-<version>.zip
#
# Usage: scripts/build-webstore.sh   (or: npm run build:webstore)
#
# What goes in the zip: manifest.json + src/ + icons/, nothing else. test/ and
# node_modules/ are never copied. The staged manifest is the production
# manifest built by scripts/store-manifest.mjs: the dev "key" field is removed
# (the Web Store assigns its own extension id) and every localhost origin is
# removed from externally_connectable (only https://app.budgetfork.com may
# talk to the published extension). The script refuses to write the zip if
# either is still present, and the version in the file name comes from
# manifest.json.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

command -v node >/dev/null 2>&1 || { echo "build-webstore: node is required" >&2; exit 1; }
command -v zip >/dev/null 2>&1 || { echo "build-webstore: zip is required" >&2; exit 1; }
command -v unzip >/dev/null 2>&1 || { echo "build-webstore: unzip is required" >&2; exit 1; }

VERSION="$(node -e '
  const m = JSON.parse(require("node:fs").readFileSync("manifest.json", "utf8"));
  if (typeof m.version !== "string" || !m.version.trim()) {
    console.error("build-webstore: manifest.json has no version");
    process.exit(1);
  }
  process.stdout.write(m.version.trim());
')"

STAGE="$(mktemp -d "${TMPDIR:-/tmp}/budgetfork-webstore.XXXXXX")"
trap 'rm -rf "$STAGE"' EXIT

mkdir -p "$STAGE/src" "$STAGE/icons"

ROOT_DIR="$ROOT" MANIFEST_OUT="$STAGE/manifest.json" EXPECTED_VERSION="$VERSION" node --input-type=module -e '
  import { readFileSync, writeFileSync } from "node:fs";
  import { pathToFileURL } from "node:url";
  const root = process.env.ROOT_DIR;
  const { storeManifest } = await import(pathToFileURL(`${root}/scripts/store-manifest.mjs`).href);
  const dev = JSON.parse(readFileSync(`${root}/manifest.json`, "utf8"));
  const store = storeManifest(dev);
  if (typeof store.version !== "string" || !store.version.trim()) throw new Error("store manifest has no version");
  if (store.version.trim() !== process.env.EXPECTED_VERSION) throw new Error(`version changed during build: ${store.version} != ${process.env.EXPECTED_VERSION}`);
  const text = JSON.stringify(store, null, 2) + "\n";
  if (/"key"\s*:/.test(text)) throw new Error("store manifest still has a key field");
  if (/localhost|127\.0\.0\.1|\[::1\]/.test(text)) throw new Error("store manifest still has a localhost origin");
  writeFileSync(process.env.MANIFEST_OUT, text);
'

cp -R "$ROOT/src/." "$STAGE/src/"
cp -R "$ROOT/icons/." "$STAGE/icons/"

# Only the three shipped entries: no test/, no node_modules/, no dotfiles.
if find "$STAGE" -type d \( -name test -o -name node_modules \) -print | grep -q .; then
  echo "build-webstore: refused — test/ or node_modules/ reached the staging directory" >&2
  exit 1
fi

mkdir -p "$ROOT/dist"
OUT="$ROOT/dist/budgetfork-basket-${VERSION}.zip"
rm -f "$OUT"
( cd "$STAGE" && COPYFILE_DISABLE=1 zip -qr -X "$OUT" manifest.json src icons )

# Verify the written zip itself, not just the staging directory.
if unzip -Z1 "$OUT" | grep -Eq '(^|/)(test|node_modules)(/|$)'; then
  rm -f "$OUT"
  echo "build-webstore: refused — zip contains test/ or node_modules/" >&2
  exit 1
fi
if unzip -p "$OUT" manifest.json | grep -Eq '"key"\s*:|localhost|127\.0\.0\.1|\[::1\]'; then
  rm -f "$OUT"
  echo "build-webstore: refused — zipped manifest has a key or a localhost origin" >&2
  exit 1
fi
ZIP_VERSION="$(unzip -p "$OUT" manifest.json | node -e '
  let s = ""; process.stdin.on("data", (d) => (s += d)).on("end", () => {
    const m = JSON.parse(s);
    if (m.version !== process.argv[1]) { console.error("version mismatch"); process.exit(1); }
    process.stdout.write(m.version);
  });
' "$VERSION")"
[ "$ZIP_VERSION" = "$VERSION" ]

echo "dist/budgetfork-basket-${VERSION}.zip"
