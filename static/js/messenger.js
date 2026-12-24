import * as THREE from "three";
import { createGeometry, createMaterial, createWingTexture } from "./butterflies.js";
import { CONFIG } from "./config.js";
import { seededRandom } from "./utils.js";

const PALETTE = { inner: "#f6fdff", middle: "#8fd8ff", outer: "#3f74f2", margin: "#0a1030", spot: "#ffe9b0" };
const { flight: FLIGHT, beat: BEAT, hold: HOLD, pause: PAUSE } = CONFIG.grove.message;
const GATHER = 2.6;  // seconds a speck needs from the wing to its place
const LEAVE = 4.2;   // seconds in which the words come apart again
const END = FLIGHT + GATHER * 0.5 + HOLD;
const DEPTH = -3;    // where the words hang, above the flowers and in front of the hill
const HEIGHT = -0.10; // the same as a share of the screen: 0 is the middle, -1 the lower edge

/**
 * One giant butterfly crosses the garden. Every beat of its wings sheds a cloud
 * of light, and the specks gather behind it into a sentence.
 */
export class Messenger {
  constructor({ parent, time, dpr, count, onSpeak = () => {} }) {
    this.time = time;
    this.count = count;
    this.onSpeak = onSpeak;
    this.random = seededRandom(616);
    this.since = Infinity;
    this.calm = false;
    this.group = new THREE.Group();
    parent.add(this.group);
    this.wings = { uFlap: { value: 0.5 }, uBend: { value: 0 } };
    this.texture = createWingTexture(PALETTE, this.random);
    this.butterfly = new THREE.Mesh(createGeometry(), createMaterial(this.texture, this.wings));
    this.butterfly.material.emissiveIntensity = 0.5;
    this.butterfly.frustumCulled = false;
    this.voice = { value: 1 }; // the words fade with it while a letter is read
    this.uniforms = { uClock: { value: -1 }, uDpr: dpr, uShown: { value: 0 }, uSmall: { value: 1 }, uVoice: this.voice };
    this.createSpecks();
    this.createDusk();
    this.group.add(this.dusk, this.butterfly, this.specks);
    this.basis = { matrix: new THREE.Matrix4(), right: new THREE.Vector3(), up: new THREE.Vector3(), forward: new THREE.Vector3() };
    document.fonts?.load(`100px "La Belle Aurore"`).catch(() => {}).then(() => { if (this.view) this.write(); });
  }

