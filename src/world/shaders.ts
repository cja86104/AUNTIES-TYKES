/**
 * GLSL ES 3.00 for the world (Tykes World T2.2). Three programs: the sky (a
 * full-screen gradient with stars), the scene (one indexed draw of the merged
 * buffer, flat-shaded and lit) and the particles (points moved on the GPU).
 *
 * `uState` is the nine vec4s laid out in renderState.ts; keep the two in step.
 */

/** Shared unpacking of uState, as #defines so every program reads it the same way. */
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
`

export const SKY_VERTEX = `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.999, 1.0);
}
`

export const SKY_FRAGMENT = `#version 300 es
precision highp float;
${STATE}
uniform float uTime;
uniform float uHorizon;
in vec2 vUv;
out vec4 outColor;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  float h = clamp((vUv.y - uHorizon) / max(1.0 - uHorizon, 0.05), 0.0, 1.0);
  vec3 color = mix(S_HORIZON, S_TOP, pow(h, 0.8));
  vec2 cell = floor(gl_FragCoord.xy / 2.0);
  float star = step(0.9975, hash(cell)) * S_STARS * smoothstep(0.35, 0.8, h);
  float twinkle = 0.65 + 0.35 * sin(uTime * 1.7 + hash(cell + 7.0) * 40.0);
  color += vec3(star * twinkle * 0.85);
  outColor = vec4(color, 1.0);
}
`

export const SCENE_VERTEX = `#version 300 es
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
  if (abs(aTag - 1.0) < 0.05) {
    float lift = max(p.y - 1.5, 0.0);
    float w = sin(uTime * 0.9 + p.x * 0.8 + aVar * 6.2831) * 0.035 * lift;
    p.x += w;
    p.z += w * 0.6;
  }
  vec3 n = aNormal;
  // The door and the sign hanging on it swing together.
  if (abs(aTag - 11.0) < 0.05 || abs(aTag - 16.0) < 0.05) {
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

export const SCENE_FRAGMENT = `#version 300 es
precision highp float;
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
uniform sampler2D uSignText;
uniform float uHasSignText;
uniform vec4 uSignRect;
uniform vec3 uSignInk;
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

float backpack(int i) {
  if (i == 0) return uState[7].z;
  if (i == 1) return uState[7].w;
  return uState[8][clamp(i - 2, 0, 3)];
}

void main() {
  int tag = int(floor(vTag + 0.001));
  vec3 base = vColor;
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
    emissive = dusk;
  } else if (tag == 11) {
    base *= mix(0.98, 0.60, smoothstep(1.45, 2.25, vWorld.y));
  } else if (tag == 3) {
    base = mix(uWindowDark, vColor, S_GLOW);
    emissive = S_GLOW * 0.85;
  } else if (tag == 4) {
    base = mix(uSignOff, vColor, S_SIGN);
    emissive = S_SIGN * 0.5;
    if (uHasSignText > 0.5 && vNormal.z > 0.9) {
      vec2 uv = (vWorld.xy - uSignRect.xy) / (uSignRect.zw - uSignRect.xy);
      if (uv.x >= 0.0 && uv.x <= 1.0 && uv.y >= 0.0 && uv.y <= 1.0) {
        float row = S_SIGN > 0.75 ? 0.5 : 0.0;
        float ink = texture(uSignText, vec2(uv.x, row + uv.y * 0.5)).a;
        base = mix(base, uSignInk, ink);
      }
    }
  } else if (tag == 15 || tag == 16 || tag == 17) {
    // The yard sign (15), the door sign (16) and the builder's sign (17):
    // words from the lettering texture, mapped in each face's own frame
    // before the door swings.
    int i = tag - 15;
    if (tag == 16) base *= mix(0.98, 0.60, smoothstep(1.45, 2.25, vRest.y));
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
    outColor = vec4(0.06, 0.08, 0.12, 0.22 * (0.35 + 0.65 * S_SUN_I));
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
  float hemi = 0.6 + 0.4 * (n.y * 0.5 + 0.5);
  vec3 light = S_AMBIENT * S_AMB_I * hemi + S_SUN_COLOR * S_SUN_I * max(dot(n, normalize(S_SUN_DIR)), 0.0);
  // Light the painted surface, including its ink, from a fixed point on the wall.
  if (dusk > 0.0) {
    vec3 towardLamp = uPorchLight.xyz - vWorld;
    float dist2 = dot(towardLamp, towardLamp);
    float falloff = 1.0 - smoothstep(0.04, 3.24, dist2);
    float facing = max(0.0, dot(n, towardLamp) * inversesqrt(max(dist2, 0.001)));
    light += vec3(1.0, 0.91, 0.75) * dusk * falloff * (0.95 + 0.6 * facing);
  }
  vec3 color = mix(base * light, base, emissive);
  float fog = clamp((distance(vWorld, uEye) - uFogRange.x) / (uFogRange.y - uFogRange.x), 0.0, 1.0);
  outColor = vec4(mix(color, S_FOG, fog * 0.85), 1.0);
}
`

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
out vec3 vColor;
out float vAlpha;
out float vBulb;
void main() {
  vec3 p = aPos;
  float t = uTime;
  float turn = aPhase * 6.2831;
  vBulb = 0.0;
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
out vec4 outColor;
void main() {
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
