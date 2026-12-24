import * as THREE from "three";
import { CONFIG, QUALITY } from "./config.js";
import { seededRandom } from "./utils.js";

const TAU = Math.PI * 2;

// Right wings seen from above: x points away from the body, y towards the head.
const FOREWING = [[0.03, 0.12], [0.24, 0.40], [0.52, 0.60], [0.80, 0.70], [0.95, 0.64], [0.95, 0.48], [0.86, 0.32], [0.76, 0.17], [0.62, 0.05], [0.34, 0.00], [0.03, 0.02]];
const HINDWING = [[0.03, 0.04], [0.32, 0.07], [0.58, 0.05], [0.73, -0.08], [0.75, -0.26], [0.66, -0.42], [0.53, -0.51], [0.45, -0.66], [0.38, -0.55], [0.24, -0.48], [0.10, -0.28], [0.03, -0.08]];
const WINGS = [
  { root: [0.03, 0.06], outline: FOREWING, lift: 0.012 },
  { root: [0.03, -0.01], outline: HINDWING, lift: 0 },
];

const PALETTES = [
  { inner: "#b9f1ff", middle: "#4ea6ff", outer: "#2a55d0", margin: "#0c1233", spot: "#eef8ff" },
  { inner: "#ffeab5", middle: "#ffb654", outer: "#f27f35", margin: "#2b1119", spot: "#fff4df" },
  { inner: "#ffffff", middle: "#e6d8ff", outer: "#a98cf0", margin: "#3d2a6b", spot: "#ffffff" },
];

/** Where a butterfly can rest, in the flower head's own tilted space. */
const PERCHES = {
  peony: [
    { x: -0.62, y: 0.46, z: -0.42, heading: 0.55 },
    { x: 0.60, y: 0.47, z: 0.46, heading: -0.5 },
  ],
  cosmos: [{ x: 0.24, y: 0.24, z: -0.44, heading: -0.35 }],
  daisy: [{ x: -0.20, y: 0.24, z: -0.38, heading: 0.35 }],
};
const HEAD_TILT = 0.85;

function smoothOutline(points, count) {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, y]) => new THREE.Vector3(x, y, 0)), false, "centripetal");
  return curve.getPoints(count);
}

/** Wings and body in one mesh, so every butterfly costs a single draw call. */
export function createGeometry() {
  const data = { position: [], normal: [], uv: [], color: [], aWing: [] };
  const indices = [];
  const push = (x, y, z, nx, ny, nz, u, v, tone, wing) => {
    data.position.push(x, y, z);
    data.normal.push(nx, ny, nz);
    data.uv.push(u, v);
    data.color.push(...tone);
    data.aWing.push(wing);
  };
  const white = [1, 1, 1];
  const rows = 9;
  const columns = 44;
  for (const side of [-1, 1]) {
    for (const { root, outline, lift } of WINGS) {
      const start = data.aWing.length;
      const edge = smoothOutline(outline, columns);
      for (let i = 0; i <= rows; i += 1) {
        const t = i / rows;
        edge.forEach((point, j) => {
          const x = root[0] + (point.x - root[0]) * t;
          const z = root[1] + (point.y - root[1]) * t;
          // A shallow camber and gentle pleats keep the wing from looking like paper.
          const y = lift + 0.035 * Math.sin(x * 3) + 0.006 * Math.sin(j * 1.15) * t;
          push(side * x, y, z, 0, 1, 0, x, (z + 0.8) / 1.6, white, side);
        });
      }
      const stride = columns + 1;
      for (let i = 0; i < rows; i += 1) {
        for (let j = 0; j < columns; j += 1) {
          const a = start + i * stride + j;
          // Mirrored wings need mirrored winding, or one of them is lit from below.
          if (side > 0) indices.push(a, a + stride, a + 1, a + 1, a + stride, a + stride + 1);
          else indices.push(a, a + 1, a + stride, a + 1, a + stride + 1, a + stride);
        }
      }
    }
  }
  const addPart = (geometry, tone) => {
    const start = data.aWing.length;
    const { position, normal } = geometry.attributes;
    const { index } = geometry;
    // The bottom right corner of every wing texture is a plain white patch.
    for (let i = 0; i < position.count; i += 1) {
      push(position.getX(i), position.getY(i), position.getZ(i), normal.getX(i), normal.getY(i), normal.getZ(i), 0.97, 0.03, tone, 0);
    }
    for (let i = 0; i < index.count; i += 1) indices.push(index.getX(i) + start);
    geometry.dispose();
  };
  const ellipsoid = (rx, ry, rz, y, z, tone) => addPart(new THREE.SphereGeometry(1, 12, 9).scale(rx, ry, rz).translate(0, y, z), tone);
  ellipsoid(0.048, 0.050, 0.120, 0.012, 0.06, [0.10, 0.065, 0.06]);
  ellipsoid(0.034, 0.034, 0.215, 0.002, -0.20, [0.15, 0.09, 0.07]);
  ellipsoid(0.040, 0.038, 0.042, 0.022, 0.20, [0.09, 0.06, 0.06]);
  for (const side of [-1, 1]) {
    const antenna = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(side * 0.014, 0.04, 0.23), new THREE.Vector3(side * 0.05, 0.11, 0.36), new THREE.Vector3(side * 0.17, 0.13, 0.47));
    addPart(new THREE.TubeGeometry(antenna, 8, 0.006, 4), [0.12, 0.08, 0.07]);
    addPart(new THREE.SphereGeometry(0.014, 6, 5).translate(side * 0.17, 0.13, 0.47), [0.55, 0.36, 0.18]);
  }
  const geometry = new THREE.BufferGeometry();
  const sizes = { uv: 2, aWing: 1 };
  for (const [name, values] of Object.entries(data)) geometry.setAttribute(name, new THREE.Float32BufferAttribute(values, sizes[name] ?? 3));
  geometry.setIndex(indices);
  return geometry;
}

