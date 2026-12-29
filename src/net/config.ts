/** Every tuning knob of the net system in one place. Times are in milliseconds unless the name says otherwise. */

/** Bump on any wire-incompatible change. Peers with another number are refused with a clear message. */
export const PROTOCOL = 2;
export const MAX_PLAYERS = 12;

export const LINK = {
  /** Keepalive period, and the faster one used right after connecting so clocks and ping settle quickly. */
  pingEvery: 1000, pingEveryFresh: 200, freshFor: 2500,
  /** Silence after which a peer counts as gone. A sleeping tab still pings about once a second. */
  timeout: 9000,
  /** Wait this long for a direct connection before asking a common neighbour to relay. */
  relayAfter: 4000,
  /** Inbound limits per directly connected peer (token buckets). */
  bytesPerSecond: 160_000, bytesBurst: 400_000, messagesPerSecond: 400, messagesBurst: 900,
  /** Extra limits on what a peer may push through us to somebody else. */
  forwardBytesPerSecond: 12_000, forwardBytesBurst: 90_000,
  /** Malformed or illegal messages before a peer is ignored for good. Strikes decay by one per second. */
  maxStrikes: 25,
  maxMessage: 64 * 1024,
} as const;

export const SESSION = {
  /** join() gives up after this long without a host answering. */
  joinTimeout: 20_000,
  /** The k-th candidate waits k times this before taking over as host. */
  electionStep: 2500,
  /** An unresponsive (sleeping) host keeps the role this long. */
  hostSleepGrace: 1500,
  /** A host that did not run for this long assumes it has been replaced. */
  frozenHost: 4000,
} as const;

export const SEND = {
  /** Snapshot packets per second and peer, by number of other players. */
  tickRate: (others: number) => (others <= 3 ? 20 : 15),
  /** Upload ceiling for everything replicated, split evenly over peers (bytes per second). */
  uploadBudget: 24_000, perPeerMax: 12_000, perPeerMin: 1_800,
  /** Keep packets under one MTU so a lost datagram costs one snapshot. */
  maxPacket: 1100,
  /** An unchanged state is repeated this often at full rate (loss cover) and then only every idleEvery ms. */
  idleRepeats: 3, idleEvery: 2500,
  /** New entities announced per peer and tick, so late joiners do not cause a burst. */
  announcePerTick: 16,
  maxEntitiesPerPeer: 110,
} as const;

/** Interest radii in metres: [announce inside, forget outside]. Player avatars and the vehicles they drive are always relevant. */
export const INTEREST = { vehicle: [260, 320], character: [130, 170] } as const;

/** Wanted updates per second by distance from the receiving player. */
export function updateRate(kind: 'v' | 'c', byPlayer: boolean, d: number): number {
  if (byPlayer) return d < 160 ? 20 : d < 400 ? 8 : 2;
  if (kind === 'v') return d < 50 ? 12 : d < 110 ? 7 : d < 190 ? 4 : 2;
  return d < 25 ? 9 : d < 60 ? 5 : 2;
}

export const PLAYBACK = {
  /** Interpolation delay = snapshot interval × factor + link jitter × 2 + pad, within these bounds (seconds). */
  intervalFactor: 1.3, pad: .015, minDelay: .06, maxDelay: .7,
  /** Longest dead reckoning past the newest snapshot (seconds). */
  extrapolate: .25,
  /** A jump longer than this plus what the speed explains is a teleport, not movement (metres). */
  teleport: 7,
} as const;

export const OWNERSHIP = {
  /** No answer to a claim: take the entity anyway. */
  claimTimeout: 1800,
  /** Someone else may only pull a player out of a vehicle slower than this (m/s) … */
  jackSpeed: 4,
  /** … and not within this time after the player got in. */
  enterGrace: 3000,
  /** Claimant must be this close to the vehicle (metres). */
  reach: 18,
  /** Impact strength (see the `impact` event) that hands a struck vehicle to the player who hit it. */
  hitStrength: 3,
  /** Claim an empty remote vehicle this long before driving into it, so it is already dynamic at impact (seconds). */
  anticipate: .8,
  /** A remote entity without any news for this long, although its owner is alive, is an orphan. */
  staleAfter: 12_000,
  /** After an owner vanished, how long the nearest player has to adopt before the others clean up. */
  orphanGrace: 2500,
  adoptRadius: 200, maxAdopted: 40, sweepRadius: 190,
} as const;

/** How players' bodies and cars give way to each other. */
export const GENTLE = {
  /** A bumped person moves this far aside (metres) in this time (seconds). */
  step: .7, stepTime: .28,
  /** Two players' cars: push per metre of overlap (m/s²), per m/s of closing speed, and at most this much. */
  spring: 55, damping: 6, maxPush: 30,
} as const;

/** Inbound entity limits, so a hostile peer cannot fill memory. */
export const LIMITS = { entitiesPerPeer: 200, remoteEntities: 600, chatPer10s: 8, appMessagesPerSecond: 40, appMessageBytes: 12_000, hurtPerSecond: 40 } as const;
