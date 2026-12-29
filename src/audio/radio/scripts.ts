/** What the presenters say. Plain text, shown as subtitles and read aloud only if the player asks for it. */
import { hash } from '../../core/rng';

export interface Presenter { /** speech synthesis colour */ rate: number; pitch: number; /** {title} and {artist} are filled in */ after: string[]; before: string[]; riffs: string[] }
export const PRESENTERS: Record<string, Presenter> = {
  palm: { rate: 1.05, pitch: .85,
    after: ['That was {title} by {artist}. I drove to it once. Badly.', '{title}, from {artist}. Roof down, helmet on.', '{artist} with {title}. If you had no feelings, you do now.', 'You heard {title}. The palm trees heard it too.'],
    before: ['Next up, {title}. Keep it under twenty-five.', 'Here comes {artist}. Adjust your sunglasses, even indoors.', 'Stay with me for {title}.', 'More neon in a moment. This is {title}.'],
    riffs: ['Rex Magenta here. My car is a bicycle with ambition.', 'A listener asks what year it is. It is always the same year on this station.', 'I have been told to stop saying the word chrome. Chrome.', 'Somebody left a white blazer in the studio. It is now mine.', 'Eighty-one songs in a row about driving at night. Traffic is light, because it is noon.', 'The sunset today is at the usual time. Please act surprised.', 'Our signal reaches the end of the drive and then gives up, like most of us.', 'I bought a car phone. It is attached to a car I do not own.'] },
  stacks: { rate: .88, pitch: 1.05,
    after: ['{title}. By {artist}. Shh.', 'That was {artist}. They recorded it between two shelves.', '{title}, for whoever is still on page one.', 'You just heard {title}. It is due back on Thursday.'],
    before: ['Next is {title}. Sit up a little.', 'This one is {title}. Drink some water.', 'Here is {artist}, quietly.', 'Coming up, {title}. Put the phone face down.'],
    riffs: ['This is Wren. I am whispering because the lamp is asleep.', 'If you can hear snoring, that is row nine. We leave him be.', 'You have read the same sentence four times. It is a good sentence.', 'Somebody returned a book from 1974. The fine is larger than the book.', 'The third floor is closed for silence. They ran out.', 'Tip: a list of things to do is not a thing you did.', 'Your laptop fan is not in the mix. That one is yours.', 'It is late somewhere. Usually here.'] },
  fountain: { rate: 1.12, pitch: 1.2,
    after: ['{title}! {artist}! Knees up, people.', 'That was {title} by {artist}. Shake it off, you are dripping on the equipment.', '{artist} with {title}. I felt that in my lanyard.', 'Give it up for {title}. Now give me ten more.'],
    before: ['On your feet for {title}!', '{artist} up next. Hydrate, but do not drink the fountain.', 'Here is {title}. If you are driving, dance from the shoulders up.', 'Next, {title}. Partners optional.'],
    riffs: ['Coach Dolores here. I do not blow a whistle, I play one.', 'Rule one of fountain hopping: shoes off. Rule two: remember where you left the shoes.', 'I have rated every fountain on campus. The list is private and hurtful.', 'A listener asks if disco is dead. It is stretching.', 'The bass player on this station has never been told no.', 'Somebody has put bubbles in the big fountain. I am furious and also in it.', 'Towels are not provided. Dignity is not refunded.', 'Warm down after dancing. You are not nineteen. Some of you are nineteen.'] },
  dish: { rate: .92, pitch: .7,
    after: ['Transmission ends. Title, {title}. Source, {artist}.', 'That was {title}. Origin confirmed. Meaning, unconfirmed.', '{artist}. Signal strength, good. Mood, large.', 'You received {title}. Please do not reply.'],
    before: ['Incoming. {title}.', 'New signal on the band. It calls itself {artist}.', 'Stand by for {title}. Do not stand by the antenna.', 'Next contact in five seconds. {title}.'],
    riffs: ['Operator Nine. I have listened to space for eleven years. It has not asked how I am.', 'Tonight we detected a pattern. It was the microwave.', 'The cows have moved to the north slope. I report this because it is the only thing that happened.', 'If you are out there, we are at the top of the hill. Parking is limited.', 'A jogger waved at the dish. The dish did not wave back. It is not that kind of dish.', 'We sent a greeting to a star. Expected answer, ninety-two years. I will wait up.', 'Static is just a crowd that has not agreed on anything.', 'Correction. Last night was not a visitor. It was a kite.'] },
  office: { rate: .9, pitch: .75,
    after: ['{title}, performed by {artist}. Adequate.', 'That was {title}. I trust you noticed the second violin.', '{artist}, with {title}. They came prepared, which is more than I can say for the room.', 'You have heard {title}. There will be questions.'],
    before: ['We proceed to {title}. Please hold your applause until June.', 'Next, {artist}. Sit properly.', 'The following is {title}. It is shorter than your excuse.', 'And now {title}. Kindly stop typing.'],
    riffs: ['Professor Emeritus Thistlewood speaking. My office hours are now. They were always now.', 'A student asked whether this will be on the exam. Everything is on the exam.', 'I retired in 2003. Nobody has asked for the key back.', 'I received eleven emails marked urgent. I have filed them under patience.', 'The harpsichord cannot play softly. In that respect it resembles the faculty senate.', 'Your essay is attached to this broadcast. You used the word utilise.', 'I am told the young people like a drop. We offer a cadence.', 'The syllabus has the answer. The syllabus has always had the answer.'] },
  lowtide: { rate: 1.02, pitch: 1,
    after: ['{title}, by {artist}. I could smell the salt. It was the crisps.', 'That was {artist}. They have never met the ocean, but they write to it.', '{title}! Shake the sand out of that one.', 'You heard {title}. The tide heard nothing, it is forty minutes away.'],
    before: ['Paddle out for {title}.', '{artist} coming up. Mind the reverb, it is wet.', 'Here is {title}. Hold on to something laminated.', 'Next wave, {title}.'],
    riffs: ['Marlo here, live from a car park with a very blue car.', 'Surf report. The lake is a field. Bring boots.', 'I waxed my board again. It is an ironing board, but it is ready.', 'A listener sent sand. Thank you. It is in everything.', 'People ask if I surf. I own the shorts.', 'High tide is at four. That is what I call the queue for tacos.', 'I put a shell to my ear and heard the car park.', 'Shark warning for the big fountain. Correction, that was a traffic cone.'] },
};

