/** Time of day and weather follow the host. */
import type { Weather } from '../core/types';
import type { Context } from './context';
import { Msg, num, obj, oneOf, readJson } from './wire';

const WORLD = obj({ tod: num(0, 24), day: num(30, 1e6), w: oneOf<Weather>('clear', 'cloudy', 'fog', 'rain'), at: num(0, 1e12) });
const RESEND = 10_000, DRIFT = .04;
const ahead = (from: number, to: number) => ((((to - from) % 24) + 36) % 24) - 12;

export class WorldSync {
  private last: { tod: number; day: number; w: Weather; at: number } | null = null; private sentAt = -1e9;
  constructor(private c: Context, private shared: () => number) {}
  private expected(now: number) { const l = this.last!; return (((l.tod + ((now - l.at) * 24) / l.day) % 24) + 24) % 24; }

  /** About twice per second. */
  tick() {
    const { env } = this.c.g, t = this.shared();
    if (this.c.session.isHost) {
      if (this.last && this.last.w === env.weather && this.last.day === env.dayLength && Math.abs(ahead(this.expected(t), env.tod)) < DRIFT && this.c.now() - this.sentAt < RESEND) return;
      this.send();
    } else if (this.last) {
      const want = this.expected(t); if (Math.abs(ahead(env.tod, want)) > DRIFT) env.setTod(want);
      if (env.dayLength !== this.last.day) env.dayLength = this.last.day;
      if (env.weather !== this.last.w) env.setWeather(this.last.w, 8);
    }
  }
  send(to?: string) { const { env } = this.c.g; this.last = { tod: env.tod, day: env.dayLength, w: env.weather, at: this.shared() }; if (!to) this.sentAt = this.c.now(); this.c.json(Msg.World, this.last, to); }
  receive(from: string, msg: Uint8Array) { if (from !== this.c.session.hostId) return; const m = readJson(msg, WORLD, 512); if (!m) return this.c.mesh.punish(from, 3); this.last = m; this.tick(); }
}
