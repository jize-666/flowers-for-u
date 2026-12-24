import * as THREE from "three";
import { CONFIG } from "./config.js";

const GLOW = 3.6; // size of the light around the moon, in moon radii
const NOISE = /* glsl */ `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float peak(float x) { float i = floor(x), f = fract(x), a = hash(vec2(i, 5.0)), b = hash(vec2(i + 1.0, 5.0)); return mix(a, b, f) * (0.35 + 0.65 * abs(f * 2.0 - 1.0)); }
  float cloud(vec2 p) { return noise(p) * 0.54 + noise(p * 2.1 + 7.3) * 0.28 + noise(p * 4.3 + 2.7) * 0.13 + noise(p * 8.9 + 5.1) * 0.05; }
`;

/**
 * The sky behind the tree of the second garden, from back to front: the moon, thin
 * clouds passing before it, two mountain ranges and a low bank of mist.
 * `follow` is how far a layer goes along with the camera: 1 is endlessly far away
 * and never shifts, 0 stands in the garden. The moon's picture is a NASA
 * photograph, see docs/ASSETS_AND_DEPENDENCIES.md.
 */
export class Moon {
  constructor({ parent, map, shared, arrive, grown }) {
    this.group = new THREE.Group();
    parent.add(this.group);
    this.layers = [];
    this.map = map;
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    this.uniforms = {
      uMap: { value: map }, uArrive: arrive, uGrown: grown, uTime: shared.uTime, uFog: shared.uFog,
      uMoonAt: { value: new THREE.Vector3() }, uRadius: { value: 1 },
    };

    this.moon = this.addLayer({
      size: [2 * GLOW, 2 * GLOW], z: -92, follow: 0.985,
      // Laid flat on the screen: a wide lens would pull the moon into an egg near the edge.
      vertex: /* glsl */ `
        gl_Position = projectionMatrix * modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        gl_Position.xy += position.xy * length(modelMatrix[0].xyz) * vec2(projectionMatrix[0][0], projectionMatrix[1][1]);`,
      fragment: /* glsl */ `
        float d = length(vSpot), soft = fwidth(d) * 1.2;
        float disc = 1.0 - smoothstep(1.0 - soft, 1.0, d);
        vec3 face = texture2D(uMap, clamp(vSpot, -1.0, 1.0) * 0.4985 + 0.5, -0.9).rgb; // a sharper step than the usual one
        face *= vec3(1.0, 0.985, 0.95) * 1.5;
        float away = max(0.0, d - 1.0);
        float light = (0.26 * exp(-away * 8.0) + 0.12 * exp(-away * 2.2)) * (1.0 - smoothstep(${(GLOW * 0.5).toFixed(2)}, ${GLOW.toFixed(2)}, d));
        color = vec4(mix(vec3(0.80, 0.87, 1.0) * light, face, disc), disc);`,
    });

    this.addLayer({
      size: [190, 62], z: -87, y: 32, follow: 0.94,
      fragment: /* glsl */ `
        // Long thin streaks, silver where the moon stands behind them and nearly unseen elsewhere.
        vec2 p = vec2(vWorld.x * 0.030 - uTime * 0.010, vWorld.y * 0.115);
        float body = smoothstep(0.50, 0.80, cloud(p + 0.55 * cloud(p * 1.7 + uTime * 0.004)));
        body *= smoothstep(31.0, 14.0, abs(vSpot.y)) * smoothstep(95.0, 60.0, abs(vSpot.x));
        float near = length((vWorld.xy - uMoonAt.xy) / uRadius);
        float lit = 0.030 + 0.30 * exp(-max(0.0, near - 0.6) * 0.55);
        float cover = body * mix(0.34, 0.62, smoothstep(0.6, 3.0, near));
        color = vec4(mix(uFog * 1.5, vec3(0.62, 0.70, 0.90), min(1.0, lit * 2.2)) * lit * 2.0 * body, cover);`,
    });

    const range = (z, follow, base, height, scale, seed, tone, haze) => this.addLayer({
      size: [230, 44], z, y: base + 12, follow,
      fragment: /* glsl */ `
        float x = vWorld.x * ${scale} + ${seed};
        float ridge = ${base.toFixed(1)} + ${height.toFixed(1)} * (0.40 * noise(vec2(x, 1.0)) + 0.42 * peak(x * 1.6) + 0.17 * peak(x * 4.3 + 1.7) + 0.07 * peak(x * 11.0) + 0.02 * noise(vec2(x * 41.0, 2.0)));
        float below = ridge - vWorld.y, edge = max(fwidth(vWorld.y), 0.02);
        float solid = smoothstep(-edge, edge, below) * smoothstep(115.0, 90.0, abs(vSpot.x));
        // The slopes turned to the moon catch some of its light.
        float slope = noise(vec2(x * 7.0 + below * 0.16, below * 0.22)) * exp(-below * 0.32);
        float lit = exp(-abs(vWorld.x - uMoonAt.x) * 0.030);
        vec3 rock = uFog * ${tone} + vec3(0.060, 0.072, 0.115) * slope * lit;
        rock = mix(rock, uFog * ${haze}, smoothstep(1.0, 11.0, below));
        color = vec4(rock * solid, solid);`,
    });
    range(-83, 0.86, 9.0, 17.0, "0.040", "3.7", "1.15", "1.75");
    range(-74, 0.70, 6.0, 12.0, "0.055", "21.3", "0.62", "1.35");

    this.addLayer({
      size: [210, 22], z: -66, y: 10, follow: 0.5,
      fragment: /* glsl */ `
        vec2 p = vec2(vWorld.x * 0.045 - uTime * 0.018, vWorld.y * 0.16);
        float body = smoothstep(0.30, 0.78, cloud(p)) * smoothstep(10.5, 2.0, abs(vSpot.y)) * smoothstep(105.0, 80.0, abs(vSpot.x));
        float lit = 1.0 + 1.1 * exp(-abs(vWorld.x - uMoonAt.x) * 0.045);
        color = vec4(uFog * 1.7 * lit, 1.0) * body * 0.42;`,
    });
  }

