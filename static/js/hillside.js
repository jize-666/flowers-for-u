import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { CONFIG } from "./config.js";
import { bladeGeometry } from "./meadow.js";
import { seededRandom } from "./utils.js";

/** The crown of the hill, where the tree stands. */
export const HILLTOP = { z: -38, rise: 7.4 };
const STREAM = { from: -3.6, to: HILLTOP.z + 4.6 };

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Middle and half width of the stream: it leaves the roots, swings twice and widens towards the viewer. */
export function streamAt(z) {
  const u = Math.min(1, Math.max(0, (z - STREAM.from) / (STREAM.to - STREAM.from)));
  return { x: 7.4 * (1 - u) ** 0.9 * Math.sin(u * 7.4 + 3.5), half: 0.34 + 1.25 * (1 - u) ** 1.2 };
}

function slope(x, z) {
  // Gentle at first and steeper further up, like the seats of a theatre: every part stays in view.
  const t = Math.min(1.06, Math.max(0, (-z - 2.5) / (-HILLTOP.z - 2.5)));
  const up = 0.35 * t + 0.65 * t * t;
  // Higher at the sides, so the hillside holds the view like two hands.
  const sides = 2.3 * smooth(6, 26, Math.abs(x)) * smooth(-6, -26, z);
  const waves = 0.34 * Math.sin(x * 0.33 + z * 0.21) * Math.sin(z * 0.27 + 1.3) * smooth(-6, -14, z);
  const mound = 1.3 * Math.exp(-(x * x + (z - HILLTOP.z) ** 2) / 60);
  const behind = -2.2 * smooth(HILLTOP.z - 6, HILLTOP.z - 26, z);
  return HILLTOP.rise * up + sides + waves + mound + behind;
}

/** Height of the ground above the floor of the garden. */
export function groundAt(x, z) {
  const { x: middle, half } = streamAt(z);
  const wet = smooth(STREAM.from + 1.2, STREAM.from - 1.5, z) * smooth(STREAM.to - 0.6, STREAM.to + 0.8, z);
  const bed = 1 - smooth(half * 0.75, half * 1.7 + 0.35, Math.abs(x - middle));
  return slope(x, z) * (1 - bed * wet) + slope(middle, z) * bed * wet - 0.30 * bed * wet;
}

/** How far a spot lies from the water's edge; negative is in the water. */
export function bankAt(x, z) {
  if (z > STREAM.from || z < STREAM.to) return 9;
  const { x: middle, half } = streamAt(z);
  return Math.abs(x - middle) - half;
}

/** Things shrink with distance a little faster than they would, which makes the hill look larger than it is. */
export const smaller = z => 1 - 0.72 * smooth(-2, -30, z);

// Side of the stream (-1 left, 1 right) and depth. They stand along the water and lead the eye uphill.
const LANTERNS = [[1, -7.4], [-1, -11.2], [1, -15.0], [-1, -18.6], [1, -22.6], [-1, -26.2], [1, -29.4], [-1, -32]].map(([side, z]) => {
  const { x, half } = streamAt(z);
  const scale = 1.45 * smaller(z);
  return { x: x + side * (half + 0.55 + scale * 0.55), z, scale };
});

/** Each lantern keeps a clear spot, also towards the viewer. */
export const byLantern = (x, z) => LANTERNS.some(lamp => Math.abs(x - lamp.x) < 0.9 * lamp.scale && z > lamp.z - 0.5 * lamp.scale && z < lamp.z + 2.6 * lamp.scale);

/** Light that reaches the ground: violet under the tree, warm round the lanterns, sea-green along the water. */
function lightAt(x, z, into) {
  const crown = Math.exp(-((x * x) + (z - HILLTOP.z - 5) ** 2) / 210);
  into.set(0.80 * crown, 0.32 * crown, 1.10 * crown);
  const wet = Math.exp(-(Math.max(0, bankAt(x, z)) ** 2) * 1.5) * smooth(-3, -9, z);
  into.x += 0.05 * wet; into.y += 0.26 * wet; into.z += 0.34 * wet;
  for (const lamp of LANTERNS) {
    const near = Math.exp(-((x - lamp.x) ** 2 + (z - lamp.z) ** 2) / (3.4 * lamp.scale ** 2 + 0.3));
    into.x += 1.05 * near; into.y += 0.50 * near; into.z += 0.14 * near;
  }
  return into;
}

