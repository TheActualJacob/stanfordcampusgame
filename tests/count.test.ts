import { describe, expect, it } from 'vitest';
import { bare, counts } from '../src/count';
describe('counting visits', () => {
  it('never passes on a party code or anything else after the address', () => { expect(bare('https://x.app/?join=BRTVW&q=low#a')).toBe('https://x.app/'); expect(bare('https://x.app/play#join=BRTVW')).toBe('https://x.app/play'); });
  it('counts players on the published site, not development and not scripted checks', () => { expect(counts('https:', false)).toBe(true); expect(counts('https:', undefined)).toBe(true); expect(counts('http:', false)).toBe(false); expect(counts('https:', true)).toBe(false); });
});
