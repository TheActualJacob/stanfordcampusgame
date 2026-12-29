/** Cart ball: football with golf carts and one huge ball. */
import * as THREE from 'three';
import type { Vehicle } from '../../core/types';
import type { NetGame } from '../api';
import { toField, toWorld } from './fields';
import { driving, type Kit, type Play } from './kit';
import { levelTeams, makeTeams, smallerTeam, type Referee, type Rules } from './rules';
import { BALL, SharedBall } from './shared-ball';
import { TEAM } from './stage';

export const PITCH = { /** half the goal's width, its height, and how deep the net is */ goal: 6.5, height: 4.5, net: 2.5, time: 240, golden: 90, toWin: 5, ready: 4, /** the first time, with the rules */ first: 10, cheer: 3 };

function goal(r: Referee, g: NetGame, team: number) {
  g.teams[team]++; const by = r.ball?.lastTouch, p = by ? g.players[by] : undefined; if (p) p.score += p.team === team ? 1 : 0; g.holder = p && by ? by : ''; g.goal = g.phase === 'golden' ? 0 : Math.max(0, g.phaseEnd - r.now); r.phase(g, 'goal', PITCH.cheer); r.publish(g);
}
export const ballRules: Rules = {
  title: 'Cart ball', about: 'Two teams, golf carts and one huge ball. First to five.', lobby: 20, teams: true,
  setup(r, g, by) { g.field = r.field('ball', by); return !!g.field; },
  start(r, g) { makeTeams(r, g); g.goal = PITCH.time; r.phase(g, 'ready', PITCH.first); },
  timeout(r, g) {
    const level = g.teams[0] === g.teams[1];
    if (g.phase === 'ready') { if (g.goal > 0) r.phase(g, 'play', g.goal); else r.phase(g, 'golden', PITCH.golden); }
    else if (g.phase === 'goal') { if (Math.max(...g.teams) >= PITCH.toWin || (g.goal <= 0 && !level)) r.finish(g); else r.phase(g, 'ready', PITCH.ready); }
    else if (g.phase === 'play' && level) { g.goal = 0; r.phase(g, 'golden', PITCH.golden); } else r.finish(g);
  },
  tick(r, g) {
    // The host watches the ball itself; nobody has to be believed.
    const b = r.ball; if (!b || !g.field || (g.phase !== 'play' && g.phase !== 'golden')) return; const { u, v } = toField(g.field, b.pos.x, b.pos.z); if (Math.abs(v) < PITCH.goal && Math.abs(u) > g.field.l + .4) goal(r, g, u > 0 ? 0 : 1);
  },
  join(r, g, id) { g.players[id].team = smallerTeam(g, id); },
  leave(r, g) { levelTeams(r, g); },
};

/** Where a player lines up: their own half, facing the ball. */
function lineUpAt(g: NetGame, id: string) {
  const f = g.field!, team = g.players[id].team, mates = Object.keys(g.players).filter(x => g.players[x].team === team).sort(), i = mates.indexOf(id), side = team ? 1 : -1, row = Math.floor(i / 3), n = Math.min(3, mates.length - row * 3), v = ((i % 3) - (n - 1) / 2) * Math.min(9, f.w * .5), p = toWorld(f, side * (f.l * .42 + row * 7), v);
  return { ...p, h: Math.atan2(f.z - p.z, f.x - p.x) };
}

