#!/bin/bash
# Fetch raw public geodata for the Stanford world. Usage: fetch.sh osm|dem|naip
# OSM (ODbL), USGS 3DEP (public domain), USDA NAIP via USGS (public domain).
set -e
RAW="$(cd "$(dirname "$0")/.." && pwd)/raw"; mkdir -p "$RAW"
S=37.403; W=-122.200; N=37.451; E=-122.141
UA="campus-game-bake/1.0"
case "$1" in
osm)
 Q="[out:json][timeout:180][bbox:$S,$W,$N,$E];(way[highway];way[building];relation[building];way[\"building:part\"];way[landuse];relation[landuse];way[leisure];relation[leisure];way[natural];relation[natural];way[amenity];relation[amenity];way[barrier];way[railway];way[waterway];way[man_made];way[tourism];way[historic];node[natural=tree];node[highway];node[amenity];node[barrier];node[tourism];node[historic];node[man_made];node[shop];node[emergency];node[name];relation[type=restriction];);out body geom;"
 for h in https://overpass.kumi.systems/api/interpreter https://overpass-api.de/api/interpreter https://overpass.private.coffee/api/interpreter; do
  curl -sS -m 200 -A "$UA" -H 'Accept: */*' --data-urlencode "data=$Q" "$h" -o "$RAW/osm.json" && head -c 200 "$RAW/osm.json" | grep -q '"version"' && break
 done; ls -la "$RAW/osm.json";;
dem)
 curl -sS -m 200 -A "$UA" "https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage?bbox=$W,$S,$E,$N&bboxSR=4326&imageSR=4326&size=2048,2048&format=tiff&pixelType=F32&interpolation=RSP_BilinearInterpolation&f=image" -o "$RAW/dem.tif"; ls -la "$RAW/dem.tif"; file "$RAW/dem.tif";;
naip)
 mkdir -p "$RAW/naip"; export RAW UA S W N E
 # 4x4 tiles of 1024px, 4 at a time (server rejects very large single exports)
 for r in 0 1 2 3; do for c in 0 1 2 3; do echo "$r $c"; done; done | xargs -P 4 -L 1 bash -c '
  b=$(python3 -c "import sys;S,W,N,E=map(float,sys.argv[1:5]);r,c=int(sys.argv[5]),int(sys.argv[6]);h=(N-S)/4;w=(E-W)/4;print(f\"{W+c*w},{N-(r+1)*h},{W+(c+1)*w},{N-r*h}\")" $S $W $N $E $0 $1)
  o="$RAW/naip/$0_$1.jpg"
  for t in 1 2 3; do curl -sS -m 50 -A "$UA" "https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPPlus/ImageServer/exportImage?bbox=$b&bboxSR=4326&imageSR=4326&size=1024,1024&format=jpg&f=image" -o "$o"; file "$o" | grep -q JPEG && break; sleep 1; done'
 file "$RAW"/naip/* | cut -c1-160;;
esac
