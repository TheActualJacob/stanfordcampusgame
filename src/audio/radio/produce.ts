/** From a schedule item to something the deck can play. Runs in the worker (about 20 ms per song). */
import { stationById } from './stations';
import { compile, type CompiledSong } from './synth/deck';

export interface SongJob { kind: 'song'; station: string; seed: number; /** set for the music under a talk break */ bed?: number }
export function produce(j: SongJob): CompiledSong {
  const s = stationById(j.station); if (!s) throw new Error('no station ' + j.station); const c = s.composer, song = j.bed ? c.bed(j.seed, j.bed) : c.compose(c.plan(j.seed)); song.trim = s.trim - (j.bed ? 5 : 0); return compile(song);
}
