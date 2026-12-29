import type { Game } from '../../core/types';
import { MASK } from '../../core/mapdata';
import type { MenuSpec, Screen, UiCore, View } from '../core';
import type { Overlays } from '../hud/overlays';
import { FullMap } from '../map/fullmap';
import { Sampler } from '../phone/apps';
import { Phone, type PhoneNav } from '../phone/phone';
import { Photo, PhotoCam } from '../phone/photo';
import type { Host, Opened } from './host';
import { Controls, Credits } from './info';
import { ChatBox, ChoiceBox, ListMenu } from './lists';
import { Lobby } from './lobby';
import { Pause } from './pause';
import { Settings } from './settings';

/** Opens every screen. One instance of each at a time. */
export class Screens implements View {
  photo: PhotoCam | null = null;
  constructor(private g: Game, private core: UiCore, private host: Host, private overlays: Overlays) {}
  fade = (to: 0 | 1, ms: number) => this.overlays.fade(to, ms);

  menu(o: MenuSpec, words = false): { close(): void; refresh(): void } {
    let tick = 0; const r = this.host.open('menu', () => <ListMenu o={o} tick={tick} words={words} />, { cls: 'side', label: o.title, onClose: o.onClose });
    return { close: r.close, refresh: () => { tick++; if (r.el.isConnected) r.rerender(); } };
  }
  choice(prompt: string, options: string[], done: (i: number) => void) {
    let picked = 0; const r: Opened = this.host.open('choice', () => <ChoiceBox prompt={prompt} options={options} pick={i => { picked = i; r.close(); }} />, { cls: 'bottom', label: prompt, sticky: true, onBack: () => false, onClose: () => done(picked) });
  }

  /** See Host.warm. Twice, because the browser prepares code it has seen more than once. */
  warm() { const nav: PhoneNav = { back: () => false }, all = [undefined, 'messages', 'jobs', 'contacts', 'deliveries', 'garage', 'radio', 'stats'].map(a => () => <Phone s={this} start={a} nav={nav} />); this.host.warm([...all, () => <Sampler />, ...all, () => <Sampler />, () => <Sampler />]); }

  open(screen: Screen, onClose?: () => void, arg?: string) {
    const { host, core, g } = this; if (core.stack.has(screen)) { onClose?.(); return; }
    const inGame = g.state === 'playing' || g.state === 'paused';
    switch (screen) {
      case 'pause': host.open('pause', () => <Pause s={this} />, { cls: 'dim', pauses: true, label: 'Pause menu', onClose }); break;
      case 'settings': host.open('settings', () => <Settings />, { cls: 'full', pauses: inGame, label: 'Settings', onClose }); break;
      case 'controls': host.open('controls', () => <Controls />, { cls: 'full', pauses: inGame, label: 'Controls', onClose }); break;
      case 'credits': host.open('credits', () => <Credits />, { cls: 'full', pauses: inGame, label: 'Credits', onClose }); break;
      case 'multiplayer': host.open('multiplayer', () => <Lobby code={arg} />, { cls: 'full', pauses: inGame, label: 'Multiplayer', onClose }); break;
      case 'map': host.tiles.grow(); host.open('map', () => <FullMap />, { cls: 'mapwrap', pauses: inGame, label: 'Map', toggle: 'KeyM', padToggle: 8, onClose: () => { host.tiles.trim(); onClose?.(); } }); break;
      case 'phone': { const nav: PhoneNav = { back: () => false }; host.open('phone', () => <Phone s={this} start={arg} nav={nav} />, { cls: 'phonewrap', label: 'Phone', toggle: 'KeyP', ownFocus: true, onBack: () => !nav.back(), onClose: () => { g.env.setGrade(null); onClose?.(); } }); g.env.setGrade('phone'); requestAnimationFrame(() => { if (core.stack.has('phone') && g.player.char && !g.player.vehicle) g.player.char.play('phone', { hold: true }); }); break; }
      case 'photo': if (!g.player.char) { onClose?.(); return; } this.photo = new PhotoCam(g); host.open('photo', () => <Photo cam={this.photo!} />, { cls: 'photowrap', pauses: true, label: 'Photo mode', onClose: () => { this.photo?.end(); this.photo = null; onClose?.(); } }); break;
      case 'chat': host.open('chat', () => <ChatBox send={t => g.net.chat(t)} />, { cls: 'chatwrap', label: 'Chat', onClose }); break;
    }
    if (screen === 'phone') this.afterPhone();
  }
  /** Stop the phone pose when the last phone screen goes away. */
  private afterPhone() { const { core, g } = this, off = core.stack.changed.on(() => { if (core.stack.has('phone')) return; off(); if (g.player.char?.action === 'phone') g.player.char.stopAction(); }); }

  /** Back to the title: save, then reload, so every system starts clean. */
  quit() { const { g } = this; if (g.net.active) g.net.leave(); g.save.flush(); void this.fade(1, 260).then(() => { location.href = location.pathname; }); }
  async unstuck() { const { g, core } = this, p = g.player.pos, e = g.map.nearestEdge(p.x, p.z, MASK.drive, 600); if (!e) return; await this.fade(1, 250); try { await g.player.teleport(e.x, e.z, e.heading); } catch (err) { console.error('[ui] unstuck', err); } await this.fade(0, 350); core.notices.push('Moved to the nearest road', { icon: 'target' }); }
}
