/**
 * GLSL ES 3.00 for the world (Tykes World T2.2). Three programs: the sky (a
 * full-screen gradient with stars), the scene (one indexed draw of the merged
 * buffer, flat-shaded and lit) and the particles (points moved on the GPU).
 *
 * `uState` is the nine vec4s laid out in renderState.ts; keep the two in step.
 */

/** Shared unpacking of uState, as #defines so every program reads it the same way. */
/** The moment, packed by renderState.ts; the last three of vec4 9 are live weather, filled by renderer.ts. */
const STATE = `
uniform vec4 uState[10];
#define S_TOP uState[0].rgb
#define S_STARS uState[0].a
#define S_HORIZON uState[1].rgb
#define S_GLOW uState[1].a
#define S_FOG uState[2].rgb
#define S_SUN_I uState[2].a
#define S_SUN_DIR uState[3].xyz
#define S_AMB_I uState[3].a
#define S_SUN_COLOR uState[4].rgb
#define S_SIGN uState[4].a
#define S_AMBIENT uState[5].rgb
#define S_LEAF uState[5].a
#define S_TURN uState[6].x
#define S_SNOW uState[6].y
#define S_BLOSSOM uState[6].z
#define S_MAILBOX uState[6].w
#define S_PAPERS uState[7].x
#define S_LAMP uState[7].y
#define S_DOOR uState[9].x
#define S_CLOUD uState[9].y
#define S_WET uState[9].z
#define S_WIND uState[9].w
#define S_DIRECT (S_SUN_I * (1.0 - 0.92 * S_CLOUD))
`

export const SKY_VERTEX = `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.999, 1.0);
}
`

/** The sky, with soft cloud drifting over it in live weather. */
export const SKY_FRAGMENT = `#version 300 es
precision highp float;

${STATE}

uniform float uTime;
uniform float uHorizon;
/** Which way the walk faces, the tangents of half the view's width and height, and how far the cloud has drifted. */
uniform vec4 uView;
in vec2 vUv;
out vec4 outColor;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float soft(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  float h = clamp((vUv.y - uHorizon) / max(1.0 - uHorizon, 0.05), 0.0, 1.0);
  vec3 color = mix(S_HORIZON, S_TOP, pow(h, 0.8));
  vec2 cell = floor(gl_FragCoord.xy / 2.0);
  float star = step(0.9975, hash(cell)) * S_STARS * smoothstep(0.35, 0.8, h);
  float twinkle = 0.65 + 0.35 * sin(uTime * 1.7 + hash(cell + 7.0) * 40.0);
  color += vec3(star * twinkle * 0.85);
  if (S_CLOUD > 0.0) {
    // A flat layer overhead, so it stays put as the walk turns and closes up toward the horizon.
    float across = uView.x + atan((vUv.x * 2.0 - 1.0) * uView.y);
    float rise = atan((vUv.y - uHorizon) * 2.0 * uView.z);
    vec2 p = vec2(sin(across), cos(across)) * 1.5 / (max(rise, 0.0) + 0.2) + vec2(uView.w, 0.35 * uView.w);
    float bank = 0.52 * soft(p) + 0.27 * soft(p * 2.1 + 4.7) + 0.14 * soft(p * 4.3 + 9.1) + 0.07 * soft(p * 8.9 + 2.3);
    float open = mix(0.68, -0.1, pow(S_CLOUD, 1.6));
    float cover = smoothstep(open, open + 0.24, bank);
    vec3 puff = mix(mix(S_HORIZON, S_TOP, 0.35 * h), vec3(0.99), min(1.0, 1.5 * S_SUN_I * (1.0 - S_CLOUD * S_CLOUD)));
    puff *= mix(1.0 - 0.05 * bank, 1.09 - 0.24 * bank, S_CLOUD * S_CLOUD);
    color = mix(color, puff, cover * min(1.0, 2.2 * S_CLOUD) * smoothstep(-0.02, 0.09, rise));
  }
  outColor = vec4(color, 1.0);
}
`

/** The yard, its breeze and the door that swings. */
export const SCENE_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec3 aColor;
layout(location = 3) in float aTag;
layout(location = 4) in float aVar;
uniform mat4 uViewProj;
uniform float uTime;
uniform vec2 uMotion;
uniform vec3 uEye;

${STATE}

