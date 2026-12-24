import * as THREE from "three";
import { QUALITY } from "./config.js";
import { seededRandom } from "./utils.js";

export class Atmosphere {
  constructor(scene, quality) {
    this.scene = scene;
    this.random = seededRandom(2007);
    this.uniforms = { uTime: { value: 0 }, uOpacity: { value: 0 }, uFocus: { value: 1 }, uDpr: { value: 1 } };
    this.createParticles();
    this.setQuality(quality);
  }

  createParticles() {
    const count = QUALITY.high.particles;
    const positions = [], seeds = [];
    for (let i = 0; i < count; i += 1) {
      positions.push((this.random() - 0.5) * 20, this.random() * 9 - 2, (this.random() - 0.5) * 14 - 2);
      seeds.push(this.random());
    }
    this.particleGeometry = new THREE.BufferGeometry();
    this.particleGeometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    this.particleGeometry.setAttribute("aSeed", new THREE.Float32BufferAttribute(seeds, 1));
    this.particleMaterial = new THREE.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute float aSeed;
        uniform float uTime;
        uniform float uDpr;
        varying float vSeed;
        void main() {
          vSeed = aSeed;
          vec3 p = position;
          p.x += sin(uTime * 0.12 + aSeed * 30.0) * 0.35;
          p.y = mod(p.y + 2.0 + uTime * (0.016 + aSeed * 0.012), 9.0) - 2.0;
          vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          gl_PointSize = clamp((0.8 + aSeed * 1.7) * 11.0 / -mvPosition.z, 0.7, 3.5) * uDpr;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uOpacity;
        uniform float uFocus;
        varying float vSeed;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float alpha = (1.0 - smoothstep(0.05, 0.5, d)) * (0.33 + 0.16 * sin(uTime * 0.5 + vSeed * 50.0));
          vec3 color = mix(vec3(0.63, 0.75, 0.75), vec3(1.0, 0.85, 0.65), vSeed);
          gl_FragColor = vec4(color, alpha * uOpacity * uFocus);
        }
      `,
    });
    this.particles = new THREE.Points(this.particleGeometry, this.particleMaterial);
    this.particles.frustumCulled = false;
    this.scene.add(this.particles);
  }

  setQuality(name) {
    const profile = QUALITY[name];
    this.particleGeometry.setDrawRange(0, profile.particles);
    this.uniforms.uDpr.value = Math.min(devicePixelRatio || 1, profile.dpr);
  }

  /** The specks of dust keep the viewer company from one garden to the other. */
  travel(x) { this.particles.position.x = x; }

  update(time, reducedMotion) {
    this.uniforms.uTime.value = reducedMotion ? 0 : time;
  }

  dispose() {
    this.scene.remove(this.particles);
    this.particleGeometry.dispose();
    this.particleMaterial.dispose();
  }
}
