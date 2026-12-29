import type { Save } from '../../core/save';
import { clean } from './format';
/** The photo album: which photos to keep and the best score per subject. Pictures live in the browser (phone/pictures.ts), this only knows their ids. */
export interface Shot { id: number; /** time of day */ tod: number; score?: number; names: string[] }
export interface Best { name: string; score: number; shot: number }
export interface PhotoIn { score?: number; subjects: { id: string; name: string; score: number }[] }
const KEY = 'ui.album', MAX = 60;
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

export class Album {
  shots: Shot[] = []; best: Record<string, Best> = {}; version = 0; private next = 1;
  constructor(private store: Pick<Save, 'get' | 'set'>) {
    const s = store.get(KEY, null) as { shots?: unknown; best?: unknown } | null; if (!s || typeof s !== 'object') return;
    if (Array.isArray(s.shots)) for (const q of s.shots.slice(0, MAX * 3)) if (q && num(q.id) > 0) this.shots.push({ id: num(q.id), tod: num(q.tod), score: q.score === undefined ? undefined : num(q.score), names: Array.isArray(q.names) ? q.names.map((n: unknown) => clean(n, 60)).slice(0, 8) : [] });
    if (s.best && typeof s.best === 'object') for (const [k, b] of Object.entries(s.best as Record<string, Best>)) if (b && typeof b === 'object') this.best[k] = { name: clean(b.name, 60), score: num(b.score), shot: num(b.shot) };
    this.next = Math.max(0, ...this.shots.map(q => q.id), ...Object.values(this.best).map(b => b.shot)) + 1;
  }
  /** Files a photo. Returns its id, the subjects seen for the first time, and photos that made room. */
  add(p: PhotoIn, tod: number): { id: number; fresh: string[]; dropped: number[] } {
    const id = this.next++, fresh: string[] = []; this.version++;
    for (const s of p.subjects) { const n = clean(s.name, 60), old = Object.hasOwn(this.best, s.id) ? this.best[s.id] : null; if (!old) fresh.push(n); if (!old || num(s.score) > old.score) this.best[s.id] = { name: n, score: num(s.score), shot: id }; }
    this.shots.unshift({ id, tod, score: p.score === undefined ? undefined : num(p.score), names: p.subjects.map(s => clean(s.name, 60)).slice(0, 8) });
    const keep = new Set(Object.values(this.best).map(b => b.shot)), dropped: number[] = []; let extra = this.shots.filter(s => !keep.has(s.id)).length - MAX;
    // Oldest first, but never the best picture of anything.
    for (let i = this.shots.length - 1; i > 0 && extra > 0; i--) if (!keep.has(this.shots[i].id)) { dropped.push(this.shots[i].id); this.shots.splice(i, 1); extra--; }
    this.save(); return { id, fresh, dropped };
  }
  remove(id: number) { this.shots = this.shots.filter(s => s.id !== id); this.version++; this.save(); }
  /** Subjects from the full list that nobody has photographed yet. */
  missing<T extends { id: string }>(all: T[]): T[] { return all.filter(s => !Object.hasOwn(this.best, s.id)); }
  /** The best photo of each subject, highest score first. The camera and the list of things to find often name the same thing ("Hoover Tower", "The tower"): then only the one on the list is shown. */
  top(all: { id: string }[]): [string, Best][] { const on = new Set(all.map(s => s.id)), l = Object.entries(this.best), used = new Set(l.filter(([k]) => on.has(k)).map(([, b]) => b.shot)); return l.filter(([k, b]) => on.has(k) || !used.has(b.shot)).sort((x, y) => y[1].score - x[1].score); }
  private save() { this.store.set(KEY, { shots: this.shots, best: this.best }); }
}
