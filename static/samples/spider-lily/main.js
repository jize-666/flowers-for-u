import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { SpiderLily, SCAPE_HEIGHT } from "../../js/spiderlily.js";

const STAGES = [
  [0.10, "Kuncup masih terbungkus seludang"], [0.34, "Seludang terbuka, kuncup menghadap ke atas"],
  [0.56, "Kuncup merebah ke samping"], [0.78, "Kelopak membuka, benang sari keluar"],
  [0.97, "Kelopak menggulung ke belakang"], [1.01, "Mekar sempurna"],
];
const VIEWS = { whole: [0, 36, 56, 31], near: [6, 40, 22, 37.4], top: [0, 64, 15, 36.5] };
const $ = selector => document.querySelector(selector);
const calm = matchMedia("(prefers-reduced-motion: reduce)");

function light() {
  // A dim garden sky with one bright window, only used for soft reflections.
  const room = new THREE.Scene();
  room.add(new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: "varying vec3 p; void main(){ p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "varying vec3 p; void main(){ vec3 c = mix(vec3(0.05,0.07,0.04), vec3(0.62,0.70,0.74), smoothstep(-0.35, 0.95, p.y)); c += vec3(2.6,2.3,2.0) * smoothstep(0.80, 0.97, dot(p, normalize(vec3(-0.45, 0.75, 0.5)))); gl_FragColor = vec4(c, 1.0); }",
  })));
  return room;
}

function start() {
  const canvas = $("#view");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: location.hash === "#still" });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(light(), 0.03).texture;
  scene.environmentIntensity = 0.62;
  const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false,
    vertexShader: "varying vec2 p; void main(){ p = position.xy; gl_Position = vec4(position.xy, 1.0, 1.0); }",
    fragmentShader: "varying vec2 p; float h(vec2 q){ return fract(sin(dot(q, vec2(12.9,78.2))) * 43758.5); } void main(){ float d = length(p * vec2(0.75, 0.9) - vec2(0.0, 0.22)); vec3 c = mix(vec3(0.105,0.135,0.095), vec3(0.030,0.040,0.033), smoothstep(0.0, 1.15, d)); gl_FragColor = vec4(c + (h(gl_FragCoord.xy) - 0.5) / 255.0, 1.0); }",
  }));
  backdrop.frustumCulled = false;
  backdrop.renderOrder = -1;
  scene.add(backdrop);

  const sun = new THREE.DirectionalLight(0xfff0de, 2.7);
  sun.position.set(-16, SCAPE_HEIGHT + 30, 20);
  sun.target.position.set(0, SCAPE_HEIGHT + 1, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 5, far: 80 });
  sun.shadow.bias = -0.0012;
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 5;
  const back = new THREE.DirectionalLight(0xbfd6ff, 1.5);
  back.position.set(14, SCAPE_HEIGHT + 12, -20);
  back.target = sun.target;
  scene.add(sun, sun.target, back);

  const lily = new SpiderLily({ sun: new THREE.Vector3(-16, 29, 20).normalize() });
  scene.add(lily.mesh);

  const camera = new THREE.PerspectiveCamera(30, 1, 0.5, 200);
  const controls = new OrbitControls(camera, canvas);
  Object.assign(controls, { enableDamping: true, enablePan: false, minDistance: 7, maxDistance: 90, autoRotate: !calm.matches, autoRotateSpeed: 0.7 });

  let playing = false;
  let view = "near";
  const slider = $("#bloom");
  const setBloom = value => {
    lily.uniforms.uBloom.value = value;
    slider.value = value;
    const label = STAGES.find(([limit]) => value < limit)[1];
    if ($("#stage").textContent !== label) $("#stage").textContent = label;
  };
  const setView = name => {
    view = name;
    const [x, y, z, target] = VIEWS[name];
    const far = innerWidth < innerHeight ? (name === "whole" ? 1.14 : 1.75) : 1;
    controls.target.set(0, target, 0);
    camera.position.set(x * far, target + (y - target) * far, z * far);
    controls.update();
  };
  const press = (name, value) => document.querySelectorAll(`[data-${name}]`).forEach(button => button.setAttribute("aria-pressed", String(button.dataset[name] === value)));
  document.querySelectorAll("[data-view]").forEach(button => button.addEventListener("click", () => { setView(button.dataset.view); press("view", view); }));
  document.querySelectorAll("[data-color]").forEach(button => button.addEventListener("click", () => { lily.setPalette(button.dataset.color); press("color", button.dataset.color); }));
  slider.addEventListener("input", () => { playing = false; setBloom(Number(slider.value)); });
  $("#play").addEventListener("click", () => { playing = true; setBloom(0); });

  const resize = () => {
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    // Leave room for the controls under the flower.
    camera.setViewOffset(innerWidth, innerHeight, 0, Math.min(90, innerHeight * 0.09), innerWidth, innerHeight);
    camera.updateProjectionMatrix();
  };
  addEventListener("resize", resize);
  resize();
  setView(view);
  setBloom(1);
  const draw = (time, delta) => {
    lily.uniforms.uTime.value = calm.matches ? 0 : time;
    if (playing) {
      const next = Math.min(1, lily.uniforms.uBloom.value + delta / 11);
      setBloom(next);
      playing = next < 1;
    }
    controls.update(delta);
    renderer.render(scene, camera);
  };
  window.sample = { lily, camera, controls, setBloom, setView, draw, renderer };
  if (location.hash === "#still") { controls.autoRotate = false; draw(0, 0); return; }
  let last = 0;
  renderer.setAnimationLoop(now => {
    draw(now / 1000, Math.min(0.05, (now - last) / 1000));
    last = now;
  });
}

try { start(); } catch (error) { console.error(error); $("#error").hidden = false; $(".panel").hidden = true; }
