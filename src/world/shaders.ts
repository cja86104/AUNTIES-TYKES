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
/** Where the true horizon crosses the screen, 0 (bottom) to 1 (top); the gradient starts there. */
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
/** Where the front door is hinged (its left edge). */
uniform vec3 uDoorHinge;
out vec3 vColor;
out vec3 vNormal;
out vec3 vWorld;
flat out float vTag;
flat out float vVar;
void main() {
  vec3 p = aPos;
  // The canopy sways in a light breeze, more the higher it is.
  if (abs(aTag - 1.0) < 0.05) {
    float lift = max(p.y - 1.5, 0.0);
    float w = sin(uTime * 0.9 + p.x * 0.8 + aVar * 6.2831) * 0.035 * lift;
    p.x += w;
    p.z += w * 0.6;
  }
  vec3 n = aNormal;
  // The front door swings out on its hinge as it opens.
  if (abs(aTag - 11.0) < 0.05) {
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
/** The maple's spring and autumn reds. */
uniform vec3 uMaple[2];
uniform vec3 uSnow;
uniform vec3 uWindowDark;
uniform vec3 uSignOff;
/** The rainbow-wall photo on the porch wall, and the sign's lettering (T3.5). */
uniform sampler2D uPhoto;
uniform float uHasPhoto;
uniform vec4 uPhotoRect;
uniform vec4 uPhotoUv;
uniform sampler2D uSignText;
uniform float uHasSignText;
uniform vec4 uSignRect;
uniform vec3 uSignInk;
in vec3 vColor;
in vec3 vNormal;
in vec3 vWorld;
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

  if (tag == 1) {
    // Canopy: thins as the leaves fall; blossom shows on bare spring branches.
    float shown = max(S_LEAF, S_BLOSSOM * 0.7);
    if (vVar > shown) discard;
    // Each clump turns as a whole to its own autumn hue (its vertex color);
    // the facets only vary a little in shade.
    base = mix(uCanopy[0], vColor, S_TURN) * (0.9 + 0.2 * fract(vVar * 13.7));
    if (vVar > S_LEAF) base = uBlossom;
    else base = mix(base, uBlossom, S_BLOSSOM * 0.35 * step(0.6, fract(vVar * 7.0)));
  } else if (tag == 12) {
    // Her Japanese maple: burgundy all summer, bright red as the leaves come
    // in, scarlet before they drop; thins like the canopy, no blossom.
    if (vVar > S_LEAF) discard;
    base = mix(vColor, uMaple[1], S_TURN) * (0.9 + 0.2 * fract(vVar * 13.7));
    base = mix(base, uMaple[0], (1.0 - S_LEAF) * 0.7);
  } else if (tag == 2) {
    // Snow settles in soft drifts that grow with the season: a smooth pattern
    // over the ground and roofs, cut per pixel, never per triangle.
    float drift = 0.5 + 0.25 * (sin(vWorld.x * 1.7 + vWorld.z * 0.9) + sin(vWorld.z * 2.3 - vWorld.x * 1.1));
    if (drift > S_SNOW * 1.15 - 0.05) discard;
    base = uSnow;
  } else if (tag == 3) {
    base = mix(uWindowDark, vColor, S_GLOW);
    emissive = S_GLOW * 0.85;
  } else if (tag == 4) {
    base = mix(uSignOff, vColor, S_SIGN);
    emissive = S_SIGN * 0.5;
    // Lettering on the front face only: the top half of the texture says
    // open, the bottom half closed.
    if (uHasSignText > 0.5 && vNormal.z > 0.9) {
      vec2 uv = (vWorld.xy - uSignRect.xy) / (uSignRect.zw - uSignRect.xy);
      if (uv.x >= 0.0 && uv.x <= 1.0 && uv.y >= 0.0 && uv.y <= 1.0) {
        float row = S_SIGN > 0.75 ? 0.5 : 0.0;
        float ink = texture(uSignText, vec2(uv.x, row + uv.y * 0.5)).a;
        base = mix(base, uSignInk, ink);
      }
    }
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
    // The photo, cropped like the landing's hero (cover, held a third down).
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
uniform vec3 uColors[3];
out vec3 vColor;
out float vAlpha;
void main() {
  vec3 p = aPos;
  float t = uTime;
  float turn = aPhase * 6.2831;
  if (uKind <= 2) {
    // leaf 0, petal 1, snow 2: fall and wrap, drifting side to side.
    float span = max(uMax.y - uMin.y, 0.001);
    p.y = uMax.y - mod((uMax.y - aPos.y) + aSpeed * t, span);
    float sway = uKind == 2 ? 0.15 : 0.45;
    p.x += sin(t * aSpeed * 2.3 + turn) * sway;
    p.z += cos(t * aSpeed * 1.7 + turn) * sway * 0.6;
  } else {
    // mote 3, firefly 4: a slow wander around where they started.
    p += vec3(sin(t * aSpeed + turn), sin(t * aSpeed * 0.7 + turn * 0.5) * 0.5, cos(t * aSpeed * 0.9 + turn * 0.7)) * 0.4;
  }
  vec4 clip = uViewProj * vec4(p, 1.0);
  gl_Position = clip;
  gl_PointSize = max(1.0, aSize * uPixelScale / max(clip.w, 0.1));
  vColor = uColors[int(clamp(aColor, 0.0, 2.0))];
  if (uKind == 4) vAlpha = smoothstep(0.2, 1.0, sin(t * aSpeed * 3.0 + turn) * 0.5 + 0.5);
  else if (uKind == 3) vAlpha = 0.35 * S_SUN_I;
  else vAlpha = 0.9;
}
`

export const PARTICLE_FRAGMENT = `#version 300 es
precision highp float;
in vec3 vColor;
in float vAlpha;
out vec4 outColor;
void main() {
  float d = length(gl_PointCoord - 0.5);
  if (d > 0.5) discard;
  outColor = vec4(vColor, vAlpha * smoothstep(0.5, 0.25, d));
}
`
