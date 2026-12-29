/** The people of Farm Run. All invented. */
import type { Person } from '../engine/scene';
export const CAST = {
  dot: { name: 'Dot', look: 'heather-hoodie', tags: ['student'], seed: 'dot-varga' },           // founder of Farm Run, runs it from a co-op kitchen
  juno: { name: 'Juno', look: 'cardinal-tee', tags: ['student'], seed: 'juno-achterberg' },   // roommate and dispatcher, states everything as an expected value
  ruddock: { name: 'Sgt. Ruddock', look: 'safety-sergeant', tags: ['cop'], seed: 'ruddock' },    // campus safety, eleven months from retirement for nine years
  fen: { name: 'Fen', look: 'gardener', tags: ['worker', 'staff', 'old'], seed: 'fen' },  // groundskeeper, enemy of the leaf blower
  tripp: { name: 'Tripp', look: 'tan-suit', tags: ['business', 'student'], seed: 'tripp-ellery' }, // founder of Hastily, "the logistics layer for wanting things"
  kip: { name: 'Kip', look: 'grey-hoodie', tags: ['student'], seed: 'kip' },                 // Hastily's head of growth, on a scooter
  moss: { name: 'Moss', look: 'blue-windbreaker', tags: ['student'], seed: 'moss' },              // bike thief with a system
  lorraine: { name: 'Lorraine', look: 'builder-orange', tags: ['worker', 'staff', 'old'], seed: 'lorraine' }, // shuttle dispatcher
  provost: { name: 'Vice Provost Dahl', look: 'wine-blazer', tags: ['business', 'old'], seed: 'dahl' }, // Movement and Adjacent Affairs
  courier: { name: 'Hastily courier', tags: ['student'], seed: 'hastily' },
  pell: { name: 'Officer Pell', look: 'safety-officer', tags: ['cop'], seed: 'pell' }, dunn: { name: 'Officer Dunn', look: 'safety-patrol', tags: ['cop'], seed: 'dunn' },
} as const satisfies Record<string, Person>;
