import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { fetchBinaryAsset } from "./loaders.js";
import { CONFIG, FLOWERS, QUALITY } from "./config.js";
import { seededRandom, windOffset, visibleFlowerIds } from "./utils.js";

const vertexPrelude = /* glsl */ `
  attribute vec3 aBudPosition;
  attribute vec3 aBudNormal;
  attribute vec3 aPivot;
  attribute float aPart;
  attribute float aGlow;
  attribute vec3 aDetail;
  uniform float uTime;
  uniform float uPhase;
  uniform float uWind;
  uniform float uHeight;
  uniform float uStem;
  uniform float uLeaves;
  uniform float uBloom;
  uniform vec3 uPetalTint;
  varying float vFlowerGlow;
  varying float vPetal;
  varying float vLeaf;
  varying vec3 vDetail;

  vec2 flowerWind() {
    float a = sin(uTime * 0.68 + uPhase) + 0.34 * sin(uTime * 1.07 + uPhase * 1.8);
    float b = sin(uTime * 0.47 + uPhase * 0.8) + 0.18 * sin(uTime * 0.91 + uPhase);
    return vec2(a, b * 0.4) * uWind;
  }
  vec3 grownPosition(vec3 original) {
    vec3 p = original;
    if (aPart < 0.5) {
      p.y *= uStem;
      p.xz *= mix(0.4, 1.0, uStem);
    } else {
      if (aPart > 1.5 && aPart < 2.5) p = mix(aBudPosition, original, uBloom);
      float leafGrowth = smoothstep(0.0, 1.0, uLeaves * 1.22 - aPivot.y / uHeight * 0.22);
      float headGrowth = smoothstep(0.35, 0.94, uStem);
      float amount = aPart < 1.5 ? leafGrowth : headGrowth;
      // Stamens stay tucked inside the bud until the petals part.
      if (aPart > 2.5) amount *= mix(0.30, 1.0, smoothstep(0.15, 0.85, uBloom));
      p = aPivot + (p - aPivot) * max(0.0001, amount);
      p.y -= aPivot.y * (1.0 - uStem);
    }
    return p;
  }
`;

/** Veins, pleats and skin grain, drawn from the petal's own coordinates. */
const surfacePrelude = /* glsl */ `
  uniform float uHover;
  uniform float uCall;
  uniform float uVisibility;
  uniform float uRegal;
  varying float vFlowerGlow;
  varying float vPetal;
  varying float vLeaf;
  varying vec3 vDetail;

  float skinNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    vec4 h = fract(sin(vec4(dot(i, vec2(127.1, 311.7)), dot(i + vec2(1.0, 0.0), vec2(127.1, 311.7)),
      dot(i + vec2(0.0, 1.0), vec2(127.1, 311.7)), dot(i + vec2(1.0), vec2(127.1, 311.7)))) * 43758.5453);
    return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y);
  }
  // One soft line per unit; it fades out before it gets finer than a pixel.
  float veinLine(float x, float width) {
    float footprint = max(fwidth(x), 0.0001);
    float d = abs(fract(x) - 0.5);
    float line = 1.0 - smoothstep(0.0, width + footprint, d);
    return line * (1.0 - smoothstep(0.30, 0.75, footprint));
  }
  float petalVeins(vec3 d) {
    float bend = (skinNoise(vec2(d.x * 3.0 + d.z * 40.0, d.y * 5.0)) - 0.5) * 0.10 * d.y;
    float x = d.x + bend;
    float main = veinLine(x * 4.5, 0.13);
    float fine = veinLine(x * 9.0 + 0.5, 0.17) * smoothstep(0.22, 0.55, d.y);
    return (main * 0.85 + fine * 0.55) * smoothstep(0.02, 0.14, d.y) * (1.0 - smoothstep(0.80, 0.99, d.y));
  }
  float leafVeins(vec3 d) {
    float rib = 1.0 - smoothstep(0.02, 0.09 + fwidth(d.x), abs(d.x));
    float side = veinLine(d.y * 13.0 - abs(d.x) * 2.4, 0.12) * (1.0 - smoothstep(0.75, 1.0, abs(d.x)));
    return max(rib, side * 0.55);
  }
  float surfaceHeight(vec3 d) {
    float pleat = 0.0042 * cos(d.x * 14.137) * sin(3.14159 * clamp(d.y, 0.0, 1.0));
    float skin = 0.0022 * skinNoise(vec2(d.x * 16.0 + d.z * 50.0, d.y * 34.0));
    float leafy = 0.004 * abs(d.x) + 0.002 * cos((d.y * 13.0 - abs(d.x) * 2.4) * 6.28318);
    return vPetal * (pleat + skin) + vLeaf * leafy;
  }
`;

