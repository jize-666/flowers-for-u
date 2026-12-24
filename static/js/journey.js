import { CONFIG } from "./config.js";
import { clamp } from "./utils.js";

/** How far a sideways drag must go before it means "take me there" and not "let me look". */
export function dragThreshold(width) { return Math.max(84, Math.min(width * 0.24, 300)); }

/** -1, 0 or 1: the garden to move to after a finished drag. */
export function dragDirection({ dx, dy, milliseconds, width }) {
  const across = Math.abs(dx);
  if (across < Math.abs(dy) * 1.5) return 0;
  const flick = across > 46 && milliseconds < 320 && across / Math.max(1, milliseconds) > 0.55;
  return across > dragThreshold(width) || flick ? -Math.sign(dx) : 0;
}

/**
 * Walks the camera between the gardens. A short drag still looks around; a long
 * drag, a flick, a sideways wheel, the arrow keys and the side buttons travel.
 */
export class Journey {
  constructor({ canvas, scene, gsap, canTravel, onMove, onLeave, onArrive, reducedMotion }) {
    Object.assign(this, { canvas, scene, gsap, canTravel, onMove, onLeave, onArrive, reducedMotion });
    this.place = 0;
    this.moving = false;
    this.open = false;
    this.down = null;
    this.wheel = { sum: 0, at: 0 };
    this.buttons = [document.querySelector("#garden-back"), document.querySelector("#garden-next")];
    this.events = new AbortController();
    const options = { signal: this.events.signal };
    const fingers = new Set();
    canvas.addEventListener("pointerdown", event => {
      fingers.add(event.pointerId);
      this.down = fingers.size === 1 && event.button === 0 && this.ready() ? { id: event.pointerId, x: event.clientX, y: event.clientY, at: performance.now() } : null;
      if (!this.down) scene.pull = 0;
    }, options);
    window.addEventListener("pointermove", event => {
      if (this.down?.id !== event.pointerId) return;
      const dx = event.clientX - this.down.x, dy = event.clientY - this.down.y;
      const across = Math.abs(dx) > Math.abs(dy) ? -dx / dragThreshold(innerWidth) : 0;
      // The garden gives a little under the finger, less where there is nothing beyond.
      const beyond = this.has(this.place + Math.sign(across));
      scene.pull = clamp(across, -1.4, 1.4) * (beyond ? 1.15 : 0.22);
    }, options);
    const end = (event, finished) => {
      fingers.delete(event.pointerId);
      if (this.down?.id !== event.pointerId) return;
      const { x, y, at } = this.down;
      this.down = null;
      scene.pull = 0;
      if (!finished) return;
      const direction = dragDirection({ dx: event.clientX - x, dy: event.clientY - y, milliseconds: performance.now() - at, width: innerWidth });
      if (direction) this.go(this.place + direction);
    };
    window.addEventListener("pointerup", event => end(event, true), options);
    window.addEventListener("pointercancel", event => end(event, false), options);
    canvas.addEventListener("wheel", event => {
      if (event.ctrlKey || Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
      // Also keeps the browser from going back a page on a sideways swipe.
      event.preventDefault();
      event.stopImmediatePropagation();
      const now = performance.now();
      if (now - this.wheel.at > 260) this.wheel.sum = 0;
      this.wheel.at = now;
      this.wheel.sum += event.deltaX;
      if (Math.abs(this.wheel.sum) > 90) { this.go(this.place + Math.sign(this.wheel.sum)); this.wheel.sum = 0; }
    }, { ...options, passive: false, capture: true });
    window.addEventListener("keydown", event => {
      const direction = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
      if (!direction || event.altKey || event.ctrlKey || event.metaKey || event.target.closest?.("select, input, dialog")) return;
      this.go(this.place + direction);
    }, options);
    this.buttons.forEach((button, i) => button.addEventListener("click", () => this.go(this.place + (i ? 1 : -1)), options));
  }

  has(place) { return this.open && (place === 0 || place === 1); }
  ready() { return !this.moving && this.canTravel(); }

  /** Shows the button for the garden that can be reached from here. */
  refresh() {
    const free = this.ready();
    this.buttons.forEach((button, i) => { button.hidden = !free || !this.has(this.place + (i ? 1 : -1)); });
  }

  go(place) {
    if (place === this.place || !this.has(place) || !this.ready()) return false;
    const { scene, gsap, canvas } = this;
    const from = this.place, calm = this.reducedMotion();
    this.place = place;
    this.moving = true;
    this.down = null;
    const { activeElement } = document, focused = this.buttons.includes(activeElement) || activeElement?.closest("#garden-hint");
    this.onLeave(from, place);
    this.refresh();
    scene.beginWalk();
    const arrive = () => {
      this.moving = false;
      scene.endWalk();
      this.onArrive(place);
      this.refresh();
      if (focused) (this.buttons.find(button => !button.hidden) ?? canvas).focus();
    };
    const move = () => this.onMove(scene.walk.at);
    const timeline = gsap.timeline({ onComplete: arrive });
    if (calm) {
      timeline.to(canvas, { opacity: 0, duration: 0.3 });
      timeline.call(() => { scene.walk.at = place; scene.placeCamera(1); move(); });
      timeline.to(canvas, { opacity: 1, duration: 0.45 });
    } else {
      const home = { value: 0 };
      timeline.to(scene.walk, { at: place, duration: CONFIG.grove.travel, ease: "power2.inOut", onUpdate: move }, 0);
      timeline.to(home, { value: 1, duration: CONFIG.grove.travel, ease: "sine.inOut", onUpdate: () => scene.placeCamera(home.value) }, 0);
    }
    this.timeline = timeline;
    return true;
  }

  dispose() { this.timeline?.kill(); this.events.abort(); }
}
