/** The people of Farm Run. All invented. */
import type { Person } from '../engine/scene';
export const CAST = {
  dot: { name: 'Dot', tags: ['student'], seed: 'dot-varga' },           // founder of Farm Run, runs it from a co-op kitchen
  juno: { name: 'Juno', tags: ['student'], seed: 'juno-achterberg' },   // roommate and dispatcher, states everything as an expected value
  ruddock: { name: 'Sgt. Ruddock', tags: ['cop'], seed: 'ruddock' },    // campus safety, eleven months from retirement for nine years
  fen: { name: 'Fen', tags: ['worker', 'staff', 'old'], seed: 'fen' },  // groundskeeper, enemy of the leaf blower
  tripp: { name: 'Tripp', tags: ['business', 'student'], seed: 'tripp-ellery' }, // founder of Hastily, "the logistics layer for wanting things"
  kip: { name: 'Kip', tags: ['student'], seed: 'kip' },                 // Hastily's head of growth, on a scooter
  moss: { name: 'Moss', tags: ['student'], seed: 'moss' },              // bike thief with a system
  lorraine: { name: 'Lorraine', tags: ['worker', 'staff', 'old'], seed: 'lorraine' }, // shuttle dispatcher
  provost: { name: 'Vice Provost Dahl', tags: ['business', 'old'], seed: 'dahl' }, // Movement and Adjacent Affairs
  courier: { name: 'Hastily courier', tags: ['student'], seed: 'hastily' },
  pell: { name: 'Officer Pell', tags: ['cop'], seed: 'pell' }, dunn: { name: 'Officer Dunn', tags: ['cop'], seed: 'dunn' },
} as const satisfies Record<string, Person>;
