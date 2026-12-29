import { humanise } from './format';
/** The words of docs/PLAY.md, applied where text from other systems reaches the screen. Internal names stay as they are. */
const SAY: Record<string, string> = {
  busted: 'Written up', detained: 'Written up', arrested: 'Written up', wasted: 'Wiped out', 'knocked out': 'Wiped out', 'out cold': 'Wiped out',
  fists: 'Hands', fist: 'Hands', 'bare hands': 'Hands', 'glitter bomb': 'Glitter popper', 'glitter bombs': 'Glitter poppers', lockdown: 'Parking freeze', ammo: 'Refills', health: 'Cool',
};
/** Is a titled note a text from somebody? Only when the title is a person the player can meet, or the caller says so with the icon. Scores and receipts have titles too. */
export const isFromSomebody = (title: string, icon: string | undefined, people: ReadonlySet<string>) => people.has(title) || /^(message|chat|text|sms|note|person)$/.test(icon ?? '');
/** Givers of missions who are not people. */
export const NOT_PEOPLE = /^(farm run|street race|time trial|tradition)$/i;
/** Replaces a whole label that is one of the old words; leaves everything else, sentences included, untouched. */
export const say = (s: string): string => { const k = s.trim().toLowerCase(); return Object.hasOwn(SAY, k) ? SAY[k] : s; };

/** Empty hands wave; everything else brings its own icon. */
export const gadgetIcon = (d: { id: string; icon: string }) => (d.id === 'fists' ? 'wave' : d.icon || d.id);

const STATS: Record<string, string> = {
  wrecks: 'Breakdowns', escapes: 'Clean getaways', missionsFailed: 'Jobs that went wrong', carsStolen: 'Vehicles borrowed', stolen: 'Vehicles borrowed', busted: 'Times written up', wasted: 'Times wiped out', airSeconds: 'Time in the air', dips: 'Fountain dips',
  nearMisses: 'Close calls with traffic', earned: 'Money earned', spent: 'Money spent', orders: 'Orders delivered', fares: 'Shuttle fares', photos: 'Photos taken', racesRun: 'Races finished', snacks: 'Snacks eaten', flowBest: 'Best driving run', flowBanked: 'Driving points kept', talkedOut: 'Talked your way out', service: 'Community service done', careRuns: 'Careful deliveries', cleanShifts: 'Shifts without a strike', tidied: 'Things tidied up', yields: 'Stopped for people crossing', driven: 'Distance driven', cycled: 'Distance cycled',
};
/** Name of a statistic, or null for one the game does not count in public: nobody keeps score of people knocked over. */
export function statName(key: string): string | null {
  if (Object.hasOwn(STATS, key)) return STATS[key];
  return /scare|knock|punch|kick|kill|hurt|injur|assault|attack|(ped|people|person|cop|officer|walker)s?(hit|down|ram)|hit(ped|people|cop)|ram|steal/i.test(key) ? null : humanise(key);
}
