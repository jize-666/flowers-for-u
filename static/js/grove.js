import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { CONFIG, QUALITY } from "./config.js";
import { createDecoder, flare } from "./flowers.js";
import { appear, bankAt, byLantern, groundAt, HILLTOP, Hillside, smaller } from "./hillside.js";
import { fetchBinaryAsset } from "./loaders.js";
import { Moon } from "./moon.js";
import { LilyField, SCAPE_HEIGHT } from "./spiderlily.js";
import { Messenger } from "./messenger.js";
import { Tendrils } from "./tendrils.js";
import { seededRandom } from "./utils.js";

const TREE = { z: HILLTOP.z, scale: 2.2 };
const BLUE = { x: 0, z: 1.2, scale: 0.178, height: 0.48, head: 1.45 };
// The red ones that crowd round the blue one: [x, z, height], measured from it.
// Those in front stay lower, so they frame it instead of hiding it.
const CLOSE = [
  [-1.38, 0.30, 0.35], [1.42, 0.38, 0.34], [-0.66, 1.02, 0.26], [0.72, 1.16, 0.24], [-1.05, -1.00, 0.42], [1.10, -1.10, 0.43],
  [-2.20, 1.35, 0.23], [2.18, 1.55, 0.22], [-2.55, -0.45, 0.39], [2.60, -0.40, 0.38], [0.05, 2.45, 0.13],
];
const LIMIT = QUALITY.high;
// The moon stands behind the tree, so the thin petals light up from the back.
const SUN = new THREE.Vector3(3, 5, -5).normalize();

/**
 * The second garden: red spider lilies round a single blue one, and behind them
 * a hillside with a stream that climbs to an old tree full of light. It lives beside the first garden in the same
 * world, so moving between them is a real sideways walk of the camera.
 */
export class Grove {
  static async load(base = "/static/") {
    const decoder = createDecoder();
    try {
      const loader = new GLTFLoader().setDRACOLoader(decoder);
      const textures = new THREE.TextureLoader();
      const [asset, lines, color, normal, moon] = await Promise.all([
        fetchBinaryAsset(`${base}models/tree.glb`).then(binary => loader.parseAsync(binary, "")),
        fetch(`${base}models/tree-branches.json`).then(response => {
          if (!response.ok) throw new Error(`Tree branches returned HTTP ${response.status}.`);
          return response.json();
        }),
        textures.loadAsync(`${base}textures/bark-color.webp`),
        textures.loadAsync(`${base}textures/bark-normal.webp`),
        textures.loadAsync(`${base}textures/moon.webp`),
      ]);
      color.colorSpace = THREE.SRGBColorSpace;
      for (const texture of [color, normal]) {
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
        // glTF texture coordinates start at the top.
        texture.flipY = false;
      }
      return { asset, lines, color, normal, moon };
    } finally { decoder.dispose(); }
  }

  constructor(scene, assets, meadow, quality, onSpeak) {
    this.group = new THREE.Group();
    this.group.position.x = CONFIG.grove.x;
    this.group.visible = false;
    scene.add(this.group);
    this.growth = { grass: { value: 0 }, lilies: { value: 0 }, blue: { value: 0 }, tendrils: { value: 0 } };
    this.time = { value: 0 };
    this.owned = [];
    this.fullness = 1;
    this.arrive = { value: 1 };
    this.moon = this.own(new Moon({ parent: this.group, map: assets.moon, shared: { uTime: this.time, uFog: meadow.uniforms.uFog }, arrive: this.arrive, grown: this.growth.grass }));
    this.addHillside(meadow);
    this.addTree(assets);
    this.addLilies();
    this.addLetter();
    this.addHalo();
    this.addSeeds(meadow.dpr);
    this.messenger = this.own(new Messenger({ parent: this.group, time: this.time, dpr: meadow.dpr, count: QUALITY[quality].specks, onSpeak }));
    this.setQuality(quality);
  }

  own(...things) { this.owned.push(...things); return things[0]; }

  addHillside(meadow) {
    const grass = meadow.grass.material.clone();
    const shared = {
      ...meadow.uniforms, uTime: this.time, uGrowth: this.growth.grass,
      uPool: { value: new THREE.Color(1.12, 0.96, 1.50) }, uMoon: { value: new THREE.Color(0.52, 0.56, 0.95) },
    };
    grass.uniforms = shared;
    this.hillside = this.own(new Hillside({ shared, grass, growth: this.growth, time: this.time, limit: LIMIT, arrive: this.arrive }));
    this.group.add(this.hillside.group);
  }