/** Paint scales, veins, a dark margin and pale spots for one palette. */
export function createWingTexture(palette, random) {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  const at = (x, y) => [x * size, (1 - (y + 0.8) / 1.6) * size];
  context.fillStyle = palette.margin;
  context.fillRect(0, 0, size, size);
  // The hindwing goes first: the forewing overlaps it, as on the model.
  for (const { root, outline } of [WINGS[1], WINGS[0]]) {
    const edge = smoothOutline(outline, 90).map(point => at(point.x, point.y));
    const [rx, ry] = at(...root);
    const path = new Path2D();
    edge.forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y)));
    path.closePath();
    context.save();
    context.clip(path);
    const reach = Math.max(...edge.map(([x, y]) => Math.hypot(x - rx, y - ry)));
    const fill = context.createRadialGradient(rx, ry, 0, rx, ry, reach);
    fill.addColorStop(0, palette.outer);
    fill.addColorStop(0.16, palette.middle);
    fill.addColorStop(0.44, palette.inner);
    fill.addColorStop(0.72, palette.middle);
    fill.addColorStop(1, palette.outer);
    context.fillStyle = fill;
    context.fillRect(0, 0, size, size);
    // Fine rows of scales, brushed outwards from the root.
    for (let i = 0; i < 2600; i += 1) {
      const angle = random() * TAU;
      const near = reach * Math.sqrt(random());
      const length = 5 + random() * 11;
      context.strokeStyle = random() < 0.5 ? "rgba(255,255,255,0.10)" : "rgba(10,8,40,0.10)";
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(rx + Math.cos(angle) * near, ry + Math.sin(angle) * near);
      context.lineTo(rx + Math.cos(angle) * (near + length), ry + Math.sin(angle) * (near + length));
      context.stroke();
    }
    context.lineJoin = "round";
    context.lineCap = "round";
    context.strokeStyle = palette.margin;
    // Several soft passes let the margin melt into the wing colour.
    for (const [width, alpha] of [[78, 0.16], [62, 0.28], [47, 0.55], [34, 1]]) {
      context.globalAlpha = alpha;
      context.lineWidth = width;
      context.stroke(path);
    }
    context.globalAlpha = 0.80;
    const veins = 8;
    for (let i = 1; i <= veins; i += 1) {
      const [x, y] = edge[Math.round((0.10 + 0.76 * i / veins) * (edge.length - 1))];
      context.lineWidth = 2.6;
      context.beginPath();
      context.moveTo(rx, ry);
      context.quadraticCurveTo(rx + (x - rx) * 0.5 + (y - ry) * 0.09, ry + (y - ry) * 0.5 - (x - rx) * 0.09, x, y);
      context.stroke();
    }
    context.globalAlpha = 0.95;
    context.fillStyle = palette.spot;
    for (let i = 0; i < 15; i += 1) {
      const [x, y] = edge[Math.round((0.27 + 0.55 * i / 14) * (edge.length - 1))];
      const inset = 0.945;
      context.beginPath();
      context.arc(rx + (x - rx) * inset, ry + (y - ry) * inset, i % 2 ? 3.2 : 5, 0, TAU);
      context.fill();
    }
    context.restore();
  }
  context.fillStyle = "#ffffff";
  context.fillRect(size * 0.92, size * 0.92, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export function createMaterial(texture, uniforms) {
  const material = new THREE.MeshStandardMaterial({
    map: texture, emissive: 0xffffff, emissiveMap: texture, emissiveIntensity: 0.24,
    vertexColors: true, roughness: 0.55, metalness: 0, side: THREE.DoubleSide,
  });
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = `attribute float aWing; uniform float uFlap; uniform float uBend;\n${shader.vertexShader}`
      // Wing tips trail behind the beat, so the membrane flexes instead of hinging.
      .replace("#include <beginnormal_vertex>", `#include <beginnormal_vertex>
        float reach = abs(position.x);
        float beat = abs(aWing) * (uFlap - uBend * reach * reach);
        if (aWing != 0.0) objectNormal = vec3(-aWing * sin(beat), cos(beat), 0.0);`)
      .replace("#include <begin_vertex>", `vec3 transformed = position;
        if (aWing != 0.0) transformed.xy = vec2(aWing * (cos(beat) * reach - sin(beat) * position.y), sin(beat) * reach + cos(beat) * position.y);`);
    shader.fragmentShader = shader.fragmentShader.replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
      totalEmissiveRadiance *= vColor;`)
      // The lamp inside the centre flower must not bleach a wing that passes close by.
      .replace("#include <opaque_fragment>", `outgoingLight = min(outgoingLight, diffuseColor.rgb * 1.15 + 0.015);
        #include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => "butterflies-v2";
  return material;
}

/** A few butterflies that wander between the flowers and rest on their petals. */
export class Butterflies {
  constructor(scene, garden, camera, quality, reducedMotion) {
    this.scene = scene;
    this.garden = garden;
    this.camera = camera;
    this.reducedMotion = reducedMotion;
    this.random = seededRandom(2718);
    this.released = false;
    this.time = 0;
    this.geometry = createGeometry();
    this.textures = PALETTES.map(palette => createWingTexture(palette, this.random));
    this.spots = garden.flowers.flatMap(flower => (PERCHES[flower.definition.model] ?? []).map(perch => ({ flower, perch, guest: null })));
    this.scratch = { matrix: new THREE.Matrix4(), right: new THREE.Vector3(), up: new THREE.Vector3(), forward: new THREE.Vector3(), point: new THREE.Vector3(), turn: new THREE.Quaternion(), head: new THREE.Quaternion() };
    this.list = Array.from({ length: Math.max(...Object.values(QUALITY).map(profile => profile.butterflies)) }, (_, index) => {
      const uniforms = { uFlap: { value: 0.5 }, uBend: { value: 0 } };
      const mesh = new THREE.Mesh(this.geometry, createMaterial(this.textures[index % PALETTES.length], uniforms));
      mesh.frustumCulled = false;
      mesh.visible = false;
      scene.add(mesh);
      return {
        index, mesh, uniforms, phase: this.random() * TAU, size: CONFIG.butterflies.size * (index === 0 ? 1.18 : 0.82 + this.random() * 0.26),
        mode: "away", since: 0, length: 0, spot: null, grown: 0,
        from: new THREE.Vector3(), leave: new THREE.Vector3(), approach: new THREE.Vector3(), rest: new THREE.Vector3(), restTurn: new THREE.Quaternion(),
      };
    });
    this.setQuality(quality);
  }

  setQuality(name) {
    this.count = QUALITY[name].butterflies;
    this.list.forEach(item => { if (item.index >= this.count) this.sendAway(item); });
  }

  sendAway(item) {
    if (item.spot) item.spot.guest = null;
    item.spot = null;
    item.mode = "away";
    item.grown = 0;
    item.mesh.visible = false;
  }

  /** Hide them all, for the start of the intro or a replay. */
  retire() {
    this.released = false;
    this.list.forEach(item => this.sendAway(item));
  }

  /** Let them arrive one after another. */
  release() {
    if (this.released) return;
    this.released = true;
    this.list.forEach(item => { item.since = this.time + item.index * 1.3; });
  }

  /** World position and facing of a perch; it follows the flower in the wind. */
  locate(spot, position, turn) {
    const { flower, perch } = spot;
    const { matrix, right, up, forward, head } = this.scratch;
    head.setFromAxisAngle(right.set(1, 0, 0), HEAD_TILT).premultiply(flower.root.quaternion);
    flower.proxy.getWorldPosition(position);
    position.add(up.set(perch.x, perch.y, perch.z).multiplyScalar(flower.definition.scale).applyQuaternion(head));
    up.set(0, 1, 0).applyQuaternion(head);
    forward.set(Math.sin(perch.heading), 0, -Math.cos(perch.heading)).applyQuaternion(head);
    right.crossVectors(up, forward);
    turn.setFromRotationMatrix(matrix.makeBasis(right, up, forward));
  }

  chooseSpot(item) {
    const { point, turn } = this.scratch;
    const open = this.spots.filter(spot => {
      if (spot.guest || spot === item.spot || !spot.flower.mesh.visible) return false;
      this.locate(spot, point, turn);
      point.project(this.camera);
      return Math.abs(point.x) < 0.88 && Math.abs(point.y) < 0.9;
    });
    // The centre flower is visited first, then the other two that hold letters.
    if (item.mode === "away") {
      const first = open.find(spot => spot.flower.definition.trigger);
      if (first) return first;
    }
    return open[Math.floor(this.random() * open.length)] ?? null;
  }

  depart(item) {
    const spot = this.chooseSpot(item);
    if (!spot) { item.since = this.time + 2; return; }
    if (item.mode === "away") {
      const side = item.index % 2 ? 1 : -1;
      const edge = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * this.camera.aspect * 13 + 1;
      item.from.set(side * edge, 2.4 + this.random() * 2, 0.6 + this.random());
      item.mesh.visible = true;
    } else item.from.copy(item.mesh.position);
    if (item.spot) item.spot.guest = null;
    spot.guest = item;
    item.spot = spot;
    this.locate(spot, item.rest, item.restTurn);
    const distance = item.from.distanceTo(item.rest);
    const spread = () => this.random() - 0.5;
    // Rise in front of the petals, wander, then settle from above.
    item.leave.copy(item.from).lerp(item.rest, 0.25).add(this.scratch.point.set(spread() * 1.6, 0.9 + this.random() * 0.9, 0.9 + this.random() * 0.5));
    item.approach.set(spread() * 1.4, 0.9 + this.random() * 0.5, 1.0 + this.random() * 0.4);
    item.length = THREE.MathUtils.clamp(2.6 + distance * 0.75, 3.4, 7.5);
    item.mode = "fly";
    item.since = this.time;
  }

  /** One of them shows the way: it rises, dances past the flowers and leaves over the right edge. */
  lead() {
    if (this.reducedMotion || !this.released) return false;
    const item = this.list.slice(0, this.count).find(({ mode }) => mode === "rest");
    if (!item) return false;
    item.spot.guest = null;
    item.spot = null;
    item.from.copy(item.mesh.position);
    const edge = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * this.camera.aspect * 9;
    item.leave.set(item.from.x - 0.6, item.from.y + 1.7, item.from.z + 2.6);
    item.approach.set(-edge * 0.35, 0.5, 0);
    item.rest.set(edge + 1.6, 3.5, 3.4);
    item.restTurn.copy(item.mesh.quaternion);
    item.mode = "fly";
    item.since = this.time;
    item.length = 6.4;
    return true;
  }

  place(item) {
    this.locate(item.spot, item.rest, item.restTurn);
    item.mesh.position.copy(item.rest);
    item.mesh.quaternion.copy(item.restTurn);
  }

  settle(item) {
    if (!item.spot) { this.sendAway(item); item.since = this.time + 5; return; }
    item.mode = "rest";
    item.since = this.time;
    item.length = (item.index === 0 ? 11 : 6) + this.random() * 6;
  }

  update(time) {
    const delta = THREE.MathUtils.clamp(time - this.time, 0, 0.1);
    this.time = time;
    if (!this.released) return;
    for (const item of this.list.slice(0, this.count)) {
      if (this.reducedMotion) {
        if (item.mode === "away") {
          item.spot = this.chooseSpot(item);
          if (!item.spot) continue;
          item.spot.guest = item;
          item.mesh.visible = true;
        }
        item.grown = 1;
        item.mode = "rest";
        item.uniforms.uFlap.value = 0.30;
        item.uniforms.uBend.value = 0;
        item.mesh.scale.setScalar(item.size);
        this.place(item);
        continue;
      }
      if (item.mode === "away" && time >= item.since) this.depart(item);
      else if (item.mode === "rest" && time - item.since > item.length) this.depart(item);
      if (item.mode === "away") continue;
      item.grown = Math.min(1, item.grown + delta * 1.5);
      item.mesh.scale.setScalar(item.size * item.grown);
      if (item.mode === "fly") this.fly(item, time, delta);
      else {
        this.place(item);
        // At rest the wings open and close slowly, with a pause while open.
        const breath = 0.5 + 0.5 * Math.sin(time * 1.35 + item.phase);
        const target = 0.14 + 0.62 * breath * breath * breath;
        item.uniforms.uFlap.value += (target - item.uniforms.uFlap.value) * Math.min(1, delta * 6);
        item.uniforms.uBend.value *= 1 - Math.min(1, delta * 6);
      }
    }
  }

  fly(item, time, delta) {
    const { matrix, right, up, forward, point, turn } = this.scratch;
    const linear = Math.min(1, (time - item.since) / item.length);
    const t = linear * linear * (3 - 2 * linear);
    const u = 1 - t;
    if (item.spot) this.locate(item.spot, item.rest, item.restTurn);
    point.set(0, 0, 0)
      .addScaledVector(item.from, u * u * u)
      .addScaledVector(item.leave, 3 * u * u * t)
      .addScaledVector(item.approach, 3 * u * t * t)
      .addScaledVector(item.rest, 3 * u * t * t + t * t * t);
    // Butterflies never fly straight: small, uneven dips and sways.
    const loose = Math.sin(Math.PI * linear);
    point.x += loose * 0.16 * Math.sin(time * 2.9 + item.phase);
    point.y += loose * (0.15 * Math.sin(time * 4.3 + item.phase * 2) + 0.06 * Math.sin(time * 9.1 + item.phase));
    forward.subVectors(point, item.mesh.position);
    const moved = forward.length();
    if (moved > 0.0005 && delta > 0) {
      forward.divideScalar(moved);
      // Tipped towards the viewer, so the wing pattern stays visible.
      up.set(forward.x * -0.25, 0.72, 0.66);
      right.crossVectors(up, forward);
      if (right.lengthSq() > 0.01) {
        right.normalize();
        up.crossVectors(forward, right);
        turn.setFromRotationMatrix(matrix.makeBasis(right, up, forward));
        if (item.spot) turn.slerp(item.restTurn, THREE.MathUtils.smoothstep(linear, 0.74, 0.97));
        item.mesh.quaternion.slerp(turn, item.grown < 0.1 ? 1 : Math.min(1, delta * 7));
      }
    }
    item.mesh.position.copy(point);
    // Quick beats with short glides, slowing down before landing.
    const glide = THREE.MathUtils.smoothstep(Math.sin(time * 1.7 + item.phase * 3), 0.55, 0.9) * 0.65;
    const effort = 1 - Math.max(glide, 0.55 * THREE.MathUtils.smoothstep(linear, 0.86, 1));
    const beat = time * 25 + item.phase;
    item.uniforms.uFlap.value = 0.32 + 0.92 * effort * Math.sin(beat);
    item.uniforms.uBend.value = 0.42 * effort * Math.cos(beat);
    if (linear >= 1) this.settle(item);
  }

  dispose() {
    this.list.forEach(({ mesh }) => { this.scene.remove(mesh); mesh.material.dispose(); });
    this.textures.forEach(texture => texture.dispose());
    this.geometry.dispose();
  }
}
