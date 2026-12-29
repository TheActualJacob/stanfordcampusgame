/** How many people open the page and how many start a game, on the published site only (Vercel Web Analytics).
 *  No cookies, no names; the part of the address after "?" is cut off first, because it can hold somebody's party code. */
type Send = (what: string, data?: unknown) => void;
type Host = { va?: Send; vaq?: unknown[] };
export const bare = (url: string) => url.split(/[?#]/)[0];
/** Published copies run on https; my own checks drive the browser by script and must not count as players. */
export const counts = (protocol: string, scripted: boolean | undefined) => protocol === 'https:' && !scripted;

let on = false, played = false;
export function countVisit() {
  if (on || !counts(location.protocol, navigator.webdriver)) return; on = true;
  const w = window as unknown as Host; w.va ??= (...a) => { (w.vaq ??= []).push(a); };
  w.va('beforeSend', (e: { url: string }) => ({ ...e, url: bare(e.url) }));
  const s = document.createElement('script'); s.defer = true; s.src = '/_vercel/insights/script.js'; s.onerror = () => { /* blocked or not set up: the game does not mind */ }; document.head.append(s);
}
/** Shows up as the page "/play", once per visit. */
export function countPlay(state: string) {
  if (!on || played || (state !== 'playing' && state !== 'cutscene')) return; played = true;
  (window as unknown as Host).va?.('pageview', { route: '/play', path: '/play' });
}
