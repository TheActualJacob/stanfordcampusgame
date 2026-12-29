/** Courier kit: small things sold by Farm Run itself. Each one costs a delivery or two and changes something you can feel. */
import type { Game } from '../../core/types';

export interface KitItem { id: string; name: string; price: number; desc: string; icon: string }
export const KIT: KitItem[] = [
  { id: 'cards', name: 'Thank-you cards', price: 30, icon: 'note', desc: 'Juno writes them. There is a formula. Tips are 15 percent better' },
  { id: 'map', name: "Fen's map", price: 40, icon: 'map', desc: 'Shows golden acorns nearby on the radar. Fen says the squirrels are fine with it' },
  { id: 'jacket', name: 'Rain jacket', price: 45, icon: 'clothes', desc: 'Nobody else goes out in the rain. Tips are half as good again when it pours' },
  { id: 'bag', name: 'Warm bag', price: 60, icon: 'delivery', desc: 'Orders stay warm for longer, so everybody waits a fifth longer' },
  { id: 'shoes', name: 'Better shoes', price: 70, icon: 'clothes', desc: 'You run twice as far before you have to walk' },
  { id: 'straps', name: 'Two good straps', price: 80, icon: 'upgrade', desc: 'Cargo holds on through harder bends and brakes' },
];
export const KIT_FX = { tips: 1.15, rain: 1.5, warm: 1.2, grip: 1.35, stamina: 0.5, acorns: 150 };
export const hasKit = (g: Game, id: string) => g.economy.owned.has('kit:' + id);
/** What the kit does to a tip. */
export const kitTips = (g: Game) => (hasKit(g, 'cards') ? KIT_FX.tips : 1) * (hasKit(g, 'jacket') && g.env.weather === 'rain' ? KIT_FX.rain : 1);
/** Better shoes give back part of the breath that running takes. */
export class Shoes { private was = 1; constructor(private g: Game) {} update() { const c = this.g.player.char; if (!c) return; const lost = this.was - c.stamina; if (lost > 0 && lost < 0.2 && !c.vehicle && hasKit(this.g, 'shoes')) c.stamina = Math.min(1, c.stamina + lost * KIT_FX.stamina); this.was = c.stamina; } }