  addTree({ asset, lines, color, normal }) {
    this.tree = new THREE.Group();
    this.tree.position.set(0, CONFIG.groundY + groundAt(0, TREE.z) - 0.12, TREE.z);
    this.tree.scale.setScalar(TREE.scale);
    const wood = asset.scene.getObjectByName("Wood"), veins = asset.scene.getObjectByName("Veins");
    if (!wood || !veins) throw new Error("The tree model has no Wood or Veins mesh.");
    [wood, veins].forEach(mesh => mesh.material.dispose());
    color.anisotropy = 4;
    wood.material = this.own(new THREE.MeshStandardMaterial({
      map: color, normalMap: normal, normalScale: new THREE.Vector2(1.1, -1.1), vertexColors: true, roughness: 0.86, color: "#a99a9f",
    }));
    this.veinLight = { value: 0 };
    // Roots and the foot of the trunk catch a sea-green light from the veins.
    wood.material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, { uLight: this.veinLight });
      shader.vertexShader = `varying vec3 vSpot;\n${shader.vertexShader}`.replace("#include <begin_vertex>", "#include <begin_vertex>\nvSpot = position;");
      shader.fragmentShader = `uniform float uLight; varying vec3 vSpot;\n${shader.fragmentShader}`
        .replace("#include <emissivemap_fragment>", `
          #include <emissivemap_fragment>
          float low = smoothstep(1.5, 0.05, vSpot.y) * smoothstep(0.0, 0.8, uLight * 6.5 - length(vSpot.xz));
          float skyward = 0.35 + 0.65 * clamp((vec4(normal, 0.0) * viewMatrix).y, 0.0, 1.0);
          totalEmissiveRadiance += diffuseColor.rgb * vec3(0.10, 1.15, 0.95) * low * skyward * 1.5;
        `);
    };
    veins.material = this.own(new THREE.MeshBasicMaterial({ color: "#3ff0ff", fog: true }));
    // They lie on the bark: pull them forward so the two do not fight for the same pixels.
    Object.assign(veins.material, { polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -40 });
    veins.material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, { uTime: this.time, uLight: this.veinLight });
      shader.vertexShader = `varying vec3 vSpot;\n${shader.vertexShader}`.replace("#include <begin_vertex>", "#include <begin_vertex>\nvSpot = position;");
      shader.fragmentShader = `uniform float uTime; uniform float uLight; varying vec3 vSpot;\n${shader.fragmentShader}`
        .replace("#include <color_fragment>", `
          // Light runs outward from the trunk along the roots.
          float away = length(vSpot.xz);
          float beat = 0.5 + 0.5 * sin(away * 2.6 - uTime * 0.8);
          float reached = smoothstep(0.0, 0.8, uLight * 6.5 - away);
          diffuseColor.rgb *= (0.45 + 0.9 * beat * beat) * reached;
        `);
    };
    [wood, veins].forEach(mesh => appear(mesh.material, this.arrive));
    this.wood = wood;
    const foot = groundAt(0, TREE.z) - 0.12;
    const floor = (x, z) => (groundAt(x * TREE.scale, TREE.z + z * TREE.scale) - foot) / TREE.scale;
    this.tendrils = this.own(new Tendrils({ lines, count: LIMIT.tendrils, scale: TREE.scale, floor }));
    this.tendrils.uniforms.uTime = this.time;
    this.tendrils.uniforms.uGrow = this.growth.tendrils;
    this.tree.add(wood, veins, this.tendrils.mesh);
    this.own(wood.geometry, veins.geometry, color, normal);
    this.group.add(this.tree);
  }

  /** Red heads as large as the blue one, crowding round it so that they touch. */
  addLilies() {
    const random = seededRandom(909);
    const taken = [{ x: BLUE.x, z: BLUE.z }];
    const size = z => BLUE.scale * (0.94 + random() * 0.10) * smaller(z);
    const look = (x, z, height, delay, shade) => ({ x, z, y: groundAt(x, z), height, delay, shade, yaw: random() * Math.PI * 2, scale: size(z) });
    const close = CLOSE.map(([x, z, height]) => look(BLUE.x + x, BLUE.z + z, height, 0.10 + random() * 0.14, 0.66 + random() * 0.26));
    taken.push(...close);
    const plant = (count, room, from, to, first = [], across = false) => {
      const spots = [...first];
      for (let tries = 0; spots.length < count && tries < count * 60; tries += 1) {
        const z = from + (to - from) * random(), x = (random() - 0.5) * 2 * (across ? 3.5 - z * 0.62 : 4.6 + (4 - z) * 0.80);
        const space = room * smaller(z);
        // Behind the blue one the garden opens: only the sides are planted, so stream and lanterns stay in view.
        if (!across && z < -0.6 && Math.abs(x) < 3.4 + 0.42 * -z) continue;
        // A quiet place behind the blue one, so nothing competes with it.
        if (byLantern(x, z) || (across && z > -10.5 && Math.abs(x) < 1.9)) continue;
        if (bankAt(x, z) < 0.5 * smaller(z) || taken.some(s => Math.abs(s.x - x) < space && Math.hypot(s.x - x, s.z - z) < space)) continue;
        // Low in the middle and higher at the sides: the view up the hill stays open.
        const open = Math.min(1, Math.abs(x) / 6);
        const height = Math.max(0.13, 0.28 + 0.12 * open + random() * 0.09 - Math.max(0, z - 0.6) * 0.06);
        spots.push(look(x, z, height, Math.min(0.55, Math.hypot(x, z - BLUE.z) * 0.026 + random() * 0.17), 0.58 + random() * 0.30));
        taken.push(spots.at(-1));
      }
      // Nearest to the middle first: phones and gentler settings drop the far edges.
      return spots.sort((a, b) => Math.abs(a.x - BLUE.x) - Math.abs(b.x - BLUE.x));
    };
    const [near, middle, far] = LIMIT.lilies;
    this.red = [
      new LilyField({ spots: plant(near, 1.22, 4.4, -0.8, close), detail: "near", seed: 21, florets: 7, sun: SUN }),
      new LilyField({ spots: plant(middle, 1.30, -0.8, -6.0), detail: "middle", seed: 34, florets: 6, sun: SUN }),
      new LilyField({ spots: plant(far, 1.0, -6.2, -14.5, [], true), detail: "far", seed: 55, florets: 6, sun: SUN }),
    ];
    this.blue = new LilyField({ spots: [{ ...BLUE, yaw: 0.5 }], detail: "hero", palette: "blue", seed: 21, florets: 7, sun: SUN });
    for (const field of [...this.red, this.blue]) {
      field.uniforms.uTime = this.time;
      field.uniforms.uField = field === this.blue ? this.growth.blue : this.growth.lilies;
      field.mesh.position.y = CONFIG.groundY - 0.02;
      this.group.add(this.own(field).mesh);
    }
  }

  /** The blue one holds the last letter. It answers to the same names as a flower of the first garden. */
  addLetter() {
    const proxy = new THREE.Mesh(this.own(new THREE.SphereGeometry(1, 12, 8)), this.own(new THREE.MeshBasicMaterial({ visible: false })));
    proxy.scale.setScalar(BLUE.head);
    proxy.position.set(BLUE.x, CONFIG.groundY + SCAPE_HEIGHT * BLUE.height * BLUE.scale + 0.08, BLUE.z);
    this.group.add(proxy);
    const flower = { definition: { id: "blue", trigger: true }, proxy, radius: BLUE.head, above: 0.10, read: false, spark: { value: 0 }, hover: { value: 0 } };
    proxy.userData.flower = flower;
    this.flowers = [flower];
    this.pickTargets = [proxy];
  }

  hover(target, gsap) { gsap.to(this.flowers[0].hover, { value: target ? 1 : 0, duration: 0.55, ease: "sine.out", overwrite: true }); }
  answer(flower, gsap, delay = 0) { flare(flower, gsap, delay); }
  /** Whether the blue one is open enough to give its letter. */
  get ready() { return this.pickTargets[0].userData.pickable === true; }

  /** A breath of blue light round the one that is different. */
  addHalo() {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 128;
    const context = canvas.getContext("2d");
    const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, "rgba(120,170,255,1)");
    gradient.addColorStop(0.35, "rgba(70,110,255,.36)");
    gradient.addColorStop(1, "rgba(50,70,255,0)");
    context.fillStyle = gradient;
    context.fillRect(0, 0, 128, 128);
    const map = this.own(new THREE.CanvasTexture(canvas));
    map.colorSpace = THREE.SRGBColorSpace;
    this.halo = new THREE.Sprite(this.own(new THREE.SpriteMaterial({ map, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })));
    this.halo.position.set(BLUE.x, CONFIG.groundY + SCAPE_HEIGHT * BLUE.height * BLUE.scale + 0.2, BLUE.z - 0.7);
    this.group.add(this.halo);
  }

  /** Slow seeds of light that let go of the tendrils and drift to the ground. */
  addSeeds(dpr) {
    const random = seededRandom(77), count = 170, position = [], seed = [];
    for (let i = 0; i < count; i += 1) {
      position.push((random() - 0.5) * 30, random() * 11, 2 - random() * 38);
      seed.push(random());
    }
    const geometry = this.own(new THREE.BufferGeometry());
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute("aSeed", new THREE.Float32BufferAttribute(seed, 1));
    const material = this.own(new THREE.ShaderMaterial({
      uniforms: { uTime: this.time, uGrow: this.growth.tendrils, uDpr: dpr }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute float aSeed; uniform float uTime; uniform float uDpr; varying float vGlow; varying float vSeed;
        void main() {
          vec3 p = position;
          p.y = mod(p.y - uTime * (0.10 + aSeed * 0.12), 11.0);
          p.x += sin(uTime * 0.35 + aSeed * 40.0) * 0.5;
          p.z += cos(uTime * 0.28 + aSeed * 70.0) * 0.4;
          vGlow = smoothstep(0.0, 0.8, p.y) * smoothstep(11.0, 8.5, p.y) * (0.55 + 0.45 * sin(uTime * 0.9 + aSeed * 90.0));
          vSeed = aSeed;
          p.y += ${CONFIG.groundY.toFixed(3)};
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp((60.0 + aSeed * 70.0) / -mv.z, 2.0, 12.0) * uDpr;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uGrow; varying float vGlow; varying float vSeed;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          float a = exp(-d * d * 22.0) + 0.18 * exp(-d * d * 5.0) * (1.0 - smoothstep(0.7, 1.0, d));
          gl_FragColor = vec4(mix(vec3(0.80, 0.58, 1.0), vec3(0.45, 0.85, 1.0), step(0.72, vSeed)), a * vGlow * smoothstep(0.6, 1.0, uGrow));
        }`,
    }));
    const seeds = new THREE.Points(geometry, material);
    seeds.frustumCulled = false;
    this.group.add(seeds);
  }

  setQuality(name) {
    const { tendrils, lilies } = QUALITY[name];
    this.tendrils.show(tendrils);
    this.hillside.setQuality(QUALITY[name]);
    this.red.forEach((field, i) => field.show(lilies[i] * this.fullness / LIMIT.lilies[i]));
  }

  /** Last resort on slow phones: a third fewer flowers, from the edges inward. */
  thin(quality) { this.fullness = 0.66; this.setQuality(quality); }

  resize(camera, height, dpr) {
    const pixel = 2 * Math.tan(camera.fov * Math.PI / 360) / (height * dpr);
    for (const part of [this.tendrils, ...this.red, this.blue]) part.resize(pixel);
    this.messenger.resize(camera);
    this.moon.resize(camera);
  }

  /** The red ones come up first, the strands let themselves down, the blue one opens last. */
  /** Back to bare ground, so the next visit starts from the beginning. */
  reset() {
    for (const part of Object.values(this.growth)) part.value = 0;
    this.open = false;
    this.messenger.rest();
  }

  grow(timeline, start = 0, calm = false) {
    const { grass, lilies, blue, tendrils } = this.growth;
    this.open = false;
    this.messenger.rest();
    if (calm) {
      for (const part of [grass, lilies, blue, tendrils]) part.value = 1;
      this.messenger.begin(0, true);
      return;
    }
    timeline.set([grass, lilies, blue, tendrils], { value: 0 }, start);
    timeline.to(grass, { value: 1, duration: 4.2, ease: "sine.inOut" }, start);
    timeline.to(lilies, { value: 1, duration: 8.5, ease: "sine.inOut" }, start + 0.2);
    timeline.to(tendrils, { value: 1, duration: 7.5, ease: "sine.inOut" }, start + 0.6);
    timeline.to(blue, { value: 1, duration: 9, ease: "sine.inOut" }, start + 2.6);
    // Once nearly everything is open, the visitor comes.
    timeline.call(() => { this.open = true; this.messenger.begin(); }, null, start + 9);
  }

  update(time) {
    this.time.value = time;
    this.veinLight.value = this.growth.tendrils.value;
    this.hillside.update(this.growth.tendrils.value);
    const breath = 0.5 + 0.5 * Math.sin(time * 1.1), open = this.growth.blue.value ** 3;
    const [{ read, spark, hover }] = this.flowers;
    // It breathes more deeply while its letter waits, and lights up when it is touched.
    const call = open * ((read ? 0.02 : 0.10) * breath + 0.10 * hover.value + 0.34 * spark.value);
    this.pickTargets[0].userData.pickable = this.group.visible && this.growth.blue.value > 0.93;
    this.blue.uniforms.uGlow.value = 0.26 + call;
    this.halo.material.opacity = open * (0.12 + 0.07 * breath + call * 0.6);
    this.halo.scale.setScalar(5.6 + 0.4 * breath + 1.6 * spark.value);
    this.messenger.update();
    this.moon.update();
  }

  dispose() {
    this.group.removeFromParent();
    this.owned.forEach(thing => thing.dispose());
  }
}