  createSpecks() {
    this.specks = new THREE.Points(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute vec3 aFrom; attribute vec4 aSeed; attribute float aBirth;
        uniform float uClock; uniform float uDpr; uniform float uSmall; uniform float uVoice; varying float vGlow; varying float vTint;
        void main() {
          float age = uClock - aBirth;
          bool stray = aSeed.w > 1.0;
          // Thrown off the wing, slowed by the air, then sinking in small eddies.
          float thrown = 1.0 - exp(-age * 2.2);
          vec3 loose = aFrom + (aSeed.xyz - 0.5) * vec3(2.4, 2.0, 1.6) * thrown;
          loose.y -= 0.22 * age * age / (1.0 + age * 0.35);
          loose.xy += 0.16 * thrown * vec2(sin(age * 2.6 + aSeed.x * 40.0), cos(age * 2.1 + aSeed.y * 40.0));
          float home = smoothstep(0.15 + aSeed.x * 0.5, ${GATHER.toFixed(2)} - aSeed.y * 0.7, age);
          vec3 p = stray ? loose : mix(loose, position, home);
          float glimmer = 0.72 + 0.28 * sin(uClock * (1.5 + aSeed.y * 3.0) + aSeed.z * 40.0);
          float seen = smoothstep(0.0, 0.12, age) * (stray ? 1.0 - smoothstep(1.0, 2.2 + aSeed.x, age) : mix(1.0, 0.9 * glimmer, home));
          // From left to right the words turn back into dust and rise.
          float gone = clamp((uClock - ${END.toFixed(2)} - (position.x * 0.09 + 0.6) - aSeed.x * 0.7) / 2.2, 0.0, 1.0);
          p += gone * gone * vec3(0.9 + aSeed.x * 1.2 + 0.3 * sin(uClock * 2.0 + aSeed.y * 30.0), 0.7 + aSeed.y * 2.0, 0.0);
          vGlow = uVoice * seen * (1.0 - smoothstep(0.25, 1.0, gone));
          vTint = aSeed.z;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = vGlow > 0.002 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0);
          float size = mix(5.4, 3.5, stray ? 0.3 : home) + (stray ? 1.5 : 2.6) * step(0.95, aSeed.y);
          gl_PointSize = size * uSmall * uDpr * 16.7 / -mv.z;
        }`,
      fragmentShader: /* glsl */ `
        varying float vGlow; varying float vTint;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          float a = exp(-d * d * 5.0) * (1.0 - smoothstep(0.8, 1.0, d));
          vec3 color = mix(vec3(1.0, 0.66, 0.26), vec3(1.0, 0.86, 0.62), vTint);
          gl_FragColor = vec4((color + 0.30 * exp(-d * d * 22.0)) * 1.9, a * vGlow);
        }`,
    }));
    this.specks.frustumCulled = false;
    this.specks.renderOrder = 7;
  }

  /** The garden behind the words steps back a little, or they would drown in its light. */
  createDusk() {
    this.dusk = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false,
      vertexShader: "varying vec2 vPoint; void main() { vPoint = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: /* glsl */ `
        uniform float uShown; varying vec2 vPoint;
        void main() {
          vec2 far = smoothstep(vec2(1.0), vec2(0.35, 0.0), abs(vPoint));
          gl_FragColor = vec4(0.012, 0.008, 0.035, 0.74 * far.x * far.y * uShown);
        }`,
    }));
    this.dusk.renderOrder = 6;
  }

  /** Fits path and words to the screen. */
  resize(camera) {
    const half = Math.tan(camera.fov * Math.PI / 360), distance = CONFIG.camera.z - DEPTH;
    const narrow = camera.aspect < 0.85;
    const view = `${narrow} ${camera.aspect.toFixed(3)} ${camera.fov.toFixed(1)}`;
    if (this.view === view) return;
    this.view = view;
    this.narrow = narrow;
    this.reach = half * camera.aspect * distance;
    this.size = narrow ? 1.75 : 2.5;
    this.uniforms.uSmall.value = narrow ? 0.9 : 1;
    // The middle of the words, on the line of sight of a visitor who has not moved.
    const { y, targetY } = CONFIG.grove.camera, tilt = Math.atan2(targetY - y, CONFIG.camera.z);
    this.middle = y + Math.tan(tilt + Math.atan(HEIGHT * half)) * distance;
    this.write();
  }

  /** Where the butterfly is, `t` seconds after it set out. */
  where(t, into) {
    const edge = this.reach + this.size * 1.3, u = t / FLIGHT;
    return into.set(
      -edge + 2 * edge * u,
      this.middle + this.size * 0.42 + 0.5 * Math.sin(u * 5.2 + 0.4) - 0.16 * this.size * Math.cos(t / BEAT * Math.PI * 2),
      DEPTH + 1.3 + 0.5 * Math.sin(u * 4),
    );
  }

  /** Draws the sentence once in ink and spreads the specks evenly over it. */
  write() {
    const { random, narrow, count } = this;
    const lines = narrow ? CONFIG.grove.message.lines : [CONFIG.grove.message.lines.join(" ")];
    const canvas = document.createElement("canvas"), context = canvas.getContext("2d", { willReadFrequently: true });
    const font = `120px "La Belle Aurore", "Segoe Script", cursive`, row = 128;
    context.font = font;
    canvas.width = Math.ceil(Math.max(...lines.map(line => context.measureText(line).width))) + 60;
    canvas.height = row * lines.length + 90;
    Object.assign(context, { font, textAlign: "center", textBaseline: "middle", lineWidth: 2.5, lineJoin: "round" });
    lines.forEach((line, i) => { context.fillText(line, canvas.width / 2, 45 + row * (i + 0.5)); context.strokeText(line, canvas.width / 2, 45 + row * (i + 0.5)); });
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    const ink = [];
    for (let i = 3; i < data.length; i += 4) if (data[i] > 110) ink.push((i - 3) / 4);
    for (let i = ink.length - 1; i > 0; i -= 1) { const j = Math.floor(random() * (i + 1)); [ink[i], ink[j]] = [ink[j], ink[i]]; }
    // Keep a little distance between specks; allow less of it until enough have found a place.
    const places = [];
    for (let gap = 9; gap > 1.5 && places.length < count; gap *= 0.86) {
      const taken = new Set();
      places.length = 0;
      for (const at of ink) {
        const x = at % canvas.width, y = Math.floor(at / canvas.width), key = Math.floor(x / gap) + Math.floor(y / gap) * 4096;
        if (taken.has(key)) continue;
        taken.add(key);
        places.push([x, y]);
        if (places.length === count) break;
      }
    }
    const unit = Math.min(narrow ? 9 : 12.5, this.reach * 2 * (narrow ? 0.90 : 0.62)) / canvas.width;
    const target = [], from = [], seed = [], birth = [], edge = this.reach + this.size * 1.3, spot = new THREE.Vector3();
    const shed = (x, stray) => {
      // Released on the beat that carries the butterfly past this letter.
      const passing = (x + edge) / (2 * edge) * FLIGHT;
      const at = Math.max(0, Math.round(passing / BEAT) * BEAT) + random() * 0.16;
      this.where(at, spot);
      const wing = (random() * 2 - 1) * this.size * 0.85;
      from.push(spot.x - random() * this.size * 0.45, spot.y + wing * 0.8, spot.z + wing * 0.2);
      birth.push(at);
      seed.push(random(), random(), random(), stray ? 2 : 0);
    };
    for (const [x, y] of places) {
      target.push((x - canvas.width / 2) * unit, this.middle - (y - canvas.height / 2) * unit, DEPTH);
      shed(target.at(-3), false);
    }
    for (let i = 0; i < count * 0.22; i += 1) {
      const x = (random() * 2 - 1) * edge;
      target.push(x, this.middle, DEPTH);
      shed(x, true);
    }
    const { geometry } = this.specks;
    for (const [name, list, size] of [["position", target, 3], ["aFrom", from, 3], ["aSeed", seed, 4], ["aBirth", birth, 1]]) geometry.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
    this.dusk.position.set(0, this.middle, DEPTH - 0.4);
    this.dusk.scale.set(canvas.width * unit * 0.72, canvas.height * unit * (narrow ? 0.95 : 1.05), 1);
  }

  /** Sends the butterfly on its way, or shows the words at once when motion is not wanted. */
  begin(delay = 0, calm = false) {
    this.voice.value = 1;
    this.last = false;
    this.calm = calm;
    this.since = this.time.value + delay;
    this.spoken = false;
  }

  rest() { this.since = Infinity; }

  /** Lets the words fade and does not start again. A butterfly already on its way flies on. */
  hush(timeline) {
    this.last = true;
    timeline.to(this.voice, { value: 0, duration: 0.7, ease: "sine.inOut" }, 0);
  }

  update() {
    let clock = this.calm && this.since < Infinity ? FLIGHT + GATHER + 1 : this.time.value - this.since;
    if (!this.calm && clock > END + LEAVE + PAUSE) {
      if (this.last) return;
      this.since = this.time.value;
      clock = 0;
    }
    const flying = !this.calm && clock >= 0 && clock <= FLIGHT;
    this.uniforms.uClock.value = clock;
    this.specks.visible = clock >= 0 && clock < END + LEAVE;
    this.uniforms.uShown.value = this.voice.value * THREE.MathUtils.smoothstep(clock, FLIGHT * 0.12, FLIGHT * 0.55) * (1 - THREE.MathUtils.smoothstep(clock, END, END + LEAVE * 0.8));
    this.dusk.visible = this.uniforms.uShown.value > 0;
    this.butterfly.visible = flying;
    if (this.specks.visible && !this.spoken && !this.last) { this.spoken = true; this.onSpeak(CONFIG.grove.message.lines.join(" ")); }
    if (!flying) return;
    const { matrix, right, up, forward } = this.basis;
    this.where(clock, this.butterfly.position);
    this.where(clock + 0.05, forward).sub(this.butterfly.position);
    forward.y *= 0.45;
    forward.normalize();
    // Banked towards the visitor, so the open wings can be seen.
    up.set(0, 0.56, 0.83).addScaledVector(forward, -forward.y * 0.56 - forward.z * 0.83).normalize();
    right.crossVectors(up, forward);
    this.butterfly.quaternion.setFromRotationMatrix(matrix.makeBasis(right, up, forward));
    this.butterfly.scale.setScalar(this.size);
    const phase = clock / BEAT * Math.PI * 2;
    this.wings.uFlap.value = 0.30 + 0.78 * Math.cos(phase - 0.9);
    this.wings.uBend.value = -0.34 * Math.sin(phase - 0.9);
  }

  dispose() {
    for (const { geometry, material } of [this.butterfly, this.specks, this.dusk]) { geometry.dispose(); material.dispose(); }
    this.texture.dispose();
  }
}
