/** Act 1: move-in day. A broke frosh, a kitchen startup and the first enemies. */
import { stage, type ScriptDef } from '../engine/types';
import { headingTo, type Places } from '../places';
import { CAST } from './cast';

export const act1 = (P: Places): ScriptDef[] => [
  {
    id: 's01', act: 1, name: 'Some assembly required', giver: 'Dot', kind: 'story', reward: 150, gold: 270, blurb: 'You have forty dollars and a meal plan that covers the idea of meals. Dot has a bicycle.', at: () => P.foot('wilbur'),
    stages: [
      stage('The offer', async m => {
        const a = P.foot('wilbur'), dot = m.person('dot', CAST.dot, { x: a.x + Math.cos(a.heading) * 2.4, z: a.z + Math.sin(a.heading) * 2.4, heading: a.heading + Math.PI });
        await m.meet(dot, [
          ['Dot', 'You are moving in with one box and it says "misc". You are exactly who I am looking for.'], ['you', 'Is this a club?'], ['Dot', 'It is a company. The clubs have more money.'],
          ['Dot', 'Farm Run. We carry food to people who cannot stand up. It is a real market. I have a slide.'], ['Dot', 'Dinner is going cold at Stern and my last courier graduated, which I took personally.'], ['you', 'What does it pay?'], ['Dot', 'There is the spirit. Take my bike. Mine. When you have nine hundred dollars you can have one of your own, with a battery.'],
        ], 'wilbur');
        const by = m.around(m.me, 1, 3.5, 6.5, 'bike')[0], bike = m.car('bike', 'bicycle', { ...by, heading: headingTo(by, m.kerb) }, { color: 0x8c1515 }); await m.enter(bike, 'Get on the bike');
      }),
      stage('First pickup', async m => {
        const bike = m.car('bike', 'bicycle', m.kerb, { color: 0x8c1515 }); m.vital(bike, 'The bike is now a sculpture'); m.dismiss('dot'); await m.enter(bike, 'Get on the bike');
        m.banter([['Dot', 'I am on the phone in your ear. That is the whole tech stack.'], ['Dot', 'Follow the line on the radar. It is a suggestion, like the honour system.']]); await m.goTo(P.road('stern'), 'Ride to Stern Dining', { r: 9 });
        await m.use(P.foot('stern'), 'Pick up the burritos', 'Collect the order at the door'); m.data.food = true;
      }),
      stage('First drops', async m => {
        const bike = m.car('bike', 'bicycle', m.kerb, { color: 0x8c1515 }); m.vital(bike, 'The bike is now a sculpture'); m.clock(330, 'The burritos have become a cold case'); await m.enter(bike, 'Get back on the bike');
        const drops = [{ at: P.foot('lawSchool'), label: 'Law school' }, { at: P.foot('claw'), label: 'White Plaza' }, { at: P.foot('tresidder'), label: 'Tresidder' }], thanks: [string, string][] = [['Law student', 'I will not be tipping, and I can cite why.'], ['Person in a fountain', 'Throw it. I am committed to the fountain now.'], ['Tour guide', 'And on your left, a person with a job.']];
        await m.visitAll(drops, n => `Deliver the burritos (${n} left)`, { r: 7, who: [{ name: 'Law student' }, { name: 'Person in a fountain', stand: P.fountain('claw') }, { name: 'Tour guide' }], onEach: i => { m.sound('deliver'); m.g.economy.add(12, 'Tip'); m.banter([thanks[i]]); } });
      }),
      stage('Headquarters', async m => {
        const bike = m.car('bike', 'bicycle', m.kerb, { color: 0x8c1515 }); m.vital(bike, 'The bike is now a sculpture'); await m.goTo(P.road('hq'), 'Ride to the co-op', { r: 10 });
        const h = P.foot('hq'), dot = m.person('dot', CAST.dot, h), juno = m.person('juno', CAST.juno, { x: h.x + 1.2, z: h.z + 1.2 }); if (m.ride) await m.leave('Get off the bike'); await m.use(dot, 'Report in', 'Talk to Dot', { r: 4 });
        await m.meet(dot, [['Dot', 'Three orders, no lawsuits. Welcome to headquarters. It is a kitchen. Do not touch the lentils, they are a housemate.'], ['Juno', 'I am Juno. I do dispatch, and I am also your roommate. I checked the odds and they were one in nine hundred.'], ['Juno', 'Expected value of you: slightly positive. That is higher than most people here.'], ['Dot', 'I can offer you cash per drop, or equity.'], ['you', 'How much equity?'], ['Dot', 'Cash it is.']]);
        juno.play('wave'); m.data.met = true;
      }),
    ],
  },
  {
    id: 's02', act: 1, name: 'Thirty minutes or existential', giver: 'Dot', kind: 'story', needs: ['s01'], reward: 300, gold: 290, blurb: 'Four bowls of soup, one golf cart, no lids.', at: () => P.foot('hq'),
    stages: [
      stage('The cart', async m => {
        const h = P.foot('hq'), dot = m.person('dot', CAST.dot, { x: h.x + 1.5, z: h.z, heading: h.heading }); await m.meet(dot, [
          ['Dot', 'Good news. We are scaling. I have acquired a golf cart.'], ['you', 'Acquired how?'], ['Dot', 'It was near the golf course, looking sad.'], ['Dot', 'Lunch rush. Four soups, three customers. The fourth is for whoever complains. The lids are on back-order, so drive like you have feelings.'], ['Juno', 'Soup is a liquid. I am saying it once, for the record.'],
        ]); await m.enter(m.car('cart', 'golfcart', P.road('hq')), 'Get in the golf cart');
      }),
      stage('Load up', async m => { const cart = m.car('cart', 'golfcart', m.kerb); m.vital(cart); m.dismiss('dot'); await m.goTo(P.road('tresidder'), 'Drive to Tresidder for the soup', { by: cart, r: 9 }); await m.use(P.foot('tresidder'), 'Load the soup', 'Collect four soups'); m.data.soup = 1; }),
      stage('Lunch rush', async m => {
        const cart = m.car('cart', 'golfcart', m.kerb); m.vital(cart); await m.enter(cart, 'Get back in the cart'); m.clock(m.allow([P.road('greenLib'), P.road('memhall'), P.road('quad')], 7.5, 60), 'Lunch is over. So is the contract'); const soup = m.cargo(() => m.ride, 'Soup', 'The soup is now upholstery');
        m.banter([['Juno', 'The library, Memorial Hall and the Quad. Any order. I have a favourite, and I am not telling you.'], ['Dot', 'If you hear sloshing, that is the brand.']]); m.chatter([[['Juno', 'The soup does not know about the speed bump. You do.']], [['Dot', 'Somebody asked if we are a cult. I said we are pre-seed.'], ['you', 'What did they say?'], ['Dot', 'They applied.']], [['Juno', 'I can hear the soup from here. That is not a compliment.']]]); const said: [string, string][] = [['Librarian', 'No food in the library. Put it in my hands, quickly.'], ['Stage manager', 'Quiet please, we are rehearsing a silence.'], ['Postdoc', 'Hot food. I had read about this.']];
        await m.visitAll([{ at: P.road('greenLib'), label: 'The library' }, { at: P.road('memhall'), label: 'Memorial Hall' }, { at: P.road('quad'), label: 'Main Quad' }], n => `Deliver the soup (${n} left)`, { by: cart, r: 9, who: [{ name: 'Librarian' }, { name: 'Stage manager' }, { name: 'Postdoc' }], onEach: i => { m.sound('deliver'); m.g.economy.add(Math.round(10 + 20 * soup.value), 'Tip'); m.banter([said[i]]); } }); m.data.soup = soup.value;
      }),
      stage('Hastily', async m => {
        const s = m.kerb, tripp = m.person('tripp', CAST.tripp, P.nearFoot(s.x + 4, s.z + 4)); await m.use(tripp, 'See what he wants', 'A man in a vest is waving at you', { r: 4 });
        await m.meet(tripp, [['Tripp', 'Love the hustle. Love the cart. Tripp. Hastily. We are the logistics layer for wanting things.'], ['you', 'So, delivery.'], ['Tripp', 'We do not say delivery. Delivery has a delivery problem.'], ['Tripp', `Enjoy this. In six weeks nobody will carry a sandwich on this campus without going through us.`], ['Juno', 'I ran him through the model. He is a rounding error with a haircut. A large rounding error.']]);
      }),
    ],
  },
  {
    id: 's03', act: 1, name: 'Borrowed, not stolen', giver: 'Dot', kind: 'story', needs: ['s02'], reward: 500, gold: 260, blurb: 'The golf cart has been impounded. It would like to come home.', at: () => P.foot('hq'),
    stages: [
      stage('Bad news', async m => {
        const h = P.foot('hq'), dot = m.person('dot', CAST.dot, { x: h.x + 1.5, z: h.z }); await m.meet(dot, [['Dot', 'They took the cart. Somebody reported it as "a golf cart".'], ['you', 'It is a golf cart.'], ['Dot', 'Which is how they knew. It is in the impound yard behind the recycling centre.'], ['Dot', 'Two officers, one gate, and a form that takes four to six weeks. Or, hear me out, tonight.'], ['Juno', 'Officers look where they walk. Stay behind them. Eighty-one percent. Seventy if you run.']]);
        const ride = m.car('ride', 'compact', P.road('hq')); await m.enter(ride, "Take Juno's car");
      }),
      stage('The yard', async m => { const ride = m.car('ride', 'compact', m.kerb); m.vital(ride, "Juno's car broke down. Juno saw it coming"); m.chatter([[['Juno', 'The form is called an Abandoned Conveyance Release. It asks for the mood of the vehicle.'], ['Dot', 'Put "wistful".']], [['Dot', 'If anyone asks, you are from facilities.'], ['you', 'What do they say?'], ['Dot', 'Nothing. They sigh.']]]); await m.goTo(P.road('yard'), 'Drive to the impound yard', { by: ride, r: 14 }); await m.leave('Get out. Go quietly from here'); }),
      stage('Extraction', async m => {
        m.dismiss('dot'); const y = P.road('yard'), at = (a: number, d: number) => P.nearFoot(y.x + Math.cos(a) * d, y.z + Math.sin(a) * d), lot = at(y.heading, 46), spot = P.nearRoad(lot.x, lot.z), cart = m.car('cart', 'golfcart', spot); let loud = false;
        const calm = m.sentries([{ key: 'pell', who: CAST.pell, beat: [at(y.heading + 0.5, 34), at(y.heading - 0.6, 60)] }, { key: 'dunn', who: CAST.dunn, beat: [at(y.heading + 0.2, 72), at(y.heading + 1.1, 44)] }], 'Spotted', () => { loud = true; m.banter([['Officer Pell', 'Hey. Hey! That cart is evidence!']]); if (!m.calm) m.g.wanted.set(Math.max(1, m.g.wanted.stars)); });
        m.vital(cart, 'The evidence broke down'); await m.enter(cart, 'Sneak to the golf cart and take it'); calm(); m.dismiss('pell'); m.dismiss('dunn'); m.data.loud = loud;
        m.banter(loud ? [['Dot', 'I can hear whistles. Are those your whistles?']] : [['Officer Dunn', 'Did we have a cart?'], ['Officer Pell', 'We have never had a cart.']]); await m.loseHeat(loud ? 2 : 1, 'Lose campus safety', { text: 'Be at PLACE before the form is stamped', reason: 'The form was stamped. In three colours' });
      }),
      stage('Home', async m => {
        const cart = m.car('cart', 'golfcart', m.kerb); m.vital(cart, 'The evidence broke down'); await m.enter(cart, 'Get back in the cart'); m.chatter([[['Dot', 'Does she still make the noise?'], ['you', 'Which noise?'], ['Dot', 'Good. She missed us.']], [['Juno', 'Borrowing the same cart twice is statistically safest. I would rather not extend the data.']]]); await m.goTo(P.road('hq'), 'Bring the cart back to the co-op', { by: cart, r: 10, stop: true }); if (!m.data.loud) { m.g.economy.add(150, 'Quiet bonus'); m.g.ui.notify('Nobody saw a thing. Quiet bonus paid', { icon: 'cash' }); }
        const h = P.foot('hq'), dot = m.person('dot', CAST.dot, h); await m.meet(dot, [['Dot', 'She is home. I have painted "NOT A GOLF CART" on the roof.'], ['Dot', 'Also, a sergeant called. She would like to speak to you. She sounded very tired.']]);
      }),
    ],
  },
  {
    id: 's04', act: 1, name: 'Cold case, warm bike', giver: 'Sgt. Ruddock', kind: 'story', needs: ['s03'], reward: 700, gold: 190, blurb: 'Forty bicycles a week go missing. The sergeant would like it to be thirty-nine.', at: () => P.foot('safety'),
    stages: [
      stage('The sergeant', async m => {
        const h = P.foot('safety'), r = m.person('ruddock', CAST.ruddock, { x: h.x + 1.5, z: h.z }, { cop: true }); await m.meet(r, [['Sgt. Ruddock', 'You are the golf cart. Sit down. You are not in trouble. Trouble has paperwork.'], ['Sgt. Ruddock', 'I retire in eleven months. I have been retiring in eleven months for nine years.'], ['Sgt. Ruddock', 'Forty bikes a week. One thief. He has a system. I have a budget for a bait bike or a chair, and I chose the chair.'], ['you', 'So I am the bait bike.'], ['Sgt. Ruddock', 'You are the person near the bait bike. Take the e-bike. Bring it back, or I will have to buy a second chair.']]);
        await m.enter(m.car('ebike', 'ebike', P.road('safety')), 'Take the e-bike');
      }),
      stage('Stakeout', async m => {
        const eb = m.car('ebike', 'ebike', m.kerb); m.vital(eb, 'The department e-bike is no longer electric, or a bike'); m.chatter([[['Sgt. Ruddock', 'We had eleven officers once. Then we had a budget.']], [['Sgt. Ruddock', 'If you see a bike with two locks and no wheels, that is not him. That is just Tuesday.']]], 28); await m.goTo(P.road('stern'), 'Ride to the bike racks at Stern', { by: eb, r: 10 }); const bait = P.nearRoad(P.road('stern').x + 50, P.road('stern').z + 10); m.car('loot', 'ebike', bait, { color: 0x175e54, locked: true });
        await m.hold(12, 'Wait near the racks and look normal'); m.banter([['Sgt. Ruddock', 'That is him. He is whistling. They always whistle.']]);
      }),
      stage('The thief', async m => {
        const eb = m.car('ebike', 'ebike', m.kerb), bait = P.nearRoad(P.road('stern').x + 50, P.road('stern').z + 10), loot = m.car('loot', 'ebike', bait, { color: 0x175e54 }), moss = m.person('moss', CAST.moss, bait); m.vital(eb, 'The department e-bike is no longer electric, or a bike'); await m.seat(moss, loot, 0); await m.enter(eb, 'Get on the e-bike');
        m.chatter([[['Sgt. Ruddock', 'Is he doing tricks? He does tricks. I have a folder of them.']], [['Moss', 'You are good! Do you do this for fun?'], ['you', 'Apparently.']]], 30); await m.chase(loot, { route: [P.road('evgr'), P.road('evPub'), P.road('mirrielees'), P.road('rowTop'), P.road('wilbur')], speed: 10.5, text: 'Catch the bike thief', reason: 'He got away, whistling', near: 10, hold: 5, tires: [20, 0.011] });
        await m.goTo(moss, 'Corner him', { r: 9 }); await m.meet(moss, [['Moss', 'All right, all right. You ride like someone with something to prove.'], ['Moss', 'Moss. I do not steal bikes. I redistribute parking.'], ['Moss', 'I know every rack, gap and hedge on this campus. That has to be worth something to somebody.']]);
        const i = await m.choose('What happens to Moss?', ['Hand him to the sergeant', 'Offer him a job'], 'moss');
        if (i === 0) { await m.talk([['Moss', 'Fair. I would have run me in years ago.'], ['Sgt. Ruddock', 'Paperwork. I had almost forgotten how it feels. I will remember this.']]); m.g.economy.add(200, 'Reward for returned bikes'); } else await m.talk([['Moss', 'A job. With a bike I am allowed to have. That is going to take the fun out of it.'], ['Sgt. Ruddock', 'I did not hear that. I hear very little, it is a skill.']]);
      }),
    ],
  },
  {
    id: 's05', act: 1, name: 'Market research', giver: 'Juno', kind: 'story', needs: ['s03'], reward: 1000, gold: 290, blurb: 'Tripp leaves the business school in a van every day at the same time. Nobody there owns a van.', at: () => P.foot('gsb'),
    stages: [
      stage('The plan', async m => {
        const h = P.foot('gsb'), juno = m.person('juno', CAST.juno, { x: h.x + 1.5, z: h.z }); await m.meet(juno, [['Juno', 'Hastily has forty couriers and no kitchen. I dislike a number that does not go anywhere.'], ['Juno', 'Every day Tripp drives a company van west and comes back without the van. That is him getting in. Follow the van.'], ['Juno', 'Not close. He checks his mirrors, mostly for himself, but still.']]);
        await m.enter(m.car('ride', 'compact', P.road('gsb')), "Take Juno's car");
      }),
      stage('Tail', async m => {
        const ride = m.car('ride', 'compact', m.kerb), g = P.road('gsb'), van = m.car('van', 'van', m.ahead(P.road('warehouse'), 60), { color: 0x111111 }), tripp = m.person('tripp', CAST.tripp, P.foot('gsb')); m.vital(ride, "Juno's car broke down, again"); m.vital(van, 'He is not going anywhere in that. Neither is the plan'); await m.seat(tripp, van, 0);
        await m.tail(van, { route: [P.road('warehouse')], speed: 14.5, near: 15, far: 150, text: 'Follow the van. Not too close', spotted: 'Tripp noticed you. He waved', lost: 'You lost the van', lines: [['Tripp', '(on speaker) No, the couriers are not employees. They are a feeling we have about the pavement.'], ['Juno', 'He has the windows down. He wants to be overheard. That is free research.'], ['Tripp', '(on speaker) Once the curb contract is signed, every path on campus is a Hastily path. Bikes, carts, feet. Especially feet.'], ['Juno', 'Write that down. Actually, do not. Drive.']] });
      }),
      stage('Evidence', async m => {
        const w = P.road('warehouse'), a = (d: number, s: number) => P.nearRoad(w.x + Math.cos(w.heading + s) * d, w.z + Math.sin(w.heading + s) * d), carts = [a(18, 0.3), a(30, 0.8), a(42, 0)].map((s, i) => m.car('ev' + i, i === 1 ? 'scooter' : 'utility', s, { locked: true, color: 0x111111 })); m.dismiss('tripp');
        m.banter([['Juno', 'That is not a warehouse. That is a fleet. Photograph it.']]); await m.photo(carts[0], 'Photograph the hidden fleet (3 left)'); await m.photo(carts[1], 'Photograph the hidden fleet (2 left)'); await m.photo(carts[2], 'Photograph the hidden fleet (1 left)');
        await m.talk([['Juno', 'Toll gates. They are building toll gates for footpaths.'], ['Dot', 'You cannot charge people to walk.'], ['Juno', 'You can if you own the word "walk". They have filed for it.']]);
      }),
    ],
  },
];
