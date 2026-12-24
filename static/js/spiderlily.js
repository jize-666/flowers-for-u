import * as THREE from "three";
import { seededRandom } from "./utils.js";

/**
 * Lycoris radiata, drawn by the graphics card from botanical measurements.
 * One unit is one centimetre. Sizes and sources: docs/SPIDER_LILY.md.
 *
 * Every vertex only knows which part it belongs to and where it sits on that
 * part (u across, v along). The shader bends the part for the current bloom,
 * so petals really roll back instead of sliding between two fixed shapes.
 */
const KIND = { scape: 0, pedicel: 1, ovary: 2, tube: 3, tepal: 4, filament: 5, anther: 6, style: 7, bract: 8 };
export const SCAPE_HEIGHT = 34;

export const PALETTES = {
  red: { face: "#c40a14", deep: "#6d0210", back: "#c92a40", filament: "#cf2450", filamentTip: "#8a0f26", anther: "#4d0f18", pollen: "#e6bb58", bud: "#780f26", glow: 0 },
  blue: { face: "#1450cf", deep: "#040d72", back: "#4a9fea", filament: "#2140bd", filamentTip: "#0a1a80", anther: "#0f1a66", pollen: "#7fb0ee", bud: "#101d86", glow: 0.08 },
};

const shape = /* glsl */ `
  attribute vec2 aUv;
  attribute float aKind;
  attribute vec4 aFloret; // azimuth, open elevation, delay, seed
  attribute vec4 aPart;   // angle round the axis, length, phase, seed
  uniform float uBloom;
  uniform float uTime;
  uniform float uWind;
  uniform float uHeight;
  varying vec2 vPart;
  varying float vKind;
  varying float vSeed;
  varying float vOpen;
  varying float vHalf;

  const float PI = 3.14159265;
  // Seen from further away, threads keep at least a pixel and petals read a little broader.
  float slim = 0.0;
  float broad = 1.0;

  float ramp(float a, float b, float x) { return smoothstep(a, b, x); }
  // Chord of an arc: length, starting angle and total turn. Stable when straight.
  vec2 arc(float len, float start, float turn) {
    float h = turn * 0.5;
    float k = abs(h) < 0.001 ? 1.0 : sin(h) / h;
    return len * k * vec2(cos(start + h), sin(start + h));
  }
  // Buds grow together, then open one after another: delay runs from 0 to 0.28.
  float bloomOf(vec4 floret) {
    return min(uBloom, 0.36) + 0.64 * clamp((uBloom - 0.36 - floret.z) / 0.36, 0.0, 1.0);
  }

  float young() { return mix(0.42, 1.0, ramp(0.03, 0.30, uBloom)); }

  // Radial frame of one small flower: position of its base and its axis angle.
  void floretBase(vec4 f, float b, float v, out vec2 p, out float angle) {
    float lie = ramp(0.16, 0.62, b);
    float end = mix(1.46, f.y, lie);
    float start = mix(1.52, min(1.5, f.y + 0.50), lie);
    float len = mix(0.75, 1.0, ramp(0.05, 0.5, b)) * (1.5 + 0.4 * f.w) * young();
    p = arc(len * v, start, (end - start) * v);
    p.x += 0.10 * young();
    angle = start + (end - start) * v;
  }

  vec3 toWorld(vec2 p, float azimuth, float side) {
    return vec3(p.x * cos(azimuth) - side * sin(azimuth), p.y, p.x * sin(azimuth) + side * cos(azimuth));
  }

  float tepalWidth(float t) {
    // Narrow claw, widest past the middle, blunt tip.
    float w = mix(0.12, 0.285, ramp(0.0, 0.60, t));
    float e = max(0.0, (t - 0.70) / 0.30);
    return broad * w * sqrt(max(0.0, 1.0 - pow(e, 2.4) * 0.995));
  }

  vec3 place(vec2 q) {
    float u = q.x, v = q.y, kind = aKind;
    float turn = u * PI;

    if (kind < 0.5) { // scape
      float r = mix(0.31, 0.23, v);
      vec3 p = vec3(cos(turn) * r, uHeight * v, -sin(turn) * r);
      p.y += 0.12 * ramp(0.985, 1.0, v);
      return p;
    }

    float b = bloomOf(aFloret);
    float az = aFloret.x;

    if (kind > 7.5) { // two papery bracts
      float bb = uBloom;
      float open = ramp(0.03, 0.34, bb);
      float fall = ramp(0.52, 0.98, bb);
      float len = 3.2 * v;
      float start = mix(1.46, 1.16, open) - fall * 1.3;
      float bend = mix(0.32, -0.12, open) - fall * 1.7;
      vec2 c = arc(len, start, bend * v);
      float a = start + bend * v;
      float w = mix(0.66, 0.20, open) * sin(PI * min(0.985, 0.17 + 0.83 * v)) + 0.01;
      float wrap = mix(1.45, 2.1, fall);
      float across = w * sin(u * wrap) / wrap * 1.5;
      float inward = w * (1.0 - cos(u * wrap)) * 0.75;
      vec2 n = vec2(-sin(a), cos(a));
      c += n * inward + n * 0.05 * fall * sin(v * 17.0 + aPart.z + u * 2.0);
      c.x += 0.24 - 0.02 * (1.0 - open);
      vec3 opened = toWorld(c, aPart.x, across);
      // Before that they close over the buds like a spindle, one lapping the other.
      float hull = (0.27 + 0.50 * sin(PI * pow(v, 0.85))) * (1.0 - 0.93 * v * v * v) + aPart.y * 0.03;
      vec3 closed = toWorld(vec2(hull * cos(u * 1.85), 3.35 * v), aPart.x, hull * sin(u * 1.85));
      return mix(closed, opened, open) + vec3(0.0, uHeight - 0.05, 0.0);
    }

    vec2 base; float axis;
    if (kind < 1.5) { // pedicel
      floretBase(aFloret, b, v, base, axis);
      float r = mix(0.115, 0.10, v) + 0.03 * ramp(0.2, 0.0, v);
      vec2 n = vec2(-sin(axis), cos(axis));
      return toWorld(base + n * cos(turn) * r, az, sin(turn) * r) + vec3(0.0, uHeight, 0.0);
    }

    floretBase(aFloret, b, 1.0, base, axis);
    vec2 a2 = vec2(cos(axis), sin(axis));
    vec2 n2 = vec2(-a2.y, a2.x);
    if (kind < 3.5) { // ovary, then tube
      float ov = 0.52 * young(), tu = 0.70 * young();
      float along = kind < 2.5 ? ov * v : ov * 0.94 + tu * v;
      float r = kind < 2.5
        ? 0.10 + 0.072 * sin(PI * clamp(v * 0.96 + 0.02, 0.0, 1.0)) * (1.0 + 0.22 * cos(turn * 3.0))
        : mix(0.115, mix(0.128, 0.150, ramp(0.4, 0.9, b)), v * v) + 0.035 * ramp(0.6, 1.0, v) * ramp(0.4, 0.9, b);
      r *= mix(0.62, 1.0, young());
      return toWorld(base + a2 * along + n2 * cos(turn) * r, az, sin(turn) * r) + vec3(0.0, uHeight, 0.0);
    }

    vec2 mouth = base + a2 * 1.10 * young();

    if (kind < 4.5) { // petal
      float unfold = ramp(0.38, 0.80, b);
      float curl = ramp(0.42, 1.0, b);
      float phi = aPart.x;
      float layer = aPart.w > 0.5 ? 1.0 : 0.0;
      float seed = fract(aPart.w * 2.0);
      float grow = young();
      float len = aPart.y * mix(0.70, 1.0, ramp(0.1, 0.75, b)) * grow;
      // Leaves the tube slanting, then rolls back past itself.
      float a0 = mix(0.0, 0.66 + 0.18 * (seed - 0.5), unfold);
      float t1 = 0.34;
      float turn1 = mix(0.0, 0.45, unfold) * min(v, t1) / t1;
      float turn2 = mix(0.0, 3.55 + 1.3 * (seed - 0.5), curl) * max(0.0, v - t1) / (1.0 - t1);
      vec2 c = arc(len * min(v, t1), a0, turn1);
      if (v > t1) c += arc(len * (v - t1), a0 + turn1, turn2);
      float dir = a0 + turn1 + turn2;
      c.y += mix(0.165 * sqrt(1.0 - 0.96 * pow(v, 7.0)) + 0.115 * sin(PI * pow(v, 1.35)), 0.12, unfold) * mix(0.62, 1.0, grow) - layer * mix(0.045, 0.025, unfold);

      float half_ = tepalWidth(v) * mix(1.22, 1.0, unfold) * mix(0.62, 1.0, grow);
      // Bud petals wrap round the axis, open ones keep a shallow channel.
      float wrap = mix(1.05, 0.50, unfold) * (1.0 - 0.35 * ramp(0.75, 1.0, v) * unfold);
      float across = half_ * sin(u * wrap) / max(wrap, 0.01);
      float lift = half_ * (1.0 - cos(u * wrap)) / max(wrap, 0.01);
      lift += unfold * 0.075 * (smoothstep(0.0, 0.34, abs(u)) - 1.0) * sin(PI * clamp(v * 0.95 + 0.05, 0.0, 1.0));
      // Crisped margins: the edge is longer than the middle, so it waves.
      float edge = pow(abs(u), 2.4) * unfold * ramp(0.04, 0.25, v) * ramp(1.02, 0.86, v);
      float side = u < 0.0 ? 0.0 : 2.1;
      float wave = sin(v * (33.0 + 7.0 * seed) + aPart.z + side) + 0.45 * sin(v * 57.0 + aPart.z * 2.3 + side);
      lift += edge * wave * 0.058;
      across += sign(u) * edge * 0.022 * cos(v * 41.0 + aPart.z);
      // Twist and lean, never the same twice.
      float roll = unfold * v * (seed - 0.5) * 1.1;
      float acrossR = across * cos(roll) - lift * sin(roll);
      float liftR = across * sin(roll) + lift * cos(roll);
      float lean = unfold * v * v * sin(aPart.z * 3.0) * 0.32;

      // Local: x along the axis, y away from it, z round it.
      vec3 local = vec3(c.x - sin(dir) * -1.0 * liftR, c.y - cos(dir) * liftR, acrossR + lean);
      vec2 o = vec2(local.y * cos(phi) - local.z * sin(phi), local.y * sin(phi) + local.z * cos(phi));
      return toWorld(mouth + a2 * local.x + n2 * o.x, az, o.y) + vec3(0.0, uHeight, 0.0);
    }

    // Filaments, style and anthers follow one long bow that ends pointing up.
    float s = kind > 5.5 && kind < 6.5 ? 1.0 : v;
    float isStyle = kind > 6.5 ? 1.0 : 0.0;
    float reach = ramp(0.40, 0.84, b);
    float straight = ramp(0.55, 1.0, b);
    float len = aPart.y * mix(0.30, 1.0, reach) * young();
    float phi = aPart.x;
    float seed = aPart.w;
    float fan = ramp(0.45, 0.95, b);
    float start = axis + fan * (-0.24 + 0.17 * cos(phi));
    float goal = mix(1.10, 1.52, seed) - 0.12 * cos(phi) - 0.45 * ramp(0.6, 0.85, aFloret.y) * (0.5 + 0.5 * cos(phi));
    float bow = (goal - start) * straight;
    float hook = -0.40 * ramp(0.42, 0.62, b) * (1.0 - straight);
    float t1 = 0.40;
    float turn1 = bow * 0.30 * min(s, t1) / t1;
    float turn2 = (bow * 0.70 + hook) * max(0.0, s - t1) / (1.0 - t1);
    vec2 c = arc(len * min(s, t1), start, turn1);
    if (s > t1) c += arc(len * (s - t1), start + turn1, turn2);
    float dir = start + turn1 + turn2;
    vec2 t2 = vec2(cos(dir), sin(dir));
    vec2 m2 = vec2(-t2.y, t2.x);
    float sideways = mix(0.045, 0.09, fan) * young() * sin(phi) + fan * sin(phi) * len * (0.20 * s + 0.05 * s * s) + fan * (seed - 0.5) * 0.7 * s * s;
    float seat = mix(0.045, 0.09, fan) * young();
    vec2 root = mouth - a2 * 0.12 * fan + n2 * seat * cos(phi);
    float sway = uWind * s * s * sin(uTime * 1.7 + aPart.z * 6.0 + az * 2.0) * 0.16;
    if (kind > 5.5 && kind < 6.5) {
      // Hinged at its middle, so it sits across the thread like a T.
      float half_ = 0.27;
      float tilt = mix(0.15, 1.35 + 0.5 * (seed - 0.5), ramp(0.6, 0.95, b));
      vec2 l2 = t2 * cos(tilt) + m2 * sin(tilt);
      vec2 k2 = vec2(-l2.y, l2.x);
      float r = max(0.052, slim * 1.5) * sqrt(max(0.0, 1.0 - pow(abs(v * 2.0 - 1.0), 3.2))) * (1.0 - 0.28 * pow(abs(cos(turn)), 6.0));
      return toWorld(root + c + l2 * (v * 2.0 - 1.0) * half_ + k2 * cos(turn) * r, az, sideways + sway + sin(turn) * r * 1.35) + vec3(0.0, uHeight, 0.0);
    }
    float r = max(slim, mix(0.040, 0.021, s) * (1.0 - 0.12 * isStyle)) + isStyle * 0.022 * ramp(0.985, 1.0, s);
    return toWorld(root + c + m2 * cos(turn) * r, az, sideways + sway + sin(turn) * r) + vec3(0.0, uHeight, 0.0);
  }

  vec3 bendInWind(vec3 p) {
    float h = p.y / uHeight;
    float a = sin(uTime * 0.7) + 0.35 * sin(uTime * 1.13 + 1.0);
    p.x += uWind * a * h * h * 0.55;
    p.z += uWind * sin(uTime * 0.52 + 2.0) * h * h * 0.25;
    return p;
  }
`;

