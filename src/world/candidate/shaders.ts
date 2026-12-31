/**
 * The Yard upgrade's shaders (blueprint Phase 2). CANDIDATE ONLY.
 *
 * They are the live shaders (../shaders.ts) with named passages exchanged,
 * so a change to the live ones carries over, and a change that moves a
 * passage fails at once (tests/worldCandidateLight.test.ts) instead of
 * quietly dropping the new light.
 */
import { SCENE_FRAGMENT, SCENE_VERTEX } from '../shaders.ts'
import { CANDIDATE_TAG } from './tags.ts'

function exchange(source: string, changes: readonly (readonly [string, string])[]): string {
  return changes.reduce((text, [from, to]) => {
    const parts = text.split(from)
    if (parts.length !== 2) throw new Error(`The live shader has this passage ${parts.length - 1} times, not once: ${from.trim().slice(0, 80)}`)
    return parts.join(to)
  }, source)
}

const SWINGS = 'if (abs(aTag - 11.0) < 0.05 || abs(aTag - 16.0) < 0.05) {'

const VERTEX = exchange(SCENE_VERTEX, [
  // All vertices in one plant share a threshold. Cull whole flowers in both passes.
  ['  vec3 p = aPos;', `  vec3 p = aPos;
  float coverage = 1.0;
  if (aTag == ${CANDIDATE_TAG.spring}.0) coverage = max(S_BLOSSOM, 0.42 * S_LEAF * (1.0 - S_TURN));
  if (aTag == ${CANDIDATE_TAG.summer}.0) coverage = S_LEAF * (1.0 - 0.7 * S_TURN) * (1.0 - S_BLOSSOM);
  if (aTag == ${CANDIDATE_TAG.autumn}.0) coverage = max(S_TURN, 0.46) * S_LEAF;
  if (aTag == ${CANDIDATE_TAG.litter}.0) coverage = S_TURN * (1.0 - S_LEAF) * (1.0 - S_SNOW);
  if (aTag == ${CANDIDATE_TAG.seedHead}.0) coverage = max(S_LEAF, S_TURN);
  if (aVar > coverage) p.y = -100.0;`],
  [SWINGS, `if (abs(aTag - 11.0) < 0.05 || abs(aTag - 16.0) < 0.05 || abs(aTag - ${CANDIDATE_TAG.doorMetal}.0) < 0.05) {`],
])

// One breeze across neighboring fans. Keep the cached depth pass at rest.
export const LIT_VERTEX = exchange(VERTEX, [
  ['uniform float uTime;', 'uniform float uTime;\nuniform vec2 uMotion;\nuniform vec3 uEye;'],
  [SCENE_VERTEX.slice(SCENE_VERTEX.indexOf('  if (abs(aTag - 1.0)'), SCENE_VERTEX.indexOf('  vec3 n = aNormal;')).trimEnd(), `  if (aTag == 1.0 || aTag == 12.0 || aTag == ${CANDIDATE_TAG.mapleWood}.0 ||
      (aTag >= ${CANDIDATE_TAG.blade}.0 && aTag <= ${CANDIDATE_TAG.room}.0)) {
    float wave = sin(1.17 * uTime + p.x * 0.76 + p.z * 0.48);
    float breeze = uMotion.x * (1.0 - 0.9 * S_SNOW) * (0.72 * wave + 0.28 * sin(2.3 * uTime + p.z));
    float bend = 0.0;
    if (aTag <= ${CANDIDATE_TAG.mapleWood}.0) {
      bend = 0.066 * S_LEAF * smoothstep(1.6, 4.8, p.y) * breeze;
    } else if (aTag <= ${CANDIDATE_TAG.autumn}.0) {
      bend = 0.036 * smoothstep(0.035, 0.52, p.y) * breeze;
    } else if (aTag == ${CANDIDATE_TAG.room}.0) {
      // Only the folded cloth beneath the tieback. Both the rail and tie stay fixed.
      bool bay = abs(p.z - 3.993) < 0.044 && abs(abs(p.x - 3.2) - 1.39) < 0.115;
      bool nook = abs(p.z - 3.425) < 0.044 && abs(abs(p.x + 4.0) - 1.23) < 0.155;
      if (bay || nook) {
        float nearby = 1.0 - smoothstep(4.0, 10.0, distance(uEye, bay ? vec3(3.2,1.7,4.0) : vec3(-4.0,1.65,3.4)));
        float gust = max(0.0, uMotion.y) * nearby * S_LEAF * S_GLOW * smoothstep(0.0,0.2,S_SUN_I);
        bend = (0.008 + (bay ? 0.055 * gust : 0.0)) * breeze * (1.0 - smoothstep(1.1,1.55,p.y));
      }
    } else if (aVar == 27.0 / 256.0 && distance(p.xz, vec2(3.237,6.446)) < 0.12) {
      // One exported maple leaf lifts and settles back into the grass.
      float nearby = 1.0 - smoothstep(4.0,8.0,distance(uEye, vec3(3.237,0.032,6.446)));
      float lift = max(0.0,-uMotion.y) * nearby * S_TURN * (1.0 - S_SNOW) * smoothstep(0.0,0.1,S_SUN_I);
      p.y += lift * (0.22 + 0.06 * wave);
      bend = lift * (0.29 + 0.15 * breeze);
    }
    p.xz += vec2(bend, 0.45 * bend);
  }`],
])

