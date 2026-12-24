import * as THREE from "three";
import { CONFIG, QUALITY } from "./config.js";
import { seededRandom } from "./utils.js";

const LIMIT = QUALITY.high;

/** Shared by grass and wildflowers: one gust travelling over the whole field. */
const common = /* glsl */ `
  uniform float uTime;
  uniform float uGrowth;
  attribute vec4 aPlace; // x, z, scale, yaw
  attribute float aSeed;
  varying float vDepth;
  varying float vSeed;
  varying vec2 vField;

  float grown() {
    float wait = clamp(length(aPlace.xy) / 16.0, 0.0, 1.0) * 0.45 + aSeed * 0.12;
    return smoothstep(0.0, 1.0, clamp((uGrowth - wait) / (1.0 - 0.57), 0.0, 1.0));
  }
  vec2 gust(vec2 field) {
    float wave = sin(field.x * 0.55 + field.y * 0.35 - uTime * 0.95);
    float detail = sin(field.x * 1.9 - uTime * 1.7 + aSeed * 6.3);
    return vec2(0.12 + wave * 0.16 + detail * 0.05, wave * 0.05);
  }
  vec3 turn(vec3 p, float a) {
    float c = cos(a), s = sin(a);
    return vec3(p.x * c + p.z * s, p.y, p.z * c - p.x * s);
  }
`;

const shade = /* glsl */ `
  uniform vec3 uFog;
  uniform float uFogDensity;
  uniform vec3 uPool;
  uniform vec3 uMoon;
  varying float vDepth;
  varying float vSeed;
  varying vec2 vField;
  vec3 atmosphere(vec3 color) {
    // A soft pool of rose light under the letter flowers, moonlight elsewhere.
    float pool = exp(-dot(vField * vec2(0.24, 0.34), vField * vec2(0.24, 0.34)));
    color *= mix(uMoon, uPool, pool);
    float fog = 1.0 - exp(-uFogDensity * uFogDensity * vDepth * vDepth);
    return mix(color, uFog, fog);
  }
`;