const surface = /* glsl */ `
  varying vec2 vPart;
  varying float vKind;
  varying float vSeed;
  varying float vOpen;
  varying float vHalf;
  uniform vec3 uFace;
  uniform vec3 uDeep;
  uniform vec3 uBack;
  uniform vec3 uFilament;
  uniform vec3 uFilamentTip;
  uniform vec3 uAnther;
  uniform vec3 uPollen;
  uniform vec3 uBud;
  uniform float uGlow;
  uniform vec3 uSun;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  // Long parallel veins, faded out before they become finer than a pixel.
  float veins(vec2 p) {
    float x = p.x * 5.0 + (noise(vec2(p.x * 3.0, p.y * 6.0 + vSeed * 40.0)) - 0.5) * 0.35;
    float w = max(fwidth(x), 0.0001);
    float line = 1.0 - smoothstep(0.04, 0.20 + w, abs(fract(x) - 0.5));
    return line * (0.45 + 0.55 * noise(vec2(floor(x) * 7.0, p.y * 5.0))) * (1.0 - smoothstep(0.35, 0.9, w));
  }
  float midrib(vec2 p) { return exp(-p.x * p.x * 34.0) * smoothstep(1.0, 0.72, p.y); }
  // Skin cells are about 0.1 mm wide and stretched along the petal.
  float cells(vec2 p) { return noise(vec2(p.x * vHalf * 105.0, p.y * 4.3 * 34.0) + vSeed * 70.0); }
  float cellFade(vec2 p) { return 1.0 - smoothstep(0.35, 1.1, max(fwidth(p.x * vHalf * 105.0), fwidth(p.y * 146.0))); }
`;

