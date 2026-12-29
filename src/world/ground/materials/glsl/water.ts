/** Lakes, pools, fountains and creeks. The vertex alpha is the depth (0..4 m); pools and fountains have one fixed depth, which is how they are told apart from lakes. */
export const WATER = /* glsl */`
  vec2 p = vG.xz, wind = uWind.xz; float depth = vColor.a * 4., flat_ = step(fwidth(vColor.a), 1e-5), pool = flat_ * step(abs(vColor.a * 255. - 96.), 1.), fount = flat_ * step(abs(vColor.a * 255. - 22.), 1.), lake = 1. - max(pool, fount);
  vec4 nB = texture(gNoise, p / 31. + uTime * .002), nC = texture(gNoise, p / 5.3 - uTime * .004); float t = uTime, gust = clamp(length(wind) * .16, .15, 1.);
  float s1 = mix(4.6, 2.2, max(pool, fount)); vec2 w1 = texture(gWaves, p / s1 + t * vec2(.045, .02)).rg * 2. - 1., w2 = texture(gWaves, p.yx / (s1 * .37) - t * vec2(.05, .07)).rg * 2. - 1., w3 = texture(gWaves, p / (s1 * 5.3) + t * vec2(-.012, .015)).rg * 2. - 1.;
  float calm = mix(smoothstep(.25, .75, nB.r) * .7 + .3, 1., max(pool, fount)), amp = lake * .16 * gust * calm + pool * .07 + fount * .3; vec2 n = (w1 + w2.yx * .6 + w3 * .8) * amp * smoothstep(420., 30., gDist) + gRipple(p) * 1.4;
  GMat m; m.n = n; m.h = .5; m.r = mix(.05, .16, smoothstep(30., 400., gDist)) + lake * .03;
  // light comes back from suspended matter: green-brown in the lake, blue from the pool's floor
  vec3 murk = vec3(.034, .043, .024) * mix(.8, 1.25, nB.g), clear = vec3(.02, .13, .16); m.c = mix(murk, clear, max(pool, fount * .5));
  vec3 V = normalize(cameraPosition - vG); vec3 N = normalize(vec3(n.x, 1., n.y)); float fres = .02 + .98 * pow(1. - max(0., dot(N, V)), 5.), path = depth / max(.25, V.y);
  alpha = mix(1. - exp(-path * mix(2.6, .32, max(pool, fount))), 1., fres * .85);
  // caustics seen on a pool's floor, a scum line and wet shore on the lake
  vec2 cu = p / 1.35; float c1 = texture(gWaves, cu + t * .06).b, c2 = texture(gWaves, cu.yx * 1.31 - t * .05).b, ca = pow(1. - abs(c1 + c2 - 1.) , 14.); m.c += pool * ca * vec3(.12, .22, .22) * smoothstep(60., 8., gDist); alpha = max(alpha, pool * ca * .4 * smoothstep(60., 8., gDist));
  float foam = lake * smoothstep(.16, .02, depth + (nC.b - .5) * .12 + sin(t * .7 + nB.b * 9.) * .015) * smoothstep(.25, .8, nC.r); m.c = mix(m.c, vec3(.3, .29, .23), foam * .6); m.r = mix(m.r, .7, foam); alpha = max(alpha * smoothstep(.0, .05, depth), foam * .55);`;
