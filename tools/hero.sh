#!/bin/bash
# Fixed review shots. tools/hero.sh <outdir> [extra query, e.g. "tod=19.2&weather=rain"] [names, comma separated]
cd "$(dirname "$0")/.."; O=${1:-shots/hero}; Q=${2:-tod=16.8}; ONLY=$3
N=(oval palm hoover quad aerial plaza downtown homes stadium hills elcamino); C=("62,2.2,-425,102,2" "151,2,-760,104,3" "285,2,-112,117,22" "-18,1.8,-30,104,6" "120,85,-640,104,-13" "40,2,318,235,3" "470,2,-1735,-48,2" "1168,2,-1462,30,2" "600,3,-650,-38,3" "-700,45,1250,-75,-6" "620,2,-1330,45,1")
S=""; I=(); for i in "${!N[@]}"; do if [ -z "$ONLY" ] || [[ ",$ONLY," == *",${N[$i]},"* ]]; then S="$S${S:+;}${C[$i]}"; I+=("${N[$i]}"); fi; done
mkdir -p "$O"; node tools/shot.mjs --q "auto=1&nohud=1&cam=62,2,-425,102,2&$Q" --wait 7 --settle 4 --size 1600x900 --cams "$S" --out "$O/_h.png" --perf | grep -vE "^saved|vite"
for i in "${!I[@]}"; do mv "$O/_h_$i.png" "$O/${I[$i]}.png" 2>/dev/null; done; ls "$O"/*.png
