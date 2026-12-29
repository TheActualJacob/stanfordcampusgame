#!/usr/bin/env node
/** Draws the hero illustration and writes it into index.html between the art markers. Run: node src/landing/art/build.mjs */
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { view } from './view.mjs'; import { arcade, court, shade } from './arcade.mjs'; import { title } from './title.mjs';
const BLOCKS = { scene: () => `<div class="t-view">${view()}</div>${court()}${arcade()}${shade()}<i class="t-arch-mark"></i>`, title: () => title };
export function inject(html) { for (const [k, f] of Object.entries(BLOCKS)) { const a = `<!-- art:${k} -->`, b = `<!-- /art:${k} -->`, i = html.indexOf(a), j = html.indexOf(b); if (i < 0 || j < 0) throw new Error(`index.html has no ${k} markers`); html = html.slice(0, i + a.length) + f() + html.slice(j); } return html; }
export const INDEX = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../index.html');
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) { const out = inject(fs.readFileSync(INDEX, 'utf8')); fs.writeFileSync(INDEX, out); console.log(`index.html ${(out.length / 1024).toFixed(1)} KB`); }
