/** Act 2: growth at all costs. Contracts, sabotage, and a professor nobody has seen. */
import { stage, type ScriptDef } from '../engine/types';
import { buildCourse } from '../routes';
import type { Places } from '../places';
import { CAST } from './cast';
import { Mission } from '../engine/pursuit';

/** Passenger comfort: smooth driving keeps it up, hard braking, swerving and bumps wear it down. */
function comfort(m: Mission, reason: string) {
  const bar = m.meter('comfort', 'Comfort'), c = { value: 1 }; let sp = 0, vx = 0, vz = 0, t = 0, on = false;
  m.guard('cargo', reason, dt => { const v = m.ride; if (!v) { on = false; return false; } if (!on) { on = true; vx = v.vel.x; vz = v.vel.z; t = 0; } if ((t += dt) >= 0.2) { const a = Math.hypot(v.vel.x - vx, v.vel.z - vz) / t; vx = v.vel.x; vz = v.vel.z; t = 0; sp = a; if (a < 200) c.value = Math.max(0, Math.min(1, c.value + (a > 6.5 ? -(a - 6.5) * 0.012 : 0.004))); } bar.set(sp > 6.5 ? 'rough' : `${Math.round(c.value * 100)}%`, c.value, c.value < 0.35); return c.value <= 0; }, Object.assign(c, { hit: (n: number) => { c.value -= n; } })); return c;
}
export { comfort };

