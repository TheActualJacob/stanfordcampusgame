import { expect, it } from 'vitest'; import { party, problems } from './net-party';
it('hosts and joins with the default systems', async () => { const p = await party(2); expect(problems(p)).toEqual([]); expect(p.peers.map(q => q.g.net.status)).toEqual(['online', 'online']); });
