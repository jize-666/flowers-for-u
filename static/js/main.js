import { applyContent } from "./content.js";
import * as THREE from "three";
import { GardenScene } from "./scene.js";
import { FlowerGarden } from "./flowers.js";
import { Atmosphere } from "./atmosphere.js";
import { Meadow } from "./meadow.js";
import { Butterflies } from "./butterflies.js";
import { FlowerInteraction } from "./interaction.js";
import { LetterController } from "./letter.js";
import { GardenAudio } from "./audio.js";
import { CONFIG, CONTENT } from "./config.js";
import { Grove } from "./grove.js";
import { Journey } from "./journey.js";

export async function start({ progress = () => {} } = {}) {
  const gsap = window.gsap;
  if (!gsap) throw new Error("GSAP was not loaded.");
  const canvas = document.querySelector("#garden-canvas");
  const media = matchMedia("(prefers-reduced-motion: reduce)");
  const state = { phase: "loading", quality: matchMedia("(pointer: coarse)").matches || innerWidth < 650 ? "low" : "high", automaticQuality: true, motion: !media.matches };
  let scene, garden, meadow, butterflies, atmosphere, interaction, letter, audio, grove, journey;
  let bloomed = false; // whether the second garden has already grown once
  let frame = 0;
  let intro, words, stars;
  let disposed = false;
  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  const qualitySelect = document.querySelector("#quality-select");
  const motionButton = document.querySelector("#motion-toggle");
  const replayButton = document.querySelector("#replay-intro");
  const skipButton = document.querySelector("#skip-intro");
  const hint = document.querySelector("#garden-hint");
  const announce = message => { document.querySelector("#status-announcement").textContent = message; };
  const world = new THREE.Vector3();
  let elapsed = 0;
  let last = performance.now();
  let qualityTime = 0;
  let sampleDuration = 0;
  let sampleCount = 0;
  let sampleWarmup = 0;

  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(frame);
    intro?.kill();
    words?.kill();
    stars?.kill();
    listeners.abort();
    journey?.dispose();
    grove?.dispose();
    interaction?.dispose();
    letter?.dispose();
    audio?.dispose();
    garden?.dispose();
    atmosphere?.dispose();
    butterflies?.dispose();
    meadow?.dispose();
    scene?.dispose();
  }

  try {
    scene = new GardenScene(canvas, state.quality, media.matches);
    const templates = await FlowerGarden.load(value => progress(0.12 + value * 0.80));
    meadow = new Meadow(scene.scene, state.quality);
    garden = new FlowerGarden(meadow.home, templates, state.quality, media.matches);
    butterflies = new Butterflies(meadow.home, garden, scene.camera, state.quality, media.matches);
    atmosphere = new Atmosphere(scene.scene, state.quality);
    const letterFlowers = garden.flowers.filter(flower => flower.definition.trigger);
    audio = new GardenAudio(gsap);
    letter = new LetterController({
      gsap, reducedMotion: media.matches,
      onFocus: (timeline, flower) => {
        state.phase = "letter-opening";
        interaction.setHover(null);
        flower.proxy.getWorldPosition(world);
        scene.focus(timeline, world);
        timeline.to(garden.wind, { multiplier: CONFIG.wind.focusMultiplier, duration: 0.8, ease: "sine.inOut" }, 0);
        timeline.to(atmosphere.uniforms.uFocus, { value: 0.45, duration: 0.7 }, 0);
        audio.focus(true);
        replayButton.disabled = true;
        journey.refresh();
      },
      onBlur: timeline => {
        state.phase = "letter-closing";
        scene.restore(timeline);
        timeline.to(garden.wind, { multiplier: 1, duration: 0.8, ease: "sine.inOut" }, 0);
        timeline.to(atmosphere.uniforms.uFocus, { value: 1, duration: 0.8 }, 0);
        audio.focus(false);
      },
      onState: status => {
        if (status === "open") state.phase = "letter-open";
        if (status === "closed") {
          state.phase = "exploring";
          scene.controls.enabled = true;
          replayButton.disabled = false;
          interaction.update();
          journey.refresh();
          announce("Back in the garden.");
        }
      },
    });
    interaction = new FlowerInteraction({
      canvas, camera: scene.camera, garden, gsap,
      canInteract: () => state.phase === "exploring" && journey?.place === 0 && !journey.moving,
      onChoose: (flower, element) => {
        if (state.phase !== "exploring" || !flower.definition.trigger) return;
        letter.open(flower, element);
      },
    });
    const groveLight = () => grove?.growth.tendrils.value ?? 0;
    function moved(at) {
      scene.setMood(at, groveLight());
      meadow.travel(at * CONFIG.grove.x, scene.tint);
      atmosphere.travel(at * CONFIG.grove.x);
      // Each garden is only drawn while it can be seen.
      meadow.home.visible = at < 0.76;
      if (!grove) return;
      grove.group.visible = at > 0.10;
      grove.arrive.value = Math.min(1, Math.max(0, (at - 0.10) / 0.36));
    }
    moved(0);
    const setHint = place => { hint.querySelector("span").textContent = place ? CONFIG.grove.hint : CONTENT.hint; };
    journey = new Journey({
      canvas, scene, gsap,
      canTravel: () => state.phase === "exploring",
      reducedMotion: () => media.matches || !state.motion,
      onMove: moved,
      onLeave: (from, place) => {
        interaction.setHover(null);
        replayButton.disabled = true;
        gsap.to(hint, { autoAlpha: 0, duration: 0.5, overwrite: true });
        sampleWarmup = elapsed;
        sampleDuration = 0;
        sampleCount = 0;
        if (place === 1 && !bloomed) {
          bloomed = true;
          // It is already coming up when you get there.
          growGrove(media.matches ? 0 : CONFIG.grove.travel * 0.45);
        }
      },
      onArrive: place => {
        replayButton.disabled = false;
        if (place === 0) grove.messenger.rest();
        if (place === 1 && grove.open && !media.matches) grove.messenger.begin(1.2);
        setHint(place);
        gsap.to(hint, { autoAlpha: 1, duration: 0.9, overwrite: true });
        announce(place ? "The second garden: red spider lilies with a single blue one, under a glowing tree." : "Back in the first garden.");
      },
    });
    let groveIntro;
    function growGrove(delay = 0) {
      groveIntro?.kill();
      groveIntro = gsap.timeline();
      grove.grow(groveIntro, delay, media.matches);
    }
    canvas.addEventListener("webglcontextlost", event => {
      event.preventDefault();
      state.phase = "context-lost";
      cancelAnimationFrame(frame);
      scene.controls.enabled = false;
      letter.dispose();
      audio.disable();
      const notice = document.querySelector("#view-notice");
      notice.textContent = "The graphics connection paused. Refresh to return to the garden.";
      notice.hidden = false;
      announce(notice.textContent);
    }, options);
    canvas.addEventListener("webglcontextrestored", () => location.reload(), options);
    window.addEventListener("resize", () => { scene.resize(); meadow.setQuality(state.quality); atmosphere.setQuality(state.quality); sizeGrove(); }, options);
    window.addEventListener("pointermove", event => {
      scene.pointer.x = event.clientX / innerWidth * 2 - 1;
      scene.pointer.y = -(event.clientY / innerHeight * 2 - 1);
    }, { ...options, passive: true });
    window.addEventListener("blur", () => { scene.pointer.x = 0; scene.pointer.y = 0; }, options);
    document.addEventListener("visibilitychange", () => {
      last = performance.now();
      sampleDuration = 0;
      sampleCount = 0;
    }, options);
    window.addEventListener("pagehide", event => { if (!event.persisted) dispose(); }, options);

    function sizeGrove() { grove?.resize(scene.camera, innerHeight, scene.renderer.getPixelRatio()); }

    function applyQuality(name, automatic = false) {
      state.quality = name;
      scene.setQuality(name);
      garden.setQuality(name, gsap);
      meadow.setQuality(name);
      butterflies.setQuality(name);
      atmosphere.setQuality(name);
      grove?.setQuality(name);
      sizeGrove();
      qualityTime = elapsed;
      sampleDuration = 0;
      sampleCount = 0;
      qualitySelect.querySelector('[value="auto"]').textContent = state.automaticQuality ? `Auto · ${name}` : "Auto";
      if (automatic) announce(`Using ${name} quality for a smoother garden.`);
    }

    qualitySelect.addEventListener("change", () => {
      state.automaticQuality = qualitySelect.value === "auto";
      const selected = state.automaticQuality ? (matchMedia("(pointer: coarse)").matches ? "low" : "high") : qualitySelect.value;
      applyQuality(selected);
    }, options);

    function updateMotionButton() {
      motionButton.setAttribute("aria-pressed", String(!state.motion));
      motionButton.setAttribute("aria-label", state.motion ? "Pause garden motion" : "Resume garden motion");
      motionButton.title = state.motion ? "Pause motion" : "Resume motion";
      letter.reducedMotion = media.matches || !state.motion;
    }
    motionButton.addEventListener("click", () => { state.motion = !state.motion; updateMotionButton(); }, options);
    media.addEventListener("change", event => {
      state.motion = !event.matches;
      garden.reducedMotion = event.matches;
      butterflies.reducedMotion = event.matches;
      scene.reducedMotion = event.matches;
      updateMotionButton();
      if (event.matches && state.phase === "intro") intro?.progress(1);
    }, options);
    updateMotionButton();

    function finishIntro() {
      state.phase = "exploring";
      scene.controls.enabled = true;
      replayButton.disabled = false;
      motionButton.disabled = false;
      skipButton.hidden = true;
      gsap.to(hint, { autoAlpha: 1, duration: media.matches ? 0.1 : 0.9 });
      announce("The garden is ready. Some flowers hold a hidden note. Explore with your mouse, or use Tab to find them.");
      sampleWarmup = elapsed;
      journey.refresh();
      openGrove();
    }

    /** The second garden loads only once the first one is up, so opening the page stays as fast as before. */
    let opening;
    function openGrove() {
      opening ??= Grove.load().then(async assets => {
        if (disposed) return;
        grove = new Grove(scene.scene, assets, meadow, state.quality, announce);
        sizeGrove();
        grove.group.visible = true;
        const ready = scene.renderer.compileAsync?.(grove.group, scene.camera, scene.scene);
        grove.group.visible = journey.place === 1;
        await ready;
        if (disposed) return;
        grove.warm = true; // drawn once out of sight, so the first walk does not stutter
        journey.open = true;
        journey.refresh();
      }).catch(error => console.warn("Flowers For You: the second garden stays closed.", error.message));
      return opening;
    }

    const heroText = ".hero-word, .hero-subtitle";

    /** The words give way to the bloom, then the stars come out one by one. */
    function playSky(growthStart) {
      const calm = media.matches;
      const bloomed = calm ? 9 : growthStart + garden.bloomEnd();
      const fadeStart = calm ? 7 : bloomed - 4.2;
      words?.kill();
      stars?.kill();
      gsap.set(heroText, { opacity: 0, y: calm ? 0 : 14, filter: "blur(0px)" });
      words = gsap.timeline();
      words.to(".hero-word", { opacity: 1, y: 0, duration: 1.8, stagger: 0.18, ease: "power3.out" }, 0.35);
      words.to(".hero-subtitle", { opacity: 1, y: 0, duration: 1.6, ease: "sine.out" }, 0.65);
      words.to(heroText, { opacity: 0, y: calm ? 0 : -10, filter: calm ? "blur(0px)" : "blur(5px)", duration: bloomed - fadeStart - 0.6, stagger: { each: 0.3, from: "end" }, ease: "sine.inOut" }, fadeStart);
      butterflies.retire();
      meadow.starlight.value = 0;
      atmosphere.uniforms.uOpacity.value = 0;
      stars = gsap.timeline();
      stars.to(meadow.starlight, { value: 1, duration: 15, ease: "power1.in" }, fadeStart + 1);
      stars.to(atmosphere.uniforms.uOpacity, { value: 1, duration: 9, ease: "sine.in" }, fadeStart + 3);
      // They come for the open flowers, once the centre one is nearly there.
      if (calm) butterflies.release();
      else stars.call(() => butterflies.release(), [], bloomed - 1.6);
    }

    /** Skipping still lets the text leave softly and the stars arrive gradually. */
    function finishSky() {
      words?.kill();
      stars?.kill();
      gsap.to(heroText, { opacity: 0, y: 0, duration: 1.6, ease: "sine.inOut", overwrite: true });
      stars = gsap.timeline();
      stars.to(meadow.starlight, { value: 1, duration: 10, ease: "sine.inOut" }, 0.4);
      stars.to(atmosphere.uniforms.uOpacity, { value: 1, duration: 7 }, 2);
      stars.call(() => butterflies.release(), [], 0.8);
    }

    function playIntro(replay = false) {
      if (disposed) return;
      state.phase = "intro";
      scene.controls.enabled = false;
      journey.refresh();
      replayButton.disabled = true;
      motionButton.disabled = true;
      skipButton.hidden = media.matches;
      gsap.set(hint, { autoAlpha: 0 });
      intro?.kill();
      intro = gsap.timeline({ onComplete: finishIntro });
      const start = replay ? 0.42 : 0;
      if (replay) {
        intro.to(canvas, { opacity: 0, duration: 0.35 }, 0);
        intro.call(() => {
          garden.flowers.forEach(flower => {
            flower.uniforms.uStem.value = 0.0001;
            flower.uniforms.uLeaves.value = 0;
            flower.uniforms.uBloom.value = 0;
          });
          meadow.growth.value = 0;
        }, [], 0.36);
        intro.to(canvas, { opacity: 1, duration: 0.8 }, start);
      } else {
        if (!media.matches) {
          scene.camera.position.z += 1.0;
          intro.to(scene.camera.position, { z: CONFIG.camera.z, duration: 8.6, ease: "sine.inOut", onUpdate: () => scene.camera.lookAt(scene.controls.target) }, 0);
        }
      }
      garden.grow(intro, start + 0.20);
      intro.to(meadow.growth, { value: 1, duration: 7, ease: "sine.inOut" }, start + 0.3);
      playSky(start + 0.20);
      if (media.matches) intro.progress(1);
    }
    replayButton.addEventListener("click", () => {
      if (state.phase !== "exploring" || journey.moving) return;
      if (journey.place) growGrove(0.1);
      else {
        // The second garden starts over too, with its butterfly.
        groveIntro?.kill();
        grove?.reset();
        bloomed = false;
        playIntro(true);
      }
    }, options);
    skipButton.addEventListener("click", () => { if (state.phase === "intro") { intro?.progress(1); finishSky(); } }, options);

    function render(now) {
      if (disposed || state.phase === "context-lost") return;
      frame = requestAnimationFrame(render);
      const rawDelta = Math.max(0, (now - last) / 1000);
      last = now;
      if (document.hidden) return;
      const delta = Math.min(rawDelta, 0.05);
      if (state.motion) elapsed += delta;
      scene.update(delta, state.motion);
      atmosphere.update(elapsed, media.matches);
      if (meadow.home.visible) {
        garden.update(elapsed);
        butterflies.update(elapsed);
      }
      meadow.update(media.matches ? 0 : elapsed, letterFlowers);
      if (grove && journey.place + scene.walk.at > 0) {
        grove.update(media.matches ? 0 : elapsed);
        scene.setMood(scene.walk.at, groveLight());
      }
      interaction.update();
      const warming = grove?.warm && !grove.group.visible;
      if (warming) grove.group.visible = true;
      scene.render(delta);
      if (warming) grove.group.visible = false;
      if (grove) grove.warm = false;
      if (state.automaticQuality && state.motion && state.phase === "exploring" && elapsed - sampleWarmup > 8 && elapsed - qualityTime > 12) {
        sampleDuration += Math.min(rawDelta, 0.15);
        sampleCount += 1;
        if (sampleCount >= 180) {
          if (sampleDuration / sampleCount > 0.029) {
            if (state.quality !== "low") applyQuality(state.quality === "high" ? "medium" : "low", true);
            else if (scene.renderer.getPixelRatio() > 1.5) {
              scene.limitPixelRatio(1.5);
              meadow.dpr.value = 1.5;
              sizeGrove();
            } else if (journey.place === 1 && grove.fullness === 1) grove.thin(state.quality);
          }
          sampleDuration = 0;
          sampleCount = 0;
        }
      }
    }

    // Warm up materials before removing the loading veil.
    garden.update(0);
    scene.scene.updateMatrixWorld(true);
    if (scene.renderer.compileAsync) await scene.renderer.compileAsync(scene.scene, scene.camera);
    progress(1);
    applyContent();
    document.body.classList.remove("loading");
    gsap.to("#loading-screen", { autoAlpha: 0, duration: 0.65, onComplete: () => { document.querySelector("#loading-screen").hidden = true; } });
    playIntro();
    last = performance.now();
    frame = requestAnimationFrame(render);

    if (new URLSearchParams(location.search).has("debug")) {
      window.__FLOWERS_DEBUG__ = {
        journey, scene, getGrove: () => grove,
        getState: () => ({ ...state, place: journey.place, secondGarden: journey.open, letter: letter.status, drawCalls: scene.renderer.info.render.calls, triangles: scene.renderer.info.render.triangles }),
        getTargets: () => garden.flowers.map(flower => {
          const p = flower.proxy.getWorldPosition(new THREE.Vector3()).project(scene.camera);
          return { id: flower.definition.id, trigger: Boolean(flower.definition.trigger), visible: flower.proxy.userData.pickable, x: (p.x + 1) * innerWidth / 2, y: (1 - p.y) * innerHeight / 2 };
        }),
      };
    }
    return { dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}
