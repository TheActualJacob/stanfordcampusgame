import type { Save } from '../../core/save';
import type { Device } from './keys';
/**
 * The first five minutes: one short tip the moment something comes up for the first time. Each shows once. Doing the thing before the tip
 * appears counts as knowing it. Keys are written as tokens ([F], [Move]), so they show the player's own key, gamepad button or thumb control.
 */
export interface HintWorld {
  /** walking about, so not in a car, under a glider or in the balloon */ onFoot: boolean; gliding: boolean; /** a hole of disc golf is waiting for a throw */ tee: boolean; vehicle: { bike: boolean } | null; speed: number; /** metres walked so far */ walked: number; sprinting: boolean; /** a prompt on screen already says which key gets into the vehicle */ asked: boolean; /** a vehicle within reach */ near: { name: string; bike: boolean } | null;
  /** somebody within waving distance */ person: boolean; /** hands, camera, balloon ... */ gadget: string; gadgets: number; /** the big button was just used */ used: boolean;
  /** metres to the marker of the current job, or null */ target: number | null; delivering: boolean; cargo: boolean; /** clipboards */ trouble: number; /** somebody just had to jump clear */ jumped: boolean; goodwill: boolean;
  /** no job, no trouble */ free: boolean; /** jobs finished so far */ done: number; unread: number; phone: boolean; map: boolean; cool: number; friends: number;
}
type Text = string | ((w: HintWorld) => string);
export interface Hint { id: string; when(w: HintWorld): boolean; /** they know: stop showing it, or never start */ done?(w: HintWorld): boolean; /** seconds the moment has to last first */ wait?: number; ms?: number; text: Text; touch?: Text; pad?: Text }

export const HINTS: Hint[] = [
  { id: 'trouble', when: w => w.trouble > 0, done: w => w.trouble === 0, ms: 10000, text: 'Campus safety wants a word. Get out of sight until the clipboards fade, or stop and talk to them.' },
  // Most people start walking by themselves, and then this would only be in the way. It is for those who stand still.
  { id: 'walk', when: w => w.onFoot && w.walked < 3, done: w => w.walked > 5 || !!w.vehicle, wait: 5, ms: 14000, text: 'Walk with [Move]. Look around with [Look].', touch: 'Drag on the left to walk, and on the right to look around.' },
  { id: 'ride', when: w => w.onFoot && !!w.near && !w.asked, done: w => !!w.vehicle || w.asked, wait: .6, ms: 10000, text: w => `Press [F] to get ${w.near?.bike ? 'on' : 'into'} the ${w.near?.name ?? 'car'}.` },
  { id: 'pedal', when: w => !!w.vehicle?.bike, wait: .8, ms: 8000, text: '[W] pedals and [S] brakes. [F] gets you off again.', pad: 'The right trigger pedals and the left one brakes. [F] gets you off again.', touch: 'The big arrows pedal and brake. Steer on the left.' },
  { id: 'drive', when: w => !!w.vehicle && !w.vehicle.bike, wait: .8, ms: 9000, text: '[W] goes, [S] stops and reverses. [Space] is the handbrake.', pad: 'The right trigger goes, the left one stops and reverses. [Space] is the handbrake.', touch: 'The big arrows go, stop and reverse. Steer on the left.' },
  { id: 'route', when: w => w.target !== null && w.target > 60, done: w => w.map, wait: 5, text: 'Follow the line on the radar. [M] opens the whole map.' },
  { id: 'deliver', when: w => w.delivering && !!w.vehicle && w.target !== null && w.target < 45, wait: .3, ms: 7000, text: 'Nearly there. Pull up at the marker and stop.' },
  { id: 'cargo', when: w => w.cargo && !!w.vehicle, wait: 1.5, text: 'Mind the load. What arrives in one piece decides the pay.' },
  { id: 'jumped', when: w => w.jumped && w.goodwill, text: 'People jump clear, but they remember. The little sun shows how much campus likes you.' },
  { id: 'cool', when: w => w.cool < 35, done: w => w.cool > 60, text: 'You are losing your cool. Take it easy for a bit, or have something to eat.' },
  { id: 'phone', when: w => w.free && w.onFoot && w.walked > 5 && (w.unread > 1 || w.done > 0), done: w => w.phone, wait: 2, ms: 11000, text: w => (w.unread > 1 ? 'Somebody texted you. [P] opens your phone.' : 'Looking for something to do? [P] opens your phone.') },
  { id: 'hands', when: w => w.free && w.onFoot && w.person && w.gadget === 'fists' && w.walked > 12, done: w => w.used, wait: 3.5, text: '[Left click] waves. Right next to somebody it becomes a high five.' },
  { id: 'run', when: w => w.onFoot && w.walked > 40 && w.speed > 1, done: w => w.sprinting, wait: 1.5, text: 'In a hurry? Hold [Shift] to run.', touch: 'In a hurry? Push the stick all the way up to run.' },
  { id: 'camera', when: w => w.onFoot && w.gadget === 'camera', done: w => w.gadget === 'camera' && w.used, wait: .4, ms: 10000, text: 'Hold [Right click] to look through the camera. [Left click] takes the photo.', touch: 'The arc button lifts the camera. The big button takes the photo.' },
  { id: 'golf', when: w => w.tee && w.onFoot, wait: 1, ms: 12000, text: 'Hold [Left click] to load the throw and let go. Hold [Right click] first to take aim.', touch: 'Hold the big button to load the throw, and let go. The arc button takes aim first.' },
  { id: 'glide', when: w => w.gliding, wait: 1, ms: 12000, text: 'Steer left and right. Forward is faster, back is slower. Pull back just before you touch down.' },
  { id: 'gadgets', when: w => w.free && w.onFoot && w.gadgets > 2 && w.walked > 250, wait: 2, text: 'Hold [Tab] to see what you carry, and pick with the number keys.', pad: 'Hold [Tab] to see what you carry. RB takes the next one.', touch: 'The small gadget button switches between the things you carry.' },
  { id: 'party', when: w => w.friends > 0 && w.free, wait: 6, text: 'You have company. Party games are in your phone, under [P].' },
];
const KEY = 'ui.hints';

