/**
 * Every clip in the shipped animation pack. src = Rocketbox file name, ual = clip in Quaternius' Universal Animation Library (CC0).
 * loop: seam is blended closed over `blend` seconds. from/to: seconds. fps: stored rate. m/f variants share a runtime name.
 */
const rb = (src, o = {}) => ({ src, ...o }), ual = (lib, name, o = {}) => ({ ual: [lib, name], ...o }), L = { loop: true }, S = { fps: 15 };
export const CLIPS = {
  // locomotion (root motion extracted; stride speed is measured from the feet)
  walk_m: rb('m_walk_neutral_01', L), walk_f: rb('f_walk_neutral_01', L), walk2_m: rb('m_walk_cool_01', L), walk2_f: rb('f_walk_self-assured', L), stroll_m: rb('m_walk_stroll_01', L), stroll_f: rb('f_walk_stroll_01', L), brisk_m: rb('m_walk_fast_01', L), brisk_f: rb('f_walk_fast_01', L),
  jog_m: rb('m_run_slow_01', L), jog_f: rb('f_run_slow_01', L), run_m: rb('m_run_neutral_01', L), run_f: rb('f_run_neutral_01', L), fast_m: rb('m_run_fast_01', L), fast_f: rb('f_run_fast_01', L), sprint: ual(1, 'Sprint_Loop', L),
  crouch: ual(1, 'Crouch_Idle_Loop', { ...L, ...S }), sneak: ual(1, 'Crouch_Fwd_Loop', L),
  turnL_m: rb('m_turn_left_90'), turnR_m: rb('m_turn_right_90'),
  // idles
  idle1_m: rb('m_idle_neutral_01', { ...L, ...S }), idle2_m: rb('m_idle_breathe_02', { ...L, ...S }), idle3_m: rb('m_idle_neutral_03', { ...L, ...S, from: 0, to: 14 }),
  idle1_f: rb('f_idle_neutral_01', { ...L, ...S, from: 0, to: 12 }), idle2_f: rb('f_idle_breathe_02', { ...L, ...S }), idle3_f: rb('f_idle_neutral_03', { ...L, ...S, from: 0, to: 14 }), folded: ual(2, 'Idle_FoldArms_Loop', { ...L, ...S }),
  look1_m: rb('m_idle_look_around_01', S), look1_f: rb('f_idle_look_around_01', S), look2: rb('m_idle_look_around_03', { ...S, from: 0, to: 8 }), hair_f: rb('f_idle_touch_hair_01', S), scratch: rb('m_idle_scratch_head_01', S), stretch: rb('m_idle_stretch_arms_01', S), yawn: rb('m_idle_yawn_01', { ...S, from: 0, to: 8 }), leg_f: rb('f_idle_shake_leg_01', S),
  // air, water, floor
  jump: ual(1, 'Jump_Start'), air: ual(1, 'Jump_Loop', { ...L, ...S }), land: ual(1, 'Jump_Land'), swim: ual(1, 'Swim_Fwd_Loop', L), tread: ual(1, 'Swim_Idle_Loop', { ...L, ...S }),
  death: ual(1, 'Death01'), knock: ual(2, 'Hit_Knockback'), hit: ual(1, 'Hit_Chest'), hitHead: ual(1, 'Hit_Head'), rise: ual(2, 'LayToIdle'), roll: ual(1, 'Roll'),
  // actions
  cross: ual(1, 'Punch_Cross'), jab: ual(1, 'Punch_Jab'), hook: ual(2, 'Melee_Hook'), hookRec: ual(2, 'Melee_Hook_Rec'), throw: ual(2, 'OverhandThrow'),
  aim: ual(1, 'Pistol_Aim_Neutral'), aimUp: ual(1, 'Pistol_Aim_Up'), aimDown: ual(1, 'Pistol_Aim_Down'), shoot: ual(1, 'Pistol_Shoot'), pickup: ual(1, 'PickUp_Table'), interact: ual(1, 'Interact'), push: ual(1, 'Push_Loop', L),
  wave_m: rb('m_wave_01', S), wave_f: rb('f_wave_01', { ...S, from: 0.4, to: 3.6 }), talk1_m: rb('m_gestic_talk_neutral_01', { ...L, ...S, from: 0.5, to: 11.5 }), talk1_f: rb('f_gestic_talk_neutral_01', { ...L, ...S, from: 0.5, to: 11.5 }), talk2_m: rb('m_gestic_talk_relaxed_01', { ...L, ...S, from: 0.5, to: 10.5 }), talk2_f: rb('f_gestic_talk_excited_01', { ...L, ...S, from: 0.5, to: 10.5 }), listen: rb('m_gestic_listen_accept_04', S),
  yell_m: rb('m_gestic_talk_angry_01', { ...L, fps: 20, from: 0.8, to: 9 }), yell_f: rb('f_gestic_talk_angry_01', { ...L, fps: 20, from: 0.8, to: 9 }), text: rb('m_cell_phone_textmessage', { ...L, ...S, from: 2.6, to: 14.6 }), call_m: rb('m_cell_phone_talk_01', { ...L, ...S, from: 4.2, to: 14.2 }), call_f: rb('f_cell_phone_talk_01', { ...L, ...S, from: 6, to: 16 }),
  cheer_m: rb('m_cheer_01', { ...L, fps: 20, from: 1.6, to: 9.8 }), cheer_f: rb('f_cheer_02', { ...L, fps: 20, from: 0.7, to: 8.6 }), clap_m: rb('m_claphands_01', { ...L, fps: 20, from: 0.6, to: 5.6 }), clap_f: rb('f_claphands_01', { ...L, fps: 20, from: 0.6, to: 6.4 }), laugh_m: rb('m_gestic_laugh_loud', { ...S, from: 0.3, to: 7 }), laugh_f: rb('f_gestic_laugh_loud', { ...S, from: 0.3, to: 6.5 }),
  dance1_m: rb('m_dancing_cool', { ...L, fps: 20, from: 0.6, to: 15.4 }), dance1_f: rb('f_dancing_cool', { ...L, fps: 20, from: 0.6, to: 15.4 }), dance2_f: rb('f_dancing_silly', { ...L, fps: 20, from: 0.6, to: 13 }), dance2_m: rb('m_dancing_silly', { ...L, fps: 20, from: 0.6, to: 13 }), drink: rb('m_drink_drinking', { ...S, from: 3, to: 10.9 }), cup: rb('m_drink_idle', { ...L, ...S, from: 0, to: 7 }),
  // after a tumble: brushing off, hands on the hips
  dust_m: rb('m_idle_dust_01', { ...S, from: 1.3, to: 3.8 }), dust_f: rb('f_idle_dust_01', { ...S, from: 1.3, to: 3.6 }), angry_m: rb('m_idle_angry_01', { ...S, from: 13.2, to: 18.2 }), angry_f: rb('f_idle_angry_01', { ...S, from: 8.7, to: 13.2 }),
  // seated
  sit_m: rb('m_sit_chair_idle_neutral_01', { ...L, ...S, from: 0, to: 12 }), sit_f: rb('f_sit_chair_idle_neutral_01', { ...L, ...S, from: 0, to: 12 }), sitDown: rb('m_sit_down_chair_01', { fps: 20 }), sitUp: rb('m_sit_stand_up_chair_01', { fps: 20 }), drive: ual(1, 'Driving_Loop', { ...L, ...S }),
};