export function bladeGeometry() {
  const position = [], index = [], rows = 6;
  for (let i = 0; i < rows; i += 1) {
    const t = i / (rows - 1);
    const width = 0.5 * (1 - t ** 1.7);
    position.push(-width, t, 0, width, t, 0);
    if (i) { const a = i * 2 - 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setIndex(index);
  return geometry;
}

/** Collects small coloured patches. "tint" marks vertices that take the instance colour. */
class Shape {
  constructor() { this.position = []; this.normal = []; this.color = []; this.tint = []; this.index = []; }

  patch(rows, cols, point, color, tint) {
    const start = this.position.length / 3;
    const grid = [];
    for (let i = 0; i < rows; i += 1) for (let j = 0; j < cols; j += 1) {
      const t = i / (rows - 1), s = j / (cols - 1) * 2 - 1;
      const p = point(t, s);
      grid.push(p);
      this.position.push(p.x, p.y, p.z);
      const c = color(t, s);
      this.color.push(c.r, c.g, c.b);
      this.tint.push(tint);
    }
    for (let i = 0; i < rows; i += 1) for (let j = 0; j < cols; j += 1) {
      const at = (a, b) => grid[Math.min(rows - 1, Math.max(0, a)) * cols + Math.min(cols - 1, Math.max(0, b))];
      const n = at(i + 1, j).clone().sub(at(i - 1, j)).cross(at(i, j + 1).clone().sub(at(i, j - 1))).normalize();
      if (n.y < 0) n.negate();
      this.normal.push(n.x, n.y, n.z);
      if (i < rows - 1 && j < cols - 1) {
        const a = start + i * cols + j;
        this.index.push(a, a + 1, a + cols, a + 1, a + cols + 1, a + cols);
      }
    }
  }

  stem(height) {
    const dark = new THREE.Color("#1f3b2c"), light = new THREE.Color("#5f8058");
    for (const turn of [0, Math.PI / 2]) {
      this.patch(5, 2, (t, s) => new THREE.Vector3(Math.cos(turn) * s * 0.011, height * t, Math.sin(turn) * s * 0.011), t => dark.clone().lerp(light, t), 0);
    }
    for (const [y, angle, length] of [[0.24, 0.4, 0.3], [0.42, 3.4, 0.25]]) {
      this.patch(5, 3, (t, s) => {
        const w = 0.05 * Math.sin(Math.PI * Math.min(0.97, t + 0.03)) * s, x = length * t;
        return new THREE.Vector3(x * Math.cos(angle) - w * Math.sin(angle), y * height + x * 0.7 - t * t * 0.09, x * Math.sin(angle) + w * Math.cos(angle));
      }, t => dark.clone().lerp(light, 0.3 + t * 0.5), 0);
    }
  }

  blossom(center, radius, petals, tilt, inner) {
    const pose = new THREE.Matrix4().makeRotationX(tilt);
    const place = p => p.applyMatrix4(pose).add(center);
    const edge = new THREE.Color("#ffffff"), heart = new THREE.Color(inner);
    for (let k = 0; k < petals; k += 1) {
      const angle = k / petals * Math.PI * 2;
      this.patch(5, 3, (t, s) => {
        const w = radius * (2.2 / petals) * Math.sin(Math.PI * (0.12 + t * 0.72)) * s;
        const r = radius * (0.1 + t * (1 - 0.12 * s * s));
        return place(new THREE.Vector3(r * Math.cos(angle) - w * Math.sin(angle), radius * (0.32 * t - 0.24 * t * t + 0.1 * s * s * t), r * Math.sin(angle) + w * Math.cos(angle)));
      }, t => heart.clone().lerp(edge, Math.min(1, 0.25 + t)), 1);
    }
    const gold = new THREE.Color("#e2b45f"), amber = new THREE.Color("#94652f");
    this.patch(4, 9, (t, s) => {
      const phi = t * 1.5, a = s * Math.PI;
      return place(new THREE.Vector3(radius * 0.23 * Math.sin(phi) * Math.cos(a), radius * (0.08 + 0.17 * Math.cos(phi)), radius * 0.23 * Math.sin(phi) * Math.sin(a)));
    }, t => gold.clone().lerp(amber, t), 0);
  }

  build() {
    const geometry = new THREE.InstancedBufferGeometry();
    for (const [name, size] of [["position", 3], ["normal", 3], ["color", 3], ["tint", 1]]) {
      geometry.setAttribute(name, new THREE.Float32BufferAttribute(this[name], size));
    }
    geometry.setIndex(this.index);
    return geometry;
  }
}

function daisyShape() {
  const shape = new Shape();
  shape.stem(1);
  shape.blossom(new THREE.Vector3(0, 1, 0), 0.19, 10, 0.75, "#e9cfc4");
  return shape.build();
}

function sprayShape() {
  const shape = new Shape();
  shape.stem(0.82);
  [[0, 1, 0, 0.1], [-0.16, 0.88, 0.05, 0.085], [0.17, 0.9, -0.03, 0.085], [0.07, 0.76, 0.1, 0.075], [-0.09, 0.72, 0.08, 0.07]].forEach(([x, y, z, r]) => {
    const from = new THREE.Vector3(0, 0.55, 0), to = new THREE.Vector3(x, y, z);
    shape.patch(3, 2, (t, s) => from.clone().lerp(to, t).add(new THREE.Vector3(s * 0.006, 0, 0)), () => new THREE.Color("#527350"), 0);
    shape.blossom(to, r, 5, 0.7, "#c98ba4");
  });
  return shape.build();
}

function lavenderShape() {
  const shape = new Shape();
  shape.stem(0.75);
  const low = new THREE.Color("#8f86b8"), high = new THREE.Color("#ffffff");
  for (let k = 0; k < 26; k += 1) {
    const h = k / 25, angle = k * 2.4, reach = 0.066 * (1 - h * 0.65), y = 0.62 + h * 0.46;
    shape.patch(3, 3, (t, s) => {
      const r = reach * (0.2 + t), w = 0.026 * Math.sin(Math.PI * (0.2 + t * 0.65)) * s;
      return new THREE.Vector3(r * Math.cos(angle) - w * Math.sin(angle), y + t * 0.05, r * Math.sin(angle) + w * Math.cos(angle));
    }, t => low.clone().lerp(high, t), 1);
  }
  return shape.build();
}

export class Meadow {
  constructor(scene, quality) {
    this.scene = scene;
    this.random = seededRandom(8128);
    this.growth = { value: 0 };
    this.starlight = { value: 0 };
    this.uniforms = {
      uTime: { value: 0 }, uGrowth: this.growth,
      uFog: { value: new THREE.Color(CONFIG.horizon) }, uFogDensity: { value: 0.043 },
      uMoon: { value: new THREE.Color(0.66, 0.84, 0.92) }, uPool: { value: new THREE.Color(1.5, 1.34, 1.16) },
    };
    this.dpr = { value: 1 };
    this.objects = [];
    // Sky, stars and ground belong to both gardens; everything in "home" only to the first.
    this.home = new THREE.Group();
    scene.add(this.home);
    this.wild = [];
    this.posies = [];
    this.createSky();
    this.createStars();
    this.createGround();
    this.createGrass();
    this.createWildflowers();
    this.createFireflies();
    this.createHalos();
    this.setQuality(quality);
  }

  add(object, parent = this.home) {
    object.frustumCulled = false;
    parent.add(object);
    this.objects.push(object);
    return object;
  }

  createSky() {
    const material = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: { uHorizon: this.uniforms.uFog, uZenith: { value: new THREE.Color(CONFIG.background) } },
      vertexShader: `varying vec3 vRay; void main() { vRay = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uHorizon; uniform vec3 uZenith; varying vec3 vRay;
        void main() {
          vec3 ray = normalize(vRay);
          float azimuth = atan(ray.x, -ray.z);
          float glow = exp(-max(0.0, ray.y) * 6.5);
          vec3 color = mix(uZenith, uHorizon, glow);
          color += vec3(0.052, 0.022, 0.034) * exp(-ray.y * ray.y * 46.0 - azimuth * azimuth * 5.0);
          float far = 0.062 + 0.020 * sin(azimuth * 5.0 + 0.6) + 0.009 * sin(azimuth * 13.0);
          float near = 0.024 + 0.014 * sin(azimuth * 7.0 + 2.2) + 0.006 * sin(azimuth * 23.0);
          color = mix(color, uHorizon * 0.74, 1.0 - smoothstep(-0.004, 0.004, ray.y - far));
          color = mix(color, uHorizon * 0.52, 1.0 - smoothstep(-0.004, 0.004, ray.y - near));
          // Mist settles in the valley and hides the seam between field and hills.
          color = mix(uHorizon, color, smoothstep(-0.012, 0.075, ray.y));
          // Fine noise keeps the dark gradient from showing bands.
          color += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.0016;
          gl_FragColor = vec4(max(color, 0.0), 1.0);
        }
      `,
    });
    this.sky = this.add(new THREE.Mesh(new THREE.SphereGeometry(60, 48, 32), material), this.scene);
    this.sky.renderOrder = -1;
  }

  createStars() {
    const position = [], seed = [];
    for (let i = 0; i < 620; i += 1) {
      const azimuth = (this.random() - 0.5) * 2.6, rise = 0.13 + this.random() * 0.75;
      position.push(Math.sin(azimuth) * Math.cos(rise) * 55, Math.sin(rise) * 55, -Math.cos(azimuth) * Math.cos(rise) * 55);
      seed.push(this.random());
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute("aSeed", new THREE.Float32BufferAttribute(seed, 1));
    const material = new THREE.ShaderMaterial({
      uniforms: { uTime: this.uniforms.uTime, uDpr: this.dpr, uStarlight: this.starlight }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `uniform float uTime; uniform float uDpr; uniform float uStarlight; attribute float aSeed; varying float vLight;
        void main() {
          // Every star has its own moment to wake, with a small flare as it does.
          float wake = fract(aSeed * 91.7) * 0.86;
          float lit = clamp((uStarlight - wake) / 0.14, 0.0, 1.0);
          float flare = 1.0 + 0.9 * sin(lit * 3.14159);
          vLight = (0.26 + 0.9 * pow(aSeed, 3.0)) * (0.75 + 0.25 * sin(uTime * (0.6 + aSeed * 1.4) + aSeed * 90.0)) * smoothstep(0.0, 1.0, lit) * flare;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_PointSize = (1.6 + 2.4 * pow(aSeed, 5.0)) * uDpr; }`,
      fragmentShader: `varying float vLight; void main() { float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vec3(0.82, 0.88, 1.0), vLight * (1.0 - smoothstep(0.15, 0.5, d))); }`,
    });
    this.stars = this.add(new THREE.Points(geometry, material), this.scene);
    this.stars.renderOrder = -0.8;
  }

  createGround() {
    const material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: `varying float vDepth; varying float vSeed; varying vec2 vField;
        void main() { vField = position.xz; vSeed = 0.0; vec4 mv = modelViewMatrix * vec4(position, 1.0); vDepth = -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: shade + `void main() { gl_FragColor = vec4(atmosphere(vec3(0.006, 0.013, 0.010)), 1.0); }`,
    });
    const geometry = new THREE.PlaneGeometry(200, 90).rotateX(-Math.PI / 2);
    this.add(new THREE.Mesh(geometry, material), this.scene).position.y = CONFIG.groundY - 0.02;
  }

  /** Uneven tufts look planted by nature; an even random spread looks like noise. */
  scatter(count, spanX, near, far, tuft) {
    const place = [], seed = [];
    let centre = [0, 0];
    for (let i = 0; i < count; i += 1) {
      const depth = near + (far - near) * this.random() ** 1.35;
      if (i % 9 === 0) centre = [(this.random() - 0.5) * (spanX + Math.abs(near - depth) * 1.1), depth];
      const angle = this.random() * Math.PI * 2, reach = tuft * Math.sqrt(this.random());
      place.push([centre[0] + Math.cos(angle) * reach, centre[1] + Math.sin(angle) * reach]);
      seed.push(this.random());
    }
    return { place, seed };
  }

  createGrass() {
    const geometry = bladeGeometry();
    const { place, seed } = this.scatter(LIMIT.grass, 15, 6.2, -15, 0.8);
    const aPlace = [], aBlade = [];
    place.forEach(([x, z]) => {
      const edge = Math.min(1, Math.abs(x) / 7);
      const front = Math.max(0, z - 2.4) * 0.10;
      aPlace.push(x, z, 0.38 + this.random() ** 1.6 * 0.72 + edge * 0.36 - front, (this.random() - 0.5) * 2.4);
      aBlade.push(0.030 + this.random() * 0.032, (this.random() - 0.5) * 0.75);
    });
    geometry.setAttribute("aPlace", new THREE.InstancedBufferAttribute(new Float32Array(aPlace), 4));
    geometry.setAttribute("aBlade", new THREE.InstancedBufferAttribute(new Float32Array(aBlade), 2));
    geometry.setAttribute("aSeed", new THREE.InstancedBufferAttribute(new Float32Array(seed), 1));
    const material = new THREE.ShaderMaterial({
      uniforms: this.uniforms, side: THREE.DoubleSide,
      vertexShader: common + /* glsl */ `
        attribute vec2 aBlade; // width, natural lean
        varying float vHeight;
        varying float vSide;
        void main() {
          float t = position.y;
          float height = max(0.12, aPlace.z) * grown();
          vec2 wind = gust(aPlace.xy);
          vec3 p = turn(vec3(position.x * aBlade.x * 1.35, 0.0, 0.0), aPlace.w);
          p.x += (aBlade.y + wind.x) * t * t * height;
          p.z += (wind.y + aBlade.y * 0.3) * t * t * height;
          p.y = t * height * (1.0 - 0.16 * t * abs(aBlade.y + wind.x));
          p += vec3(aPlace.x, ${CONFIG.groundY.toFixed(3)} - 0.03, aPlace.y);
          vHeight = t; vSide = position.x * 2.0; vSeed = aSeed; vField = aPlace.xy;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          vDepth = -mv.z;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: shade + /* glsl */ `
        varying float vHeight;
        varying float vSide;
        void main() {
          vec3 root = vec3(0.006, 0.016, 0.012);
          vec3 tip = mix(vec3(0.060, 0.150, 0.076), vec3(0.165, 0.225, 0.092), vSeed * vSeed);
          vec3 color = mix(root, tip, pow(clamp(vHeight, 0.0, 1.0), 1.25));
          // Clamped: on a blade seen edge-on, antialiasing reads far outside it and bloom made a white square of that.
          color *= 0.86 + 0.22 * min(1.0, vSide * vSide);
          color += vec3(0.055, 0.085, 0.075) * smoothstep(0.62, 1.0, vHeight);
          gl_FragColor = vec4(atmosphere(color), 1.0);
        }
      `,
    });
    this.grass = this.add(new THREE.Mesh(geometry, material));
  }

  createWildflowers() {
    const material = new THREE.ShaderMaterial({
      uniforms: this.uniforms, side: THREE.DoubleSide,
      vertexShader: common + /* glsl */ `
        attribute vec3 color;
        attribute float tint;
        attribute vec3 aTint;
        varying vec3 vColor;
        varying vec3 vNormalWorld;
        void main() {
          float g = grown();
          vec3 p = turn(position, aPlace.w) * aPlace.z * g;
          vec2 wind = gust(aPlace.xy);
          float bend = position.y * position.y * aPlace.z * 0.42 * g;
          p.xz += wind * bend;
          p += vec3(aPlace.x, ${CONFIG.groundY.toFixed(3)}, aPlace.y);
          vColor = color * mix(vec3(1.0), aTint, tint);
          vNormalWorld = turn(normal, aPlace.w);
          vSeed = aSeed; vField = aPlace.xy;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          vDepth = -mv.z;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: shade + /* glsl */ `
        varying vec3 vColor;
        varying vec3 vNormalWorld;
        void main() {
          vec3 n = vNormalWorld / max(0.0001, length(vNormalWorld));
          float key = max(0.0, dot(n, normalize(vec3(-0.35, 0.65, 0.68))));
          float rim = pow(max(0.0, dot(n, normalize(vec3(0.5, 0.5, -0.7)))), 2.0);
          vec3 light = vec3(0.16, 0.20, 0.23) + vec3(0.62, 0.54, 0.49) * key + vec3(0.12, 0.20, 0.25) * rim;
          gl_FragColor = vec4(atmosphere(vColor * light), 1.0);
        }
      `,
    });
    const species = [
      { geometry: daisyShape(), share: 0.42, size: [0.50, 0.46], colors: ["#fff3e4", "#fbe0e6", "#f3c4d4", "#fff0c9"] },
      { geometry: sprayShape(), share: 0.30, size: [0.55, 0.50], colors: ["#f4b9cc", "#ffe9ef", "#e79ab8"] },
      { geometry: lavenderShape(), share: 0.28, size: [0.78, 0.62], colors: ["#b6a6ea", "#9c8fdc", "#d0b5e8"] },
    ];
    for (const { geometry, share, size, colors } of species) {
      const count = Math.round(LIMIT.wildflowers * share);
      const { place, seed } = this.scatter(count, 13, 4.2, -11, 1.9);
      const aPlace = [], aTint = [], color = new THREE.Color();
      place.forEach(([x, z], i) => {
        // A grassy clearing leaves room for the line of text and the main stems.
        if (z > 1.1 && Math.abs(x) < 1.7) { x += Math.sign(x || 1) * 1.8; place[i][0] = x; }
        // Low flowers in front keep the stems of the letter flowers in view.
        const front = Math.max(0, z) * 0.07;
        aPlace.push(x, z, size[0] + this.random() * size[1] + Math.min(0.35, Math.abs(x) * 0.05) - front, (this.random() - 0.5) * 1.5);
        color.set(colors[Math.floor(this.random() * colors.length)]);
        aTint.push(color.r, color.g, color.b);
      });
      geometry.setAttribute("aPlace", new THREE.InstancedBufferAttribute(new Float32Array(aPlace), 4));
      geometry.setAttribute("aTint", new THREE.InstancedBufferAttribute(new Float32Array(aTint), 3));
      geometry.setAttribute("aSeed", new THREE.InstancedBufferAttribute(new Float32Array(seed), 1));
      this.wild.push({ mesh: this.add(new THREE.Mesh(geometry, material)), share });
    }
    this.createPosies(material);
  }

  /** Small flowers gathered at the foot of the centre flower, where only grass grew. */
  createPosies(material) {
    const random = seededRandom(5150);
    const species = [
      { geometry: daisyShape(), share: 0.50, height: 0.86, colors: ["#fff6ea", "#ffd9cf", "#ffc2b4", "#ffe7b8"] },
      { geometry: sprayShape(), share: 0.32, height: 0.94, colors: ["#ffb3a6", "#ffe3dc", "#f59fb0"] },
      { geometry: lavenderShape(), share: 0.18, height: 1.10, colors: ["#b6a6ea", "#cdbcf4"] },
    ];
    const spots = [];
    for (const { geometry, share, height, colors } of species) {
      const count = Math.round(LIMIT.posies * share);
      const aPlace = [], aTint = [], aSeed = [], color = new THREE.Color();
      for (let i = 0; i < count; i += 1) {
        // Of a few random places take the one furthest from its neighbours, so no gap stays open.
        let best, room = -1;
        for (let attempt = 0; attempt < 14; attempt += 1) {
          const angle = random() * Math.PI * 2, reach = Math.sqrt(random());
          const x = Math.cos(angle) * reach * 2.3, z = 1.05 + Math.sin(angle) * reach * 1.65;
          const near = Math.min(9, ...spots.map(([a, b]) => Math.hypot(a - x, b - z)));
          if (near > room) { room = near; best = [x, z]; }
        }
        spots.push(best);
        // Tall at the back and low in front: a soft mound that leaves the hint readable.
        const slope = 1 - 0.13 * Math.max(0, best[1]);
        aPlace.push(best[0], best[1], height * slope * (0.72 + random() * 0.42), (random() - 0.5) * 1.5);
        color.set(colors[Math.floor(random() * colors.length)]);
        aTint.push(color.r, color.g, color.b);
        aSeed.push(random());
      }
      geometry.setAttribute("aPlace", new THREE.InstancedBufferAttribute(new Float32Array(aPlace), 4));
      geometry.setAttribute("aTint", new THREE.InstancedBufferAttribute(new Float32Array(aTint), 3));
      geometry.setAttribute("aSeed", new THREE.InstancedBufferAttribute(new Float32Array(aSeed), 1));
      this.posies.push({ mesh: this.add(new THREE.Mesh(geometry, material)), share });
    }
  }

  /** Fireflies drift over the field; a few always circle the flowers that hold a letter. */
  createFireflies() {
    const drifting = 46, perFlower = 7;
    const position = [], home = [], seed = [];
    for (let i = 0; i < drifting + perFlower * 3; i += 1) {
      const free = i < drifting;
      position.push(free ? (this.random() - 0.5) * 15 : 0, free ? CONFIG.groundY + 0.4 + this.random() * 2.6 : 0, free ? 3.5 - this.random() * 10 : 0);
      home.push(free ? -1 : Math.floor((i - drifting) / perFlower));
      seed.push(this.random());
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute("aHome", new THREE.Float32BufferAttribute(home, 1));
    geometry.setAttribute("aSeed", new THREE.Float32BufferAttribute(seed, 1));
    this.homes = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const material = new THREE.ShaderMaterial({
      uniforms: { ...this.uniforms, uHomes: { value: this.homes }, uDpr: this.dpr },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        uniform float uTime; uniform float uDpr; uniform vec3 uHomes[3];
        attribute float aHome; attribute float aSeed; varying float vGlow;
        void main() {
          float a = uTime * (0.32 + aSeed * 0.3) + aSeed * 40.0;
          vec3 p = position + vec3(sin(a) * 0.6, sin(a * 1.4) * 0.28, cos(a * 0.8) * 0.5);
          if (aHome > -0.5) {
            vec3 centre = aHome < 0.5 ? uHomes[0] : aHome < 1.5 ? uHomes[1] : uHomes[2];
            float reach = 0.78 + aSeed * 0.36;
            p = centre + vec3(cos(a) * reach, sin(a * 1.3) * 0.62, sin(a) * reach * 0.6 + 0.3);
          }
          vGlow = 0.25 + 0.75 * pow(0.5 + 0.5 * sin(uTime * (0.8 + aSeed) + aSeed * 60.0), 2.0);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp((95.0 + aSeed * 65.0) / -mv.z, 3.0, 16.0) * uDpr;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uGrowth; varying float vGlow;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          float alpha = exp(-d * d * 26.0) + 0.20 * exp(-d * d * 5.0) * (1.0 - smoothstep(0.7, 1.0, d));
          gl_FragColor = vec4(vec3(1.0, 0.76, 0.42), alpha * vGlow * smoothstep(0.55, 1.0, uGrowth));
        }
      `,
    });
    this.add(new THREE.Points(geometry, material));
  }

  /** Warm halos behind the letter flowers, visible with or without the bloom pass. */
  createHalos() {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 128;
    const context = canvas.getContext("2d");
    const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, "rgba(255,205,150,1)");
    gradient.addColorStop(0.38, "rgba(255,160,140,.34)");
    gradient.addColorStop(1, "rgba(255,150,130,0)");
    context.fillStyle = gradient;
    context.fillRect(0, 0, 128, 128);
    this.haloTexture = new THREE.CanvasTexture(canvas);
    this.haloTexture.colorSpace = THREE.SRGBColorSpace;
    this.halos = this.homes.map(() => new THREE.Sprite(new THREE.SpriteMaterial({
      map: this.haloTexture, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    })));
    this.home.add(...this.halos);
  }

  setQuality(name) {
    const profile = QUALITY[name];
    this.grass.geometry.instanceCount = profile.grass;
    this.wild.forEach(({ mesh, share }) => { mesh.geometry.instanceCount = Math.round(profile.wildflowers * share); });
    this.posies.forEach(({ mesh, share }) => { mesh.geometry.instanceCount = Math.round(profile.posies * share); });
    this.dpr.value = Math.min(devicePixelRatio || 1, profile.dpr);
  }

  /** The sky is endless: it walks along, and turns violet on the way to the tree. */
  travel(x, tint) {
    this.sky.position.x = this.stars.position.x = x;
    this.uniforms.uFog.value.copy(tint.horizon);
    this.uniforms.uFogDensity.value = tint.haze;
    this.sky.material.uniforms.uZenith.value.copy(tint.zenith);
  }

  /** Call after the flowers have moved so the fireflies stay with their blossoms. */
  update(time, letterFlowers) {
    this.uniforms.uTime.value = time;
    letterFlowers.forEach((flower, i) => {
      const halo = this.halos[i];
      if (!halo) return;
      flower.proxy.getWorldPosition(this.homes[i]);
      halo.position.copy(this.homes[i]);
      halo.position.z -= 0.55;
      const breath = 0.5 + 0.5 * Math.sin(time * 1.5 + flower.index * 1.7);
      halo.scale.setScalar(flower.definition.scale * (2.9 + breath * 0.4));
      halo.material.opacity = flower.uniforms.uBloom.value * (0.08 + breath * 0.11);
    });
  }

  dispose() {
    this.home.removeFromParent();
    this.halos.forEach(halo => { halo.material.dispose(); });
    this.haloTexture.dispose();
    new Set(this.objects.map(object => object.material)).forEach(material => material.dispose());
    this.objects.forEach(object => { object.removeFromParent(); object.geometry.dispose(); });
  }
}
