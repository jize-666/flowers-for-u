import * as THREE from "three";
import { seededRandom } from "./utils.js";

const SEGMENTS = 15;
const FALLS = 96;

const blend = { transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };

/**
 * The glowing curtains of the tree. Strands do not hang one by one: they gather
 * in "falls" that roll over a stretch of branch and pour down on both sides, in
 * tiers, like wisteria. One draw call for the strands, one for the haze.
 */
export class Tendrils {
  /**
   * `lines` are branches as flat [x, y, z, radius, ...] lists from tree-branches.json,
   * `floor(x, z)` is the height of the ground under the tree, in the tree's own units.
   */
  constructor({ lines, count, scale = 1, floor = () => 0 }) {
    this.floor = floor;
    this.count = count;
    const random = seededRandom(3310);
    this.falls = chooseFalls(lines, random, floor);
    this.uniforms = {
      uTime: { value: 0 }, uGrow: { value: 0 }, uPixel: { value: 0.002 }, uFogDensity: { value: 0.0115 }, uScale: { value: scale },
      uHead: { value: new THREE.Color("#ffbdec") }, uPink: { value: new THREE.Color("#f067c4") },
      uViolet: { value: new THREE.Color("#8a4bf5") }, uTip: { value: new THREE.Color("#4a2bc4") }, uWarm: { value: new THREE.Color("#ffd08a") },
    };
    this.strands = this.createStrands(random);
    this.haze = this.createHaze();
    this.mesh = new THREE.Group();
    this.mesh.add(this.haze, this.strands);
  }

