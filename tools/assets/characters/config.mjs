/** Which Rocketbox people ship, and how each is prepared. Heights in metres in the bind pose. */
export const RAW = new URL('../../raw/characters/', import.meta.url).pathname;
export const OUT = process.env.OUT ?? new URL('../../../public/assets/characters/', import.meta.url).pathname;
export const REPO = 'https://raw.githubusercontent.com/microsoft/Microsoft-Rocketbox/master/';
export const PEOPLE = {
  m01: 'Adults/Male_Adult_01', m04: 'Adults/Male_Adult_04', m12: 'Adults/Male_Adult_12', m17: 'Adults/Male_Adult_17',
  f01: 'Adults/Female_Adult_01', f03: 'Adults/Female_Adult_03', f08: 'Adults/Female_Adult_08', f12: 'Adults/Female_Adult_12',
  prof_m: 'Adults/Male_Adult_03', prof_f: 'Professions/Business_Female_02', suit_f: 'Professions/Business_Female_01', suit_m: 'Professions/Business_Male_02',
  jog_f: 'Professions/Sports_Female_02', jog_m: 'Professions/Sports_Male_04',
  garden: 'Professions/Gardener_Male_01', chef: 'Professions/Chef_Female_01', medic: 'Professions/Medical_Female_02', build: 'Professions/Construction_Male_08',
  guard_m: 'Professions/Security_Male_01', guard_f: 'Professions/Security_Female_01',
};

/**
 * Clothing masks. waist: height (m) where top meets bottom. skin: which areas may show skin. Cut: hem of a long coat (top reaches down to here over the legs).

 * plain: the garment has one colour, so anything far from it (shirt under a jacket, tie) is left alone. drop: material parts left out. erase: printed marks to paint over [x0, y0, x1, y1, only texels with more red than this]. top/bottom: false = never recoloured.
 */
export const LOOK = {
  m01: { waist: 1.0, skin: 'hand fore arm calf foot neck' }, m04: { plain: true, waist: .99, skin: 'hand neck' }, m12: { plain: true, waist: .99, skin: 'hand neck' }, m17: { waist: .97, skin: 'hand neck', erase: [[535, 511, 574, 530, 34]] },
  f01: { waist: 1.0, skin: 'hand fore arm neck foot' }, f03: { waist: .93, skin: 'hand fore arm neck foot' }, f08: { waist: .99, skin: 'hand fore arm neck' }, f12: { waist: .96, skin: 'hand calf neck' },
  prof_m: { plain: true, waist: .9, skin: 'hand neck' }, prof_f: { plain: true, waist: .9, skin: 'hand neck' }, suit_f: { plain: true, waist: .9, skin: 'hand neck foot' }, suit_m: { plain: true, waist: .9, skin: 'hand neck' },
  jog_f: { waist: 1.0, skin: 'hand fore arm neck' }, jog_m: { waist: .97, skin: 'hand fore arm calf thigh neck' },
  garden: { plain: true, waist: .95, skin: 'neck' }, chef: { waist: 1.0, skin: 'hand neck' }, medic: { plain: true, waist: .85, skin: 'hand neck', erase: [[582, 15, 597, 30, 0], [590, 21, 616, 29, 0]] }, build: { waist: .97, skin: 'neck' },
  guard_m: { plain: true, waist: 1.02, skin: 'hand neck', drop: [] }, guard_f: { plain: true, waist: 1.0, skin: 'hand neck', drop: ['pistol'] },
};