const isPetal = "(vKind > 3.5 && vKind < 4.5)";

/**
 * In a field every stalk carries its own place, height and moment to open.
 * uBloom and uHeight then stop being uniforms and are worked out per stalk.
 */
const fieldShape = `
  attribute vec4 aSpot;  // x, z, scale, yaw
  attribute vec4 aStalk; // height, delay, shade, sway phase
  attribute float aGround; // height of the ground there
  uniform float uField;
  uniform float uPixel;
  uniform float uBroad;
  float uBloom;
  float uHeight;
  varying float vShade;
  vec3 turned(vec3 p) {
    float c = cos(aSpot.w), s = sin(aSpot.w);
    return vec3(p.x * c + p.z * s, p.y, p.z * c - p.x * s);
  }
` + shape.replace("uniform float uBloom;", "").replace("uniform float uHeight;", "");

function patch(shader, uniforms, depthOnly, field = false) {
  Object.assign(shader.uniforms, uniforms);
  if (field) {
    shader.vertexShader = shader.vertexShader
      .replace("#include <beginnormal_vertex>", `
        uBloom = clamp(uField * 1.55 - aStalk.y, 0.0, 1.0);
        uHeight = aStalk.x * mix(0.16, 1.0, smoothstep(0.0, 0.34, uBloom));
        vShade = aStalk.z;
        broad = uBroad;
        slim = 0.55 * uPixel * -(modelViewMatrix * vec4(aSpot.x, uHeight * aSpot.z, aSpot.y, 1.0)).z / aSpot.z;
        #include <beginnormal_vertex>
      `)
      .replace("#include <defaultnormal_vertex>", "objectNormal = turned(objectNormal);\n#include <defaultnormal_vertex>")
      .replace("#include <project_vertex>", `
        transformed.xz += transformed.y / uHeight * uWind * (vec2(sin(uTime * 0.8 + aStalk.w), cos(uTime * 0.6 + aStalk.w)) * 0.75
          + vec2(0.85, 0.20) * sin(uTime * 0.95 - aSpot.x * 0.55 + aSpot.y * 0.25));
        transformed = turned(transformed) * aSpot.z * smoothstep(0.0, 0.05, uBloom) + vec3(aSpot.x, aGround, aSpot.y);
        #include <project_vertex>
      `);
  }
  shader.vertexShader = (field ? fieldShape : shape) + shader.vertexShader
    .replace("#include <beginnormal_vertex>", `
      #include <beginnormal_vertex>
      vec3 here = place(aUv);
      vec2 su = vec2(aUv.x > 0.5 ? -0.02 : 0.02, 0.0);
      vec2 sv = vec2(0.0, aUv.y > 0.5 ? -0.004 : 0.004);
      vec3 du = (place(aUv + su) - here) * sign(su.x);
      vec3 dv = (place(aUv + sv) - here) * sign(sv.y);
      vec3 crossed = cross(du, dv);
      objectNormal = length(crossed) > 1e-9 ? normalize(crossed) : vec3(0.0, 1.0, 0.0);
    `)
    .replace("#include <begin_vertex>", `
      vec3 transformed = bendInWind(${depthOnly ? "place(aUv)" : "here"});
      vPart = aUv;
      vKind = aKind;
      vSeed = aPart.w;
      vOpen = aKind > 7.5 ? uBloom : bloomOf(aFloret);
      vHalf = tepalWidth(aUv.y);
    `);
  if (depthOnly) return;
  if (field) {
    shader.fragmentShader = "varying float vShade;\n" + shader.fragmentShader
      .replace("#include <roughnessmap_fragment>", "diffuseColor.rgb *= vShade;\n#include <roughnessmap_fragment>");
  }
  shader.fragmentShader = surface + shader.fragmentShader
    .replace("#include <color_fragment>", `
      #include <color_fragment>
      vec3 tone;
      float green = 0.0;
      if (vKind < 0.5) {
        tone = mix(vec3(0.055, 0.10, 0.030), vec3(0.16, 0.24, 0.065), vPart.y);
        tone *= 0.85 + 0.3 * noise(vec2(vPart.x * 16.0, vPart.y * 5.0));
      } else if (vKind < 1.5) {
        tone = mix(vec3(0.15, 0.25, 0.055), vec3(0.22, 0.33, 0.08), vPart.y);
      } else if (vKind < 2.5) {
        tone = mix(vec3(0.045, 0.15, 0.03), vec3(0.07, 0.20, 0.045), 0.5 + 0.5 * cos(vPart.x * 9.42));
      } else if (vKind < 3.5) {
        tone = mix(vec3(0.42, 0.50, 0.18), mix(uBack, vec3(0.80, 0.66, 0.42), 0.35), smoothstep(0.1, 1.0, vPart.y));
      } else if (vKind < 4.5) {
        float back = gl_FrontFacing ? 1.0 : 0.0;
        float line = veins(vPart);
        float rib = midrib(vPart);
        float mottle = noise(vec2(vPart.x * 2.2 + vSeed * 30.0, vPart.y * 7.0)) - 0.5;
        vec3 face = mix(uFace, uDeep, clamp(0.13 * line + 0.50 * rib + mottle * 0.34, 0.0, 1.0));
        vec3 under = mix(uBack, uFace, clamp(0.25 + 0.16 * line + 0.45 * rib + mottle * 0.3, 0.0, 1.0));
        tone = mix(face, under, back);
        // Pale where it leaves the tube, and a thin lighter rim.
        tone = mix(mix(uBack, vec3(0.80, 0.66, 0.42), 0.35), tone, smoothstep(0.03, 0.18, vPart.y));
        tone = mix(tone, uBack, 0.35 * smoothstep(0.86, 1.0, abs(vPart.x)) * smoothstep(0.4, 0.8, vOpen));
        // Closed buds are much darker than the open flower, the outside keeps it longest.
        vec3 shut = mix(uBack, uBud * (0.80 + 0.5 * line + mottle * 0.5), smoothstep(0.0, 0.24, vPart.y));
        tone = mix(shut, tone, smoothstep(0.38, mix(0.62, 0.86, back), vOpen));
        tone *= mix(1.0, 0.90 + 0.20 * cells(vPart), cellFade(vPart));
      } else if (vKind < 5.5) {
        tone = mix(uFilament, uFilamentTip, smoothstep(0.35, 1.0, vPart.y));
      } else if (vKind < 6.5) {
        float slit = pow(abs(sin(vPart.x * 3.14159)), 7.0);
        float dust = step(0.42, noise(vec2(vPart.x * 26.0, vPart.y * 30.0) + vSeed * 90.0));
        tone = mix(uAnther, uPollen, slit * (0.35 + 0.65 * dust) * smoothstep(0.86, 1.0, vOpen));
      } else if (vKind < 7.5) {
        tone = mix(uFilament, uFilamentTip, 0.25 + 0.55 * vPart.y);
      } else {
        float dry = smoothstep(0.55, 0.95, vOpen);
        tone = mix(mix(vec3(0.33, 0.42, 0.17), vec3(0.42, 0.36, 0.17), vPart.y * vPart.y), vec3(0.24, 0.13, 0.075), dry);
        tone *= 0.72 + 0.4 * noise(vec2(vPart.x * 14.0, vPart.y * 3.0));
      }
      diffuseColor.rgb = tone;
    `)
    .replace("#include <roughnessmap_fragment>", `
      #include <roughnessmap_fragment>
      if (${isPetal}) roughnessFactor = 0.50 + 0.16 * cells(vPart);
      else if (vKind < 3.5) roughnessFactor = 0.42;
      else if (vKind > 7.5) roughnessFactor = 0.85;
      else roughnessFactor = 0.38;
    `)
    .replace("#include <normal_fragment_maps>", `
      #include <normal_fragment_maps>
      if (${isPetal}) {
        vec2 dx = dFdx(vPart), dy = dFdy(vPart);
        float keep = cellFade(vPart);
        #define RELIEF(p) (0.0009 * veins(p) + keep * 0.0010 * cells(p))
        float h = RELIEF(vPart);
        vec2 slope = vec2(RELIEF(vPart + dx) - h, RELIEF(vPart + dy) - h);
        vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
        vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
        float det = dot(sx, r1) * faceDirection;
        vec3 bumped = abs(det) * normal - sign(det) * (slope.x * r1 + slope.y * r2);
        if (length(bumped) > 1e-9) normal = normalize(bumped);
      }
    `)
    .replace("#include <emissivemap_fragment>", `
      #include <emissivemap_fragment>
      if (${isPetal} || vKind > 7.5) {
        vec3 sun = normalize((viewMatrix * vec4(uSun, 0.0)).xyz);
        vec3 look = normalize(vViewPosition);
        // Thin tissue: light from behind comes through deeper and warmer.
        float through = max(0.0, -dot(normal, sun)) * 0.55 + 0.45 * pow(max(0.0, dot(look, -sun)), 3.0);
        totalEmissiveRadiance += diffuseColor.rgb * through * (vKind > 7.5 ? 0.12 : 0.36) * (1.0 - 0.5 * midrib(vPart));
        // Domed cells send light back at low angles: a velvet edge.
        float rim = pow(1.0 - abs(dot(normal, look)), 3.0);
        totalEmissiveRadiance += mix(diffuseColor.rgb, uBack, 0.5) * rim * 0.22;
        totalEmissiveRadiance += diffuseColor.rgb * uGlow * (vKind > 7.5 ? 0.0 : 1.0);
      } else if (vKind > 4.5) {
        totalEmissiveRadiance += uFilament * uGlow * 3.0;
      }
    `)
    .replace("#include <aomap_fragment>", `
      #include <aomap_fragment>
      {
        float depth = 1.0;
        if (${isPetal}) depth = mix(0.42, 1.0, smoothstep(0.0, 0.42, vPart.y));
        else if (vKind > 4.5 && vKind < 7.5) depth = mix(0.55, 1.0, smoothstep(0.0, 0.3, vPart.y));
        else if (vKind > 0.5 && vKind < 3.5) depth = 0.70;
        reflectedLight.indirectDiffuse *= depth;
        reflectedLight.directDiffuse *= mix(1.0, depth, 0.45);
      }
    `);
}