export function flare({ spark }, gsap, delay = 0) {
  gsap.timeline({ delay: Math.max(0, delay) }).to(spark, { value: 1, duration: 0.42, ease: "sine.out", overwrite: true }).to(spark, { value: 0, duration: 1.5, ease: "sine.inOut" });
}

/** Draco decoder that ships with this Three.js version, so the two always match. */
export function createDecoder() {
  const decoder = new DRACOLoader().setDecoderPath(import.meta.resolve("three/addons/libs/draco/gltf/"));
  try {
    // Pages with a strict security policy refuse WebAssembly; the script decoder still works there.
    new WebAssembly.Module(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]));
  } catch {
    decoder.setDecoderConfig({ type: "js" });
  }
  return decoder.preload();
}

/** Bake glTF parts to one mesh; keep morphs, pivots and part IDs as vertex data. */
function combineParts(root) {
  root.updateMatrixWorld(true);
  const flowerRoot = root.getObjectByName("Flower");
  if (!flowerRoot || !Number.isFinite(flowerRoot.userData.height) || flowerRoot.userData.height <= 0) {
    throw new Error("The model needs a Flower root with a positive height property. See docs/BLENDER_GUIDE.md.");
  }
  const data = { position: [], normal: [], color: [], aBudPosition: [], aBudNormal: [], aPivot: [], aPart: [], aGlow: [], aDetail: [] };
  const indices = [];
  let offset = 0;
  root.traverse(node => {
    if (!node.isMesh) return;
    const source = node.geometry;
    const positions = source.getAttribute("position");
    const normals = source.getAttribute("normal");
    const colors = source.getAttribute("color");
    const detail = source.getAttribute("_detail");
    // Compressed models carry the bud shape as attributes, plain exports as a morph target.
    const packed = source.getAttribute("_closed");
    const morph = packed ?? source.morphAttributes.position?.[0];
    const morphNormal = packed ? source.getAttribute("_closed_normal") : source.morphAttributes.normal?.[0];
    const relative = Boolean(packed) || source.morphTargetsRelative;
    const part = Number(node.userData.part);
    if (!positions || !normals || !colors || ![0, 1, 2, 3].includes(part) || !Array.isArray(node.userData.pivot)) {
      throw new Error(`Invalid flower part ${node.name}: keep normals, vertex colors, part, and pivot metadata.`);
    }
    if (part === 2 && !morph) throw new Error(`Petal ${node.name} is missing its Closed morph target.`);
    const normalMatrix = new THREE.Matrix3().getNormalMatrix(node.matrixWorld);
    const pivot = new THREE.Vector3(...(node.userData.pivot ?? [0, 0, 0])).applyMatrix4(node.matrixWorld);
    const p = new THREE.Vector3();
    const n = new THREE.Vector3();
    const bud = new THREE.Vector3();
    const budN = new THREE.Vector3();
    for (let i = 0; i < positions.count; i += 1) {
      p.fromBufferAttribute(positions, i);
      n.fromBufferAttribute(normals, i);
      bud.copy(p);
      budN.copy(n);
      if (morph) {
        bud.fromBufferAttribute(morph, i);
        if (relative) bud.add(p);
      }
      if (morphNormal) {
        budN.fromBufferAttribute(morphNormal, i);
        if (relative) budN.add(n);
      }
      p.applyMatrix4(node.matrixWorld);
      bud.applyMatrix4(node.matrixWorld);
      n.applyNormalMatrix(normalMatrix);
      budN.applyNormalMatrix(normalMatrix);
      data.position.push(p.x, p.y, p.z);
      data.normal.push(n.x, n.y, n.z);
      data.aBudPosition.push(bud.x, bud.y, bud.z);
      data.aBudNormal.push(budN.x, budN.y, budN.z);
      data.color.push(colors?.getX(i) ?? 1, colors?.getY(i) ?? 1, colors?.getZ(i) ?? 1);
      data.aPivot.push(pivot.x, pivot.y, pivot.z);
      data.aPart.push(part);
      // Models exported without it still work, just with plain petals.
      data.aDetail.push(detail?.getX(i) ?? 0, detail?.getY(i) ?? 0, detail?.getZ(i) ?? 0);
      data.aGlow.push(Number(node.userData.emission ?? 0));
    }
    if (source.index) {
      for (let i = 0; i < source.index.count; i += 1) indices.push(source.index.getX(i) + offset);
    } else {
      for (let i = 0; i < positions.count; i += 1) indices.push(i + offset);
    }
    offset += positions.count;
  });
  const geometry = new THREE.BufferGeometry();
  for (const [name, values] of Object.entries(data)) {
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(values, name === "aPart" || name === "aGlow" ? 1 : 3));
  }
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  geometry.boundingSphere.radius += 1;
  if (offset === 0) throw new Error("The flower model has no mesh geometry.");
  const height = flowerRoot.userData.height;
  return { geometry, height };
}

