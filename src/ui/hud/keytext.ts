import { cap, el, iconEl } from '../dom';
import { glyph, manyKeys, markKeys, segments, touchKey, type Device } from '../logic/keys';
/** Text with its keys drawn as caps, gamepad buttons or thumb icons. Everything else stays plain text, whoever wrote it. */
export function keyText(text: string, device: Device, vehicle: boolean): Node[] {
  const out = segments(markKeys(text)).flatMap((q): Node[] => {
    if ('text' in q) return [document.createTextNode(q.text)]; const many = manyKeys(q.key, device); if (many) return 'text' in many ? [document.createTextNode(many.text)] : many.keys.map(cap);
    if (device === 'touch') { const t = touchKey(q.key, vehicle); return ['icon' in t ? el('kbd', 'cap', iconEl(t.icon)) : document.createTextNode(t.text)]; }
    const k = glyph(q.key, device, vehicle); return [k ? cap(k) : document.createTextNode(q.key)];
  });
  // A full stop or comma stays on the line of the key before it.
  for (let i = 1; i < out.length; i++) { const t = out[i], k = out[i - 1], m = t.nodeType === 3 && k.nodeType === 1 && /^[.,:;!?]+/.exec(t.textContent!); if (!m) continue; t.textContent = t.textContent!.slice(m[0].length); const s = el('span', 'nb'); s.append(k, m[0]); out[i - 1] = s; }
  return out;
}