/** Columns and rows of every part: the sample, the flower in the middle, the first rows, the rest. */
const DETAIL = {
  sample: { scape: [14, 40], bract: [14, 22], pedicel: [8, 10], ovary: [12, 10], tube: [12, 8], tepal: [12, 46], filament: [6, 34], anther: [12, 12], style: [6, 40] },
  hero: { scape: [12, 20], bract: [8, 14], pedicel: [8, 8], ovary: [10, 7], tube: [10, 5], tepal: [12, 40], filament: [6, 28], anther: [9, 8], style: [6, 30] },
  near: { scape: [8, 8], bract: [5, 8], pedicel: [6, 5], ovary: [7, 4], tube: [7, 2], tepal: [8, 28], filament: [4, 18], anther: [5, 4], style: [4, 16] },
  middle: { scape: [6, 6], bract: [3, 5], pedicel: [4, 3], ovary: [5, 2], tube: [5, 1], tepal: [4, 15], filament: [3, 10], anther: [4, 2], style: [3, 10] },
  far: { scape: [4, 4], bract: [2, 3], pedicel: [3, 2], ovary: [4, 1], tube: [4, 1], tepal: [2, 9], filament: [2, 6], anther: [3, 1], style: [2, 6] },
};

/** One stalk with its ring of flowers, as a single mesh and a single draw call. */
function umbelGeometry(random, florets, detail = DETAIL.sample) {
  const data = { position: [], normal: [], aUv: [], aKind: [], aFloret: [], aPart: [] };
  const index = [];
  const none = [0, 0, 0, 0];
  const grid = (kind, cols, rows, floret, part, round = 1) => {
    const start = data.aKind.length;
    for (let i = 0; i <= rows; i += 1) for (let j = 0; j <= cols; j += 1) {
      data.position.push(0, 0, 0);
      data.normal.push(0, 1, 0);
      data.aUv.push(j / cols * 2 - 1, (i / rows) ** round);
      data.aKind.push(kind);
      data.aFloret.push(...floret);
      data.aPart.push(...part);
    }
    for (let i = 0; i < rows; i += 1) for (let j = 0; j < cols; j += 1) {
      const a = start + i * (cols + 1) + j, b = a + cols + 1;
      index.push(a, a + 1, b, a + 1, b + 1, b);
    }
  };
  grid(KIND.scape, ...detail.scape, none, none);
  for (const angle of [0.5, 0.5 + Math.PI]) grid(KIND.bract, ...detail.bract, none, [angle, angle > 2 ? 1 : 0, random() * 6.28, random()]);
  const order = Array.from({ length: florets - 1 }, (_, i) => i).sort((a, b) => (a * 5 + 2) % 7 - (b * 5 + 2) % 7);
  for (let f = 0; f < florets; f += 1) {
    const inner = f === florets - 1;
    // A ring facing sideways and one flower that leans out above it.
    const azimuth = inner ? random() * 6.28 : (f + (random() - 0.5) * 0.35) / (florets - 1) * Math.PI * 2;
    const elevation = inner ? 0.82 : [0.10, 0.44, 0.20, 0.52, 0.02, 0.36][f % 6] + (random() - 0.5) * 0.12;
    const floret = [azimuth, elevation, (inner ? 1 : order.indexOf(f) / florets) * 0.28, random()];
    grid(KIND.pedicel, ...detail.pedicel, floret, none);
    grid(KIND.ovary, ...detail.ovary, floret, none);
    grid(KIND.tube, ...detail.tube, floret, none);
    for (let k = 0; k < 6; k += 1) {
      const layer = k % 2;
      const angle = k / 6 * Math.PI * 2 + 0.52 + (random() - 0.5) * 0.16;
      grid(KIND.tepal, ...detail.tepal, floret, [angle, 4.3 * (0.94 + random() * 0.12), random() * 6.28, layer * 0.5 + random() * 0.499]);
    }
    for (let k = 0; k < 6; k += 1) {
      const part = [k / 6 * Math.PI * 2 + (random() - 0.5) * 0.3, 7.4 * (0.90 + random() * 0.16), random(), random()];
      grid(KIND.filament, ...detail.filament, floret, part);
      grid(KIND.anther, ...detail.anther, floret, part);
    }
    grid(KIND.style, ...detail.style, floret, [Math.PI + 0.3, 8.3, random(), random()]);
  }
  const geometry = new THREE.BufferGeometry();
  for (const [name, size] of [["position", 3], ["normal", 3], ["aUv", 2], ["aKind", 1], ["aFloret", 4], ["aPart", 4]]) {
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(data[name], size));
  }
  geometry.setIndex(index);
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, SCAPE_HEIGHT * 0.6, 0), SCAPE_HEIGHT);
  return geometry;
}

