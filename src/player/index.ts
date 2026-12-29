/** Player: installs `g.player` and `g.interact`. See docs/notes/player-visual.md. Numbers to tune are in tune.ts. */
import * as THREE from 'three';
import type { CameraMode, Character, PlayerApi, SystemFactory } from '../core/types';
import './contract';
import { Aiming } from './aim';
import { Board } from './board';
import { Drive } from './drive';
import { clamp, wrap } from './math';
import { Melee } from './melee';
import { Prompts } from './prompts';
import { Rig, type Shot } from './rig';
import { Spawn } from './spawn';
import { Walk } from './walk';

const HOME = { x: -62, z: -330, heading: 1.57 }, EMOTES = ['wave', 'cheer', 'clap', 'dance', 'laugh', 'point'] as const;
const factory: SystemFactory = g => {
  const locks = new Set<string>(), prompts = new Prompts(g), rig = new Rig(g), walk = new Walk(g), melee = new Melee(g), board = new Board(g), drive = new Drive(g), spawn = new Spawn(g), aiming = new Aiming(g), dev = g.params.has('cam') || g.params.has('fly'), off: (() => void)[] = [];
  let char = null as unknown as Character, crouch = false, crouchAt = 0, square = 0, aim = false, emote = 0, wasIn = false;
  const camera = { get mode(): CameraMode { if (dev) return 'free'; if (rig.shot) return 'fixed'; const v = rig.view; return v === 'first' || v === 'hood' ? 'first' : v === 'cinematic' ? 'cinematic' : 'follow'; }, set mode(m: CameraMode) { const car = !!char?.vehicle; if (m === 'first') car ? (rig.car = 'hood') : (rig.foot = 'first'); else if (m === 'cinematic') rig.car = 'cinematic'; else if (m === 'follow') car ? (rig.car = 'near') : (rig.foot = 'near'); }, get yaw() { return rig.yaw; }, set yaw(v: number) { rig.yaw = v; }, get pitch() { return rig.pitch; }, set pitch(v: number) { rig.pitch = v; }, shot(s: Shot | null) { rig.setShot(s); } };
  const api: PlayerApi = {
    get char() { return char; }, set char(c) { char = c; }, pos: g.focus, get vehicle() { return char?.vehicle ?? null; }, lock(k) { locks.add(k); }, unlock(k) { locks.delete(k); }, get locked() { return locks.size > 0; }, camera, aim: aiming.aim, get view() { return rig.view; }, get crouched() { return walk.crouched; }, get climbing() { return !!walk.climb.active; }, square(s = .5) { square = Math.max(square, s); }, kick(p, y) { rig.kick(p, y); },
    respawn(at) { const p = at ?? HOME; char.health = 100; char.stamina = 1; char.dead = char.down = false; char.stopAction(); void api.teleport(p.x, p.z, p.heading); g.events.emit('respawn', { x: p.x, z: p.z }); }, teleport: (x, z, h) => spawn.teleport(char, x, z, h),
  };
  g.player = api; g.interact = prompts; spawn.moved = h => { walk.reset(h); rig.snap(h); };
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
      if (!dev && playing && !i.blocked) { const a = aiming.assist(rig.yaw, rig.pitch, i.lookX, i.lookY, dt); rig.look(a.dx, a.dy, c, aim, dt); } else rig.look(0, 0, c, false, dt);
      if (on && i.pressed('camera')) rig.cycle(!!v);
      if (wasIn !== !!v) { wasIn = !!v; if (!v) { walk.reset(c.heading); walk.speed = Math.min(2, Math.hypot(c.vel.x, c.vel.z)); } crouch = false; }
      const used = prompts.update(playing && !dev && !c.dead && !c.down && !board.busy && !rig.shot, on && !i.blocked); if (used) drive.hush();
      board.update(c, rig.yaw, on && !used, dt); const cur = g.gadgets.current, armed = !!cur && cur !== 'fists';
      if (v) { aim = false; if (c.vehicle && !board.busy) drive.update(c, c.vehicle, on, board.stopping, dt); }
      else if (!board.busy && !spawn.waiting) {
        aim = on && armed && i.down('aim') && !c.down && !c.swimming && !walk.climb.active; if (i.pressed('crouch') && on) { crouch = !crouch; crouchAt = g.time.now; } else if (crouch && !i.down('crouch') && crouchAt && g.time.now - crouchAt > .3) { crouch = false; } if (crouch && !i.down('crouch')) crouchAt = 0; // tap to stay down, hold to stay down while held
        if (on && (i.pressed('jump') || (i.down('sprint') && Math.hypot(i.moveX, i.moveY) > .3 && !aim))) crouch = false;
        if (on && !armed && i.pressed('attack')) { const face = Math.hypot(i.moveX, i.moveY) > .2 ? wrap(rig.yaw + Math.atan2(i.moveX, i.moveY)) : rig.yaw; if (melee.swing(c, face)) square = 0; }
        square -= dt; const step = melee.update(c, dt), swing = melee.busy; const fp = rig.view === 'first'; walk.facing = swing || square > 0 || fp; walk.update(c, { x: on ? i.moveX : 0, y: on ? i.moveY : 0, yaw: rig.yaw, sprint: on && i.down('sprint') && !swing, crouch, jump: on && i.pressed('jump'), aiming: aim, on }, dt);
        if (swing) { c.face(melee.h); if (!walk.climb.active) { const s = step || Math.min(walk.speed, 1.2); c.move(Math.cos(step ? melee.h : walk.dir) * s, Math.sin(step ? melee.h : walk.dir) * s); } } else if ((square > 0 || fp) && !aim) c.face(rig.yaw);
        const pose = aim || square > 0 || (fp && armed && on && !swing && !c.swimming && !walk.climb.active); /* first person: whatever is carried stays in view */ if (pose && c.action !== 'aim' && !c.action) c.play('aim', { hold: true }); else if (!pose && c.action === 'aim') c.stopAction(); c.aimPitch = pose ? clamp(rig.pitch, -1, 1) : 0; if (on && i.pressed('emote')) { c.play(EMOTES[emote++ % EMOTES.length]); }
        c.lookAt(aim ? aiming.aim.point : null);
      } else walk.speed = 0;
      if (!dev) { g.focus.copy(c.vehicle ? c.vehicle.pos : c.pos); spawn.update(c, dt); }
    },
    late(dt) { if (dev || !char) return; rig.update(char, aim, dt); aiming.settle(char, aim, g.state === 'playing' && !rig.shot, rig.shot ? { yaw: rig.yaw, pitch: rig.pitch } : null); },
    dispose() { for (const f of off) f(); aiming.dispose(); },
  };
};
export default factory;