export class Hints {
  /** What to show now. Null most of the time. */ current: { hint: Hint; age: number; world: HintWorld } | null = null; seen: Set<string>; private held = new Map<string, number>(); private cut = new Map<string, number>(); private rest = 0;
  constructor(private store: Pick<Save, 'get' | 'set'>, private list: Hint[] = HINTS) { const v = store.get<unknown>(KEY, []); this.seen = new Set(Array.isArray(v) ? v.filter(q => typeof q === 'string') : []); }
  private mark(h: Hint) { if (this.seen.has(h.id)) return; this.seen.add(h.id); this.store.set(KEY, [...this.seen]); }
  forget() { this.seen.clear(); this.held.clear(); this.cut.clear(); this.current = null; this.store.set(KEY, []); }
  /** `room` is false while something more important has the screen: a scene, a menu, a mission's own tip. `quiet` is false while somebody talks: a new hint waits for that, one already there stays. */
  update(dt: number, w: HintWorld, room: boolean, quiet = true) {
    const c = this.current; this.rest = Math.max(0, this.rest - dt);
    if (c) {
      if (room) c.age += dt; const over = c.age * 1000 >= (c.hint.ms ?? 8000), knows = c.age > 1.2 && !!c.hint.done?.(w);
      // Pushed aside before anybody could read it: it may come back later, but only once.
      if (!room || over || knows) { const n = (this.cut.get(c.hint.id) ?? 0) + 1; this.cut.set(c.hint.id, n); if (over || knows || c.age > 2.5 || n > 1) this.mark(c.hint); this.current = null; this.rest = knows ? 2.5 : 6; }
      return;
    }
    for (const h of this.list) {
      if (this.seen.has(h.id)) continue; const now = h.when(w); if (!now && h.done?.(w) && this.knew(h)) { this.mark(h); continue; }
      const t = now ? (this.held.get(h.id) ?? 0) + (room ? dt : 0) : 0; /* time spent in a scene does not count */ this.held.set(h.id, t); if (now && t >= (h.wait ?? 0) && room && (quiet || h.id === 'trouble') && this.rest <= 0) { this.current = { hint: h, age: 0, world: w }; this.held.clear(); return; }
    }
  }
  /** For some, "done" is also true before anything happened (no trouble, full cool), so it proves nothing. */
  private knew(h: Hint) { return h.id !== 'trouble' && h.id !== 'cool'; }
  text(device: Device): string | null { const c = this.current; if (!c) return null; const t = (device === 'touch' ? c.hint.touch : device === 'pad' ? c.hint.pad : undefined) ?? c.hint.text; return typeof t === 'string' ? t : t(c.world); }
}