function createFlowerMaterial(uniforms) {
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.62, metalness: 0, side: THREE.DoubleSide, transparent: true });
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = vertexPrelude + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace("#include <color_vertex>", `
      #include <color_vertex>
      vColor *= mix(vec3(1.0), uPetalTint, step(1.5, aPart));
      vFlowerGlow = aGlow;
      vPetal = step(1.5, aPart) * step(aPart, 2.5);
      vLeaf = step(0.5, aPart) * step(aPart, 1.5);
      vDetail = aDetail;
    `);
    shader.vertexShader = shader.vertexShader.replace("#include <beginnormal_vertex>", `
      #include <beginnormal_vertex>
      if (aPart > 1.5 && aPart < 2.5) {
        vec3 blended = mix(aBudNormal, normal, uBloom);
        objectNormal = length(blended) > 0.001 ? normalize(blended) : vec3(0.0, 1.0, 0.0);
      }
      vec3 unbent = grownPosition(position);
      vec2 derivative = 2.0 * max(0.0, unbent.y) / uHeight * flowerWind();
      objectNormal.y -= derivative.x * objectNormal.x + derivative.y * objectNormal.z;
      objectNormal /= max(0.0001, length(objectNormal));
    `);
    shader.vertexShader = shader.vertexShader.replace("#include <begin_vertex>", `
      vec3 transformed = grownPosition(position);
      float h = max(0.0, transformed.y / uHeight);
      transformed.xz += h * h * uHeight * flowerWind();
    `);
    shader.fragmentShader = surfacePrelude + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace("#include <color_fragment>", `
      #include <color_fragment>
      vec3 tissue = diffuseColor.rgb;
      // Squaring a petal's own colour deepens it without turning it grey.
      vec3 deep = tissue * tissue * vec3(0.97, 0.80, 0.86);
      float veins = petalVeins(vDetail);
      float rimLine = smoothstep(0.80, 0.99, max(abs(vDetail.x), vDetail.y));
      float mottling = skinNoise(vec2(vDetail.x * 5.0 + vDetail.z * 60.0, vDetail.y * 9.0)) - 0.5;
      vec3 petalColor = mix(tissue, deep, clamp(veins * 0.50 + mottling * 0.18 + 0.02, 0.0, 1.0));
      petalColor = mix(petalColor, tissue * 1.12, rimLine * 0.7) * 0.80;
      vec3 leafColor = tissue * (0.82 + 0.75 * leafVeins(vDetail) + 0.25 * mottling);
      diffuseColor.rgb = mix(mix(tissue, leafColor, vLeaf), petalColor, vPetal);
    `);
    shader.fragmentShader = shader.fragmentShader.replace("#include <normal_fragment_maps>", `
      #include <normal_fragment_maps>
      {
        vec3 dX = dFdx(vDetail);
        vec3 dY = dFdy(vDetail);
        float h = surfaceHeight(vDetail);
        vec2 slope = vec2(surfaceHeight(vDetail + dX) - h, surfaceHeight(vDetail + dY) - h);
        slope *= 1.0 - smoothstep(0.10, 0.30, max(length(dX.xy), length(dY.xy)));
        vec3 sX = dFdx(-vViewPosition);
        vec3 sY = dFdy(-vViewPosition);
        vec3 r1 = cross(sY, normal);
        vec3 r2 = cross(normal, sX);
        float det = dot(sX, r1) * faceDirection;
        vec3 bumped = abs(det) * normal - sign(det) * (slope.x * r1 + slope.y * r2);
        float size = length(bumped);
        if (size > 1e-9) normal = bumped / size;
      }
    `);
    shader.fragmentShader = shader.fragmentShader.replace("#include <emissivemap_fragment>", `
      #include <emissivemap_fragment>
      totalEmissiveRadiance += diffuseColor.rgb * (vFlowerGlow + (uHover * 0.12 + uCall) * vPetal);
      // Thin petals catch light along their silhouette.
      totalEmissiveRadiance += diffuseColor.rgb * vPetal * 0.24 * pow(clamp(1.0 - abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 2.0);
      // Only the centre flower carries gold along its petal edges and light in its heart.
      float gilt = smoothstep(0.90, 1.0, max(abs(vDetail.x), vDetail.y)) * smoothstep(0.35, 0.8, vDetail.y);
      float heartLight = 1.0 - smoothstep(0.0, 0.62, vDetail.y);
      totalEmissiveRadiance += uRegal * vPetal * (vec3(0.24, 0.14, 0.06) * gilt + vec3(0.20, 0.045, 0.030) * heartLight);
      diffuseColor.a *= uVisibility;
      if (diffuseColor.a < 0.002) discard;
    `);
  };
  material.customProgramCacheKey = () => "flowers-for-you-v5";
  return material;
}

