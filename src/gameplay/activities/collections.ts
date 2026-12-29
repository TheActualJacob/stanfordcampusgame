/** Everything there is to own, wear, drive and earn, as sets for the phone (`ui.feed('collections')`) and for the shelf at home. Stickers and room decorations are earned by doing things. */
import { MEDALS } from '../engine/missions';
import type { Kit } from '../engine/scene';
import { REGULARS } from '../story/regulars';
import type { Finds } from './finds';

interface Earned { id: string; name: string; hint: string; /** how far, and how far it has to go */ need: [stat: string, n: number] | ((k: Kit) => boolean) }
const gold = (id: string) => (k: Kit) => (k.state.d.done[id]?.medal ?? 0) >= 3, done = (id: string) => (k: Kit) => !!k.state.d.done[id];
export const STICKERS: Earned[] = [
  { id: 'first', name: 'First delivery', hint: 'Finish the first mission', need: done('s01') }, { id: 'hundred', name: 'One hundred orders', hint: 'Deliver 100 orders', need: ['orders', 100] }, { id: 'soup', name: 'Not a drop', hint: 'Deliver 10 fragile things in one piece', need: ['fragileOrders', 10] }, { id: 'zebra', name: 'After you', hint: 'Stop for 25 people who are crossing', need: ['yields', 25] },
  { id: 'story', name: 'All paths free', hint: 'Finish the story', need: done('s14') }, { id: 'talk', name: 'Smooth talker', hint: 'Talk your way out 5 times', need: ['talkedOut', 5] }, { id: 'service', name: 'Pillar of the community', hint: 'Do community service 5 times. On purpose counts', need: ['service', 5] }, { id: 'flow', name: 'In the flow', hint: 'Bank a run of 3,000 points', need: ['flowBest', 3000] },
  { id: 'wet', name: 'Permanently damp', hint: 'Hop into 40 fountains', need: ['dips', 40] }, { id: 'tidy', name: 'Leave no trace', hint: 'Tidy up after 8 pranks', need: ['pranksTidied', 8] }, { id: 'waffles', name: 'Good dog', hint: 'Return 6 lost things. One of them is Waffles', need: ['returned', 6] }, { id: 'guide', name: 'Walks backwards', hint: 'Answer 20 visitors correctly', need: ['tourRight', 20] },
  { id: 'chef', name: 'Behind you, hot', hint: 'Serve 60 meals', need: ['mealsServed', 60] }, { id: 'ace', name: 'One throw', hint: 'Make a hole in one throw', need: ['aces', 1] }, { id: 'landing', name: 'Gravity, on my terms', hint: 'Land the glider 10 times', need: ['landings', 10] }, { id: 'eye', name: 'Forty pictures', hint: 'Find 40 things for the album', need: ['albumFound', 40] },
  { id: 'air', name: 'Briefly a bird', hint: 'Spend 60 seconds in the air on wheels', need: ['airSeconds', 60] }, { id: 'races', name: 'Napkin rules', hint: 'Win 10 races', need: ['racesWon', 10] }, { id: 'far', name: 'The long way', hint: 'Cycle 50 kilometres', need: ['cycled', 50000] }, { id: 'walk', name: 'On foot, like the covenant says', hint: 'Walk 30 kilometres', need: ['walked', 30000] },
  { id: 'nuts', name: 'Squirrel diplomat', hint: 'Find all fifty acorns', need: ['acorns', 50] }, { id: 'loved', name: 'Everybody waves', hint: 'Reach 95 goodwill', need: k => (k.g.economy.goodwill ?? 0) >= 95 }, { id: 'help', name: 'Always there', hint: 'Help at 6 campus events', need: ['lifeJobs', 6] }, { id: 'rich', name: 'A comma', hint: 'Have $100,000 at once', need: k => k.g.economy.cash >= 100000 },
];
export const ROOM: Earned[] = [
  { id: 'gnome', name: 'A photo of Gerald', hint: 'Show the gnome the campus', need: done('p-gnome') }, { id: 'flamingo', name: 'The thirteenth flamingo', hint: 'Settle a flock on the Oval', need: done('p-flock') }, { id: 'duck', name: 'A duck that stayed', hint: 'Fill the pond', need: done('p-ducks') }, { id: 'notes', name: 'One sticky note: "Hello"', hint: 'Cover a cart in notes', need: done('p-notes') },
  { id: 'card', name: 'A signed scorecard', hint: 'Finish a round of disc golf under par', need: gold('discgolf') }, { id: 'map', name: 'A tour map with corrections', hint: 'Give a five-star tour', need: gold('tour') }, { id: 'pan', name: 'The small pan', hint: 'Sell out the food truck', need: gold('foodtruck') }, { id: 'collar', name: 'A spare lead', hint: 'Bring something lost home', need: done('lostfound') },
  { id: 'cloth', name: 'A cloth napkin', hint: 'Win the contract. Keep the napkin', need: done('s06') }, { id: 'lemon', name: 'The lemon', hint: 'It was one lemon. It was delivered', need: ['orders', 25] }, { id: 'oak', name: 'A leaf from the oak grove', hint: 'Gold on Out on a Limb', need: gold('t-arboretum') }, { id: 'towel', name: 'A towel, never used', hint: 'Every fountain in one go', need: done('fountains') },
  { id: 'poster', name: 'A concert poster', hint: 'Help the front row', need: done('life-concert') }, { id: 'stub', name: 'A film ticket', hint: 'Help at film night', need: done('life-film') }, { id: 'bowl', name: 'The full soup bowl', hint: 'Gold in Handle with care', need: gold('fragile') }, { id: 'note', name: 'A note from Professor Quill', hint: 'Go to office hours', need: done('s08') },
];
interface Item { id: string; name: string; got: boolean; hint?: string } interface Group { id: string; name: string; icon: string; items: Item[] }

