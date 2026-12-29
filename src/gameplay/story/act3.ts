/** Act 3: the movement. Offers, a groundskeeper with a secret, and the last mile. */
import { stage, type ScriptDef } from '../engine/types';
import type { Places } from '../places';
import { CAST } from './cast';

export const act3 = (P: Places): ScriptDef[] => [
  {
    id: 's11', act: 3, name: 'Term sheet', giver: 'Tripp', kind: 'story', needs: ['s10'], reward: 9000, gold: 150, blurb: 'Tripp would like to buy Farm Run. He has brought a pen that costs more than Farm Run.', at: () => P.foot('gsb'),
    stages: [
      stage('The pen', async m => {
        const h = P.foot('gsb'), t = m.person('tripp', CAST.tripp, { x: h.x + 1.5, z: h.z }); await m.meet(t, [['Tripp', 'I respect you. I had that tested. It came back "respect-adjacent".'], ['Tripp', 'Here is a number. It has a comma in it. In return, Farm Run becomes a colour in our app.'], ['Juno', '(in your ear) Option one: say no and leave quickly. There are three couriers in the hedge.'], ['Juno', '(in your ear) Option two: say yes, and he will ask you to fetch his car. I would love five minutes near the glovebox of that car.']]);
        await m.choose('Tripp holds out the pen', ['Refuse', 'Pretend to accept'], 'termsheet');
      }),
      stage('The answer', async m => {
        m.dismiss('tripp'); if (m.kit.state.d.choices.termsheet === 1) {
          const lot = P.road('maples'), car = m.car('gt', 'sports', lot, { color: 0xe0a83a }); m.banter([['Tripp', 'Amazing. We will announce it as a merger of equals and a colour. Be a champion and bring my car round. Not a scratch.']]); await m.goTo(lot, "Go to Tripp's car", { r: 10 }); await m.enter(car, "Get in Tripp's car"); m.vital(car, 'There were several scratches'); m.clock(300, 'Tripp got a ride. He told everyone'); const paint = m.cargo(() => m.ride, 'Paint', 'There were several scratches', 3);
          m.banter([['Juno', 'I need it parked somewhere quiet for one minute. Behind the stadium will do.']]); await m.goTo(P.road('stadium'), 'Take the car to Juno behind the stadium', { by: car, r: 12, stop: true }); await m.hold(9, 'Wait while Juno goes through the glovebox'); m.banter([['Juno', 'He keeps the whole plan in the glovebox. Printed. With tabs.'], ['Juno', 'They do not need the vote. If the Quill Chair is vacant for thirty-one years, the veto lapses. That is Friday.']]);
          await m.goTo(P.road('gsb'), 'Return the car to Tripp', { by: car, r: 12, stop: true }); m.data.paint = paint.value; await m.leave('Get out and act natural');
        } else {
          const car = m.car('getaway', 'compact', P.road('gsb')); m.banter([['Tripp', 'Then I am sad, and also my colleagues are in the hedge.']]); await m.enter(car, 'Get to the car'); m.vital(car, 'The car has decided to stay');
          await m.shake({ n: 3, spec: 'motorcycle', who: CAST.courier, speed: 15, text: 'Shake off the couriers', far: 140, calm: { text: 'Get to PLACE before the couriers finish reading', reason: 'They finished reading. They had notes' } }); m.banter([['Juno', 'One of them dropped a folder. It has tabs. They need the Quill Chair to be vacant for thirty-one years, and then the veto lapses.'], ['Juno', 'That is Friday.']]); await m.goTo(P.road('hq'), 'Get back to the co-op', { r: 12 });
        }
      }),
      stage('Friday', async m => { await m.talk([['Dot', 'So we need a professor by Friday.'], ['Juno', 'We need that professor by Friday. I found a seed packet in my pocket. Same handwriting as the pruning schedule on every tree.'], ['you', 'The groundskeeper leaves notes for the trees?'], ['Juno', 'The groundskeeper leaves notes for everyone.']]); }),
    ],
  },
  {
    id: 's12', act: 3, name: 'Tenure track', giver: 'Fen', kind: 'story', needs: ['s11'], reward: 12000, gold: 360, blurb: 'Fen starts his rounds at The Knoll. He does not mind company. He minds questions.', at: () => P.foot('knoll'),
    stages: [
      stage('The rounds', async m => {
        const h = P.foot('knoll'), fen = m.person('fen', CAST.fen, { x: h.x + 1.5, z: h.z }); await m.meet(fen, [['Fen', 'You again. You have a question. It is all over your face, like pollen.'], ['Fen', 'I am going round the lake and out to the barn. Keep up, and I will talk until it is answered or you give up.'], ['Fen', 'Take the spare cart. Do not drive on the wildflowers. I know their names.']]);
        const s = P.road('knoll'); m.car('lead', 'utility', P.nearRoad(s.x + Math.cos(s.heading) * 12, s.z + Math.sin(s.heading) * 12), { color: 0x175e54 }); await m.enter(m.car('cart', 'utility', s), 'Get in the spare cart');
      }),
      stage('Keep up', async m => {
        const s = P.road('knoll'), cart = m.car('cart', 'utility', m.kerb), lead = m.car('lead', 'utility', P.nearRoad(s.x + Math.cos(s.heading) * 12, s.z + Math.sin(s.heading) * 12), { color: 0x175e54 }), fen = m.person('fen', CAST.fen, P.foot('knoll')); m.vital(cart); m.vital(lead, 'Fen broke down. In front of the trees'); await m.seat(fen, lead, 0); await m.enter(cart, 'Get in the spare cart');
        await m.follow(lead, { route: [P.road('elliott'), P.road('redBarn')], speed: 11, text: 'Follow Fen', reason: 'Fen finished the story without you', lines: [
          ['Fen', 'Thirty-one years ago a young professor gave a very good lecture to an empty hall. Clerical error. Best teaching of their life.'], ['Fen', 'Next term they posted the notes on the door and went outside instead. The class did better. So they kept doing it.'], ['Fen', 'Nobody checked. This place will notice a missing teaspoon before it notices a missing professor.'], ['Fen', 'By then they had started pruning things. One tree. Then you see the next tree.'], ['Fen', 'They kept the chair. You never give up a chair here. Someone will put a gate on it.'] ] });
      }),
      stage('The chair', async m => {
        if (m.ride) await m.leave('Get out of the cart'); const s = P.foot('redBarn'), fen = m.person('fen', CAST.fen, s); await m.use(fen, 'Ask the question', 'Talk to Fen', { r: 8 });
        await m.meet(fen, [['you', 'You are Professor Quill.'], ['Fen', 'Fenwick Quill. Doctor of Philosophy, wielder of a rake. Took you long enough. The trees knew in a week.'], ['you', 'They are taking the veto on Friday. We need you to stand up in a room and be a professor.'], ['Fen', 'A room. With people.'], ['Fen', 'I have a covenant. The original, 1891, all the seals. Every path on this land stays free to walk. I keep it in the seed shed, because nobody steals from a seed shed.'], ['Fen', 'Wait. Do you hear that? That is a leaf blower. Nobody on my crew owns a leaf blower.']]);
      }),
      stage('Leaf blowers', async m => {
        const cart = m.car('truck', 'pickup', P.road('redBarn'), { color: 0x175e54 }), fen = m.person('fen', CAST.fen, P.foot('redBarn')); m.vital(cart, 'The only truck Fen likes broke down'); await m.enter(cart, "Get in Fen's pickup"); await m.seat(fen, cart, 1); m.banter([['Fen', 'Couriers. With blowers. On my gravel.'], ['Fen', 'I am a peaceful man. Drive faster.']]);
        await m.shake({ n: 3, spec: 'motorcycle', who: CAST.courier, speed: 14, text: 'Lose the couriers with Fen on board', far: 150, reason: 'They boxed you in and blew leaves at Fen', calm: { text: 'Take the long way by PLACE, and be on time', reason: 'Fen got out to look at a tree. It was a very good tree' } }); await m.goTo(P.road('knoll'), 'Take Fen home to The Knoll', { by: cart, r: 12, stop: true }); await m.talk([['Fen', 'I will do it. I will stand in the room. I will need a clean shirt, and a tree by the window.']]);
      }),
    ],
  },
  {
    id: 's13', act: 3, name: 'Right of way', giver: 'Sgt. Ruddock', kind: 'story', needs: ['s12'], reward: 16000, gold: 310, blurb: 'The Vice Provost has frozen all parking on campus. The sergeant has read the order twice and would like you to misread it.', at: () => P.foot('safety'),
    stages: [
      stage('The order', async m => {
        const h = P.foot('safety'), r = m.person('ruddock', CAST.ruddock, { x: h.x + 1.5, z: h.z }, { cop: true }); await m.meet(r, [['Sgt. Ruddock', 'I have an order here from the Vice Provost for Movement and Adjacent Affairs. A parking freeze. Nothing on wheels moves tonight without a Hastily permit.'], ['Sgt. Ruddock', 'The hearing is at Memorial Hall. Your professor is at The Knoll. I am obliged to give you a ticket.'], ['Sgt. Ruddock', 'I am also obliged to take my break. It is a long form, the break form.'], ['you', 'How long?'], ['Sgt. Ruddock', 'Longer than you think. Shorter than you need. Go.']]);
        await m.enter(m.car('ev', 'ev', P.road('safety')), 'Take the car');
      }),
      stage('Collect the professor', async m => { const ev = m.car('ev', 'ev', m.kerb); m.vital(ev); m.dismiss('ruddock'); await m.goTo(P.road('knoll'), 'Pick up Fen at The Knoll', { by: ev, r: 11, stop: true }); const fen = m.person('fen', CAST.fen, P.foot('knoll')); await m.seat(fen, ev, 1); m.sound('door'); }),
      stage('Parking freeze', async m => {
        const ev = m.car('ev', 'ev', m.kerb), fen = m.person('fen', CAST.fen, m.kerb); m.vital(ev); await m.enter(ev, 'Get back in the car'); if (fen.vehicle !== ev) await m.seat(fen, ev, 1); if (m.calm) m.clock(m.allow([P.road('stockFarm')], 9, 50), 'They ticketed the whole row, and you in it'); else m.g.wanted.set(4); m.banter([['Fen', 'Are those for us? In thirty-one years nobody has come looking for me with this many clipboards.'], ['Juno', 'They have your plate. There is a clean pickup at the Stock Farm garage. Change cars and half of them lose interest. Statistically.']]);
        for (const id of ['knoll', 'roble', 'stockFarm'] as const) { const q = P.foot(id); m.prop('sign', q, { heading: q.heading + Math.PI, text: 'Parking freeze\nNobody move' }); }
        await m.goTo(P.road('stockFarm'), 'Reach the garage and change cars', { r: 13 }); const s = P.road('stockFarm'), clean = m.car('clean', 'pickup', P.nearRoad(s.x + Math.cos(s.heading) * 18, s.z + Math.sin(s.heading) * 18)); await m.enter(clean, 'Get in the pickup'); await m.seat(fen, clean, 1); m.data.swapped = true;
      }),
      stage('The hearing', async m => {
        const clean = m.car('clean', 'pickup', m.kerb), fen = m.person('fen', CAST.fen, m.kerb); m.vital(clean); await m.enter(clean, 'Get back in the pickup'); if (fen.vehicle !== clean) await m.seat(fen, clean, 1); const hired = m.kit.state.d.choices.moss === 1; if (!m.calm) m.g.wanted.set(2); m.clock(420, 'The hearing ended. It heard nothing');
        m.banter(hired ? [['Moss', 'Every patrol bike on campus has just gone missing. Terrible. I am as shocked as anyone.'], ['Sgt. Ruddock', 'All units, we appear to be on foot.']] : [['Sgt. Ruddock', 'All units, return to base for a chair inspection. Yes, now. You handed me a thief once. I said I would remember.']]);
        await m.loseHeat(2, 'Lose the last of them'); await m.goTo(P.road('memhall'), 'Get Fen to Memorial Hall', { by: clean, r: 13, stop: true });
        const p = P.foot('memhall'), prov = m.person('provost', CAST.provost, p); if (m.ride) await m.leave('Walk Fen in'); await m.goTo(p, 'Go to the hall', { by: 'foot', r: 5 }); await m.meet(prov, [['Vice Provost Dahl', 'The Quill Chair has been vacant for thirty-one years. Unless anyone would like to correct the record?'], ['Fen', 'I would. You spelled "thoroughfare" wrong on the gates.'], ['Vice Provost Dahl', 'Professor Quill. You look exactly like the man who does the hedges.'], ['Fen', 'I look exactly like him every day. You never once looked.'], ['Tripp', 'Touching. Does anybody have the actual covenant? Because I do. It was in a seed shed. Nobody steals from a seed shed, he says, on a very public path.']]);
      }),
    ],
  },
  {
    id: 's14', act: 3, name: 'Last mile', giver: 'Dot', kind: 'story', needs: ['s13'], reward: 30000, gold: 240, blurb: 'Tripp has the covenant and a fast car. You have everybody else.', at: () => P.foot('memhall'),
    stages: [
      stage('Everybody else', async m => {
        const h = P.foot('memhall'), dot = m.person('dot', CAST.dot, { x: h.x + 1.5, z: h.z }), juno = m.person('juno', CAST.juno, { x: h.x + 2, z: h.z + 1.6 }); void juno; await m.meet(dot, [['Dot', 'He is driving. He has never driven himself anywhere. He is doing laps.'], ['Juno', 'He is waiting for a helicopter he has not booked. We have ten minutes.'], ['Fen', 'If that paper is read out at the tower at noon, it stands for another hundred years. Those are the terms. My predecessor liked theatre.'], ['Dot', 'Then this is a delivery. One item. One address.']]);
        await m.enter(m.car('gt', 'sports', P.road('memhall'), { color: 0x8c1515 }), 'Take the car Juno found');
      }),
      stage('The chase', async m => {
        const gt = m.car('gt', 'sports', m.kerb, { color: 0x8c1515 }), s = P.road('gsb'), his = m.car('tripp', 'sports', P.nearRoad(s.x + 20, s.z), { color: 0xe0a83a }), tripp = m.person('tripp', CAST.tripp, s); m.dismiss('dot'); m.dismiss('juno'); m.vital(gt, 'The car Juno found is lost again'); await m.seat(tripp, his, 0); await m.enter(gt, 'Get in the car'); await m.goTo(his, 'Find Tripp', { r: 60 });
        m.banter([['Tripp', 'You cannot chase me! I am a platform!'], ['Lorraine', 'All shuttles, this is Lorraine. If you see a yellow sports car, be slow at it.'], ['Tripp', 'Why is there a bus everywhere?']]);
        await m.chase(his, { route: [P.road('maples'), P.road('stadium'), P.road('visitor'), P.road('oval'), P.road('memhall'), P.road('gsb')], speed: 17, text: 'Catch up with Tripp and stay close', reason: 'Tripp got away. He is telling people it was a pivot', lose: 320, near: 13, hold: 7 }); m.data.stopped = true;
      }),
      stage('On foot', async m => {
        const me = m.kerb, tripp = m.person('tripp', CAST.tripp, me); if (tripp.vehicle) await m.ext(m.g.characters.alight(tripp, { instant: true })); await m.goTo(tripp, 'Get to Tripp', { r: 12 }); if (m.ride) await m.leave('Get out'); await m.use(tripp, 'Take the covenant', 'Take the covenant back', { r: 4 });
        await m.meet(tripp, [['Tripp', 'Fine. Take it. I read it, you know. It is just a page that says people can walk places.'], ['Tripp', 'I raised forty million dollars against a page.'], ['you', 'You could walk with us.'], ['Tripp', '...Is it far?']]);
      }),
      stage('One item, one address', async m => {
        m.car('gt', 'sports', m.kerb, { color: 0x8c1515 }); m.clock(240, 'Noon came and went'); m.dismiss('tripp'); m.banter([['Juno', 'Noon is close. I am not going to tell you the odds. That is me being emotional.']]); await m.enterAny('Get in a car, either car'); await m.goTo(P.road('hoover'), 'Deliver the covenant to the tower', { r: 14 }); await m.use(P.foot('hoover'), 'Deliver the covenant', 'Run it to the door of the tower', { r: 5, when: 'any' }); m.sound('bells');
      }),
      stage('Noon', async m => {
        const t = P.foot('hoover'), fen = m.person('fen', CAST.fen, { x: t.x + 1.6, z: t.z }), dot = m.person('dot', CAST.dot, { x: t.x + 1.6, z: t.z + 1.6 }); if (m.ride) await m.leave('Get out and listen'); m.g.fx.burst('confetti', m.v3(t, 3), { count: 80 });
        await m.meet(fen, [['Fen', '(at the door, into a microphone older than the paths) "And the paths shall be free to all who walk them, and nobody shall put a gate on it." It says that. More or less. I may have added the gate.'], ['Sgt. Ruddock', 'I have put in my form. Eleven months. I mean it this time. Probably.'], ['Lorraine', 'Somebody thanked me. That is three.'], ['Juno', 'Final expected value of you: I stopped calculating it.']]);
        await m.meet(dot, [['Dot', 'Hastily is finished. Their couriers are standing around with nothing to carry, and we have a contract with everyone.'], ['Dot', 'So. We could sell. There is always somebody with a pen. Or everyone who carries for us owns a piece of it.'], ['Dot', 'You were the first person who got on the bike. You choose.']]);
        const i = await m.choose('What does Farm Run become?', ['A co-op. Everyone who rides, owns', 'A company. Sell it and split the money'], 'ending'); if (i === 1) m.g.economy.add(15000, 'Your share of the sale'); else m.g.economy.own('income:coop');
        await m.meet(dot, i === 0 ? [['Dot', 'Then I need nine hundred signatures and a bigger kitchen.'], ['Dot', 'You will get a share every day, like everybody else. It will not make you rich. It might make you lunch.']] : [['Dot', 'There is a comma in this number. I have never held a comma.'], ['Dot', 'I am going to buy a kitchen with a door. And then, I think, I am going to need a courier.']]); await m.talk([['Fen', 'There is a note on your door, by the way. It says where the next one is.']]);
      }),
    ],
  },
];
