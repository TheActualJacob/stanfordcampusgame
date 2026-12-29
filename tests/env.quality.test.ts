import { describe, expect, it } from 'vitest';
import { readGpu, relief, settle, start, type Machine } from '../src/render/autoquality';
const angle = (s: string) => `ANGLE (${s})`, pc = (gpu: string, speed = 1, touch = false): Machine => ({ gpu, touch, mp: 5.2, probe: () => speed });
describe('starting quality', () => {
  it('reads GPU names', () => {
    const T: [string, boolean, string][] = [
      [angle('Apple, ANGLE Metal Renderer: Apple M5 Pro, Unspecified Version'), false, 'high'], [angle('Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version'), false, 'medium'],
      [angle('NVIDIA, NVIDIA GeForce RTX 3060 (0x00002503) Direct3D11 vs_5_0 ps_5_0, D3D11'), false, 'high'], [angle('NVIDIA, NVIDIA GeForce GTX 1050 Ti Direct3D11 vs_5_0 ps_5_0'), false, 'medium'], [angle('NVIDIA, NVIDIA GeForce MX150 Direct3D11'), false, 'low'],
      [angle('AMD, AMD Radeon RX 6700 XT Direct3D11'), false, 'high'], [angle('AMD, AMD Radeon RX 580 Series Direct3D11'), false, 'medium'], [angle('AMD, AMD Radeon(TM) Graphics Direct3D11'), false, 'low'], [angle('AMD, AMD Radeon 780M Graphics Direct3D11'), false, 'medium'],
      [angle('Intel, Intel(R) Iris(R) Xe Graphics Direct3D11'), false, 'low'], [angle('Intel, Intel(R) UHD Graphics 620 Direct3D11'), false, 'low'], [angle('Intel, Intel(R) Arc(TM) A770 Graphics Direct3D11'), false, 'medium'],
      [angle('Google, Vulkan 1.3.0 (SwiftShader Device (Subzero))'), false, 'low'], ['Adreno (TM) 750', true, 'low'], ['Mali-G715', true, 'low'], ['Apple GPU', true, 'low'] ];
    for (const [n, touch, want] of T) expect(readGpu(n, touch)?.tier, n).toBe(want); expect(readGpu('Apple GPU', false)).toBeNull(); expect(readGpu('', false)).toBeNull();
  });
  it('phones and integrated graphics never reach high, however fast the timing', () => { for (const n of ['Adreno (TM) 750', 'Apple GPU', 'Mali-G715']) { const s = start(undefined, null, pc(n, 5, true)); expect(settle(settle(s.tier, 2, 1, s.cap), 2, 1, s.cap)).toBe('medium'); } for (const n of ['Intel(R) Iris(R) Xe Graphics', 'AMD Radeon 780M Graphics', 'AMD Radeon(TM) Graphics']) { const s = start(undefined, null, pc(n)); expect(s.tier).not.toBe('high'); expect(s.cap).toBe('medium'); } });
  it('tests the GPU when the name is hidden (Safari)', () => { expect(start(undefined, null, pc('Apple GPU', 1)).tier).toBe('high'); expect(start(undefined, null, pc('Apple GPU', .4)).tier).toBe('medium'); expect(start(undefined, null, pc('Apple GPU', .1)).tier).toBe('low'); });
  it('a choice in the settings always wins', () => {
    const m = pc('Adreno (TM) 750', .1, true), gpu = m.gpu; expect(start({ quality: 'ultra', graphics: { tier: 'ultra', chosen: true, gpu } }, null, m)).toMatchObject({ tier: 'ultra', auto: false }); expect(start({ quality: 'high', graphics: { tier: 'high', chosen: true, gpu: 'another' } }, null, m)).toMatchObject({ tier: 'high', auto: false });
    expect(start({ quality: 'medium' }, null, m)).toMatchObject({ tier: 'medium', auto: false }); // chosen before this existed
    expect(start({ quality: 'high', graphics: { tier: 'low', gpu } }, null, m)).toMatchObject({ tier: 'high', auto: false }); // chosen on the title page while loading, then closed
    expect(start({ quality: 'low' }, 'high', m)).toMatchObject({ tier: 'high', auto: false });
  });
  it('remembers, and asks again on another machine', () => { const m = pc('Apple GPU', 1); expect(start({ quality: 'high', graphics: { tier: 'medium', prev: 'high', gpu: 'Apple GPU', ms: 28, fell: 'high' } }, null, m)).toMatchObject({ tier: 'medium', auto: true }); expect(start({ quality: 'medium', graphics: { tier: 'medium', gpu: 'Intel(R) UHD Graphics' } }, null, m)).toMatchObject({ tier: 'high', auto: true }); expect(start({ quality: 'high' }, null, m)).toMatchObject({ auto: true }); });
  it('steps down during play only when drawing is the slow part', () => { expect(relief('high', 24)).toBe('medium'); expect(relief('high', 11)).toBe('high'); expect(relief('low', 40)).toBe('low'); });
  it('moves down when frames are slow, up only with clear room, and does not bounce', () => {
    expect(settle('high', 14, 5.2, 'high')).toBe('high'); expect(settle('high', 20, 5.2, 'high')).toBe('high'); expect(settle('high', 29, 5.2, 'high')).toBe('medium'); expect(settle('high', 90, 5.2, 'high')).toBe('low'); expect(settle('low', 80, 1, 'high')).toBe('low'); expect(settle('medium', 6, 5.2, 'high')).toBe('high'); expect(settle('medium', 12, 5.2, 'high')).toBe('medium'); expect(settle('high', 3, 5.2, 'high')).toBe('high');
    for (let ms = 5; ms < 80; ms += .5) { const down = settle('high', ms, 5.2, 'high'); if (down === 'high') continue; const back = settle(down, ms * .62, 5.2, 'high', 'high'); expect(back === 'high', `bounces at ${ms}`).toBe(false); }
  });
});