uniform vec3 uDoorHinge;
out vec3 vColor;
out vec3 vNormal;
out vec3 vWorld;
out vec3 vRest;
out vec3 vRestNormal;
flat out float vTag;
flat out float vVar;
void main() {
  vec3 p = aPos;
  float coverage = 1.0;
  if (aTag == 30.0) coverage = max(S_BLOSSOM, 0.42 * S_LEAF * (1.0 - S_TURN));
  if (aTag == 31.0) coverage = S_LEAF * (1.0 - 0.7 * S_TURN) * (1.0 - S_BLOSSOM);
  if (aTag == 32.0) coverage = max(S_TURN, 0.46) * S_LEAF;
  if (aTag == 33.0) coverage = S_TURN * (1.0 - S_LEAF) * (1.0 - S_SNOW);
  if (aTag == 29.0) coverage = max(S_LEAF, S_TURN);
  if (aVar > coverage) p.y = -100.0;
  if (aTag == 1.0 || aTag == 12.0 || aTag == 21.0 ||
      (aTag >= 27.0 && aTag <= 34.0)) {
    float wave = sin(1.17 * uTime + p.x * 0.76 + p.z * 0.48);
    float breeze = uMotion.x * (1.0 - 0.9 * S_SNOW) * (0.72 * wave + 0.28 * sin(2.3 * uTime + p.z));
    float bend = 0.0;
    if (aTag <= 21.0) {
      bend = 0.066 * S_LEAF * smoothstep(1.6, 4.8, p.y) * breeze;
    } else if (aTag <= 32.0) {
      bend = 0.036 * smoothstep(0.035, 0.52, p.y) * breeze;
    } else if (aTag == 34.0) {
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
  }
  vec3 n = aNormal;
  // The door and the sign hanging on it swing together.
  if (abs(aTag - 11.0) < 0.05 || abs(aTag - 16.0) < 0.05 || abs(aTag - 20.0) < 0.05) {
    float a = S_DOOR * 1.25;
    float c = cos(a);
    float s = sin(a);
    vec3 d = p - uDoorHinge;
    p = uDoorHinge + vec3(d.x * c - d.z * s, d.y, d.x * s + d.z * c);
    n = vec3(n.x * c - n.z * s, n.y, n.x * s + n.z * c);
  }
  vColor = aColor;
  vNormal = n;
  vWorld = p;
  vRest = aPos;
  vRestNormal = aNormal;
  vTag = aTag;
  vVar = aVar;
  gl_Position = uViewProj * vec4(p, 1.0);
}
`

/** Paint, light, shade, glass, snow and rain. */
export const SCENE_FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler2DShadow;

${STATE}

uniform vec3 uEye;
uniform vec2 uFogRange;
uniform vec3 uCanopy[4];
uniform vec3 uBlossom;
uniform vec3 uMaple[2];
uniform vec3 uSnow;
uniform vec3 uWindowDark;
uniform vec4 uPorchLight;
uniform vec3 uSignOff;
uniform sampler2D uPhoto;
uniform float uHasPhoto;
uniform vec4 uPhotoRect;
uniform vec4 uPhotoUv;
uniform sampler2D uLetters;
uniform float uHasLetters;
uniform vec3 uLetterCenter[3];
uniform vec4 uLetterFrame[3];
uniform vec2 uLetterRow[3];
in vec3 vColor;
in vec3 vNormal;
in vec3 vWorld;
in vec3 vRest;
in vec3 vRestNormal;
flat in float vTag;
flat in float vVar;
out vec4 outColor;

uniform sampler2D uChalk;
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

float backpack(int i) {
  if (i == 0) return uState[7].z;
  if (i == 1) return uState[7].w;
  return uState[8][clamp(i - 2, 0, 3)];
}

void main() {
  int tag = int(floor(vTag + 0.001));
  vec3 facet = cross(dFdx(vWorld), dFdy(vWorld));
  vec3 base = vColor;
  // How much of this spot is under lying snow, which rain does not darken.
  float lying = tag == 2 || tag == 13 || tag == 14 ? 1.0 : 0.0;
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
  if (tag >= 22 && tag <= 29) {
    vec3 grain = fract(floor(ground.xyx * 48.0) * 0.1031);
    grain += dot(grain, grain.yzx + 33.33);
    float fleck = fract((grain.x + grain.y) * grain.z);
    float cold = max(S_TURN, 1.0 - S_LEAF);
    if (tag == 22) {
      float stripe = smoothstep(-0.3, 0.3, cos((ground.y - 4.9) * 2.856));
      float lawnEdge = smoothstep(-7.05, -5.0, ground.x);
      vec3 mown = base * vec3(0.87,0.92,0.84) * (1.0 - stripe * 0.105 + fleck * 0.045);
      base = mix(base, mix(mown, uCanopy[1], 0.21 * cold), lawnEdge);
    }
    if (tag == 23) base *= 0.81 + fleck * 0.34;
    if (tag == 24) base *= (0.88 + fleck * 0.07 + 0.05 * vVar) * mix(0.54, 1.0, smoothstep(0.055,0.085,vWorld.y));
    if (tag == 25) base *= 0.92 + 0.1 * fleck;
    if (tag == 28 || tag == 27) {
      base = mix(base, uCanopy[1], cold * (0.46 + 0.24 * vVar));
    }
    if (tag != 24 && tag != 25 && S_SNOW > 0.0) {
      float melt = 0.12 + 0.67 * smoothstep(0.2,4.5,abs(ground.y - 4.6));
      float patchiness = 0.07 * sin(ground.x * 3.2 + ground.y) + 0.035 * sin(ground.y * 6.1) + fleck * 0.03;
      float depth = smoothstep(melt + patchiness - 0.05, melt + patchiness + 0.05, S_SNOW);
      if (tag == 27 && vWorld.y < 0.16 * depth) discard;
      if (tag <= 26) base = mix(base, uSnow, depth);
      lying = depth;
    }
  }
  float emissive = 0.0;
  float dusk = uPorchLight.w * (1.0 - smoothstep(0.0, 0.5, S_SUN_I));

  if (tag == 1) {
    float shown = max(S_LEAF, S_BLOSSOM * 0.7);
    if (vVar > shown) discard;
    base = mix(uCanopy[0], vColor, S_TURN) * (0.9 + 0.2 * fract(vVar * 13.7));
    if (vVar > S_LEAF) base = uBlossom;
    else base = mix(base, uBlossom, S_BLOSSOM * 0.35 * step(0.6, fract(vVar * 7.0)));
  } else if (tag == 12) {
    if (vVar > S_LEAF) discard;
    base = mix(vColor, uMaple[1], S_TURN) * (0.9 + 0.2 * fract(vVar * 13.7));
    base = mix(base, uMaple[0], (1.0 - S_LEAF) * 0.7);
  } else if (tag == 2 || tag == 13 || tag == 14) {
    if (S_SNOW <= 0.0) discard;
    vec2 p = vWorld.xz;
    float ripple = sin(p.x * 0.83 + sin(p.y)) * 0.09 + sin(p.x * 2.1 - p.y * 0.7) * 0.035;
    float melt = 0.44 + 0.24 * sin(p.x * 0.36 + p.y * 0.65);
    if (tag == 13) melt = 0.12 + 0.70 * smoothstep(0.2, 4.5, abs(p.y - 4.6));
    if (tag == 14) melt = 0.82 - 0.66 * smoothstep(0.2, 4.2, abs(p.y));
    if (S_SNOW < melt + ripple) discard;
    base = uSnow;
  } else if (tag == 18) {
    // The lamp: a bright heart behind amber glass, plain frosted glass by day.
    vec3 fromHeart = vWorld - (uPorchLight.xyz - vec3(0.0, 0.015, 0.0));
    float heart = 1.0 - smoothstep(0.02, 0.13, length(fromHeart * vec3(1.0, 0.62, 1.0)));
    base = mix(base * vec3(0.93, 0.95, 0.97), mix(vec3(1.0, 0.72, 0.36), vec3(1.0, 0.97, 0.86), heart), dusk);
    emissive = dusk;
  } else if (tag == 11) {
    base *= 0.98;
  } else if (tag == 3) {
    base = mix(uWindowDark, vColor, S_GLOW);
    emissive = S_GLOW * 0.85;
  } else if (tag == 4) {
    base = mix(uSignOff, vColor, S_SIGN);
    emissive = S_SIGN * 0.5;
  } else if (tag == 15 || tag == 16 || tag == 17) {
    // The yard sign (15), the door sign (16) and the builder's sign (17):
    // words from the lettering texture, mapped in each face's own frame
    // before the door swings.
    int i = tag - 15;
    vec4 frame = uLetterFrame[i];
    vec3 facing = vec3(frame.y, 0.0, frame.x);
    if (uHasLetters > 0.5 && dot(vRestNormal, facing) > 0.9) {
      vec3 d = vRest - uLetterCenter[i];
      vec2 uv = vec2(dot(d, vec3(frame.x, 0.0, -frame.y)) / frame.z, d.y / frame.w) + 0.5;
      if (uv.x >= 0.0 && uv.x <= 1.0 && uv.y >= 0.0 && uv.y <= 1.0) {
        vec4 ink = texture(uLetters, vec2(uv.x, uLetterRow[i].x + uv.y * uLetterRow[i].y));
        base = base * (1.0 - ink.a) + ink.rgb;
      }
    }
    emissive = 0.15;
  } else if (tag == 5) {
    outColor = vec4(0.06, 0.08, 0.12, 0.22 * mix(0.35 + 0.65 * S_SUN_I, 0.3, uShadowStrength));
    return;
  } else if (tag == 6) {
    if (backpack(int(floor((vTag - 6.0) * 10.0 + 0.5))) < 0.5) discard;
  } else if (tag == 7) {
    if (S_PAPERS < 0.5) discard;
  } else if (tag == 8) {
    if (S_MAILBOX < 0.5) discard;
  } else if (tag == 10) {
    if (uHasPhoto > 0.5 && vNormal.z > 0.9) {
      vec2 uv = (vWorld.xy - uPhotoRect.xy) / (uPhotoRect.zw - uPhotoRect.xy);
      base = texture(uPhoto, uv * uPhotoUv.xy + uPhotoUv.zw).rgb;
      emissive = 0.25;
    }
  } else if (tag == 9) {
    base = mix(vColor * 0.55, vColor, S_LAMP);
    emissive = S_LAMP * 0.8;
  }

  vec3 n = normalize(vNormal);
  if ((tag == 1 || tag == 12) && dot(facet, facet) > 0.0) {
    n = normalize(n + 0.82 * normalize(facet));
  }
  float hemi = 0.6 + 0.4 * (n.y * 0.5 + 0.5);
  vec3 sunward = normalize(S_SUN_DIR);
  float facingSun = max(dot(n, sunward), 0.0);
  float sun = facingSun > 0.0 && S_SUN_I > 0.0 ? sunReaching(vWorld, n, facingSun) : 0.0;
  // Rain wets what faces up, is not under snow, and is not under the roof, the carport or the awning.
  float soaked = 0.0;
  bool planted = tag == 1 || tag == 12 || (tag >= 22 && tag != 24 && tag <= 33)
    || vWorld.y < 0.002 || vWorld.z < -16.0;
  if (S_WET > 0.0 && tag != 5) {
    bool roofed = vWorld.y < 2.5 && vWorld.x > -7.2 && vWorld.x < 10.2;
    soaked = S_WET * smoothstep(0.55, 0.95, n.y) * (1.0 - lying) * (roofed ? smoothstep(3.9, 4.7, vWorld.z) : 1.0);
    base *= 1.0 - soaked * (planted ? 0.15 : 0.36);
  }
  // Open sky fills the shade, a touch cooler and stronger the brighter the day.
  vec3 light = S_AMBIENT * S_AMB_I * hemi * mix(vec3(1.0), vec3(1.11, 1.14, 1.19), S_SUN_I) + S_SUN_COLOR * S_DIRECT * facingSun * sun;
  // Under cloud the whole sky is the lamp: softer, not dark.
  light = mix(light, vec3(dot(light, vec3(0.2126, 0.7152, 0.0722))) * vec3(1.02, 1.0, 0.985), 0.72 * S_CLOUD * S_SUN_I) * (1.0 + 0.42 * S_CLOUD * S_SUN_I);
  // The sunlit ground throws warm light back up under eaves and awnings.
  light += S_SUN_COLOR * S_DIRECT * max(sunward.y, 0.0) * vec3(0.36, 0.32, 0.25) * (0.55 - 0.45 * n.y);
  vec3 toEye = normalize(uEye - vWorld);
  if (tag == 12) {
    float rim = pow(max(dot(-sunward, toEye), 0.0), 3.0);
    light += vec3(0.55, 0.18, 0.08) * rim * S_DIRECT;
  }
  float polish = tag == 20 ? 1.0 : tag == 19 ? 0.35 : tag == 3 ? 0.3 : 0.0;
  if (soaked > 0.0 && !planted) {
    // Shallow puddles: some of the paving shines, the rest is only dark.
    float puddle = smoothstep(-0.25, 0.45, sin(vWorld.x * 1.9 + 1.3 * sin(vWorld.z * 1.4)) * sin(vWorld.z * 2.3 + 0.9 * sin(vWorld.x * 1.1)));
    polish = max(polish, soaked * (0.28 + 0.62 * puddle));
  }
  vec3 glint = vec3(0.0);
  if (polish > 0.0) {
    glint += S_SUN_COLOR * S_DIRECT * sun * pow(max(dot(n, normalize(sunward + toEye)), 0.0), 28.0);
  }
  // Light the painted surface, including its ink, from a fixed point on the wall.
  if (dusk > 0.0) {
    vec3 towardLamp = uPorchLight.xyz - vWorld;
    float dist2 = dot(towardLamp, towardLamp);
    float falloff = 1.0 - smoothstep(0.04, 3.24, dist2);
    float facing = max(0.0, dot(n, towardLamp) * inversesqrt(max(dist2, 0.001)));
    // The lantern's roof keeps its light off the wall straight above it.
    float under = 1.0 - 0.65 * smoothstep(0.45, 0.95, -towardLamp.y * inversesqrt(max(dist2, 0.001)));
    light += vec3(1.0, 0.88, 0.68) * dusk * falloff * under * (0.90 + 0.6 * facing);
    glint += vec3(1.0, 0.85, 0.6) * dusk * falloff * under * pow(max(dot(n, normalize(towardLamp * inversesqrt(max(dist2, 0.001)) + toEye)), 0.0), 28.0);
  }
  vec3 color = mix(base * light, base, emissive);
  if (tag == 34 || tag == 10) {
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
  } else if (tag == 35) {
    float pool = 1.0 - smoothstep(0.15, 1.8, distance(vWorld, vec3(-0.6, 1.8, 2.65)));
    color = base * vec3(1.1, 0.91, 0.68) * (0.73 + 0.36 * pool) * (0.8 + 0.2 * abs(n.z));
  }
  // The puffs of a fair day melt into a gray one.
  if (tag == 0 && vWorld.y > 8.0 && vWorld.z < -18.0) color = mix(color, mix(S_HORIZON, S_TOP, 0.45), min(1.0, 1.5 * S_CLOUD));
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
  float fog = clamp((distance(vWorld, uEye) - uFogRange.x) / (uFogRange.y - uFogRange.x), 0.0, 1.0);
  outColor = vec4(mix(color, S_FOG, fog * 0.85), 1.0);
}
`

/** The same yard as the sun sees it, for the shadow map. Keep its movement and seasonal cuts in step with SCENE_VERTEX. */
export const SHADOW_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec3 aColor;
layout(location = 3) in float aTag;
layout(location = 4) in float aVar;
uniform mat4 uViewProj;
uniform float uTime;

${STATE}

uniform vec3 uDoorHinge;
out vec3 vColor;
out vec3 vNormal;
out vec3 vWorld;
out vec3 vRest;
out vec3 vRestNormal;
flat out float vTag;
flat out float vVar;
void main() {
  vec3 p = aPos;
  float coverage = 1.0;
  if (aTag == 30.0) coverage = max(S_BLOSSOM, 0.42 * S_LEAF * (1.0 - S_TURN));
  if (aTag == 31.0) coverage = S_LEAF * (1.0 - 0.7 * S_TURN) * (1.0 - S_BLOSSOM);
  if (aTag == 32.0) coverage = max(S_TURN, 0.46) * S_LEAF;
  if (aTag == 33.0) coverage = S_TURN * (1.0 - S_LEAF) * (1.0 - S_SNOW);
  if (aTag == 29.0) coverage = max(S_LEAF, S_TURN);
  if (aVar > coverage) p.y = -100.0;
  if (abs(aTag - 1.0) < 0.05) {
    float lift = max(p.y - 1.5, 0.0);
    float w = sin(0.0 + p.x * 0.8 + aVar * 6.2831) * 0.035 * lift;
    p.x += w;
    p.z += w * 0.6;
  }
  vec3 n = aNormal;
  // The door and the sign hanging on it swing together.
  if (abs(aTag - 11.0) < 0.05 || abs(aTag - 16.0) < 0.05 || abs(aTag - 20.0) < 0.05) {
    float a = S_DOOR * 1.25;
    float c = cos(a);
    float s = sin(a);
    vec3 d = p - uDoorHinge;
    p = uDoorHinge + vec3(d.x * c - d.z * s, d.y, d.x * s + d.z * c);
    n = vec3(n.x * c - n.z * s, n.y, n.x * s + n.z * c);
  }
  vColor = aColor;
  vNormal = n;
  vWorld = p;
  vRest = aPos;
  vRestNormal = aNormal;
  vTag = aTag;
  vVar = aVar;
  gl_Position = uViewProj * vec4(p, 1.0);
  int tag = int(floor(aTag + 0.001));
  bool gone = tag == 2 || tag == 5 || tag == 13 || tag == 14
    || (tag == 1 && aVar > max(S_LEAF, S_BLOSSOM * 0.7))
    || (tag == 12 && aVar > S_LEAF)
    || (tag == 8 && S_MAILBOX < 0.5);
  if (gone) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
`

export const SHADOW_FRAGMENT = `#version 300 es
precision mediump float;
void main() {}
`

/** Seasonal particles, string-light bulbs, and the rain and snow of live weather. */
export const PARTICLE_VERTEX = `#version 300 es
precision highp float;

${STATE}

layout(location = 0) in vec3 aPos;
layout(location = 1) in float aPhase;
layout(location = 2) in float aSpeed;
layout(location = 3) in float aSize;
layout(location = 4) in float aColor;
uniform mat4 uViewProj;
uniform float uTime;
uniform int uKind;
uniform vec3 uMin;
uniform vec3 uMax;
uniform float uPixelScale;
uniform vec3 uColors[6];
uniform vec3 uEye;
uniform vec2 uViewport;
uniform vec4 uPorchLight;
/** Which way a streak runs on screen, its length and its width, in pixels. */
out vec4 vStreak;
out vec3 vColor;
out float vAlpha;
out float vBulb;
void main() {
  vec3 p = aPos;
  float t = uTime;
  float turn = aPhase * 6.2831;
  vBulb = 0.0;
  vStreak = vec4(0.0);
  if (uKind >= 6) {
    bool rain = uKind == 6;
    vec3 room = uMax - uMin;
    float speed = rain ? 7.0 + 6.0 * aSpeed : 0.45 + 1.1 * aSpeed;
    float lean = S_WIND * (rain ? 0.38 : 1.3);
    p.y = uMax.y - mod((uMax.y - aPos.y) + speed * t, room.y);
    // Wind changes how far a drop has leaned, never how fast its clock runs.
    p.x += lean * (0.5 * room.y - p.y);
    if (!rain) p.xz += vec2(sin(t * speed * 1.7 + turn), 0.7 * cos(t * speed * 1.3 + turn)) * 0.16;
    p.xz = uMin.xz + mod(p.xz - uMin.xz, room.xz);
    bool roofed = p.y < 3.8 && p.z < 4.25 && p.z > -4.3 && p.x > -7.3 && p.x < 10.3;
    bool awning = p.y < 2.5 && p.z < 5.2 && p.x > -1.8 && p.x < 0.6;
    float away = distance(p, uEye);
    if (roofed || awning || away < 0.7) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 1.0;
      return;
    }
    vec2 edge = abs(p.xz - 0.5 * (uMin.xz + uMax.xz)) / (0.5 * room.xz);
    vAlpha = (1.0 - smoothstep(0.7, 1.0, max(edge.x, edge.y))) * smoothstep(0.7, 1.8, away);
    // Falling things near the lantern catch its light after dark.
    vec3 fromLamp = p - uPorchLight.xyz;
    float lamp = uPorchLight.w * (1.0 - smoothstep(0.0, 0.5, S_SUN_I)) * (1.0 - smoothstep(0.1, 4.0, dot(fromLamp, fromLamp)));
    vec4 head = uViewProj * vec4(p, 1.0);
    if (!rain) {
      gl_Position = head;
      gl_PointSize = max(2.0, 1.3 * aSize * uPixelScale / max(head.w, 0.1));
      vColor = uColors[0] * mix(0.66, 1.0, S_SUN_I) + vec3(0.3, 0.22, 0.1) * lamp;
      vAlpha *= 0.92;
      return;
    }
    vec4 tail = uViewProj * vec4(p + normalize(vec3(-lean, 1.0, 0.0)) * (0.3 + 0.7 * aSpeed), 1.0);
    vec2 run = (tail.xy / max(tail.w, 0.1) - head.xy / max(head.w, 0.1)) * 0.5 * uViewport;
    float len = clamp(length(run), 3.0, 110.0);
    gl_Position = 0.5 * (head + tail);
    gl_PointSize = len;
    vStreak = vec4(run / max(length(run), 0.001), len, clamp(0.011 * uPixelScale / max(head.w, 0.1), 0.9, 3.0));
    vColor = mix(S_HORIZON, vec3(1.0), 0.25 + 0.35 * S_SUN_I) + vec3(0.5, 0.38, 0.2) * lamp;
    vAlpha *= 0.5 + 0.3 * lamp;
    return;
  }
  if (uKind == 5) {
    // A string-light bulb: it stays put, twinkles on its own beat, and
    // glows bigger and stronger as the sun goes.
    float dusk = 1.0 - S_SUN_I;
    float on = smoothstep(-0.35, 0.75, sin(t * aSpeed + turn));
    vec4 clip = uViewProj * vec4(p, 1.0);
    gl_Position = clip;
    gl_PointSize = max(2.0, aSize * (1.0 + 0.9 * dusk) * (0.8 + 0.25 * on) * uPixelScale / max(clip.w, 0.1));
    vColor = uColors[int(clamp(aColor, 0.0, 5.0))] * (0.75 + 0.45 * on);
    vAlpha = mix(0.5, 1.0, on);
    vBulb = 0.5 + 0.5 * dusk;
    return;
  }
  if (uKind <= 2) {
    float span = max(uMax.y - uMin.y, 0.001);
    p.y = uMax.y - mod((uMax.y - aPos.y) + aSpeed * t, span);
    float sway = uKind == 2 ? 0.15 : 0.45;
    p.x += sin(t * aSpeed * 2.3 + turn) * sway;
    p.z += cos(t * aSpeed * 1.7 + turn) * sway * 0.6;
    p.x += S_WIND * 0.55 * (0.5 * (uMax.y + uMin.y) - p.y);
  } else {
    p += vec3(sin(t * aSpeed + turn), sin(t * aSpeed * 0.7 + turn * 0.5) * 0.5, cos(t * aSpeed * 0.9 + turn * 0.7)) * 0.4;
  }
  vec4 clip = uViewProj * vec4(p, 1.0);
  gl_Position = clip;
  gl_PointSize = max(1.0, aSize * uPixelScale / max(clip.w, 0.1));
  vColor = uColors[int(clamp(aColor, 0.0, 5.0))];
  if (uKind == 4) vAlpha = smoothstep(0.2, 1.0, sin(t * aSpeed * 3.0 + turn) * 0.5 + 0.5);
  else if (uKind == 3) vAlpha = 0.35 * S_SUN_I;
  else vAlpha = 0.9;
}
`

export const PARTICLE_FRAGMENT = `#version 300 es
precision highp float;
in vec3 vColor;
in float vAlpha;
in float vBulb;
in vec4 vStreak;
out vec4 outColor;
void main() {
  if (vStreak.z > 0.0) {
    vec2 q = (gl_PointCoord - 0.5) * vec2(vStreak.z, -vStreak.z);
    float side = abs(q.x * vStreak.y - q.y * vStreak.x);
    float along = abs(dot(q, vStreak.xy)) / vStreak.z;
    float ink = (1.0 - smoothstep(0.5 * vStreak.w, 0.5 * vStreak.w + 0.9, side)) * smoothstep(0.5, 0.25, along);
    if (ink < 0.01) discard;
    outColor = vec4(vColor, vAlpha * ink);
    return;
  }
  float d = length(gl_PointCoord - 0.5);
  if (d > 0.5) discard;
  if (vBulb > 0.0) {
    // A bright core in a soft halo; the halo grows with the dusk.
    float core = smoothstep(0.24, 0.1, d);
    float halo = smoothstep(0.5, 0.18, d) * vBulb;
    outColor = vec4(mix(vColor, vec3(1.0), core * 0.35), vAlpha * max(core, halo * 0.75));
    return;
  }
  outColor = vec4(vColor, vAlpha * smoothstep(0.5, 0.25, d));
}
`

/** The particle program's kinds for falling rain and live snow, after the seasonal kinds and the bulbs. */
export const RAIN_KIND = 6
export const FLAKE_KIND = 7