export class FlowerGarden {
  constructor(scene, templates, quality, reducedMotion) {
    this.scene = scene;
    this.templates = templates;
    this.reducedMotion = reducedMotion;
    this.wind = { multiplier: 1 };
    this.time = { value: 0 };
    this.flowers = [];
    this.pickTargets = [];
    this.random = seededRandom(4412);
    this.quality = quality;
    this.visibleIds = visibleFlowerIds(FLOWERS, QUALITY[quality].flowers);
    this.pickGeometry = new THREE.SphereGeometry(1, 12, 8);
    this.pickMaterial = new THREE.MeshBasicMaterial({ visible: false });
    FLOWERS.forEach((definition, index) => this.addFlower(definition, index));
  }

  static async load(onProgress = () => {}) {
    const decoder = createDecoder();
    const loader = new GLTFLoader().setDRACOLoader(decoder);
    const entries = Object.entries(CONFIG.modelPaths);
    const progress = entries.map(() => 0);
    const templates = {};
    await Promise.all(entries.map(async ([kind, url], index) => {
      const binary = await fetchBinaryAsset(url, ratio => {
        progress[index] = ratio;
        onProgress(progress.reduce((a, b) => a + b, 0) / entries.length);
      });
      const asset = await loader.parseAsync(binary, new URL(".", new URL(url, location.href)).href);
      templates[kind] = combineParts(asset.scene);
      progress[index] = 1;
      onProgress(progress.reduce((a, b) => a + b, 0) / entries.length);
      asset.scene.traverse(node => {
        if (node.isMesh) {
          node.geometry.dispose();
          const materials = Array.isArray(node.material) ? node.material : [node.material];
          materials.forEach(material => material.dispose());
        }
      });
    })).finally(() => decoder.dispose());
    return templates;
  }

  addFlower(definition, index) {
    const template = this.templates[definition.model];
    const root = new THREE.Group();
    root.position.set(definition.x, CONFIG.groundY, definition.z);
    root.rotation.set(0, definition.yaw, definition.lean);
    root.scale.setScalar(definition.scale);
    root.userData.isLetterTrigger = Boolean(definition.trigger);
    root.userData.flowerId = definition.id;
    const visible = this.visibleIds.has(definition.id);
    const phase = this.random() * Math.PI * 2;
    const amplitude = CONFIG.wind.strength * (0.75 + this.random() * 0.5);
    const uniforms = {
      uTime: this.time, uPhase: { value: phase }, uHeight: { value: template.height },
      uWind: { value: amplitude }, uStem: { value: 0.0001 }, uLeaves: { value: 0 },
      uBloom: { value: 0 }, uHover: { value: 0 }, uCall: { value: 0 }, uRegal: { value: definition.regal ? 1 : 0 }, uVisibility: { value: visible ? 1 : 0 },
      uPetalTint: { value: new THREE.Color(definition.tint) },
    };
    const material = createFlowerMaterial(uniforms);
    const mesh = new THREE.Mesh(template.geometry, material);
    mesh.visible = visible;
    // Vertex deformation extends outside the original, closed bud bounds.
    mesh.frustumCulled = false;
    root.add(mesh);
    const proxy = new THREE.Mesh(this.pickGeometry, this.pickMaterial);
    proxy.scale.setScalar({ tulip: 0.43, peony: 0.92 }[definition.model] ?? 0.73);
    root.add(proxy);
    this.scene.add(root);
    const flower = {
      definition, root, mesh, proxy, uniforms, phase, amplitude, height: template.height, visible, index,
      radius: proxy.scale.x * definition.scale, read: false, spark: { value: 0 },
    };
    proxy.userData.flower = flower;
    this.flowers.push(flower);
    this.pickTargets.push(proxy);
  }