/** Adverts for businesses that do not exist. */
export const ADVERTS: { from: string; lines: string[] }[] = [
  { from: 'Pedal Harbor', lines: ['Was your bicycle stolen? Come to Pedal Harbor.', 'We may have it. Prices from forty dollars, no questions, please.'] },
  { from: 'Grain Theory', lines: ['Grain Theory. A bowl of grains with a theory.', 'Today only, add a second theory for three dollars.'] },
  { from: 'Second Desk', lines: ['Second Desk. Why own one desk badly when you could rent two?', 'Second Desk. Sit somewhere else.'] },
  { from: 'Napkin Capital', lines: ['Have you got an idea? Napkin Capital will fund it before you finish the sentence.', 'Terms are on the other side of the napkin.'] },
  { from: 'Cart Blanche', lines: ['Golf carts by the hour. No golf. No questions about where the golf is.', 'Cart Blanche. Top speed is a feeling.'] },
  { from: 'Laundry Later', lines: ['You are wearing the shirt you slept in. We can tell. It is the radio and we can tell.', 'Laundry Later. Open now.'] },
  { from: 'The Bean Counter', lines: ['Coffee, measured to the gram and the grudge.', 'The Bean Counter. Your fourth cup is also full price.'] },
  { from: 'Dr. Ansel, Bicycle Physician', lines: ['Does your bike squeak? Does it squeak when you are not on it?', 'Dr. Ansel. House calls. Garage calls. Ditch calls.'] },
  { from: 'Umbra', lines: ['Umbra. Sunscreen for people who work indoors near a window.', 'Side effects include going outside.'] },
  { from: 'Roundabout Insurance', lines: ['Everybody has a plan until somebody enters the roundabout the wrong way.', 'Roundabout Insurance. It comes back around.'] },
  { from: 'Sleepr', lines: ['Sleepr is an app that reminds you that you are tired.', 'Upgrade to Sleepr Plus and it stops.'] },
  { from: 'Squirrel Relations Office', lines: ['They are not staring at you. They are staring at the sandwich.', 'A message from the Squirrel Relations Office. Close the bag.'] },
  { from: 'Forklift Certified', lines: ['Two evenings. One forklift. A certificate you can frame.', 'Forklift Certified. Pick yourself up.'] },
  { from: 'Moss & Daughters', lines: ['Moss and Daughters, garden supplies since before the garden.', 'Ask about our quiet leaf blower. It is a rake.'] },
  { from: 'Tote', lines: ['You have nineteen tote bags. Here is a bag for them.', 'Tote. Bags for bags.'] },
  { from: 'Night Owl Printing', lines: ['Your poster is due at nine. It is now eight fifty-two.', 'Night Owl Printing. We have seen worse margins.'] },
  { from: 'Kombucha & Sons', lines: ['It is alive, it is fizzy, and it is technically your responsibility now.', 'Kombucha and Sons. Burp the bottle.'] },
  { from: 'Parking Permit C', lines: ['Permit C. It lets you park near the place where you may not park.', 'Permit C. Closer than walking, on some days.'] },
];

