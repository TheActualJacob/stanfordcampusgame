import * as THREE from 'three';

type Shader = { vertexShader: string; fragmentShader: string };

/** Diffuse light only, with the few percent of a dull surface's reflection as a constant. */
function matteLight(always: boolean): string {
  const at = 'const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight', pass = 'geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight', shiny = (call: string) => (always ? '' : `if ( material.roughness < .7 ) { ${call}; return; }`);
  return /* glsl */`
void gMatteDirect( const in IncidentLight l, ${at} ) { ${shiny(`RE_Direct_Physical( l, ${pass} )`)} reflectedLight.directDiffuse += saturate( dot( geometryNormal, l.direction ) ) * l.color * ( BRDF_Lambert( material.diffuseContribution ) * .96 ); }
void gMatteDiffuse( const in vec3 irradiance, ${at} ) { ${shiny(`RE_IndirectDiffuse_Physical( irradiance, ${pass} )`)} reflectedLight.indirectDiffuse += irradiance * ( BRDF_Lambert( material.diffuseContribution ) * .96 ); }
void gMatteSpecular( const in vec3 radiance, const in vec3 irradiance, const in vec3 clearcoatRadiance, ${at} ) { ${shiny(`RE_IndirectSpecular_Physical( radiance, irradiance, clearcoatRadiance, ${pass} )`)} vec3 e = irradiance * RECIPROCAL_PI; reflectedLight.indirectDiffuse += e * material.diffuseContribution * .96; reflectedLight.indirectSpecular += e * .04; }
#undef RE_Direct
#undef RE_IndirectDiffuse
#undef RE_IndirectSpecular
#define RE_Direct gMatteDirect
#define RE_IndirectDiffuse gMatteDiffuse
#define RE_IndirectSpecular gMatteSpecular
`;
}

/**
 * Cheaper lighting for the ground and its grass, which fill half the screen. Haze and cloud shadow change so slowly that the vertices, at most a few metres apart, can carry them; and what is rough needs no mirror image of the sky.
 * `soft` keeps the sun shadows' width search; blades are too thin to show it. `matte` leaves out highlights where nothing would shine: always, or wherever the surface is rough, so that wet ground still does. Everything hooks into env's shader chunks (src/render/chunks.ts). A hook that is no longer found leaves that part at full cost, and looks the same.
 */
export function lean(s: Shader, { soft = true, matte = 'never' as 'never' | 'rough' | 'always' } = {}): void {
  const C = THREE.ShaderChunk as unknown as Record<string, string>; if (!C.common.includes('vec4 frAir(')) return;
  const pars = '#ifdef USE_FOG\nvarying vec3 vGAir; varying vec3 vGThru; varying float vGCloud;\n#endif\n';
  s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${pars}`).replace('#include <fog_vertex>', '#include <fog_vertex>\n#ifdef USE_FOG\n vGCloud = 1.; { vec3 gT = vec3(1.); vGAir = frAir(cameraPosition, vFogRel, gT).rgb; vGThru = gT; vGCloud = frCloudShadow(cameraPosition + vFogRel); }\n#endif');
  let shadow = C.shadowmap_pars_fragment.replace('* frCloudShadow( P )', '\n#ifdef USE_FOG\n* vGCloud\n#else\n* frCloudShadow( P )\n#endif\n');
  if (!soft) shadow = shadow.replace('if ( info.w > 0. ) {', 'if ( false ) {').replace(/min\( \d+, int\( uEnv\[12\]\.w \) \)/, 'min( 4, int( uEnv[12].w ) )');
  const glossy = 'getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );';
  s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${pars}`).replace('#include <shadowmap_pars_fragment>', () => shadow)
    .replace('#include <lights_fragment_maps>', () => C.lights_fragment_maps.replace(`vec3 iblRadiance = ${glossy}`, `vec3 iblRadiance; if ( material.roughness > .7 ) iblRadiance = iblIrradiance * RECIPROCAL_PI; else iblRadiance = ${glossy}`))
    .replace('#include <lights_physical_pars_fragment>', () => `#include <lights_physical_pars_fragment>\n${matte === 'never' ? '' : matteLight(matte === 'always')}`)
    .replace('#include <fog_fragment>', '#ifdef USE_FOG\n gl_FragColor.rgb = gl_FragColor.rgb * vGThru + vGAir * FR_FOG_ALPHA;\n#endif');
}