const veil = /* glsl */ `
  uniform vec3 uFog; uniform float uFogDensity; uniform float uGrowth; uniform float uTime; varying float vDepth;
  vec3 veil(vec3 color) { return mix(uFog, color, exp(-uFogDensity * uFogDensity * vDepth * vDepth)); }
`;

/** Lets a thing appear grain by grain while you walk towards the garden, without sorting or blending. */
const GRAIN = "uniform float uArrive;\nvoid arrive() { if (uArrive < 0.999 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) >= uArrive) discard; }\n";
export function appear(material, arrive) {
  const before = material.onBeforeCompile;
  material.onBeforeCompile = shader => {
    before.call(material, shader);
    shader.uniforms.uArrive = arrive;
    shader.fragmentShader = GRAIN + shader.fragmentShader.replace("void main() {", "void main() {\narrive();");
  };
  return material;
}

export class Hillside {
  constructor({ shared, grass, growth, time, limit, arrive }) {
    this.arrive = arrive;
    this.group = new THREE.Group();
    this.group.position.y = CONFIG.groundY;
    this.owned = [];
    this.limit = limit;
    this.random = seededRandom(4417);
    this.uniforms = { uFog: shared.uFog, uFogDensity: shared.uFogDensity, uGrowth: growth.grass, uTime: time };
    this.lilies = { value: 0 };
    this.addGround();
    this.addGrass(grass);
    this.addStream();
    this.addDrifts(growth.lilies);
    this.addLanterns();
    this.addRocks();
    this.addPines();
    this.addMist();
  }

  add(geometry, material, order = 0) {
    this.owned.push(geometry, material);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    this.group.add(mesh);
    return mesh;
  }

  shader(vertexShader, fragmentShader, more = {}) {
    const { uniforms = {}, ...rest } = more;
    return appear(new THREE.ShaderMaterial({ uniforms: { ...this.uniforms, ...uniforms }, vertexShader: veil + vertexShader, fragmentShader: veil + fragmentShader, ...rest }), this.arrive);
  }

