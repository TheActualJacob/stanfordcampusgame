/** Who made the models, textures and animations we use. Read from the lists that ship with the assets, so the page can never be out of date. */
export interface Credit { name: string; author: string; license: string; url?: string; changes?: string }
export interface CreditGroup { title: string; items: Credit[] }
const FOLDERS: [string, string][] = [['vehicles', 'Vehicles'], ['characters', 'People'], ['wildlife', 'Animals'], ['vegetation', 'Plants'], ['ground', 'Ground'], ['buildings', 'Buildings'], ['props', 'Street furniture'], ['landmarks', 'Landmarks'], ['landmarks2', 'Landmarks'], ['interiors', 'Interiors']];
let loaded: Promise<CreditGroup[]> | null = null;
export function loadCredits(base = '/'): Promise<CreditGroup[]> {
  return (loaded ??= Promise.all(FOLDERS.map(async ([dir, title]): Promise<CreditGroup> => {
    try { const r = await fetch(`${base}assets/${dir}/CREDITS.json`); if (!r.ok || !/json/.test(r.headers.get('content-type') ?? '')) return { title, items: [] }; const j = (await r.json()) as Credit[]; return { title, items: j.filter(c => c && c.name && c.author) }; } catch { return { title, items: [] }; }
  })).then(l => l.filter(g => g.items.length)));
}
/** "Generic sedan 2010" by Daniel Zhabotinsky, CC BY 4.0, refitted and recoloured */
export const creditLine = (c: Credit): string => `by ${c.author}, ${c.license.replace(/^CC0[- ]1\.0$/, 'CC0')}${c.changes ? ` (${c.changes})` : ''}`;