const PALETTE_KEYS = { uFace: "face", uDeep: "deep", uBack: "back", uFilament: "filament", uFilamentTip: "filamentTip", uAnther: "anther", uPollen: "pollen", uBud: "bud" };

function paletteUniforms() {
  return { ...Object.fromEntries(Object.keys(PALETTE_KEYS).map(name => [name, { value: new THREE.Color() }])), uGlow: { value: 0 } };
}

function applyPalette(uniforms, name) {
  for (const [uniform, key] of Object.entries(PALETTE_KEYS)) uniforms[uniform].value.set(PALETTES[name][key]);
  uniforms.uGlow.value = PALETTES[name].glow;
}

export class SpiderLily {
  constructor({ palette = "red", seed = 21, florets = 7, sun = new THREE.Vector3(-3, 6, 4) } = {}) {
    this.geometry = umbelGeometry(seededRandom(seed), florets);
    this.uniforms = {
      uBloom: { value: 1 }, uTime: { value: 0 }, uWind: { value: 1 }, uHeight: { value: SCAPE_HEIGHT }, uSun: { value: sun },
      ...paletteUniforms(),
    };
    this.material = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.55, metalness: 0 });
    this.material.onBeforeCompile = shader => patch(shader, this.uniforms, false);
    this.material.customProgramCacheKey = () => "spider-lily-1";
    this.depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
    this.depth.onBeforeCompile = shader => patch(shader, this.uniforms, true);
    this.depth.customProgramCacheKey = () => "spider-lily-depth-1";
    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.customDepthMaterial = this.depth;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.setPalette(palette);
  }

  setPalette(name) { applyPalette(this.uniforms, name); }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
    this.depth.dispose();
  }
}

