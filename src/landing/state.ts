/** Title screen logic without any DOM, so it can be tested in Node. The view renders describe(model) and nothing else. */
export type Phase = 'loading' | 'ready' | 'leaving' | 'away' | 'failed' | 'unsupported';
export type Intent = 'play' | 'join';
export interface Model {
  phase: Phase; percent: number; label: string; /** No progress for a while. */ slow: boolean;
  /** Pressed before the world was ready: carry it out as soon as it is. */ queued: Intent | null;
  /** Room code from a ?join= link. */ code: string | null; joining: boolean; message: string | null;
  summary: string | null; returning: boolean; name: string; /** The page opened without a known name, so it shows the name field. */ askName: boolean; reason: string | null;
}
export const initial = (o: Partial<Model> = {}): Model => ({ phase: 'loading', percent: 0, label: 'Loading the campus', slow: false, queued: null, code: null, joining: false, message: null, summary: null, returning: false, name: '', askName: false, reason: null, ...o });

export type Action =
  | { type: 'progress'; percent: number; label?: string } | { type: 'slow' } | { type: 'ready' } | { type: 'failed'; reason: string } | { type: 'unsupported'; reason: string }
  | { type: 'press'; intent: Intent } | { type: 'joined' } | { type: 'joinFailed'; reason: string } | { type: 'dropCode' } | { type: 'taken' } | { type: 'left' } | { type: 'back' }
  | { type: 'save'; summary: string | null; returning: boolean } | { type: 'name'; name: string };
/** What the controller should do after a transition. */
export type Effect = 'start' | 'join' | null;

export function reduce(m: Model, a: Action): [Model, Effect] {
  switch (a.type) {
    case 'progress': return m.phase === 'loading' ? [{ ...m, percent: Math.max(m.percent, a.percent), label: a.label || m.label, slow: a.percent > m.percent ? false : m.slow }, null] : [m, null];
    case 'slow': return m.phase === 'loading' ? [{ ...m, slow: true }, null] : [m, null];
    case 'ready': { if (m.phase !== 'loading') return [m, null]; const n: Model = { ...m, phase: 'ready', percent: 100, slow: false, queued: null }; return m.queued ? act(n, m.queued) : [n, null]; }
    case 'failed': return m.phase === 'loading' ? [{ ...m, phase: 'failed', reason: a.reason, queued: null }, null] : [m, null];
    case 'unsupported': return [{ ...m, phase: 'unsupported', reason: a.reason, queued: null }, null];
    case 'press': if (m.phase === 'loading') return [{ ...m, queued: m.queued === a.intent ? null : a.intent, message: null }, null]; return m.phase === 'ready' && !m.joining ? act(m, a.intent) : [m, null];
    case 'joined': return m.joining ? [{ ...m, joining: false, phase: 'leaving' }, 'start'] : [m, null];
    case 'joinFailed': return m.joining ? [{ ...m, joining: false, message: a.reason }, null] : [m, null];
    case 'dropCode': return [{ ...m, code: null, message: null }, null];
    /** Something else started the game (a lobby screen): leave without starting it again. */
    case 'taken': return m.phase === 'ready' ? [{ ...m, phase: 'leaving', message: null }, null] : [m, null];
    case 'left': return m.phase === 'leaving' || m.phase === 'ready' ? [{ ...m, phase: 'away', joining: false, askName: false, code: null, message: null }, null] : [m, null];
    case 'back': return m.phase === 'away' || m.phase === 'leaving' ? [{ ...m, phase: 'ready' }, null] : [m, null];
    case 'save': return [{ ...m, summary: a.summary, returning: a.returning }, null];
    case 'name': return [{ ...m, name: a.name }, null]; // the row stays until play starts: hiding it when the field loses focus moves the button from under the click
  }
}
function act(m: Model, intent: Intent): [Model, Effect] { return intent === 'join' && m.code ? [{ ...m, joining: true, message: null }, 'join'] : [{ ...m, phase: 'leaving', message: null }, 'start']; }

export interface Labels { play: string; sub: string | null; friends: string; /** 0..1 */ fill: number; busy: boolean; summary: string | null; live: string; /** Quiet line under the buttons. */ hint: string | null; notice: { title: string; body: string; retry: boolean } | null; showName: boolean }
export function describe(m: Model): Labels {
  const main: Intent = m.code ? 'join' : 'play', verb = m.code ? `Join room ${m.code}` : m.returning ? 'Continue' : 'Play', queuedMain = m.queued === main, queuedOther = !!m.queued && !queuedMain;
  const loading = m.phase === 'loading';
  return {
    play: m.joining ? `Joining room ${m.code}` : loading && queuedMain ? (m.code ? 'Joining when ready' : 'Starting when ready') : verb,
    hint: loading && m.slow ? 'Still loading. This can take a minute on a slow connection.' : null,
    sub: loading ? `${m.label}, ${m.percent}%` : m.joining ? 'Connecting to your friends' : null,
    friends: m.code ? (loading && queuedOther ? 'Starting when ready' : 'Play alone') : 'Play with friends',
    fill: loading ? m.percent / 100 : 1, busy: m.joining || m.phase === 'leaving',
    summary: m.message ? null : m.code ? 'You have been invited to a room.' : m.summary, // a message takes the same line
    live: m.phase === 'ready' ? (m.joining ? 'Joining the room' : 'Ready to play') : loading ? (m.queued ? 'The game will start when loading finishes' : 'Loading the campus') : '',
    notice: m.phase === 'failed' ? { title: 'The campus did not load', body: `${m.reason ?? 'Something went wrong.'} Check your connection and try again. Your progress is safe.`, retry: true }
      : m.phase === 'unsupported' ? { title: 'This browser cannot run the game', body: m.reason ?? '', retry: false } : null,
    showName: m.askName && (loading || m.phase === 'ready'),
  };
}

/** Room codes from links and typing: letters, digits and dashes only, upper case. */
export function cleanCode(raw: string | null | undefined): string | null { const c = (raw ?? '').trim().replace(/[^a-z0-9-]/gi, '').slice(0, 24).toUpperCase(); return c || null; }
/** Display names: printable, single spaces, 20 characters. */
export function cleanName(raw: string): string { return [...raw.replace(/[\p{C}]/gu, '').replace(/\s+/g, ' ').trim()].slice(0, 20).join('').trim(); }
