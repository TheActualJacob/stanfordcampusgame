import * as THREE from 'three';

type Shader = { vertexShader: string; fragmentShader: string };

/**
 * Cheaper lighting for the ground and its grass, which fill half the screen. Haze and cloud shadow change so slowly that the vertices, at most a few metres apart, can carry them; and what is rough needs no mirror image of the sky.
 * `soft` keeps the sun shadows' width search; blades are too thin to show it. Everything hooks into env's shader chunks (src/render/chunks.ts). A hook that is no longer found leaves that part at full cost, and looks the same.
 */
export function lean(s: Shader, soft: boolean): void {
  const C = THREE.ShaderChunk as unknown as Record<string, string>; if (!C.common.includes('vec4 frAir(')) return;
  const pars = '#ifdef USE_FOG\nvarying vec3 vGAir; varying vec3 vGThru; varying float vGCloud;\n#endif\n';
  s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${pars}`).replace('#include <fog_vertex>', '#include <fog_vertex>\n#ifdef USE_FOG\n vGCloud = 1.; { vec3 gT = vec3(1.); vGAir = frAir(cameraPosition, vFogRel, gT).rgb; vGThru = gT; vGCloud = frCloudShadow(cameraPosition + vFogRel); }\n#endif');
  let shadow = C.shadowmap_pars_fragment.replace('* frCloudShadow( P )', '\n#ifdef USE_FOG\n* vGCloud\n#else\n* frCloudShadow( P )\n#endif\n');
  if (!soft) shadow = shadow.replace('if ( info.w > 0. ) {', 'if ( false ) {').replace(/min\( \d+, int\( uEnv\[12\]\.w \) \)/, 'min( 4, int( uEnv[12].w ) )');
  const glossy = 'getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );';
  s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${pars}`).replace('#include <shadowmap_pars_fragment>', () => shadow)
    .replace('#include <lights_fragment_maps>', () => C.lights_fragment_maps.replace(`vec3 iblRadiance = ${glossy}`, `vec3 iblRadiance; if ( material.roughness > .7 ) iblRadiance = iblIrradiance * RECIPROCAL_PI; else iblRadiance = ${glossy}`))
    .replace('#include <fog_fragment>', '#ifdef USE_FOG\n gl_FragColor.rgb = gl_FragColor.rgb * vGThru + vGAir * FR_FOG_ALPHA;\n#endif');
}
