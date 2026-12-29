/** Upgrade levels 0..3 in `vehicle.upgraded` turned into multipliers. */
export const UPGRADES = ['engine', 'brakes', 'tyres', 'armour'] as const;
export interface Mods { power: number; /** gear stretch: higher top speed */ over: number; brake: number; grip: number; /** damage divisor */ armour: number }
export const STEP = { power: .14, over: .035, brake: .1, grip: .055, armour: .35 };
const lvl = (n: unknown) => Math.max(0, Math.min(3, Number(n) || 0));
export function applyUpgrades(up: Record<string, number>, out: Mods): Mods {
  const e = lvl(up.engine), t = lvl(up.tyres); out.power = 1 + STEP.power * e; out.over = 1 + STEP.over * e; out.brake = 1 + STEP.brake * lvl(up.brakes); out.grip = 1 + STEP.grip * t; out.armour = 1 + STEP.armour * lvl(up.armour); return out;
}
