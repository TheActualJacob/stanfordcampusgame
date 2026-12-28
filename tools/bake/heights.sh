#!/bin/bash
# Building heights (USGS lidar / Microsoft ML) from Overture Maps → tools/raw/heights.json, keyed by OSM id. Takes ~90 s.
set -e
RAW="$(cd "$(dirname "$0")/.." && pwd)/raw"; mkdir -p "$RAW"; T="$(mktemp -d)"; cd "$T"
REL=$(curl -s "https://overturemaps-us-west-2.s3.amazonaws.com/?list-type=2&prefix=release/&delimiter=/" | grep -oE "release/[0-9][^<]+" | tail -1)
npm init -y >/dev/null; npm i --no-audit --no-fund @duckdb/node-api >/dev/null
cat > q.mjs <<JS
import {DuckDBInstance} from '@duckdb/node-api'; import fs from 'node:fs';
const c=await (await DuckDBInstance.create()).connect(); await c.run("INSTALL httpfs; LOAD httpfs; SET s3_region='us-west-2'; SET threads=16;");
await c.run("COPY (SELECT height, num_floors, roof_shape, sources FROM read_parquet('s3://overturemaps-us-west-2/${REL}theme=buildings/type=building/*', hive_partitioning=1) WHERE bbox.xmin>-122.201 AND bbox.xmax<-122.140 AND bbox.ymin>37.402 AND bbox.ymax<37.452) TO 'b.json' (FORMAT JSON, ARRAY true)");
const o={}; for(const x of JSON.parse(fs.readFileSync('b.json'))){const s=(x.sources||[]).find(q=>/^[wr]\\\\d/.test(q.record_id||''));if(!s||!(x.height||x.num_floors))continue;const v={};if(x.height)v.h=+x.height.toFixed(2);if(x.num_floors)v.f=x.num_floors;if(x.roof_shape)v.r=x.roof_shape;o[s.record_id.split('@')[0]]=v}
fs.writeFileSync('$RAW/heights.json',JSON.stringify(o)); console.log(Object.keys(o).length,'heights');
JS
node q.mjs
