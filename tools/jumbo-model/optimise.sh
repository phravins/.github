#!/usr/bin/env bash
# Compress out/*.glb for the web: webp textures + meshopt geometry.
# Colour is soft, so 1024 is plenty; the skin relief stays at 2048.
# The "lite" body has no textures of its own - the app reuses jumbo-four's.
set -euo pipefail
cd "$(dirname "$0")"
IN=${1:-out}; OUT=${2:-../../public/models}
GT=${GLTF_TRANSFORM:-npx --yes @gltf-transform/cli}
mkdir -p "$OUT"
t=$(mktemp -d); trap 'rm -r "$t"' EXIT
for f in stand four; do
  $GT resize "$IN/jumbo-$f.glb" "$t/$f-a.glb" --pattern color --width 1024 --height 1024 >/dev/null
  $GT webp "$t/$f-a.glb" "$t/$f-b.glb" --quality 84 >/dev/null
  $GT meshopt "$t/$f-b.glb" "$OUT/jumbo-$f.glb" --level medium >/dev/null
done
$GT resize "$IN/jumbo-four.glb" "$t/l0.glb" --width 4 --height 4 >/dev/null
$GT weld "$t/l0.glb" "$t/l1.glb" >/dev/null
$GT simplify "$t/l1.glb" "$t/l2.glb" --ratio 0.36 --error 0.004 >/dev/null
$GT meshopt "$t/l2.glb" "$OUT/jumbo-four-lite.glb" --level medium >/dev/null
ls -l "$OUT"/*.glb | awk '{printf "%s %.0f KB\n", $NF, $5/1024}'