/** Bulletins: traffic, weather, notices. */
export const BULLETINS: string[][] = [
  ['Traffic. One scooter is lying across the bike lane.', 'Forty people have stepped over it. The scooter remains at the scene.'],
  ['Weather. It will be seventy-two degrees.', 'If you brought a coat, we respect the optimism.'],
  ['Campus notice. The tower bells are correct. Your phone is also correct.', 'They have agreed to differ by one minute.'],
  ['Lost property. One trombone, one left shoe, one signed confession.', 'Please collect the trombone first.'],
  ['Traffic. The roundabout is moving well, in both directions.', 'It should not be moving in both directions.'],
  ['Notice. The lake has water in it this week.', 'This is not a drill. Someone find the boats.'],
  ['Police report a golf cart travelling at speed near the Oval.', 'Speed is estimated at eleven. The driver is described as smiling.'],
  ['Weather. A cloud was seen over the foothills.', 'It has been asked to leave.'],
  ['Sports. The home side won, lost, or is still playing.', 'Our reporter left early to beat the traffic and became the traffic.'],
  ['Notice. Sprinklers will run at the time you least expect.', 'You now expect it. The time has been changed.'],
  ['Science desk. A laboratory has measured the queue for coffee.', 'It is longer than first theorised, and it is accelerating.'],
  ['Notice. The free food in the lobby was for an event.', 'The event would like to speak with you.'],
  ['Traffic. A tour group is walking backwards along the main path.', 'Only the guide should be walking backwards. We are looking into it.'],
  ['Transport. The next shuttle is in four minutes.', 'It has been in four minutes for some time.'],
];

export interface TalkLine { speaker: string; text: string; /** seconds from the start of the break */ at: number; seconds: number }
export interface SongName { title: string; artist: string }
const fillIn = (s: string, n: SongName) => s.replace('{title}', n.title).replace('{artist}', n.artist);
/** Steps through a list in a shuffled order that differs per station and only repeats after a full pass. */
export function cycle(n: number, i: number, salt: string): number { const pass = Math.floor(i / n), order = Array.from({ length: n }, (_, k) => k).sort((a, b) => hash(`${salt}|${pass}|${a}`) - hash(`${salt}|${pass}|${b}`)); return order[((i % n) + n) % n]; }

/** One break: back-announcement, then a riff, advert or bulletin, then the next song. Lines get time in proportion to their length. */
export function talk(station: string, host: string, index: number, seconds: number, prev: SongName, next: SongName): TalkLine[] {
  const p = PRESENTERS[station], kind = ((index % 4) + 4) % 4, turn = Math.floor(index / 4), one = (a: string[], salt: string, i = index) => a[cycle(a.length, i, station + salt)], out: { speaker: string; text: string }[] = [{ speaker: host, text: fillIn(one(p.after, 'after'), prev) }];
  if (kind === 1 || kind === 3) { const ad = ADVERTS[cycle(ADVERTS.length, turn * 2 + (kind === 3 ? 1 : 0), station + 'ad')]; for (const l of ad.lines) out.push({ speaker: ad.from, text: l }); } else if (kind === 2) for (const l of BULLETINS[cycle(BULLETINS.length, turn, station + 'news')]) out.push({ speaker: host, text: l }); else out.push({ speaker: host, text: one(p.riffs, 'riff', turn) });
  out.push({ speaker: host, text: fillIn(one(p.before, 'before'), next) });
  const lead = 1.6, room = Math.max(4, seconds - lead - .8), w = out.map(l => l.text.length + 24), sum = w.reduce((a, b) => a + b, 0); let t = lead; return out.map((l, i) => { const d = (w[i] / sum) * room, q = { ...l, at: t, seconds: d - .25 }; t += d; return q; });
}
