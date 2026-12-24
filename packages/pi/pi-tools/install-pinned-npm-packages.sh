# shellcheck disable=SC2154
runHook preInstall

npm prune --omit=dev --legacy-peer-deps --offline
mkdir -p "$out/lib/pi-packages" "$out/bin"
cp -a package.json package-lock.json node_modules "$out/lib/pi-packages/"

modules="$out/lib/pi-packages/node_modules"
for patch in \
  hide-empty-messages \
  show-focused-turn \
  render-api-errors \
  render-warnings \
  hide-thinking \
  render-thinking-box \
  remove-jump-indicator \
  scroll-on-submit \
  render-message-cards; do
  node "pi-tools/patches/pi/$patch.patch.ts" "$modules/@earendil-works/pi-coding-agent"
done
node pi-tools/patches/extensions/load-lua-grammar.patch.ts "$modules/pi-tree-sitter"
node pi-tools/patches/extensions/share-lsp-host-packages.patch.ts "$modules/pi-lsp-adapter"
node pi-tools/patches/extensions/hide-empty-context.patch.ts "$modules/pi-powerline-footer"
node pi-tools/patches/extensions/render-input-card.patch.ts "$modules/pi-powerline-footer"
ln -s "$modules/.bin/knip" "$out/bin/knip"
ln -s "$modules/.bin/pi" "$out/bin/pi"

runHook postInstall
