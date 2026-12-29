/** Player: installs `g.player` and `g.interact`. See docs/notes/player-visual.md. Numbers to tune are in tune.ts. */
import * as THREE from 'three';
import type { CameraMode, Character, PlayerApi, SystemFactory } from '../core/types';
import './contract';
import { Aiming } from './aim';
import { Board } from './board';
import { Drive } from './drive';
import { clamp } from './math';
import { Gestures } from './gestures';
import { Prompts } from './prompts';
import { Rig, type Shot } from './rig';
import { Spawn } from './spawn';
import { Walk } from './walk';

const HOME = { x: 28, z: -238, heading: 1.84 } /* on the Oval, facing the Quad and the church */, EMOTES = ['wave', 'cheer', 'clap', 'dance', 'laugh', 'point'] as const;
const factory: SystemFactory = g => {
  const locks = new Set<string>(), prompts = new Prompts(g), rig = new Rig(g), walk = new Walk(g), hands = new Gestures(g), board = new Board(g), drive = new Drive(g), spawn = new Spawn(g), aiming = new Aiming(g), dev = g.params.has('cam') || g.params.has('fly'), off: (() => void)[] = [];
  let char = null as unknown as Character, crouch = false, crouchAt = 0, square = 0, aim = false, emote = 0, wasIn = false; const reach = new THREE.Vector3(); let able: ReturnType<Gestures['offer']> = null;
  const camera = { get mode(): CameraMode { if (dev) return 'free'; if (rig.shot) return 'fixed'; const v = rig.view; return v === 'first' || v === 'hood' ? 'first' : v === 'cinematic' ? 'cinematic' : 'follow'; }, set mode(m: CameraMode) { const car = !!char?.vehicle; if (m === 'first') car ? (rig.car = 'hood') : (rig.foot = 'first'); else if (m === 'cinematic') rig.car = 'cinematic'; else if (m === 'follow') car ? (rig.car = 'near') : (rig.foot = 'near'); }, get yaw() { return rig.yaw; }, set yaw(v: number) { rig.yaw = v; }, get pitch() { return rig.pitch; }, set pitch(v: number) { rig.pitch = v; }, shot(s: Shot | null) { rig.setShot(s); } };
  const api: PlayerApi = {
    get char() { return char; }, set char(c) { char = c; }, pos: g.focus, get vehicle() { return char?.vehicle ?? null; }, lock(k) { locks.add(k); }, unlock(k) { locks.delete(k); }, get locked() { return locks.size > 0; }, camera, aim: aiming.aim, get view() { return rig.view; }, get crouched() { return walk.crouched; }, get climbing() { return !!walk.climb.active; }, square(s = .5) { square = Math.max(square, s); }, kick(p, y) { rig.kick(p, y); }, coast(h, s) { walk.reset(h); walk.speed = s; char.move(Math.cos(h) * s, Math.sin(h) * s); }, tumble(h, hard) { char.grounded = true; walk.topple(char, h, hard); },
    respawn(at) { const p = at ?? HOME; char.health = 100; char.stamina = 1; char.dead = char.down = false; char.stopAction(); void api.teleport(p.x, p.z, p.heading); g.events.emit('respawn', { x: p.x, z: p.z }); }, teleport: (x, z, h) => spawn.teleport(char, x, z, h),
  };
  g.player = api; g.interact = prompts; prompts.vehicle = () => board.label; prompts.add({ pos: reach, r: 4, priority: -1, label: () => able?.label ?? null, use: () => able?.use() }); /* what empty hands can do gives way to everything else */ spawn.moved = h => { walk.reset(h); rig.snap(h); };
  walk.landed = v => { rig.land(v); if (v > 4) { g.fx.shake(clamp((v - 3) * .035, 0, .5)); g.input.rumble(clamp(v / 14, 0, 1), .3, 90 + v * 10); } if (v > 5) g.fx.burst('dust', char.pos, { count: Math.min(6, v * .5), scale: .4 }); };

  return {
    id: 'player',
    start() {
      const h = +(g.params.get('at')?.split(',')[2] ?? HOME.heading); char = g.characters.spawn({ kind: 'player', pos: { x: g.focus.x, z: g.focus.z }, heading: h }); walk.reset(h); rig.snap(h); g.input.wantLock = true;
      off.push(g.events.on('impact', e => { const v = char.vehicle; if (v && (e.a?.ref === v || e.b?.ref === v)) g.input.rumble(clamp(e.strength / 14, .1, 1), clamp(e.strength / 9, .1, 1), 90 + e.strength * 14); }), g.events.on('knocked', e => { if (e.char === char) { walk.climb.stop(char); g.input.rumble(.8, .6, 240); } }));
    },
    update(dt) {
      if (!char) return; const c = char, i = g.input, playing = g.state === 'playing', on = playing && !api.locked && !dev && !c.dead, v = c.vehicle;
      // look: also while locked by nothing but a wait, never in the dev camera
      if (!dev && playing && !i.blocked) { rig.look(i.lookX, i.lookY, c, aim, dt); } else rig.look(0, 0, c, false, dt);
      if (on && i.pressed('camera')) rig.cycle(!!v);
      if (wasIn !== !!v) { wasIn = !!v; if (!v) { walk.reset(c.heading); walk.speed = Math.min(2, Math.hypot(c.vel.x, c.vel.z)); } crouch = false; }
      const air = !!g.gadgets.keys?.body, cur = g.gadgets.current, load = g.gadgets.carrying ?? null, armed = (!!cur && cur !== 'fists') || !!load; able = hands.offer(c, rig.yaw, on && (!armed || !!load) && !aim && !board.busy && !walk.climb.active); if (able) reach.copy(able.pos);
      let used = prompts.update(playing && !dev && !c.dead && !c.down && !board.busy && !rig.shot && (!air || !!g.gadgets.ride), on && !i.blocked); if (!used && on && load && !prompts.current && i.pressed('interact')) { g.gadgets.putDown?.(); used = true; } if (used) drive.hush();
      board.update(c, rig.yaw, on && !used && !air, dt);
      if (v) { aim = false; if (c.vehicle && !board.busy) drive.update(c, c.vehicle, on, board.stopping, dt); }
      else if (air) { aim = on && cur === 'camera' && i.down('aim'); walk.speed = 0; if (c.action === 'photo' && !g.gadgets.finder?.on) c.stopAction(); else if (g.gadgets.finder?.on && c.action !== 'photo') c.play('photo', { hold: true }); }
      else if (!board.busy && !spawn.waiting) {
        aim = on && armed && cur !== 'kite' && cur !== 'glider' && i.down('aim') && !c.down && !c.swimming && !walk.climb.active; if (i.pressed('crouch') && on) { crouch = !crouch; crouchAt = g.time.now; } else if (crouch && !i.down('crouch') && crouchAt && g.time.now - crouchAt > .3) { crouch = false; } if (crouch && !i.down('crouch')) crouchAt = 0; // tap to stay down, hold to stay down while held
        if (on && ((i.pressed('jump') && !g.gadgets.finder?.on && !g.gadgets.keys?.jump) || (i.down('sprint') && Math.hypot(i.moveX, i.moveY) > .3 && !aim))) crouch = false;
        if (on && !armed && !used && i.pressed('attack')) { if (able) able.use(); else if (hands.wave(c, rig.yaw) && Math.hypot(i.moveX, i.moveY) < .2) square = .8; }
        square -= dt; const step = hands.update(c, dt), swing = hands.busy; const fp = rig.view === 'first'; walk.facing = swing || square > 0 || fp; walk.update(c, { x: on && !g.gadgets.keys?.feet ? i.moveX : 0, y: on && !g.gadgets.keys?.feet ? i.moveY : 0, yaw: rig.yaw, sprint: on && i.down('sprint') && !swing, crouch, jump: on && i.pressed('jump') && !g.gadgets.finder?.on && !g.gadgets.keys?.jump, aiming: aim, on }, dt);
        if (swing) { c.face(hands.h); if (!walk.climb.active) { const s = step || Math.min(walk.speed, 1.2); c.move(Math.cos(step ? hands.h : walk.dir) * s, Math.sin(step ? hands.h : walk.dir) * s); } } else if ((square > 0 || fp) && !aim) c.face(rig.yaw);
        const both = !!load?.big && !c.swimming && !walk.climb.active, lens = cur === 'camera' && !load, mine = lens ? 'photo' : 'aim', pose = !both && armed && cur !== 'kite' && cur !== 'glider' && (aim || (lens && !!g.gadgets.finder?.on) || (!lens && square > 0) || (fp && !lens && on && !swing && !c.swimming && !walk.climb.active)); /* first person: whatever is carried stays in view */ if (both && !c.action) { c.play('carry', { hold: true }); if (c.action !== 'carry') c.play('aim', { hold: true }); } else if (pose && !c.action) c.play(mine, { hold: true }); else if ((c.action === 'aim' && ((!pose && !both) || lens)) || (c.action === 'photo' && !(pose && lens)) || (!both && c.action === 'carry')) c.stopAction(); c.aimPitch = pose ? clamp(rig.pitch, -1, 1) : 0; if (on && i.pressed('emote') && !load) c.play(EMOTES[emote++ % EMOTES.length]); else if ((c.action === 'cheer' || c.action === 'dance' || c.action === 'clap') && (walk.speed > 1.8 || c.down)) c.stopAction();
        c.lookAt(aim ? aiming.aim.point : null);
      } else walk.speed = 0;
      if (!dev) { g.focus.copy(c.vehicle ? c.vehicle.pos : c.pos); spawn.update(c, dt); }
    },
    late(dt) { if (dev || !char) return; rig.dizzy = walk.dizzy; rig.update(char, aim, dt); aiming.settle(char, aim, g.state === 'playing' && !rig.shot && !g.gadgets.finder?.on && g.gadgets.current !== 'camera', rig.shot ? { yaw: rig.yaw, pitch: rig.pitch } : null); },
    dispose() { for (const f of off) f(); aiming.dispose(); },
  };
};
export default factory;