/**
 * The same yard seen from the sun, depth only. What the season has taken away
 * (leaves, the mailbox flag) and what is only paint on the ground is moved
 * out of view, a whole triangle at a time, so nothing needs a discard.
 */
export const SHADOW_VERTEX = exchange(VERTEX, [
  [
    '  gl_Position = uViewProj * vec4(p, 1.0);',
    `  gl_Position = uViewProj * vec4(p, 1.0);
  int tag = int(floor(aTag + 0.001));
  bool gone = tag == 2 || tag == 5 || tag == 13 || tag == 14
    || (tag == 1 && aVar > max(S_LEAF, S_BLOSSOM * 0.7))
    || (tag == 12 && aVar > S_LEAF)
    || (tag == 8 && S_MAILBOX < 0.5);
  if (gone) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);`,
  ],
  // The map is kept between frames, so it holds the trees at rest.
  ['uTime * 0.9', '0.0'],
])

export const SHADOW_FRAGMENT = `#version 300 es
precision mediump float;
void main() {}
`

export const LIT_FRAGMENT = exchange(SCENE_FRAGMENT, [
  ['  vec3 base = vColor;', `  vec3 base = vColor;
  // Cut only the front siding and backing panels behind the existing frames.
  if (tag == 0 && vWorld.z >= 3.499 && vWorld.z < 3.562) {
    if (vWorld.z < 3.546 && abs(vWorld.x + 0.6) < 0.46 && abs(vWorld.y - 1.25) < 0.99) discard;
    if (abs(vWorld.x + 4.0) < 1.30 && abs(vWorld.y - 1.65) < 0.56) discard;
  }
  vec2 ground = vWorld.xz;
  if (tag == 0 && abs(vWorld.y - 0.0355) < 0.0001 && ground.x > 6.9 && ground.x < 10.1) {
    vec3 grit = fract(floor(ground.xyx * 135.0) * 0.1031);
    grit += dot(grit, grit.yzx + 33.33);
    float dust = fract((grit.x + grit.y) * grit.z);
    base *= 0.93 + 0.09 * dust;
    vec2 uv = (ground - vec2(6.9,6.45)) / 3.2;
    vec4 chalk = texture(uChalk, uv);
    float wear = uWear.x * 0.105;
    float pigment = (0.70 + 0.30 * dust) * (1.0 - wear) * smoothstep(wear - 0.42,wear + 0.04,dust);
    float dry = (1.0 - uWear.y) * (1.0 - S_SNOW) * S_LEAF * (1.0 - S_TURN);
    base = mix(base, chalk.rgb, chalk.a * pigment * dry);
  }
  if (tag == 13 && ground.x >= -7.05 && ground.x <= 6.9 && ground.y >= 3.5) discard;
  if (tag >= ${CANDIDATE_TAG.lawn} && tag <= ${CANDIDATE_TAG.seedHead}) {
    vec3 grain = fract(floor(ground.xyx * 48.0) * 0.1031);
    grain += dot(grain, grain.yzx + 33.33);
    float fleck = fract((grain.x + grain.y) * grain.z);
    float cold = max(S_TURN, 1.0 - S_LEAF);
    if (tag == ${CANDIDATE_TAG.lawn}) {
      float stripe = smoothstep(-0.3, 0.3, cos((ground.y - 4.9) * 2.856));
      float lawnEdge = smoothstep(-7.05, -5.0, ground.x);
      vec3 mown = base * vec3(0.87,0.92,0.84) * (1.0 - stripe * 0.105 + fleck * 0.045);
      base = mix(base, mix(mown, uCanopy[1], 0.21 * cold), lawnEdge);
    }
    if (tag == ${CANDIDATE_TAG.mulch}) base *= 0.81 + fleck * 0.34;
    if (tag == ${CANDIDATE_TAG.paver}) base *= (0.88 + fleck * 0.07 + 0.05 * vVar) * mix(0.54, 1.0, smoothstep(0.055,0.085,vWorld.y));
    if (tag == ${CANDIDATE_TAG.hedge}) base *= 0.92 + 0.1 * fleck;
    if (tag == ${CANDIDATE_TAG.stalk} || tag == ${CANDIDATE_TAG.blade}) {
      base = mix(base, uCanopy[1], cold * (0.46 + 0.24 * vVar));
    }
    if (tag != ${CANDIDATE_TAG.paver} && tag != ${CANDIDATE_TAG.hedge} && S_SNOW > 0.0) {
      float melt = 0.12 + 0.67 * smoothstep(0.2,4.5,abs(ground.y - 4.6));
      float patchiness = 0.07 * sin(ground.x * 3.2 + ground.y) + 0.035 * sin(ground.y * 6.1) + fleck * 0.03;
      float depth = smoothstep(melt + patchiness - 0.05, melt + patchiness + 0.05, S_SNOW);
      if (tag == ${CANDIDATE_TAG.blade} && vWorld.y < 0.16 * depth) discard;
      if (tag <= ${CANDIDATE_TAG.pebble}) base = mix(base, uSnow, depth);
    }
  }`],
  // Preserve facets on shared-vertex foliage without splitting every leaf into separate triangles.
  ['  int tag = int(floor(vTag + 0.001));', `  int tag = int(floor(vTag + 0.001));
  vec3 facet = cross(dFdx(vWorld), dFdy(vWorld));`],
  ['  vec3 n = normalize(vNormal);', `  vec3 n = normalize(vNormal);
  if ((tag == 1 || tag == 12) && dot(facet, facet) > 0.0) {
    n = normalize(n + 0.82 * normalize(facet));
  }`],
  ['precision highp float;\n', 'precision highp float;\nprecision highp sampler2DShadow;\n'],
  [
    'float backpack(int i) {',
    `uniform sampler2D uChalk;
uniform vec2 uWear;
uniform sampler2DShadow uShadow;
uniform mat4 uShadowMatrix;
uniform float uShadowStrength;
uniform float uShadowTexel;

// How much sun reaches this point: 1 in the open, 0 in full shade.
float sunReaching(vec3 world, vec3 n, float facing) {
  if (uShadowStrength <= 0.0) return 1.0;
  // Step off the surface, further where the sun only grazes it, so it does not shade itself.
  vec3 p = (uShadowMatrix * vec4(world + n * (0.012 + 0.03 * (1.0 - facing)), 1.0)).xyz * 0.5 + 0.5;
  if (any(lessThan(p, vec3(0.0))) || any(greaterThan(p, vec3(1.0)))) return 1.0;
  p.z -= 0.0004;
  // Eight smoothed looks round a small ring and one at its heart: a soft edge about four texels wide.
  float lit = texture(uShadow, p);
  for (int i = 0; i < 8; i += 1) {
    float a = float(i) * 2.399963 + 0.4;
    float r = i < 3 ? 0.9 : 2.0;
    lit += texture(uShadow, p + vec3(vec2(cos(a), sin(a)) * r * uShadowTexel, 0.0));
  }
  return mix(1.0, lit / 9.0, uShadowStrength);
}

float backpack(int i) {`,
  ],
  // The real awning shades the door now; the painted-on shade would double it and swing out with the door.
  ['    base *= mix(0.98, 0.60, smoothstep(1.45, 2.25, vWorld.y));\n', '    base *= 0.98;\n'],
  ['    if (tag == 16) base *= mix(0.98, 0.60, smoothstep(1.45, 2.25, vRest.y));\n', ''],
  [
    '    emissive = dusk;\n',
    `    // The lamp: a bright heart behind amber glass, plain frosted glass by day.
    vec3 fromHeart = vWorld - (uPorchLight.xyz - vec3(0.0, 0.015, 0.0));
    float heart = 1.0 - smoothstep(0.02, 0.13, length(fromHeart * vec3(1.0, 0.62, 1.0)));
    base = mix(base * vec3(0.93, 0.95, 0.97), mix(vec3(1.0, 0.72, 0.36), vec3(1.0, 0.97, 0.86), heart), dusk);
    emissive = dusk;
`,
  ],
  // Under real shade the drawn blob under each thing is only the soft contact beneath it.
  ['0.22 * (0.35 + 0.65 * S_SUN_I)', '0.22 * mix(0.35 + 0.65 * S_SUN_I, 0.3, uShadowStrength)'],
  [
    '  vec3 light = S_AMBIENT * S_AMB_I * hemi + S_SUN_COLOR * S_SUN_I * max(dot(n, normalize(S_SUN_DIR)), 0.0);\n',
    `  vec3 sunward = normalize(S_SUN_DIR);
  float facingSun = max(dot(n, sunward), 0.0);
  float sun = facingSun > 0.0 && S_SUN_I > 0.0 ? sunReaching(vWorld, n, facingSun) : 0.0;
  // Open sky fills the shade, a touch cooler and stronger the brighter the day.
  vec3 light = S_AMBIENT * S_AMB_I * hemi * mix(vec3(1.0), vec3(1.11, 1.14, 1.19), S_SUN_I) + S_SUN_COLOR * S_SUN_I * facingSun * sun;
  // The sunlit ground throws warm light back up under eaves and awnings.
  light += S_SUN_COLOR * S_SUN_I * max(sunward.y, 0.0) * vec3(0.36, 0.32, 0.25) * (0.55 - 0.45 * n.y);
  vec3 toEye = normalize(uEye - vWorld);
  if (tag == 12) {
    float rim = pow(max(dot(-sunward, toEye), 0.0), 3.0);
    light += vec3(0.55, 0.18, 0.08) * rim * S_SUN_I;
  }
  float polish = tag == ${CANDIDATE_TAG.doorMetal} ? 1.0 : tag == ${CANDIDATE_TAG.metal} ? 0.35 : tag == 3 ? 0.3 : 0.0;
  vec3 glint = vec3(0.0);
  if (polish > 0.0) {
    glint += S_SUN_COLOR * S_SUN_I * sun * pow(max(dot(n, normalize(sunward + toEye)), 0.0), 28.0);
  }
`,
  ],
  [
    '    light += vec3(1.0, 0.91, 0.75) * dusk * falloff * (0.95 + 0.6 * facing);\n',
    `    // The lantern's roof keeps its light off the wall straight above it.
    float under = 1.0 - 0.65 * smoothstep(0.45, 0.95, -towardLamp.y * inversesqrt(max(dist2, 0.001)));
    light += vec3(1.0, 0.88, 0.68) * dusk * falloff * under * (0.90 + 0.6 * facing);
    glint += vec3(1.0, 0.85, 0.6) * dusk * falloff * under * pow(max(dot(n, normalize(towardLamp * inversesqrt(max(dist2, 0.001)) + toEye)), 0.0), 28.0);
`,
  ],
  [
    '  vec3 color = mix(base * light, base, emissive);\n',
    `  vec3 color = mix(base * light, base, emissive);
  if (tag == ${CANDIDATE_TAG.room} || tag == 10) {
    // Project back onto the pane so the reflection moves separately from the books.
    float pane = vWorld.x < 0.0 ? 3.58 : 4.09;
    vec2 glass = vWorld.xy + toEye.xy * (pane - vWorld.z) / max(toEye.z, 0.05);
    float streak = 1.0 - smoothstep(0.01, 0.10, abs(glass.x - 0.36 * glass.y - (vWorld.x < 0.0 ? -5.3 : 3.3)));
    float edge = pow(1.0 - clamp(toEye.z, 0.0, 1.0), 3.0);
    vec3 sky = mix(S_HORIZON, S_TOP, smoothstep(1.0, 2.5, glass.y)) * S_AMB_I;
    vec3 unlit = uWindowDark * 0.35 + base * (0.07 + 0.56 * S_SUN_I);
    vec3 warm = base * vec3(1.12, 0.94, 0.71) + vec3(0.08, 0.04, 0.01);
    color = mix(unlit, warm, S_GLOW) * (0.79 + 0.21 * abs(n.z));
    color = mix(color, sky, 0.12 + edge * 0.42 + streak * 0.13);
  } else if (tag == ${CANDIDATE_TAG.entry}) {
    float pool = 1.0 - smoothstep(0.15, 1.8, distance(vWorld, vec3(-0.6, 1.8, 2.65)));
    color = base * vec3(1.1, 0.91, 0.68) * (0.73 + 0.36 * pool) * (0.8 + 0.2 * abs(n.z));
  }
  if (polish > 0.0) {
    // The sky in the glass and metal, strongest at a glancing angle: it covers the color, never tints it.
    float edge = pow(1.0 - max(dot(n, toEye), 0.0), 3.0) * (0.3 + 0.7 * S_SUN_I);
    color = mix(color, mix(S_HORIZON, S_TOP, clamp(reflect(-toEye, n).y, 0.0, 1.0)) * S_AMB_I, edge * polish * 0.6);
    color += glint * polish;
  }
  // Ease the brightest light in rather than cutting it off, so snow, siding and trim keep their edges.
  // All three channels shrink together: her window's amber stays amber.
  float peak = max(color.r, max(color.g, color.b));
  if (peak > 0.82) color *= (0.82 + 0.18 * (1.0 - exp(-(peak - 0.82) / 0.2))) / peak;
`,
  ],
])