export class BallPlay implements Play {
  private ball: SharedBall; private look: THREE.Mesh; private cart: Vehicle | null = null; private blip: ReturnType<Kit['g']['ui']['blip']> | null = null; private over = 0; private busy = false; private kickedOff = false; private retryAt = 0;
  constructor(private k: Kit) {
    const f = k.field, s = k.stage; this.ball = new SharedBall(k.c, tagOf(k.game.id), () => Object.keys(k.game.players), f.x, s.ground(f.x, f.z) + BALL.radius, f.z); this.ball.contain = b => this.contain(b); k.setBall(this.ball); k.onPacket = (from, m) => this.ball.receive(from, m);
    const geo = s.shape(new THREE.SphereGeometry(BALL.radius, 36, 24)), n = geo.attributes.position.count, colors = new Float32Array(n * 3), c = new THREE.Color(), at = geo.attributes.position; for (let i = 0; i < n; i++) { const a = Math.atan2(at.getZ(i), at.getX(i)) + Math.PI; c.set([0xe4472e, 0xfaf6ea, 0x2f8fd8, 0xfaf6ea, 0xf2b134, 0xfaf6ea][Math.floor((a / (2 * Math.PI)) * 6 - 1e-6) % 6] ?? 0xfaf6ea).toArray(colors, i * 3); }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3)); const m = s.paint(0xffffff); m.vertexColors = true; this.look = s.mesh(geo, m); this.look.receiveShadow = true;
  }
  /** It bounces off the side lines and off the back lines beside the goals; the net catches it. */
  private contain(b: SharedBall) {
    const f = this.k.field, p = toField(f, b.pos.x, b.pos.z), c = Math.cos(f.h), s = Math.sin(f.h); let vu = b.vel.x * c + b.vel.z * s, vv = -b.vel.x * s + b.vel.z * c; const inGoal = Math.abs(p.v) < PITCH.goal && b.pos.y - this.k.stage.ground(b.pos.x, b.pos.z) < PITCH.height + BALL.radius, L = inGoal ? f.l + PITCH.net : f.l - BALL.radius * .6, W = inGoal && Math.abs(p.u) > f.l ? PITCH.goal : f.w - BALL.radius * .6;
    if (Math.abs(p.u) > L) { const e = Math.sign(p.u); p.u = e * L; if (vu * e > 0) vu *= inGoal ? -.1 : -.75; } if (Math.abs(p.v) > W) { const e = Math.sign(p.v); p.v = e * W; if (vv * e > 0) vv *= -.75; } const w = toWorld(f, p.u, p.v); b.pos.x = w.x; b.pos.z = w.z; b.vel.x = vu * c - vv * s; b.vel.z = vu * s + vv * c;
  }
  begin() {
    const { k } = this, f = k.field, s = k.stage; k.g.ai.clearArea(new THREE.Vector3(f.x, 0, f.z), f.l + 15); s.fence(f, 0xf2f0ea); s.pad(f.x, f.z, 5, 0xf2f0ea);
    for (const t of [0, 1]) { // Orange plays towards +u, so Blue's goal is there
      const e = t ? -1 : 1, m = s.paint(TEAM[t ? 0 : 1].color, { glow: .2 }), net = s.paint(TEAM[t ? 0 : 1].color, { opacity: .22 }), post = s.shape(new THREE.CylinderGeometry(.12, .12, PITCH.height, 10)), bar = s.shape(new THREE.BoxGeometry(.2, .2, PITCH.goal * 2)), back = s.shape(new THREE.BoxGeometry(.05, PITCH.height, PITCH.goal * 2)); for (const v of [-PITCH.goal, PITCH.goal]) { const p = toWorld(f, e * f.l, v), o = s.mesh(post, m); o.position.set(p.x, s.ground(p.x, p.z) + PITCH.height / 2, p.z); }
      for (const [u, geo, mat, y] of [[f.l, bar, m, PITCH.height], [f.l + PITCH.net, back, net, PITCH.height / 2]] as const) { const p = toWorld(f, e * u, 0), o = s.mesh(geo, mat); o.position.set(p.x, s.ground(p.x, p.z) + y, p.z); o.rotation.y = -f.h; }
    }
  }
  mine(joined: boolean) { if (joined) void this.lineUp(); else this.putAway(); }
  phase() {
    const { k } = this, g = k.game, me = k.me, f = k.field; this.ball.still = g.phase === 'ready'; if (g.phase === 'ready' && k.c.session.isHost) this.ball.place(f.x, k.stage.ground(f.x, f.z) + BALL.radius + .02, f.z);
    if (g.phase === 'goal') { const by = g.holder && g.players[g.holder], s = TEAM; k.g.fx.burst('confetti', this.ball.pos, { count: 60, scale: 1.4 }); k.g.audio.play('sting.passed', { volume: .6 }); if (me) k.g.ui.big('Goal', `${by ? `${k.name(g.holder)}. ` : ''}${s[0].name} ${g.teams[0]}, ${s[1].name} ${g.teams[1]}`, 'info'); }
    if (!me) return; if (g.phase === 'ready') { void this.lineUp(); if (!this.kickedOff) { this.kickedOff = true; k.g.ui.big(`You play for ${TEAM[me.team]?.name ?? 'Orange'}`, `Push the ball into the ${TEAM[1 - me.team]?.name.toLowerCase() ?? 'other'} goal`, 'info'); } } else if (g.phase === 'play') k.g.audio.play('countdown.go'); else if (g.phase === 'golden') k.g.ui.big('Next goal wins', undefined, 'info');
  }
  rule() { const { k } = this; return `Push the ball into the ${TEAM[1 - k.me!.team]?.name.toLowerCase() ?? 'other'} goal. ${driving(k.g)}`; }
  /** To our place in our cart, facing the ball. */
  private async lineUp() {
    const { k } = this, { g } = k; if (this.busy || !k.me) return; this.busy = true;
    try {
      const at = lineUpAt(k.game, k.selfId), y = k.stage.ground(at.x, at.z), color = TEAM[k.me.team]?.color ?? 0xffffff;
      if (!this.cart || !g.vehicles.all.has(this.cart) || this.cart.remote) { this.cart = null; if (!(await k.travel(at.x + Math.sin(at.h) * 1.6, at.z - Math.cos(at.h) * 1.6, at.h)) || !k.me) return; const v = g.vehicles.spawn('golfcart', { x: at.x, y, z: at.z }, at.h, { role: 'player', color, netId: `pg:${k.game.id}:${k.selfId}` }); v.data.netLock = v.data.netImportant = true; this.cart = v; }
      const v = this.cart; v.repair(); if (v.color !== color) v.setColor(color); v.teleport(new THREE.Vector3(at.x, y, at.z), at.h); g.player.camera.yaw = at.h; if (k.c.me && k.c.me.vehicle !== v) await g.characters.board(k.c.me, v, 0, { instant: true, force: true });
    } finally { this.busy = false; }
  }
  private putAway() { const { k } = this, v = this.cart; this.cart = null; k.hold(false); this.blip?.remove(); this.blip = null; if (!v || !k.g.vehicles.all.has(v)) return; if (k.c.me?.vehicle === v) void k.g.characters.alight(k.c.me, { instant: true }); k.g.vehicles.remove(v); }
  tick() {
    const { k } = this, g = k.game, me = k.me, v = this.cart; for (const e of [...k.c.entities.mine]) if (e.netId.startsWith('pg:') && e.ref && e.ref !== v && e.adoptedAt) k.c.entities.removeOwn(e); // carts of players who left
    if (!me) return; k.hold(g.phase === 'ready'); if (v?.color !== undefined && me.team >= 0 && v.color !== TEAM[me.team].color) v.setColor(TEAM[me.team].color);
    if (v && !v.remote) { const up = 1 - 2 * (v.quat.x ** 2 + v.quat.z ** 2); this.over = up < .5 ? this.over + 1 : 0; if (this.over > 14) { this.over = 0; v.flip(); } const p = toField(k.field, v.pos.x, v.pos.z); if (Math.abs(p.u) > k.field.l + 25 || Math.abs(p.v) > k.field.w + 25) void this.lineUp(); }
    if ((!v || !k.g.vehicles.all.has(v)) && !this.busy && k.now > this.retryAt) { this.retryAt = k.now + 1.5; void this.lineUp(); } // never without a cart for long
    const b = this.ball.pos; if (this.blip) this.blip.update({ pos: { x: b.x, z: b.z } }); else this.blip = k.g.ui.blip({ id: 'net-ball', pos: { x: b.x, z: b.z }, icon: 'target', color: '#f2b134', label: 'The ball', edge: true });
    k.stat(`${TEAM[0].name} ${g.teams[0]}, ${TEAM[1].name} ${g.teams[1]}`, g.phase === 'golden' ? 'Next goal wins' : k.clock(g.phase === 'play' ? k.left : g.goal), undefined, g.phase === 'play' && k.left < 20);
  }
  fixed(dt: number) {
    this.ball.fixed(dt); if (this.k.game.phase === 'ready') this.k.park(this.cart); // nobody creeps before the kick-off
  }
  frame() { const a = this.k.g.time.alpha, b = this.ball; this.look.position.lerpVectors(b.prev, b.pos, a); if (b.mine) this.look.position.add(b.offset); this.look.quaternion.slerpQuaternions(b.prevQuat, b.quat, a); }
  end() { this.putAway(); this.ball.dispose(); this.k.setBall(null); }
}
/** A byte that differs between games, so that a late packet of the last one cannot move the ball of this one. */
const tagOf = (id: string) => { let h = 7; for (const c of id) h = (h * 31 + c.charCodeAt(0)) & 255; return h; };
