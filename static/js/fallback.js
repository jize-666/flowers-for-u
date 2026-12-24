import { applyContent } from "./content.js";
import { CONTENT, FLOWERS, LETTERS } from "./config.js";
import { Guide, nextHint } from "./guide.js";
import { LetterBox } from "./letterbox.js";
import { LetterController } from "./letter.js";
import { GardenAudio } from "./audio.js";
import { clamp } from "./utils.js";

/** Local fallback: deliberately labelled, usable without WebGL or CDN access. */
export async function start({ reason = "", gsap = null } = {}) {
  const canvas = document.querySelector("#garden-canvas");
  const stage = document.querySelector("#fallback-stage");
  const image = document.querySelector("#fallback-image");
  canvas.hidden = true;
  stage.hidden = false;
  const positions = await fetch("/static/models/fallback-positions.json").then(response => {
    if (!response.ok) throw new Error("The local garden preview is missing.");
    return response.json();
  });
  const audio = new GardenAudio(gsap);
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const box = new LetterBox(LETTERS);
  // A picture has no second garden, so the centre flower gives the last letter too.
  box.alone = true;
  const guide = new Guide();
  const suggest = () => {
    const { left, end, finished, alone } = box;
    guide.show(nextHint({ place: 0, left, read: end - left, finished, alone }, CONTENT.hints));
  };
  /** Where the flower is while the picture moves; see the transition of the picture in style.css. */
  const travel = (from, to) => seconds => {
    const t = Math.min(1, seconds / 1.4), eased = t * t * (3 - 2 * t);
    return { x: (from.x + (to.x - from.x) * eased) / innerWidth, y: (from.y + (to.y - from.y) * eased) / innerHeight };
  };
  let opened, near;
  /** Enlarges the picture until the flower lies where the letter leaves room for it, as far as the picture reaches. */
  const lean = (flower, frame) => {
    const { x, y, radius } = place(flower.definition.id);
    const scale = clamp(frame.size * innerHeight / (2 * radius), 1, 2.6);
    const shift = (from, to, length) => clamp(to * length - from * scale, length * (1 - scale), 0);
    const left = shift(x, frame.x, innerWidth), top = shift(y, frame.y, innerHeight);
    image.style.transform = `translate(${left}px, ${top}px) scale(${scale})`;
    near = { x: left + x * scale, y: top + y * scale };
    return travel({ x, y }, near);
  };
  const letter = new LetterController({
    gsap, reducedMotion: motion.matches,
    onFocus: (timeline, flower, frame) => { opened = flower; audio.focus(true); return lean(flower, frame); },
    onPlace: frame => { lean(opened, frame); return () => ({ x: near.x / innerWidth, y: near.y / innerHeight }); },
    onBlur: () => { image.style.transform = ""; audio.focus(false); return travel(near, place(opened.definition.id)); },
    onState: status => { if (status === "open") suggest(); },
  });
  const onMotionChange = event => { letter.reducedMotion = event.matches; };
  motion.addEventListener("change", onMotionChange);
  const hotspots = [];
  for (const flower of FLOWERS.filter(item => item.trigger)) {
    const button = document.createElement("button");
    button.className = "fallback-hotspot";
    button.type = "button";
    button.setAttribute("aria-label", `Open the letter hidden in the ${flower.id} flower`);
    button.addEventListener("click", () => letter.open({ definition: flower }, box.open(flower.id), button));
    document.body.append(button);
    hotspots.push({ button, id: flower.id });
  }

  /** Where a flower of the picture is on this screen. */
  function place(id) {
    const preset = positions[innerWidth <= 700 ? "mobile" : "desktop"];
    const scale = Math.max(innerWidth / preset.width, innerHeight / preset.height);
    const { x, y, radius } = preset.flowers.find(item => item.id === id);
    return { x: innerWidth / 2 + (x - preset.width / 2) * scale, y: innerHeight / 2 + (y - preset.height / 2) * scale, radius: radius * scale };
  }

  function resize() {
    for (const { button, id } of hotspots) {
      const { x, y, radius } = place(id);
      const size = Math.max(innerWidth <= 700 ? 46 : 60, radius * 1.75);
      button.style.left = `${x}px`;
      button.style.top = `${y}px`;
      button.style.width = `${size}px`;
      button.style.height = `${size}px`;
      button.hidden = x < 0 || x > innerWidth || y < 0 || y > innerHeight;
    }
  }
  window.addEventListener("resize", resize);
  image.addEventListener("load", resize);
  resize();
  applyContent();
  document.body.classList.remove("loading");
  document.body.classList.add("fallback-ready");
  document.querySelector("#skip-intro").hidden = true;
  suggest();
  const notice = document.querySelector("#view-notice");
  notice.hidden = false;
  notice.textContent = "Lightweight view. The flowers still hold your letters.";
  notice.title = reason;
  const quality = document.querySelector("#quality-select");
  quality.innerHTML = '<option value="fallback">Lightweight</option>';
  quality.disabled = true;
  const pause = document.querySelector("#motion-toggle");
  pause.disabled = true;
  pause.title = "The lightweight garden uses a still image";
  const replay = document.querySelector("#replay-intro");
  replay.disabled = true;
  replay.title = "Growth replay is available in the 3D view";
  document.querySelector("#status-announcement").textContent = "The lightweight garden is ready. The 3D libraries were unavailable, but three of the flowers still open a letter.";
  window.addEventListener("pagehide", event => {
    if (event.persisted) return;
    window.removeEventListener("resize", resize);
    image.removeEventListener("load", resize);
    motion.removeEventListener("change", onMotionChange);
    letter.dispose();
    guide.dispose();
    audio.dispose();
    hotspots.forEach(({ button }) => button.remove());
  });
  if (new URLSearchParams(location.search).has("debug")) {
    window.__FLOWERS_DEBUG__ = {
      getState: () => ({ phase: letter.status === "closed" ? "exploring" : "letter-open", letter: letter.status, fallback: true }),
      getTargets: () => hotspots.map(({ button, id }) => {
        const rect = button.getBoundingClientRect();
        return { id, trigger: true, visible: !button.hidden, x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
      }),
    };
  }
}