  createStrands(random) {
    const weight = [];
    let total = 0;
    for (const fall of this.falls) weight.push(total += (fall.half + fall.radius) * (0.5 + fall.length * 0.22));
    const root = [], body = [], look = [];
    for (let i = 0; i < this.count; i += 1) {
      const at = random() * total, fall = this.falls[weight.findIndex(limit => limit >= at)];
      // Where it leaves the branch, and to which side it rolls off.
      const u = (random() - 0.5) * 2, side = random() < 0.5 ? 0 : Math.PI;
      const angle = fall.across + side + (random() - 0.5) * (1.5 + Math.abs(u) * 1.6);
      const reach = Math.sqrt(random()) * fall.radius * (1 - 0.45 * u * u);
      // Neighbours end at about the same height, in a few loose locks.
      const wave = Math.sin(u * 5 + fall.seed * 40) * 0.5 + Math.sin(u * 11 + side + fall.seed * 90) * 0.5;
      // The long ones keep more of their strands long, so that whole locks come near the grass.
      const even = fall.long ? 0.30 : 0.47;
      const length = Math.min(
        fall.length * (0.84 + 0.18 * wave) * (1.02 - even + random() * even) * (1 - 0.15 * Math.abs(u)),
        fall.y - this.floor(fall.x, fall.z) - 0.10 - random() * 0.35,
      );
      const leafy = random() < 0.66;
      root.push(
        fall.x + fall.tangent[0] * u * fall.half + (random() - 0.5) * 0.12,
        fall.y + fall.tangent[1] * u * fall.half + (random() - 0.5) * 0.16 + 0.07 * wave - 0.10 * u * u,
        fall.z + fall.tangent[2] * u * fall.half + (random() - 0.5) * 0.12, length,
      );
      body.push(angle, reach, fall.radius, random());
      look.push(leafy ? 0.062 + random() * 0.034 : 0.015 + random() * 0.014, (0.42 + random() ** 2 * 0.75) * (leafy ? 1 : 1.2), Math.min(1, Math.max(0, fall.hue + (random() - 0.5) * 0.4)), (leafy ? 1 : 0) + (random() < 0.08 ? 2 : 0));
    }
    const geometry = new THREE.InstancedBufferGeometry();
    const position = [], index = [];
    for (let i = 0; i <= SEGMENTS; i += 1) {
      // Closer together at the top, where the strand rolls over.
      const t = (i / SEGMENTS) ** 1.7;
      position.push(-0.5, t, 0, 0.5, t, 0);
      if (i) { const a = i * 2 - 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
    geometry.setIndex(index);
    for (const [name, list] of [["aRoot", root], ["aBody", body], ["aLook", look]]) geometry.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(list), 4));
    geometry.instanceCount = this.count;
    const material = new THREE.ShaderMaterial({
      uniforms: this.uniforms, ...blend,
      vertexShader: /* glsl */ `
        attribute vec4 aRoot; // head of the fall, strand length
        attribute vec4 aBody; // direction, reach, radius of the fall, phase
        attribute vec4 aLook; // width, brightness, hue, kind
        uniform float uTime;
        uniform float uGrow;
        uniform float uPixel;
        uniform float uScale;
        varying float vAlong;
        varying float vMetres;
        varying float vAcross;
        varying float vLight;
        varying float vHue;
        varying float vPhase;
        varying float vDepth;
        varying float vLeafy;
        varying float vWarm;

        vec3 strand(float s, float len) {
          vec2 way = vec2(cos(aBody.x), sin(aBody.x));
          float reach = aBody.y;
          // Rolls outward over the head first, then falls straight.
          float roll = 0.12 + reach * 1.25;
          float q = min(1.0, s / roll);
          float out_ = reach * (0.16 + 0.84 * (1.0 - (1.0 - q) * (1.0 - q)));
          float down = 0.5 * roll * q * q + max(0.0, s - roll);
          vec3 p = aRoot.xyz + vec3(way.x * out_, -down, way.y * out_);
          p.y -= 0.22 * reach * reach / max(aBody.z, 0.1);
          float hang = max(0.0, s - roll * 0.6);
          float t = s / max(len, 0.001);
          // One breeze passes through the whole crown from left to right; the tips follow a little later.
          float gust = sin(uTime * 0.75 - aRoot.x * 0.38 + aRoot.z * 0.3 - t * 0.7) + 0.35 * sin(uTime * 1.21 - aRoot.x * 0.21 + aBody.w * 1.4);
          float own = sin(uTime * 0.8 + aBody.w * 6.283 - s * 1.1);
          p.x += hang * t * (0.024 + 0.088 * gust) + own * hang * 0.018 + sin(s * 3.1 + aBody.w * 19.0) * 0.022 * min(1.0, hang);
          p.z += hang * t * 0.050 * cos(uTime * 0.53 + aBody.w * 3.0) + sin(s * 2.3 + aBody.w * 31.0) * 0.022 * min(1.0, hang);
          return p;
        }

        void main() {
          float wake = fract(aBody.w * 7.31) * 0.40 + fract(aRoot.x * 3.7 + aRoot.z * 5.1) * 0.12;
          float grown = smoothstep(0.0, 1.0, clamp((uGrow - wake) / 0.48, 0.0, 1.0));
          float len = aRoot.w * grown;
          float s = position.y * len;
          vec4 here = modelViewMatrix * vec4(strand(s, len), 1.0);
          vec4 next = modelViewMatrix * vec4(strand(s + 0.05, len), 1.0);
          vec2 along = next.xy - here.xy;
          along /= max(length(along), 0.00001);
          float depth = -here.z;
          float width = uScale * aLook.x * (1.0 - 0.45 * position.y);
          // Never thinner than about a pixel: fade instead of flickering.
          float thin = uPixel * depth * 1.15;
          float shown = max(width, thin);
          here.xy += vec2(-along.y, along.x) * position.x * shown;
          vAlong = position.y;
          vMetres = s;
          vAcross = position.x * 2.0;
          vLight = aLook.y * smoothstep(0.0, 0.2, grown) * min(1.0, width / thin);
          vHue = aLook.z;
          vPhase = aBody.w;
          vDepth = depth;
          vLeafy = mod(aLook.w, 2.0);
          vWarm = step(1.5, aLook.w);
          gl_Position = projectionMatrix * here;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uFogDensity;
        uniform vec3 uHead;
        uniform vec3 uPink;
        uniform vec3 uViolet;
        uniform vec3 uTip;
        uniform vec3 uWarm;
        varying float vAlong;
        varying float vMetres;
        varying float vAcross;
        varying float vLight;
        varying float vHue;
        varying float vPhase;
        varying float vDepth;
        varying float vLeafy;
        varying float vWarm;

        float hash(float n) { return fract(sin(n * 127.1 + vPhase * 311.7) * 43758.5453); }

        void main() {
          // Small blossoms left and right of the thread, some missing, none equally bright.
          float side = vAcross < 0.0 ? 0.0 : 1.0;
          float cell = vMetres / 0.088 + side * 0.5;
          float id = floor(cell) * 2.0 + side;
          float up = fract(cell) - 0.5 + (hash(id + 11.0) - 0.5) * 0.42;
          float x = abs(vAcross) - 0.40 + (hash(id + 23.0) - 0.5) * 0.30;
          vec2 q = vec2(x * 0.80 + up * 0.55, up * 1.05 - x * 0.45);
          float bud = 1.0 - smoothstep(0.55, 1.0, dot(q, q) * (5.5 + 6.0 * hash(id + 31.0)));
          float bright = 0.35 + 0.95 * hash(id);
          bud *= bright * step(0.22, hash(id + 57.0));
          // Too far away to see single blossoms: keep their average.
          float blur = smoothstep(0.28, 0.75, fwidth(vMetres) / 0.088);
          bud = mix(bud, 0.34, blur);
          float thread = exp(-vAcross * vAcross * 40.0) * 0.40;
          float line = 1.0 - vAcross * vAcross;
          float shape = mix(line * 0.62, max(bud, thread), vLeafy);

          float drop = fract(vPhase * 13.7 + uTime * 0.034) * 9.5 - 0.6;
          float pulse = exp(-pow((vMetres - drop) * 2.6, 2.0));

          // Pale where it rolls over the branch, pink below, violet towards the end.
          vec3 body = mix(uPink, uViolet, vHue);
          vec3 color = mix(uHead, body, smoothstep(0.0, 0.85, vMetres));
          color = mix(color, mix(uViolet, uTip, vHue), smoothstep(0.42, 1.0, vAlong));
          color = mix(color, uWarm, vWarm * 0.75 * (1.0 - smoothstep(0.3, 0.85, vAlong)));
          color = mix(color, uHead, pulse * 0.5);

          float strength = mix(0.92, 0.56, smoothstep(0.0, 1.6, vMetres)) * mix(1.0, 0.66, vAlong) + pulse * 0.35;
          float alpha = shape * vLight * smoothstep(1.0, 0.90, vAlong);
          float clear = exp(-uFogDensity * uFogDensity * vDepth * vDepth);
          // Half light, half matter: it glows, and still hides the branch behind it.
          gl_FragColor = vec4(color * strength * alpha * clear, alpha * 0.58);
        }
      `,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    return mesh;
  }

  /** A soft cloud of light inside every fall. It carries the glow where bloom is off. */
  createHaze() {
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    geometry.setAttribute("aRoot", new THREE.InstancedBufferAttribute(new Float32Array(this.falls.flatMap(f => [f.x, f.y, f.z, f.length])), 4));
    geometry.setAttribute("aBody", new THREE.InstancedBufferAttribute(new Float32Array(this.falls.flatMap(f => [f.radius + f.half * 0.8, f.hue])), 2));
    geometry.instanceCount = this.falls.length;
    const material = new THREE.ShaderMaterial({
      uniforms: this.uniforms, ...blend, blendDst: THREE.OneFactor,
      vertexShader: /* glsl */ `
        attribute vec4 aRoot; attribute vec2 aBody; uniform float uGrow; uniform float uScale; varying vec2 vSpot; varying float vHue;
        void main() {
          vSpot = position.xy; vHue = aBody.y;
          float down = aRoot.w * 0.86 * smoothstep(0.2, 1.0, uGrow);
          vec4 mv = modelViewMatrix * vec4(aRoot.xyz - vec3(0.0, down * 0.42, 0.0), 1.0);
          mv.xy += position.xy * uScale * vec2(aBody.x * 1.9, down * 0.62 + aBody.x * 0.8);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uHead; uniform vec3 uPink; uniform vec3 uViolet; uniform float uGrow; varying vec2 vSpot; varying float vHue;
        void main() {
          float d = dot(vSpot, vSpot);
          float a = max(0.0, 1.0 - d); a *= a;
          vec3 color = mix(uViolet, mix(uPink, uHead, 0.25), smoothstep(-0.5, 0.8, vSpot.y - vHue * 0.4));
          gl_FragColor = vec4(color * a * (0.026 + 0.034 * smoothstep(-0.3, 0.8, vSpot.y)) * smoothstep(0.2, 1.0, uGrow), 0.0);
        }`,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 2;
    return mesh;
  }

  /** Strands are in random order, so any first part of them still fills every fall. */
  show(count) { this.strands.geometry.instanceCount = Math.min(this.count, count); }

  /** World size of one screen pixel at distance 1, for the minimum width. */
  resize(pixel) { this.uniforms.uPixel.value = pixel; }

  dispose() {
    for (const { geometry, material } of [this.strands, this.haze]) { geometry.dispose(); material.dispose(); }
  }
}

/** Spread the falls over the crown: always the branch point farthest from those already taken. */
function chooseFalls(lines, random, floor) {
  const points = [];
  for (const line of lines) for (let i = 0; i < line.length; i += 4) {
    const [x, y, z, radius] = line.slice(i, i + 4);
    if (y < 4.0 || (Math.hypot(x, z) < 0.55 && y < 6.6)) continue;
    const a = Math.max(0, i - 4), b = Math.min(line.length - 4, i + 4);
    const run = [line[b] - line[a], line[b + 1] - line[a + 1], line[b + 2] - line[a + 2]];
    const size = Math.hypot(...run) || 1;
    points.push({ x, y, z, radius, tangent: run.map(v => v / size), room: Infinity });
  }
  const falls = [];
  let next = points.reduce((a, b) => (b.y > a.y ? b : a));
  while (falls.length < FALLS && next) {
    const { x, y, z, radius, tangent } = next;
    const seed = random(), high = Math.min(1, (y - 4) / 5);
    // Upper tiers are shorter, so the ones below stay visible as steps of their own.
    let length = 2.7 + random() * 2.5 + (1 - high) * 1.9;
    // In front of the trunk they stop early. Further out, about half of them hang down to the grass.
    const middle = Math.abs(x) < 1.5 && z > -0.4;
    const drop = y - floor(x, z), long = !middle && Math.hypot(x, z) > 1.8 && random() < 0.52;
    length = long ? drop * 1.06 : Math.min(length, middle ? y - 3.5 : drop - 0.6 - random() * 1.1);
    if (length > 0.8) {
      falls.push({
        x, y: y + radius * 0.8 + 0.10, z, tangent, across: Math.atan2(tangent[0], -tangent[2]) + (Math.hypot(tangent[0], tangent[2]) < 0.3 ? seed * 6 : 0),
        half: (0.28 + random() * 0.55) * (0.35 + 0.65 * Math.hypot(tangent[0], tangent[2])), radius: 0.20 + seed * 0.34 + radius * 0.6,
        length, long, seed, hue: 0.05 + random() * 0.5,
      });
    }
    next.room = 0;
    for (const point of points) {
      // Height counts less: falls should spread sideways before they stack up.
      point.room = Math.min(point.room, Math.hypot(point.x - x, (point.y - y) * 0.8, (point.z - z) * 0.7));
    }
    next = points.reduce((a, b) => (b.room > a.room ? b : a));
    if (next.room < 0.2) next = null;
  }
  return falls;
}
