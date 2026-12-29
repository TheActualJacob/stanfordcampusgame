/** The runtime skeleton: 64 bones, parents first. Rocketbox bipeds hang thighs on the spine and arms on the neck; here they hang on pelvis and chest. */
import * as THREE from 'three';
const fingers = s => [0, 1, 2, 3, 4].flatMap(f => [['', 0], ['1', 1], ['2', 2]].map(([x, i]) => [`${'tiMrp'[f].toLowerCase()}${i}${s}`, i ? `${'tiMrp'[f].toLowerCase()}${i - 1}${s}` : `hand${s}`, `Bip01_${s}_Finger${f}${x}`]));
const arm = s => [[`clav${s}`, 'chest', `Bip01_${s}_Clavicle`], [`arm${s}`, `clav${s}`, `Bip01_${s}_UpperArm`], [`fore${s}`, `arm${s}`, `Bip01_${s}_Forearm`], [`hand${s}`, `fore${s}`, `Bip01_${s}_Hand`], ...fingers(s)];
const leg = s => [[`thigh${s}`, 'pelvis', `Bip01_${s}_Thigh`], [`calf${s}`, `thigh${s}`, `Bip01_${s}_Calf`], [`foot${s}`, `calf${s}`, `Bip01_${s}_Foot`], [`toe${s}`, `foot${s}`, `Bip01_${s}_Toe0`]];
/** [name, parent, Rocketbox node] */
export const BONES = [['pelvis', null, 'Bip01_Pelvis'], ['spine', 'pelvis', 'Bip01_Spine'], ['spine1', 'spine', 'Bip01_Spine1'], ['chest', 'spine1', 'Bip01_Spine2'], ['neck', 'chest', 'Bip01_Neck'], ['head', 'neck', 'Bip01_Head'], ...arm('L'), ...arm('R'), ...leg('L'), ...leg('R'),
  ['jaw', 'head', 'Bip01_MJaw'], ['eyeL', 'head', 'Bip01_LEye'], ['eyeR', 'head', 'Bip01_REye'], ['lidL', 'head', 'Bip01_LEyeBlinkTop'], ['lidR', 'head', 'Bip01_REyeBlinkTop'], ['lowL', 'head', 'Bip01_LEyeBlinkBottom'], ['lowR', 'head', 'Bip01_REyeBlinkBottom'],
  ['lipL', 'head', 'Bip01_LMouthCorner'], ['lipR', 'head', 'Bip01_RMouthCorner'], ['browL', 'head', 'Bip01_LInnerEyebrow'], ['browR', 'head', 'Bip01_RInnerEyebrow'], ['browM', 'head', 'Bip01_MMiddleEyebrow']];
/** Animated by clips; the rest is face, driven in code. */ export const BODY = 52;
export const INDEX = Object.fromEntries(BONES.map((b, i) => [b[0], i])), PARENT = BONES.map(b => (b[1] ? INDEX[b[1]] : -1)), NODE = BONES.map(b => b[2]);
/** Nodes we drop, and who takes over their vertices. */
export const MERGE = { Bip01: 'pelvis', Bip01_Footsteps: 'pelvis', Bip01_ROuterEyebrow: 'browR', Bip01_LOuterEyebrow: 'browL', Bip01_LMouthBottom: 'jaw', Bip01_RMouthBottom: 'jaw', Bip01_MTongue: 'jaw', Bip01_MBottomLip: 'jaw' };
export const boneOf = n => { const i = NODE.indexOf(n); return i >= 0 ? i : INDEX[MERGE[n] ?? 'head']; };
/** Source (Y up, facing +Z, cm) → game (Y up, facing +X, m). */ export const TURN = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
if (BONES.length !== 64) throw new Error('skeleton has ' + BONES.length);