  grow(timeline, start = 0) {
    for (const flower of this.flowers) {
      const at = start + flower.definition.delay;
      const { uStem, uLeaves, uBloom } = flower.uniforms;
      timeline.to(uStem, { value: 1, duration: CONFIG.growth.duration, ease: "power2.inOut" }, at);
      timeline.to(uLeaves, { value: 1, duration: 3.2, ease: "sine.inOut" }, at + CONFIG.growth.leafDelay);
      timeline.to(uBloom, { value: 1, duration: CONFIG.growth.bloomDuration, ease: "sine.inOut" }, at + CONFIG.growth.bloomDelay);
    }
  }

  /** Seconds from the start of grow() until the last visible flower is fully open. */
  bloomEnd() {
    const last = Math.max(...this.flowers.filter(flower => flower.visible).map(flower => flower.definition.delay));
    return last + CONFIG.growth.bloomDelay + CONFIG.growth.bloomDuration;
  }

  finishGrowth() {
    this.flowers.forEach(({ uniforms }) => {
      uniforms.uStem.value = 1;
      uniforms.uLeaves.value = 1;
      uniforms.uBloom.value = 1;
    });
  }

  hover(flower, gsap) {
    this.flowers.forEach(item => {
      gsap.to(item.uniforms.uHover, { value: item === flower ? 1 : 0, duration: 0.55, ease: "sine.out", overwrite: true });
    });
  }

  /** The flower lights up for a moment, when its letter leaves and when it comes home. */
  answer(flower, gsap, delay = 0) { flare(flower, gsap, delay); }

  update(time) {
    this.time.value = time * CONFIG.wind.speed / 0.68;
    for (const flower of this.flowers) {
      const { uniforms, height } = flower;
      const amplitude = this.reducedMotion ? 0 : flower.amplitude * this.wind.multiplier;
      uniforms.uWind.value = amplitude;
      // Letter flowers breathe light, so they can be found without instructions; once read they only glimmer.
      if (flower.definition.trigger) uniforms.uCall.value = uniforms.uBloom.value * ((flower.read ? 0.02 : 0.08 + 0.08 * Math.sin(time * 1.5 + flower.index * 1.7)) + flower.spark.value * 0.42);
      const growth = uniforms.uStem.value;
      const offset = windOffset(this.time.value, flower.phase, amplitude, height, growth);
      flower.proxy.position.set(offset.x, height * growth, offset.z);
      flower.proxy.userData.pickable = flower.mesh.visible && growth > 0.97 && uniforms.uVisibility.value > 0.9;
    }
  }

  setQuality(name, gsap) {
    this.quality = name;
    this.visibleIds = visibleFlowerIds(FLOWERS, QUALITY[name].flowers);
    this.flowers.forEach(flower => {
      const visible = this.visibleIds.has(flower.definition.id);
      if (visible) flower.mesh.visible = true;
      gsap.to(flower.uniforms.uVisibility, {
        value: visible ? 1 : 0, duration: 0.65, overwrite: true,
        onComplete: () => { flower.mesh.visible = visible; },
      });
    });
  }

  dispose() {
    Object.values(this.templates).forEach(template => template.geometry.dispose());
    this.flowers.forEach(flower => { flower.mesh.material.dispose(); this.scene.remove(flower.root); });
    this.pickGeometry.dispose();
    this.pickMaterial.dispose();
  }
}