export const act2 = (P: Places): ScriptDef[] => [
  {
    id: 's06', act: 2, name: 'Blitzscaling', giver: 'Dot', kind: 'story', needs: ['s04', 's05'], reward: 1200, gold: 330, blurb: 'Stern Dining will sign with whoever delivers fastest. They have decided this with a flag.', at: () => P.foot('hq'),
    stages: [
      stage('Terms', async m => {
        const h = P.foot('hq'), dot = m.person('dot', CAST.dot, { x: h.x + 1.5, z: h.z }); await m.meet(dot, [['Dot', 'Stern wants one delivery partner. Us or Hastily. The kitchen manager does not read proposals.'], ['Dot', 'So it is a race. In golf carts. She has a flag and everything.'], ['you', 'That is not how procurement works.'], ['Dot', 'It is the fairest procurement this place has ever done.']]); await m.enter(m.car('cart', 'golfcart', P.road('hq')), 'Get in the cart');
      }),
      stage('The start line', async m => { const cart = m.car('cart', 'golfcart', m.kerb); m.vital(cart); m.dismiss('dot'); await m.goTo(P.road('stern'), 'Drive to the start line at Stern', { by: cart, r: 9, stop: true }); }),
      stage('The race', async m => {
        const cart = m.car('cart', 'golfcart', m.kerb); m.vital(cart); await m.enter(cart, 'Get in the cart'); const c = buildCourse(P.map, [P.road('stern'), P.road('mirrielees'), P.road('evPub'), P.road('maples'), P.road('gsb'), P.road('hoover')], { loop: true, gap: 190 })!;
        m.banter([['Kip', 'Kip, head of growth. I am going to grow past you.']]); const r = await m.race(c, { mount: cart, speed: 10.6, limit: 900, text: 'Finish first', rivals: [{ name: 'Kip', spec: 'golfcart', skill: 1, person: CAST.kip }, { name: 'Hastily 2', spec: 'golfcart', skill: 0.94, person: CAST.courier }, { name: 'Hastily 3', spec: 'golfcart', skill: 0.88, person: CAST.courier }] });
        if (r.place > 1) m.fail(`You came ${r.place === 2 ? 'second. There is no flag for second' : 'behind several vests'}`); await m.talk([['Kip', 'Losing is just winning with a longer runway.'], ['Dot', 'We have a contract! It is on a napkin, but it is a cloth napkin!']]);
      }),
    ],
  },
  {
    id: 's07', act: 2, name: 'Perishable', giver: 'Dot', kind: 'story', needs: ['s06'], reward: 1500, gold: 330, blurb: 'Two hundred litres of ice cream cross campus. Hastily would prefer soup.', at: () => P.foot('hq'),
    stages: [
      stage('Cold chain', async m => {
        const h = P.foot('hq'), dot = m.person('dot', CAST.dot, { x: h.x + 1.5, z: h.z }); await m.meet(dot, [['Dot', 'Stadium order. Ice cream for the whole band. Two hundred litres. If it arrives.'], ['Juno', 'Hastily couriers have been asking which way the truck goes. They were not subtle. One of them had a hairdryer.'], ['Dot', 'I drive the truck. You drive interference. Get near them and honk. They are growth people, they frighten easily.']]);
        const s = P.road('hq'); m.car('truck', 'icecream', P.nearRoad(s.x + Math.cos(s.heading) * 14, s.z + Math.sin(s.heading) * 14)); await m.enter(m.car('guard', 'utility', s), 'Get in the escort cart');
      }),
      stage('Escort', async m => {
        const g = m.car('guard', 'utility', m.kerb), s = P.road('hq'), truck = m.car('truck', 'icecream', P.nearRoad(s.x + Math.cos(s.heading) * 14, s.z + Math.sin(s.heading) * 14)), dot = m.person('dot', CAST.dot, P.foot('hq')); await m.seat(dot, truck, 0); await m.enter(g, 'Get in the escort cart'); m.vital(g); m.help('Hold E to honk. Honk within 18 m of a courier to see them off, or give them a nudge.');
        const hp = await m.protect(truck, { route: [P.road('stern'), P.road('hoover'), P.road('memhall'), P.road('maples'), P.road('stadium')], speed: 8.5, label: 'Ice cream', text: 'Protect the ice cream truck', waves: [{ at: 14, n: 1 }, { at: 45, n: 2 }, { at: 85, n: 2 }, { at: 125, n: 3 }], spec: 'ebike', who: CAST.courier, reason: 'It is a milkshake now. Nobody ordered a milkshake', taunts: [['Hastily courier', 'We are just heating the market!'], ['Hastily courier', 'It is not sabotage, it is A B testing!'], ['Hastily courier', 'I have a hairdryer and a stipend!']] });
        m.data.hp = hp;
      }),
      stage('Delivery', async m => { const truck = m.cars.get('truck'); if (truck) await m.goTo(truck, 'Meet Dot at the stadium', { r: 14 }); await m.talk([['Dot', m.data.hp > 0.6 ? 'Still solid. You could build with it.' : 'It is mostly ice cream. Some of it is a memory.'], ['Dot', 'The band played us a thank-you. I think. It is hard to tell with the band.'], ['Juno', 'We made money. I ran it three times. Then I sat down.']]); }),
    ],
  },
  {
    id: 's08', act: 2, name: 'Office hours', giver: 'Juno', kind: 'story', needs: ['s06'], reward: 1800, gold: 430, blurb: 'Professor Quill holds a veto over every path on campus. Nobody has ever seen Professor Quill.', at: () => P.foot('tresidder'),
    stages: [
      stage('The veto', async m => {
        const h = P.foot('tresidder'), juno = m.person('juno', CAST.juno, { x: h.x + 1.5, z: h.z }); await m.meet(juno, [['Juno', 'I read the founding grant. All of it. There is a professor with a veto over rights of way. The Quill Chair.'], ['you', 'So we ask Professor Quill to say no.'], ['Juno', 'Nobody has seen Quill in thirty-one years. Nine thousand students have passed the class. Attendance is not recorded, because of who would record it.'], ['Juno', 'The office moves. The door only ever has a note on it, saying where the office is now. This was the last one.'], ['Juno', 'Hastily has a research team on it. They have a whiteboard. Hurry.']]);
        await m.enter(m.car('ride', 'ebike', P.road('tresidder')), 'Take the e-bike');
      }),
      ...([
        ['hell', 'Note: "My door is bronze, does not open, and has a man on top who will not stop thinking."', 'The bronze doors in the sculpture garden', 'Note two: "Moved. Too many tourists, too much damnation. - Q."'],
        ['hoover', 'Note: "I now keep the tallest hours on campus. They ring."', 'The tower with the bells', 'Note three: "The bells are lovely until you are under them. - Q."'],
        ['lagunita', 'Note: "I have taken a lakeside office. Bring your own lake."', 'The lake that is usually a field', 'Note four: "Gone to rake. - Q." It is written on the back of a seed packet.'],
      ] as const).map(([id, riddle, hint, found], i) => stage('Note ' + (i + 1), async m => {
        const ride = m.car('ride', 'ebike', m.kerb); m.vital(ride, 'The e-bike has retired'); m.dismiss('juno'); const c = m.clock(m.data.left ?? 560, 'Hastily found the note first. They laminated it'); await m.search(P.foot(id), riddle, { r: 14, after: 70, hint }); await m.use(P.foot(id), 'Read the note', 'Find the note on the door', { r: 6, when: 'any' }); m.data.left = c.left; m.g.ui.notify(found, { icon: 'note', title: 'Professor Quill', ms: 7000 });
      })),
      stage('Gone to rake', async m => {
        const l = P.foot('lagunita'), fen = m.person('fen', CAST.fen, P.nearFoot(l.x + 8, l.z + 5)); await m.use(fen, 'Ask the groundskeeper', 'Ask the man with the rake', { r: 4 });
        await m.meet(fen, [['Fen', 'Looking for Quill? Everybody is, twice a year. Midterms and finals.'], ['you', 'Have you seen Professor Quill?'], ['Fen', 'I have seen the handwriting. Leans left. Hates leaf blowers. Sounds like a sensible person.'], ['Fen', 'If I hear anything, I will leave a note.'], ['Juno', 'He did not ask who we were. People who do not ask already know. Sixty-four percent.']]);
      }),
    ],
  },
  {
    id: 's09', act: 2, name: 'Quorum', giver: 'Lorraine', kind: 'story', needs: ['s07'], reward: 2200, gold: 330, blurb: 'The curb contract goes to a vote. The voters are at three bus stops and not known for their punctuality.', at: () => P.foot('oval'),
    stages: [
      stage('The timetable', async m => {
        const h = P.foot('oval'), l = m.person('lorraine', CAST.lorraine, { x: h.x + 1.5, z: h.z }); await m.meet(l, [['Lorraine', 'You are the soup one. I run the shuttles. I have run them for twenty-six years and I have been thanked twice.'], ['Lorraine', 'The student senate votes on the curb contract tonight. They need nine people in the room. They have a chair and a plant.'], ['Lorraine', 'Drive my shuttle, fetch the senators, and do not throw them about. They are delicate. They have opinions about their spines.']]);
        await m.enter(m.car('bus', 'shuttle', P.road('oval')), 'Get in the shuttle');
      }),
      ...([['evgr', 'Escondido Village', 'Three senators, one of them asleep. That counts, I checked the bylaws.'], ['wilbur', 'Wilbur Hall', 'They want to know if you are carbon neutral. Say yes and drive.'], ['tresidder', 'Tresidder', 'That is nine, if you count the one with the plant. He brought his own plant.']] as const).map(([id, name, line], i) => stage('Stop ' + (i + 1), async m => {
        const bus = m.car('bus', 'shuttle', m.kerb); m.vital(bus, 'You wrecked the shuttle. Lorraine felt it'); m.dismiss('lorraine'); const c = m.clock(m.data.left ?? 520, 'The vote was held without them. It passed, 1 to nothing'), k = comfort(m, 'The senators got out and formed a subcommittee'); k.value = m.data.comfort ?? 1;
        await m.enter(bus, 'Get back in the shuttle'); const s = P.road(id), who = [0, 1, 2].map(j => m.person(`sen${i}${j}`, { name: 'Senator', tags: ['student'], seed: `sen${i}${j}` }, P.nearFoot(s.x + 3 + j * 1.4, s.z + 4))); await m.goTo(s, `Pick up senators at ${name}`, { by: bus, r: 13, stop: true, icon: 'bus' });
        for (const [j, q] of who.entries()) { const seat = 1 + i * 3 + j; if (seat < bus.spec.seats.length && !bus.occupants[seat]) await m.seat(q, bus, seat); else m.dropPerson(`sen${i}${j}`); } m.sound('door'); m.banter([['Lorraine', line]]); m.data.left = c.left; m.data.comfort = Math.min(1, k.value + 0.15);
      })),
      stage('The vote', async m => {
        const bus = m.car('bus', 'shuttle', m.kerb); m.vital(bus, 'You wrecked the shuttle. Lorraine felt it'); m.clock(m.data.left ?? 300, 'The vote was held without them. It passed, 1 to nothing'); const k = comfort(m, 'The senators got out and formed a subcommittee'); k.value = m.data.comfort ?? 1; await m.enter(bus, 'Get back in the shuttle'); await m.goTo(P.road('memhall'), 'Bring the senators to Memorial Hall', { by: bus, r: 13, stop: true });
        m.data.comfort = k.value; await m.talk([['Lorraine', k.value > 0.6 ? 'They got off smiling. I have never seen that. I may sit down.' : 'They got off. We will leave it at that.'], ['Juno', 'Five against, four for. The contract is suspended pending review.'], ['Dot', 'Suspended! Pending! Those are my two favourite words!'], ['Tripp', '(by message) Cute. The review board reports to the Vice Provost. The Vice Provost reports to lunch, and I am buying lunch.']]);
      }),
    ],
  },
  {
    id: 's10', act: 2, name: 'Toll free', giver: 'Moss', kind: 'story', needs: ['s08', 's09'], reward: 3000, gold: 380, blurb: 'Hastily has put toll gates on four footpaths. They are held up by four pins.', at: () => P.foot('claw'),
    stages: [
      stage('Four pins', async m => {
        const h = P.foot('claw'), hired = m.kit.state.d.choices.moss === 1, who = m.person('moss', CAST.moss, { x: h.x + 1.5, z: h.z }); await m.meet(who, [['Moss', hired ? 'Morning, colleague. I have a payslip now. It is horrible.' : 'No hard feelings about the arrest. The sergeant makes good tea.'], ['Moss', 'Hastily put gates on the paths overnight. A pilot, they call it. A dollar forty to walk to the library.'], ['Moss', 'Each one hangs on a single pin. I know, because I have looked at everything on this campus and asked what holds it on.'], ['Moss', 'Pull a pin, an alarm goes. Pull four, a lot of alarms go. After that it is more of a running problem.']]);
        await m.enter(m.car('moto', 'motorcycle', P.road('bookstore')), "Take Moss's motorbike");
      }),
      stage('Pull the pins', async m => {
        const moto = m.car('moto', 'motorcycle', m.kerb); m.vital(moto, 'The motorbike was borrowed. It still is'); m.dismiss('moss'); m.clock(360, 'The night crew bolted the gates down'); let n = 0; const jokes: [string, string][] = [['Hastily gate', 'Please walk responsibly. Your account has been. Your account has been.'], ['Sgt. Ruddock', 'All units, somebody is stealing pins. I will take the long way.'], ['Hastily gate', 'Thank you for choosing walking.'], ['Tripp', '(by message) Do you know what a gate costs? Neither do we, that is how innovative it is.']];
        const gates = (['quad', 'hoover', 'lawSchool', 'dschool'] as const).map(id => ({ at: P.foot(id), label: PIN[id] })), props = gates.map(q => m.g.props.place('barrier', q.at.x, q.at.z, 'heading' in q.at ? q.at.heading : 0)); m.own(() => { for (const p of props) p.remove(); });
        await m.visitAll(gates, k => `Pull the pins from the toll gates (${k} left)`, { use: 'Pull the pin', r: 5, by: 'any', icon: 'gate', onEach: i => { props[i].remove(); m.g.fx.burst('sparks', m.v3(gates[i].at, 1)); m.sound('gate'); m.g.wanted.set(Math.max(m.g.wanted.stars, Math.min(3, ++n))); m.banter([jokes[n - 1]]); } });
      }),
      stage('A running problem', async m => { await m.loseHeat(3, 'Lose campus safety'); m.banter([['Moss', 'They are calling it an act of vandalism. I have asked them to spell my name right.']]); await m.goTo(P.road('hq'), 'Lie low at the co-op', { r: 12 }); await m.talk([['Dot', 'People are walking. For free. Just anywhere.'], ['Juno', 'Tripp has asked for a meeting. In person, with a pen.']]); }),
    ],
  },
];
const PIN = { quad: 'Quad gate', hoover: 'Tower gate', lawSchool: 'Law school gate', dschool: 'd.school gate' };
