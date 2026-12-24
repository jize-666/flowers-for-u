import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { CONFIG, QUALITY } from "./config.js";
import { damp } from "./utils.js";

const lerp = THREE.MathUtils.lerp;
const color = value => new THREE.Color(value);
/** Everything that changes between the rose garden and the grove, as [there, here] pairs. */
const MOOD = {
  zenith: [color(CONFIG.background), color(CONFIG.grove.background)],
  horizon: [color(CONFIG.horizon), color(CONFIG.grove.horizon)],
  sky: [color(0xc4dedb), color(0xa3a6d2)], ground: [color(0x0e1e18), color(0x16121f)], hemisphere: [1.8, 1.25],
  key: [color(0xffeadd), color(0xf0e2ea)], keyLight: [3.6, 2.3],
  rim: [color(0x81b8cc), color(0x9fa6ff)], rimLight: [2.4, 4.2],
};

export class GardenScene {
  constructor(canvas, quality, reducedMotion) {
    this.canvas = canvas;
    this.reducedMotion = reducedMotion;
    this.pointer = { x: 0, y: 0 };
    this.parallax = { value: 1 };
    this.walk = { at: 0 };
    this.pull = 0;
    this.pulled = 0;
    this.base = 0;
    this.sway = { x: 0, y: 0 };
    this.tint = { zenith: new THREE.Color(), horizon: new THREE.Color(), haze: 0.043 };
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(CONFIG.background);
    this.scene.fog = new THREE.FogExp2(CONFIG.horizon, 0.035);
    this.camera = new THREE.PerspectiveCamera(CONFIG.camera.fov, innerWidth / innerHeight, 0.1, 110);
    this.rig = new THREE.Group();
    this.rig.add(this.camera);
    this.scene.add(this.rig);
    this.camera.position.set(CONFIG.camera.x, CONFIG.camera.y, CONFIG.camera.z);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.set(0, CONFIG.camera.targetY, 0);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.enablePan = false;
    this.controls.rotateSpeed = 0.30;
    this.controls.zoomSpeed = 0.50;
    this.controls.minDistance = 9;
    this.controls.maxDistance = 19;
    this.controls.minPolarAngle = 1.18;
    this.controls.maxPolarAngle = 1.63;
    this.controls.minAzimuthAngle = -0.38;
    this.controls.maxAzimuthAngle = 0.38;
    this.controls.enabled = false;
    this.controls.update();

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: "high-performance" });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.35;
    this.renderer.setClearColor(CONFIG.background);
    // The composer draws off-screen, where the canvas antialias flag has no effect.
    this.composer = new EffectComposer(this.renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), CONFIG.bloom.strength, CONFIG.bloom.radius, CONFIG.bloom.threshold);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.addLights();
    this.setQuality(quality);
    this.resize();
    this.controls.saveState();
    this.saved = null;
  }

  addLights() {
    const sky = new THREE.HemisphereLight(0xc4dedb, 0x0e1e18, 1.8);
    this.scene.add(sky);
    const key = new THREE.DirectionalLight(0xffeadd, 3.6);
    key.position.set(-3, 6, 6);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x81b8cc, 2.4);
    rim.position.set(4, 5, -4);
    this.scene.add(rim);
    const rose = new THREE.PointLight(0xed9eba, 13, 11, 2);
    rose.position.set(1.8, 3.4, 2.8);
    this.scene.add(rose);
    const fill = new THREE.DirectionalLight(0x95a981, 0.6);
    fill.position.set(-5, 1, 1);
    this.scene.add(fill);
    this.lights = { sky, key, rim, rose };
  }

  setQuality(name) {
    this.quality = name;
    const quality = QUALITY[name];
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, quality.dpr));
    this.bloom.enabled = quality.bloom;
    this.resize();
  }

  /** Last resort on slow phones: keep every flower, draw fewer pixels. */
  limitPixelRatio(limit) {
    this.renderer.setPixelRatio(Math.min(this.renderer.getPixelRatio(), limit));
    this.resize();
  }

  resize() {
    const width = innerWidth;
    const height = innerHeight;
    this.camera.aspect = width / height;
    // Preserve the central composition on portrait screens without narrowing the garden.
    this.zoom();
    this.renderer.setSize(width, height, false);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(width, height);
  }

  /** The second garden is seen a little wider. Portrait screens are wide enough already. */
  zoom() {
    const fov = this.camera.aspect < 0.85 ? 56 : lerp(CONFIG.camera.fov, CONFIG.grove.camera.fov, this.walk.at);
    // Looking up the hill needs a lower camera than the first garden allows.
    this.controls.maxPolarAngle = lerp(1.63, 1.72, this.walk.at);
    if (this.camera.fov === fov && this.zoomed === this.camera.aspect) return;
    this.zoomed = this.camera.aspect;
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
  }

  update(delta, motionEnabled) {
    const active = motionEnabled && !this.reducedMotion && matchMedia("(pointer: fine)").matches;
    const strength = active ? CONFIG.camera.parallax * this.parallax.value : 0;
    this.sway.x = damp(this.sway.x, this.pointer.x * strength, 2.4, delta);
    this.sway.y = damp(this.sway.y, this.pointer.y * strength * 0.42, 2.4, delta);
    this.pulled = damp(this.pulled, this.pull, this.pull ? 14 : 5, delta);
    this.rig.position.set(this.sway.x, this.sway.y, 0);
    // Walking and pulling move the camera and its target together, so orbiting is not disturbed.
    const base = this.walk.at * CONFIG.grove.x + this.pulled;
    this.camera.position.x += base - this.base;
    this.controls.target.x += base - this.base;
    this.base = base;
    if (this.controls.enabled) this.controls.update(delta);
    this.scene.updateMatrixWorld();
  }

  /** Colours of sky, fog and light for a point on the way: 0 is the first garden, 1 the grove. */
  setMood(t, crown = 0) {
    const { sky, key, rim, rose } = this.lights;
    const mix = (target, [a, b]) => target.lerpColors(a, b, t);
    mix(this.tint.zenith, MOOD.zenith);
    mix(this.tint.horizon, MOOD.horizon);
    this.scene.background.copy(this.tint.zenith);
    this.scene.fog.color.copy(this.tint.horizon);
    this.scene.fog.density = lerp(0.035, CONFIG.grove.haze, t);
    this.tint.haze = lerp(0.043, CONFIG.grove.haze, t);
    mix(sky.color, MOOD.sky);
    mix(sky.groundColor, MOOD.ground);
    sky.intensity = lerp(...MOOD.hemisphere, t);
    mix(key.color, MOOD.key);
    key.intensity = lerp(...MOOD.keyLight, t);
    mix(rim.color, MOOD.rim);
    rim.intensity = lerp(...MOOD.rimLight, t);
    // One lamp serves both gardens. It changes place halfway, where it is dark.
    const there = t > 0.5;
    const near = Math.min(1, Math.abs(t - 0.5) * 2.5);
    rose.color.set(there ? 0xc3a4f2 : 0xed9eba);
    rose.distance = there ? 48 : 11;
    rose.position.set(there ? CONFIG.grove.x + 0.8 : 1.8, there ? 12.5 : 3.4, there ? -28.5 : 2.8);
    rose.intensity = (there ? 230 * crown : 13) * near;
  }

  beginWalk() {
    this.pull = 0;
    // Drop the leftover spin of the last drag, or it would come back on arrival.
    this.controls.enableDamping = false;
    this.controls.update();
    this.controls.enableDamping = true;
    this.controls.enabled = false;
    this.left = this.camera.position.clone();
    this.left.x -= this.base;
  }

  /** Turns back to the front view while walking, a step further away in the middle. */
  placeCamera(t) {
    const { x, z } = CONFIG.camera, { at } = this.walk;
    this.home ??= new THREE.Vector3();
    this.home.set(x, lerp(CONFIG.camera.y, CONFIG.grove.camera.y, at), z);
    this.camera.position.lerpVectors(this.left, this.home, t);
    this.camera.position.x += this.base;
    this.camera.position.z += Math.sin(Math.PI * t) * 1.6;
    this.controls.target.set(this.base, lerp(CONFIG.camera.targetY, CONFIG.grove.camera.targetY, at), 0);
    this.zoom();
    this.camera.lookAt(this.controls.target);
  }

  endWalk() { this.controls.enabled = true; }

  focus(timeline, position) {
    this.controls.enabled = false;
    this.saved = { position: this.camera.position.clone(), target: this.controls.target.clone() };
    const target = this.controls.target.clone().lerp(position, 0.18);
    timeline.to(this.parallax, { value: 0, duration: 0.6 }, 0);
    if (!this.reducedMotion) {
      timeline.to(this.camera.position, { x: this.saved.position.x * 0.88 + position.x * 0.10, z: this.saved.position.z * 0.96, duration: 1.0, ease: "power2.inOut", onUpdate: () => this.camera.lookAt(this.controls.target) }, 0);
      timeline.to(this.controls.target, { x: target.x, y: target.y, z: target.z, duration: 1.0, ease: "power2.inOut", onUpdate: () => this.camera.lookAt(this.controls.target) }, 0);
    }
  }

  restore(timeline) {
    if (!this.saved) return;
    const { position, target } = this.saved;
    const duration = this.reducedMotion ? 0.12 : 0.8;
    timeline.to(this.camera.position, { x: position.x, y: position.y, z: position.z, duration, ease: "power2.inOut", onUpdate: () => this.camera.lookAt(this.controls.target) }, 0);
    timeline.to(this.controls.target, { x: target.x, y: target.y, z: target.z, duration, ease: "power2.inOut", onUpdate: () => this.camera.lookAt(this.controls.target) }, 0);
    timeline.to(this.parallax, { value: 1, duration }, 0);
  }

  render(delta) { this.composer.render(delta); }

  dispose() {
    this.controls.dispose();
    this.bloom.dispose();
    this.composer.dispose();
    this.renderer.dispose();
  }
}