/** Many stalks in one draw call. Spots are { x, z, scale, yaw, height, delay, shade }. */
export class LilyField {
  constructor({ spots, detail = "far", palette = "red", seed = 5, florets = 6, sun }) {
    const source = umbelGeometry(seededRandom(seed), florets, DETAIL[detail]);
    this.geometry = new THREE.InstancedBufferGeometry();
    for (const name of Object.keys(source.attributes)) this.geometry.setAttribute(name, source.attributes[name]);
    this.geometry.setIndex(source.index);
    const random = seededRandom(seed + 100);
    const spot = [], stalk = [], ground = [];
    for (const { x, z, scale, yaw, y = 0, height = 1, delay = 0, shade = 1 } of spots) {
      ground.push(y);
      spot.push(x, z, scale, yaw);
      stalk.push(SCAPE_HEIGHT * height, delay, shade, random() * 6.28);
    }
    this.geometry.setAttribute("aSpot", new THREE.InstancedBufferAttribute(new Float32Array(spot), 4));
    this.geometry.setAttribute("aStalk", new THREE.InstancedBufferAttribute(new Float32Array(stalk), 4));
    this.geometry.setAttribute("aGround", new THREE.InstancedBufferAttribute(new Float32Array(ground), 1));
    this.geometry.instanceCount = this.count = spots.length;
    this.uniforms = { uField: { value: 0 }, uPixel: { value: 0.001 }, uBroad: { value: 1.22 }, uTime: { value: 0 }, uWind: { value: 1 }, uSun: { value: sun }, ...paletteUniforms() };
    applyPalette(this.uniforms, palette);
    this.material = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.55, metalness: 0 });
    this.material.onBeforeCompile = shader => patch(shader, this.uniforms, false, true);
    this.material.customProgramCacheKey = () => "spider-lily-field-1";
    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
  }

  /** World size of one screen pixel at distance 1. */
  resize(pixel) { this.uniforms.uPixel.value = pixel; }

  /** Spots are listed in order of importance, so fewer of them still make a full field. */
  show(share) { this.geometry.instanceCount = Math.max(1, Math.round(this.count * share)); }

  dispose() { this.geometry.dispose(); this.material.dispose(); }
}