  addGround() {
    const position = [], light = [], index = [], cols = 96, rows = 100, glow = new THREE.Vector3();
    for (let i = 0; i <= rows; i += 1) for (let j = 0; j <= cols; j += 1) {
      const z = 15 - (i / rows) ** 1.1 * 82, s = j / cols * 2 - 1;
      // Denser in the middle, where the stream runs.
      const x = Math.sign(s) * (Math.abs(s) * 13 + Math.abs(s) ** 4 * 58);
      position.push(x, groundAt(x, z), z);
      lightAt(x, z, glow);
      light.push(glow.x, glow.y, glow.z);
      if (i && j) { const a = (i - 1) * (cols + 1) + j - 1; index.push(a, a + 1, a + cols + 1, a + 1, a + cols + 2, a + cols + 1); }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute("aLight", new THREE.Float32BufferAttribute(light, 3));
    geometry.setIndex(index);
    this.add(geometry, this.shader(/* glsl */ `
      attribute vec3 aLight; varying vec3 vLight; varying vec3 vSpot;
      void main() { vLight = aLight; vSpot = position; vec4 mv = modelViewMatrix * vec4(position, 1.0); vDepth = -mv.z; gl_Position = projectionMatrix * mv; }`, /* glsl */ `
      varying vec3 vLight; varying vec3 vSpot;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        float turf = 0.55 + 0.75 * noise(vSpot.xz * 1.3) * noise(vSpot.xz * vec2(9.0, 3.5) + 4.0) + 0.25 * noise(vSpot.xz * vec2(26.0, 9.0));
        vec3 color = vec3(0.012, 0.026, 0.030) * turf + vec3(0.075, 0.125, 0.110) * turf * vLight * smoothstep(0.1, 0.9, uGrowth);
        gl_FragColor = vec4(veil(color), 1.0);
      }`));
  }

  /** The same blades as in the first garden, set on the slope and lit by what stands near them. */
  addGrass(material) {
    const { random } = this, count = this.limit.grass;
    const place = [], blade = [], seed = [], ground = [], glow = new THREE.Vector3();
    for (let i = 0; i < count; i += 1) {
      let x, z, tuft = 0;
      do {
        const far = i % 5 > 2;
        z = far ? -7 - random() ** 1.2 * 27 : 6.4 - random() ** 1.1 * 15;
        x = (random() - 0.5) * 2 * (far ? 6 + (13.7 - z) * 0.36 : 5 + (13.7 - z) * 0.5);
        tuft = Math.sin(x * 1.7 + z * 0.6) * Math.sin(z * 1.9 - x * 0.4);
      } while (bankAt(x, z) < 0.05 || random() > 0.72 + tuft * 0.4);
      const size = smaller(z);
      const height = (0.34 + random() ** 1.6 * 0.66 + tuft * 0.12) * (0.35 + 0.65 * size) - Math.max(0, z - 2.4) * 0.09;
      place.push(x, z, height, (random() - 0.5) * 2.4);
      blade.push((0.030 + random() * 0.032) * (z < -7 ? 1.5 : 1), (random() - 0.5) * 0.75);
      seed.push(random());
      lightAt(x, z, glow);
      ground.push(groundAt(x, z), glow.x, glow.y, glow.z);
    }
    const geometry = bladeGeometry();
    for (const [name, list, size] of [["aPlace", place, 4], ["aBlade", blade, 2], ["aSeed", seed, 1], ["aGround", ground, 4]]) geometry.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(list), size));
    material.vertexShader = `attribute vec4 aGround; varying vec3 vGlow;\n${material.vertexShader}`.replace("vec4 mv = modelViewMatrix", "p.y += aGround.x; vGlow = aGround.yzw;\n          vec4 mv = modelViewMatrix");
    material.fragmentShader = `varying vec3 vGlow;\n${material.fragmentShader}`.replace("gl_FragColor =", "color += color * vGlow * 2.6;\n          gl_FragColor =");
    this.grass = this.add(geometry, material);
    // The blades already carry the height of the floor.
    this.grass.position.y = -CONFIG.groundY;
  }

  /** Light runs from the roots into the water and the water shows the tree upside down. */
  addStream() {
    const position = [], flow = [], index = [], rows = 120, cols = 8;
    for (let i = 0; i <= rows; i += 1) {
      const z = STREAM.from + (STREAM.to - STREAM.from) * i / rows, { x, half } = streamAt(z), level = slope(x, z) - 0.10;
      for (let j = 0; j <= cols; j += 1) {
        const s = j / cols * 2 - 1;
        position.push(x + s * half * 1.35, level, z);
        flow.push(s * 1.35, i / rows, half);
        if (i && j) { const a = (i - 1) * (cols + 1) + j - 1; index.push(a, a + 1, a + cols + 1, a + 1, a + cols + 2, a + cols + 1); }
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute("aFlow", new THREE.Float32BufferAttribute(flow, 3));
    geometry.setIndex(index);
    this.add(geometry, this.shader(/* glsl */ `
      attribute vec3 aFlow; varying vec3 vFlow; varying vec3 vSpot;
      void main() { vFlow = aFlow; vSpot = position; vec4 mv = modelViewMatrix * vec4(position, 1.0); vDepth = -mv.z; gl_Position = projectionMatrix * mv; }`, /* glsl */ `
      varying vec3 vFlow; varying vec3 vSpot; uniform float uCrown;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        float across = abs(vFlow.x);
        float run = vSpot.z * 1.0 - uTime * 0.55;
        float ripple = noise(vec2(vFlow.x * vFlow.z * 3.2, run * 0.9)) * 0.6 + noise(vec2(vFlow.x * vFlow.z * 8.0 + 7.0, run * 2.6)) * 0.4;
        // Hanging strands seen in the water: tall soft streaks, broken by the ripples.
        float streak = smoothstep(0.42, 0.85, noise(vec2(vFlow.x * (2.4 + vFlow.z * 2.2) + ripple * 1.4, vSpot.z * 0.42)));
        vec3 deep = vec3(0.012, 0.030, 0.070);
        vec3 crown = mix(vec3(0.34, 0.12, 0.62), vec3(0.95, 0.42, 0.86), streak);
        vec3 color = deep + crown * (0.10 + 0.42 * streak) * uCrown * smoothstep(0.02, 0.55, vFlow.y + 0.12);
        float lines = smoothstep(0.62, 0.80, ripple);
        color += vec3(0.16, 0.62, 0.74) * lines * 0.34 * uCrown;
        float shore = smoothstep(0.70, 0.98, across + (ripple - 0.5) * 0.22);
        color += vec3(0.12, 0.72, 0.74) * shore * (0.30 + 0.25 * sin(vSpot.z * 1.4 + uTime * 0.9)) * uCrown;
        float edge = smoothstep(1.34, 1.02, across + (ripple - 0.5) * 0.18);
        gl_FragColor = vec4(veil(color), edge * smoothstep(0.0, 0.05, vFlow.y) * smoothstep(1.0, 0.90, vFlow.y));
      }`, { transparent: true, depthWrite: false, uniforms: { uCrown: this.crown = { value: 0 } } }), 1);
  }

  /** Whole banks of spider lilies further up, too far away for single petals. */
  addDrifts(uField) {
    const { random } = this, count = this.limit.drifts;
    const spot = [], look = [], glow = new THREE.Vector3(), all = [];
    let guard = 0;
    while (all.length < count && guard < count * 60) {
      guard += 1;
      const z = -13.5 - random() ** 0.9 * 22, x = (random() - 0.5) * 2 * (5 + (13.7 - z) * 0.36);
      const bank = bankAt(x, z);
      if (bank < 0.16 || Math.hypot(x, z - HILLTOP.z) < 4.2) continue;
      if (byLantern(x, z)) continue;
      // They love the water's edge and otherwise stand in clumps, with grass showing between.
      const clump = Math.sin(x * 0.62 + z * 0.31 + 1.0) * Math.sin(z * 0.53 - x * 0.24);
      if (random() > Math.max(0.85 * Math.exp(-bank * 0.9), 0.02 + 1.5 * Math.max(0, clump - 0.18))) continue;
      const size = 0.54 * smaller(z) * (0.8 + random() * 0.4);
      lightAt(x, z, glow);
      all.push({ s: [x, groundAt(x, z), z, size], l: [random(), Math.min(0.5, (-z - 7) * 0.013 + random() * 0.14), glow.x * 0.5 + glow.z * 0.5, glow.x] });
    }
    all.forEach(({ s, l }) => { spot.push(...s); look.push(...l); });
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    geometry.setAttribute("aSpot", new THREE.InstancedBufferAttribute(new Float32Array(spot), 4));
    geometry.setAttribute("aLook", new THREE.InstancedBufferAttribute(new Float32Array(look), 4));
    geometry.instanceCount = all.length;
    this.drifts = this.add(geometry, this.shader(/* glsl */ `
      attribute vec4 aSpot; attribute vec4 aLook; uniform float uField; varying vec2 vPoint; varying vec4 vLook; varying float vOpen;
      void main() {
        float grown = clamp((uField * 1.5 - aLook.y) * 1.3, 0.0, 1.0);
        vOpen = smoothstep(0.3, 1.0, grown); vLook = aLook;
        vPoint = vec2(position.x, position.y * 3.0 - 2.0);
        vec4 mv = modelViewMatrix * vec4(aSpot.xyz, 1.0);
        float sway = sin(uTime * 0.8 + aLook.x * 6.3 + aSpot.x) * 0.10 * position.y;
        mv.xy += vec2(position.x + sway, position.y * 3.0 * smoothstep(0.0, 0.6, grown)) * aSpot.w;
        vDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }`, /* glsl */ `
      varying vec2 vPoint; varying vec4 vLook; varying float vOpen;
      void main() {
        vec2 p = vPoint;
        float r = length(p * vec2(1.0, 1.12)), a = atan(p.x, p.y);
        // Petals curl round, so their bands bend with the distance from the middle.
        float petal = 0.62 * abs(sin(a * 5.5 + vLook.x * 6.0 + r * 3.4)) + 0.38 * abs(sin(a * 8.5 - vLook.x * 11.0 - r * 2.0));
        float head = step(r, vOpen * (0.46 + 0.20 * petal)) * step(0.16, petal + 0.30 - r * 0.45);
        // Long filaments, only upwards and to the sides.
        float ray = abs(sin(a * 8.0 + vLook.x * 9.0));
        float thread = step(ray, 0.17 / max(r, 0.2) * 0.8) * step(r, vOpen * 0.98) * step(0.4, r) * step(-0.25, p.y);
        float stem = step(abs(p.x + sin(p.y * 1.2 + vLook.x * 5.0) * 0.03), 0.055) * step(p.y, -0.1);
        if (head + thread + stem < 0.5) discard;
        vec3 red = mix(vec3(0.34, 0.006, 0.030), vec3(0.92, 0.026, 0.050), petal * (0.55 + 0.45 * smoothstep(-0.5, 0.6, p.y)));
        vec3 color = head > 0.5 ? red : thread > 0.5 ? vec3(0.50, 0.020, 0.075) : vec3(0.040, 0.080, 0.035);
        color *= (0.17 + 0.15 * vLook.x) * (1.0 + vLook.z * 0.9 + vLook.w * 0.8);
        gl_FragColor = vec4(veil(color), 1.0);
      }`, { side: THREE.DoubleSide, uniforms: { uField } }));
  }

  /** Stone lanterns of one kind, near and far: the eye measures the hill with them. */
  addLanterns() {
    const part = (geometry, y) => geometry.toNonIndexed().rotateY(Math.PI / 4).translate(0, y, 0);
    const four = (top, bottom, height, y) => part(new THREE.CylinderGeometry(top, bottom, height, 4, 1), y);
    const stone = mergeGeometries([
      four(0.44, 0.50, 0.14, 0.07), four(0.30, 0.38, 0.12, 0.20), new THREE.CylinderGeometry(0.15, 0.18, 0.92, 10, 1).toNonIndexed().translate(0, 0.70, 0),
      four(0.44, 0.24, 0.16, 1.22), four(0.40, 0.44, 0.07, 1.33),
      // Four corner posts of the lamp house.
      ...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => new THREE.BoxGeometry(0.07, 0.36, 0.07).toNonIndexed().translate(x * 0.19, 1.54, z * 0.19)),
      four(0.44, 0.66, 0.08, 1.74), four(0.16, 0.62, 0.26, 1.90), new THREE.SphereGeometry(0.10, 8, 6).scale(1, 1.35, 1).toNonIndexed().translate(0, 2.10, 0),
    ]);
    stone.computeVertexNormals();
    const flame = new THREE.BoxGeometry(0.33, 0.34, 0.33).translate(0, 1.54, 0);
    const rock = new THREE.MeshStandardMaterial({ color: "#45424f", roughness: 0.95, flatShading: true });
    const lit = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.9, 1.02, 0.42) });
    const pose = new THREE.Object3D();
    for (const [geometry, material] of [[stone, rock], [flame, lit]]) {
      const mesh = new THREE.InstancedMesh(geometry, material, LANTERNS.length);
      LANTERNS.forEach(({ x, z, scale }, i) => {
        pose.position.set(x, groundAt(x, z) - 0.06, z);
        pose.rotation.set(0.02 * Math.sin(i * 7), 0.35 + i * 0.4, 0.035 * Math.sin(i * 3 + 1));
        pose.scale.setScalar(scale);
        pose.updateMatrix();
        mesh.setMatrixAt(i, pose.matrix);
      });
      mesh.frustumCulled = false;
      this.owned.push(geometry, material, mesh);
      this.group.add(mesh);
    }
    [rock, lit].forEach(material => appear(material, this.arrive));
    const glow = new THREE.InstancedBufferGeometry();
    glow.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    glow.setIndex([0, 1, 2, 0, 2, 3]);
    glow.setAttribute("aSpot", new THREE.InstancedBufferAttribute(new Float32Array(LANTERNS.flatMap(({ x, z, scale }) => [x, groundAt(x, z) + 1.5 * scale, z, scale])), 4));
    glow.instanceCount = LANTERNS.length;
    this.add(glow, this.shader(/* glsl */ `
      attribute vec4 aSpot; varying vec2 vPoint; varying float vBeat;
      void main() {
        vPoint = position.xy; vBeat = 0.86 + 0.10 * sin(uTime * 2.1 + aSpot.z) + 0.04 * sin(uTime * 7.3 + aSpot.x * 3.0);
        vec4 mv = modelViewMatrix * vec4(aSpot.xyz, 1.0); mv.z += 0.4 * aSpot.w; mv.xy += position.xy * aSpot.w * 1.9; vDepth = -mv.z; gl_Position = projectionMatrix * mv;
      }`, /* glsl */ `
      varying vec2 vPoint; varying float vBeat;
      void main() { float a = max(0.0, 1.0 - length(vPoint)); gl_FragColor = vec4(vec3(1.0, 0.50, 0.18) * a * a * a * 0.62 * vBeat * smoothstep(0.2, 0.9, uGrowth), 0.0); }`,
      { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), 4);
  }

  /** Mossy boulders along the water, and a row of stones to cross it on. */
  addRocks() {
    const { random } = this;
    const geometry = new THREE.IcosahedronGeometry(1, 3), position = geometry.attributes.position, color = [], p = new THREE.Vector3();
    for (let i = 0; i < position.count; i += 1) {
      p.fromBufferAttribute(position, i);
      const bump = 1 + 0.16 * Math.sin(p.x * 2.7 + 1) * Math.sin(p.y * 3.1) + 0.10 * Math.sin(p.z * 5.3 + p.x * 3.0) + 0.05 * Math.sin(p.y * 11 + p.z * 7);
      p.multiplyScalar(bump);
      position.setXYZ(i, p.x, p.y, p.z);
      const moss = smooth(0.25, 0.8, p.y + 0.2 * Math.sin(p.x * 6) * Math.sin(p.z * 5));
      color.push(0.075 - 0.035 * moss, 0.075 - 0.008 * moss, 0.095 - 0.055 * moss);
    }
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(color, 3));
    geometry.computeVertexNormals();
    const spots = [];
    for (let i = 0; i < 46; i += 1) {
      const z = -4.4 - random() * 28, { x, half } = streamAt(z), side = random() < 0.5 ? -1 : 1, size = (0.20 + random() ** 2 * 0.62) * smaller(z);
      const at = x + side * (half + size * 0.2 + random() * 0.4);
      spots.push([at, groundAt(at, z) + size * 0.06, z, size * (1 + random() * 0.6), size * (0.55 + random() * 0.3), size]);
    }
    const cross = -16.4, bridge = streamAt(cross);
    for (let i = 0; i < 6; i += 1) {
      const s = (i - 2.5) / 2.5, z = cross + s * 0.7;
      spots.push([bridge.x + s * bridge.half * 1.25, slope(bridge.x, z) - 0.06, z, 0.24, 0.13, 0.22]);
    }
    const material = appear(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }), this.arrive);
    const mesh = new THREE.InstancedMesh(geometry, material, spots.length), pose = new THREE.Object3D();
    spots.forEach(([x, y, z, a, b, c], i) => {
      pose.position.set(x, y, z);
      pose.rotation.set(0, random() * 6.28, 0);
      pose.scale.set(a, b, c);
      pose.updateMatrix();
      mesh.setMatrixAt(i, pose.matrix);
    });
    mesh.frustumCulled = false;
    this.owned.push(geometry, material, mesh);
    this.group.add(mesh);
  }

  /** Full-grown pines on both ridges. Next to them the size of the tree becomes plain. */
  addPines() {
    const { random } = this, spot = [], look = [];
    for (let i = 0; i < 120; i += 1) {
      const side = i % 2 ? 1 : -1, z = -24 - random() * 30;
      const x = side * (13.5 + Math.max(0, -z - 30) * 0.12 + random() ** 1.4 * 24);
      spot.push(x, groundAt(x, z) - 0.2, z, 2.5 + random() * 2.1);
      look.push(random(), random());
    }
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    geometry.setAttribute("aSpot", new THREE.InstancedBufferAttribute(new Float32Array(spot), 4));
    geometry.setAttribute("aLook", new THREE.InstancedBufferAttribute(new Float32Array(look), 2));
    geometry.instanceCount = spot.length / 4;
    this.add(geometry, this.shader(/* glsl */ `
      attribute vec4 aSpot; attribute vec2 aLook; varying vec2 vPoint; varying float vSeed; varying float vInner;
      void main() {
        vPoint = vec2(position.x, position.y); vSeed = aLook.x; vInner = -sign(aSpot.x) * position.x;
        vec4 mv = modelViewMatrix * vec4(aSpot.xyz, 1.0);
        mv.xy += vec2(position.x * aSpot.w * (0.24 + 0.07 * aLook.y), position.y * aSpot.w);
        vDepth = -mv.z; gl_Position = projectionMatrix * mv;
      }`, /* glsl */ `
      varying vec2 vPoint; varying float vSeed; varying float vInner;
      void main() {
        float y = vPoint.y, side = vPoint.x, hand = sign(side);
        // Drooping boughs of uneven length, different on the left and on the right.
        float bough = y * 13.0 + abs(side) * 1.5 + vSeed * 7.0 + hand * 0.23, tier = fract(bough), which = fract(sin(floor(bough) * 12.9 + hand * 4.1 + vSeed * 50.0) * 437.5);
        float width = pow(1.0 - y, 0.85) * (0.50 + 0.34 * which) * (1.0 - 0.45 * tier) + 0.03 * sin(y * 190.0 + vSeed * 30.0) * (1.0 - y);
        if (y > 0.985 || abs(side) > (y < 0.07 ? 0.07 : width)) discard;
        // The side towards the tree catches its light.
        vec3 color = vec3(0.006, 0.011, 0.017) + vec3(0.030, 0.013, 0.046) * smoothstep(0.0, 0.9, vInner / max(width, 0.05)) * (1.0 - tier) * uGrowth;
        gl_FragColor = vec4(veil(color), 1.0);
      }`, { side: THREE.DoubleSide }));
  }

  /** Night mist between the layers of the hill. */
  addMist() {
    const spot = [[-9, -13, 9, 1.3], [8, -19, 11, 1.7], [-6, -25, 13, 2.0], [9, -31, 14, 2.2], [0, -32.5, 17, 1.5]];
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 2, 0, -1, 2, 0], 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    // They stand on the slope: ground in front lies lower, so nothing cuts through them.
    geometry.setAttribute("aSpot", new THREE.InstancedBufferAttribute(new Float32Array(spot.flatMap(([x, z]) => [x, groundAt(x, z), z])), 3));
    geometry.setAttribute("aSize", new THREE.InstancedBufferAttribute(new Float32Array(spot.flatMap(([, , w, h]) => [w, h])), 2));
    geometry.instanceCount = spot.length;
    this.add(geometry, this.shader(/* glsl */ `
      attribute vec3 aSpot; attribute vec2 aSize; varying vec2 vPoint; varying float vSeed;
      void main() {
        vPoint = position.xy - vec2(0.0, 1.0); vSeed = aSpot.z;
        vec4 mv = modelViewMatrix * vec4(aSpot + vec3(sin(uTime * 0.05 + aSpot.z) * 1.6, 0.0, 0.0), 1.0);
        mv.xy += position.xy * aSize; vDepth = -mv.z; gl_Position = projectionMatrix * mv;
      }`, /* glsl */ `
      varying vec2 vPoint; varying float vSeed;
      void main() {
        float d = max(0.0, 1.0 - dot(vPoint, vPoint));
        float cloud = 0.6 + 0.4 * sin(vPoint.x * 5.0 + vSeed + uTime * 0.07 + 1.6 * sin(vPoint.x * 3.0 + vPoint.y * 2.0 - uTime * 0.05));
        gl_FragColor = vec4(vec3(0.25, 0.20, 0.44), d * d * cloud * 0.20 * smoothstep(0.0, 0.7, uGrowth));
      }`, { transparent: true, depthWrite: false }), 2);
  }

  setQuality({ grass, drifts }) {
    this.grass.geometry.instanceCount = Math.min(this.limit.grass, grass);
    this.drifts.geometry.instanceCount = Math.min(this.drifts.geometry.attributes.aSpot.count, drifts);
  }

  update(crown) { this.crown.value = crown; }

  dispose() { this.owned.forEach(thing => thing.dispose()); }
}