  addLayer({ size, z, y = 0, follow, vertex = "gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);", fragment }) {
    const material = new THREE.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false,
      // Each layer covers what is behind it as far as it is solid; light is only added.
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `varying vec2 vSpot; varying vec3 vWorld;
        uniform vec3 uMoonAt;
        void main() { vSpot = position.xy; vWorld = position + vec3(0.0, ${y.toFixed(1)}, 0.0); ${vertex} }`,
      fragmentShader: `uniform sampler2D uMap; uniform float uArrive; uniform float uGrown; uniform float uTime; uniform vec3 uFog; uniform vec3 uMoonAt; uniform float uRadius;
        varying vec2 vSpot; varying vec3 vWorld;
        ${NOISE}
        void main() { vec4 color; ${fragment}
          gl_FragColor = color * uArrive * smoothstep(0.0, 0.5, uGrown); }`,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(...size), material);
    // After the stars, so none of them shines through, and before everything in the garden.
    mesh.renderOrder = -0.6 + this.layers.length * 0.05;
    mesh.frustumCulled = false;
    this.group.add(mesh);
    const layer = { mesh, follow, home: new THREE.Vector3(0, y, z) };
    this.layers.push(layer);
    return layer;
  }

  /** High up and a little to the right, on every screen shape. */
  resize(camera) {
    const { y, targetY, fov } = CONFIG.grove.camera, narrow = camera.aspect < 0.85;
    const half = Math.tan((narrow ? 56 : fov) * Math.PI / 360), distance = CONFIG.camera.z - this.moon.home.z;
    const place = narrow ? CONFIG.grove.moon.phone : CONFIG.grove.moon.wide;
    const tilt = Math.atan2(targetY - y, CONFIG.camera.z);
    this.moon.home.x = Math.min(place.x, camera.aspect - 0.2) * half * distance;
    this.moon.home.y = y + Math.tan(tilt + Math.atan(place.y * half)) * distance;
    this.moon.mesh.scale.setScalar(place.size * half * distance);
    this.uniforms.uMoonAt.value.copy(this.moon.home);
    this.uniforms.uRadius.value = this.moon.mesh.scale.x;
    this.camera = camera;
    this.update();
  }

  /** Far layers go along with the camera, so only the garden seems to pass by. */
  update() {
    if (!this.camera) return;
    const { x, y, z } = this.camera.position;
    for (const { mesh, follow, home } of this.layers) {
      mesh.position.set(home.x + (x - CONFIG.grove.x) * follow, home.y + (y - CONFIG.grove.camera.y) * follow, home.z + (z - CONFIG.camera.z) * follow);
    }
  }

  dispose() {
    this.group.removeFromParent();
    for (const { mesh } of this.layers) { mesh.geometry.dispose(); mesh.material.dispose(); }
    this.map.dispose();
  }
}