export class Collections {
  readonly sets: Group[]; private t = 0; private first = true;
  constructor(private kit: Kit, finds: Finds) {
    const { g, state } = kit, fresh = (l: Earned[]): Item[] => l.map(e => ({ id: e.id, name: e.name, hint: e.hint, got: false }));
    this.sets = [
      { id: 'stickers', name: 'Stickers', icon: 'star', items: fresh(STICKERS) }, { id: 'room', name: 'Room', icon: 'home', items: fresh(ROOM) }, { id: 'people', name: 'From people', icon: 'person', items: REGULARS.map(p => ({ id: p.id, name: p.gift.name, hint: p.gift.hint, got: false })) }, { id: 'outfits', name: 'Outfits', icon: 'shirt', items: [] },
      { id: 'driven', name: 'Driven', icon: 'vehicle', items: Object.values(g.vehicles.specs).filter(s => s.cls !== 'police' && s.cls !== 'fire').map(s => ({ id: s.id, name: s.name, got: false, hint: s.price ? 'Sit in the driver’s seat once' : undefined })) },
      { id: 'acorns', name: 'Golden acorns', icon: 'trophy', items: finds.acorns.map((a, i) => ({ id: a.id, name: `Acorn ${i + 1}`, got: false, hint: `Near ${a.hint}` })) }, { id: 'fountains', name: 'Fountains', icon: 'drop', items: finds.fountains.map(f => ({ id: f.id, name: f.name, got: false })) }, { id: 'medals', name: 'Gold medals', icon: 'trophy', items: [] },
    ]; g.events.on('vehicleEnter', e => { const l = state.found('driven'); if (e.char === g.player.char && e.seat === 0 && !l.includes(e.vehicle.spec.id)) { l.push(e.vehicle.spec.id); state.touch(); this.t = 9; } });
  }
  set(id: string) { return this.sets.find(s => s.id === id)!; }
  /** `medals`: scripts that can be won in gold. */
  start(medals: { id: string; name: string }[]) { const { g } = this.kit; this.set('outfits').items = g.characters.looks.filter(l => !l.tags.includes('cop') && !l.tags.includes('locked')).map(l => ({ id: l.id, name: l.name, got: false, hint: l.price ? `$${l.price} at the clothes shops` : 'In your wardrobe' })); this.set('medals').items = medals.map(d => ({ id: d.id, name: d.name, got: false, hint: `${MEDALS[3]} in ${d.name}` })); this.refresh(); const view = { sets: this.sets }; g.ui.feed?.('collections', () => view); }
  private earned(e: Earned) { return typeof e.need === 'function' ? e.need(this.kit) : this.kit.g.economy.stat(e.need[0]) >= e.need[1]; }
  /** Looks everything over, and announces what is new. */
  refresh() {
    const { g, state } = this.kit, d = state.d, first = this.first; this.first = false; for (const q of this.set('outfits').items) { const l = g.characters.looks.find(x => x.id === q.id); q.got = !l?.price || d.owned.includes('look:' + q.id); } for (const [id, list] of [['driven', 'driven'], ['acorns', 'acorn'], ['fountains', 'fountain']] as const) for (const q of this.set(id).items) q.got = state.found(list).includes(q.id); for (const q of this.set('medals').items) q.got = (d.done[q.id]?.medal ?? 0) >= 3; for (const q of this.set('people').items) q.got = d.owned.includes('gift:' + q.id);
    for (const [id, defs, what] of [['stickers', STICKERS, 'New sticker'], ['room', ROOM, 'New for your room']] as const) { const have = state.found(id), items = this.set(id).items; for (const [i, e] of defs.entries()) { if (!have.includes(e.id) && this.earned(e)) { have.push(e.id); state.touch(); g.events.emit('collect', { kind: id, id: e.id, count: have.length, total: defs.length }); if (!first) this.kit.mail.result(e.name, { icon: id === 'room' ? 'home' : 'star', title: `${what}, ${have.length} of ${defs.length}` }); } items[i].got = have.includes(e.id); } }
  }
  update(dt: number) { if ((this.t += dt) > 2.5) { this.t = 0; this.refresh(); } }
  /** The shelf at home. */
  shelf(onClose?: () => void) { const { g } = this.kit; this.refresh(); g.ui.menu({ title: 'Your shelf', onClose, subtitle: 'Everything you have to show for it', items: () => this.sets.map(s => ({ label: s.name, right: `${s.items.filter(i => i.got).length} of ${s.items.length}`, icon: s.icon, desc: s.items.filter(i => i.got).slice(-3).map(i => i.name).join(', ') || 'Nothing yet', onSelect: () => { this.open(s); } })) }); }
  private open(s: Group) { this.kit.g.ui.menu({ title: s.name, subtitle: `${s.items.filter(i => i.got).length} of ${s.items.length}`, items: () => s.items.map(i => ({ label: i.got ? i.name : '...', desc: i.got ? undefined : i.hint, right: i.got ? 'yours' : '', disabled: !i.got })) }); }
}
