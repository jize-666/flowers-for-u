import { CONFIG } from "./config.js";
import { clamp, seededRandom, writingSchedule } from "./utils.js";

// The way out of the flower, in milliseconds after the tap: the camera leans in first.
// On the way home the same moves are played backwards, a little faster.
const LEAN = 640, FLIGHT = 820, UNFOLD = 580, STAGGER = 200, HOMEWARD = 1.45;
const LOWER = FLIGHT - 170, UPPER = LOWER + STAGGER, UNFOLDED = UPPER + UNFOLD;
const PEEK = 0.34; // share of the flight in which the note still hangs in the flower
const HURRY = 18; // how much faster the pen gets for "Show it all"
const UNWRITTEN = "inset(-45% 108% -45% -8%)", WRITTEN = "inset(-45% -18% -45% -8%)";
const SOFT = "cubic-bezier(.36, .04, .22, 1)";

const element = (name, className) => Object.assign(document.createElement(name), { className });
const over = animations => Promise.all(animations.map(animation => animation.finished)).then(() => true, () => false);

/** An outline like torn handmade paper: long waves, small bites and tufts, worn corners. */
export function tornOutline(width, height, { inset, depth, seed }) {
  const random = seededRandom(seed), around = 2 * (width + height);
  const noise = step => {
    const count = Math.max(3, Math.round(around / step)), values = Array.from({ length: count }, () => random() - 0.5);
    return u => {
      const at = u * count, i = Math.floor(at), part = at - i;
      return values[i % count] + (values[(i + 1) % count] - values[i % count]) * part * part * (3 - 2 * part);
    };
  };
  const waves = noise(58), bites = noise(15), tufts = noise(6);
  const points = [], corner = 4;
  let passed = 0;
  for (const [length, place] of [
    [width, (d, bite) => [d, bite]], [height, (d, bite) => [width - bite, d]],
    [width, (d, bite) => [width - d, height - bite]], [height, (d, bite) => [bite, height - d]],
  ]) {
    for (let d = corner; d <= length - corner; d += 4) {
      const u = (passed + d) / around;
      points.push(place(d, Math.max(0, inset + depth * (waves(u) + 0.9 * bites(u) + 0.55 * tufts(u)))));
    }
    passed += length;
  }
  return `polygon(${points.map(([x, y]) => `${x.toFixed(1)}px ${y.toFixed(1)}px`).join(",")})`;
}

/**
 * The letter: folded paper that comes out of a flower, opens, and is written by a speck of light.
 * Its moves run in the browser's own animation engine, so they stay smooth while the garden is drawn.
 * GSAP is only used to hand `onFocus` and `onBlur` a timeline for the camera; without it they get null.
 * Both, and `onPlace`, may return a function that tells where on the screen the flower is after so many seconds.
 */
export class LetterController {
  constructor({ gsap = null, reducedMotion = false, onFocus = () => {}, onBlur = () => {}, onPlace = () => {}, onState = () => {}, onLight = () => {} } = {}) {
    Object.assign(this, { gsap, reducedMotion, onFocus, onBlur, onPlace, onState, onLight });
    this.status = "closed";
    this.turn = 0; // counts openings and closings, so that a late step can tell it is outdated
    this.moves = [];
    this.ink = [];
    this.dialog = document.querySelector("#letter-dialog");
    for (const name of ["dusk", "stage", "note", "shadow", "sheet", "words", "light"]) this[name] = this.dialog.querySelector(`.letter-${name}`);
    this.faces = [...this.sheet.querySelectorAll(".sheet-edge, .sheet-face")];
    this.closeButton = this.dialog.querySelector("#close-letter");
    this.action = this.dialog.querySelector("#letter-action");
    this.events = new AbortController();
    const options = { signal: this.events.signal };

    this.closeButton.addEventListener("click", () => this.close(), options);
    this.action.addEventListener("click", () => {
      if (this.writing) this.hurry();
      else if (!this.justWritten) this.close();
    }, options);
    this.sheet.addEventListener("click", event => { if (this.writing && !event.target.closest("button")) this.hurry(); }, options);
    this.dialog.addEventListener("cancel", event => { event.preventDefault(); this.close(); }, options);
    // The browser may also close it by itself, for example on a second Escape.
    this.dialog.addEventListener("close", () => { if (this.status === "opening" || this.status === "open") this.close(true); }, options);
    // A tap on a flower opens the letter on pointerup; the browser then sends that tap's
    // click to the new dialog. Only close for presses begun there, and not for a double tap.
    let pressed = false;
    const outside = target => target === this.dialog || target === this.dusk || target === this.stage;
    this.dialog.addEventListener("pointerdown", event => { pressed = outside(event.target) && performance.now() - this.opened > 600; }, options);
    this.dialog.addEventListener("click", event => {
      if (pressed && outside(event.target)) this.close();
      pressed = false;
    }, options);
    for (const name of ["wheel", "touchmove"]) this.dialog.addEventListener(name, () => { this.following = false; }, { ...options, passive: true });
    // One frame later, when the camera knows the new shape of the screen too.
    window.addEventListener("resize", () => requestAnimationFrame(() => this.resized()), options);
    this.warm();
  }

  /** A closed dialog loads no pictures, and the paper should be there on the first tap. */
  warm() {
    const [, source] = getComputedStyle(this.faces.at(-1)).backgroundImage.match(/url\("?([^")]+)"?\)/) ?? [];
    if (source) new Image().src = source;
    document.fonts?.load?.(`24px "La Belle Aurore"`).catch(() => {});
  }

  get calm() { return this.reducedMotion; }

  setState(status) {
    this.status = status;
    this.dialog.dataset.state = status;
    this.onState(status, this.flower);
  }

  /** `flower` needs a definition with an id; `letter` comes from LetterBox. */
  open(flower, letter, trigger = null) {
    if (this.status !== "closed") return false;
    this.turn += 1;
    this.opened = performance.now();
    this.flower = flower;
    this.previousFocus = trigger || document.activeElement;
    this.fill(letter);
    this.dialog.dataset.flower = flower.definition.id;
    this.dialog.showModal();
    this.dialog.scrollTop = 0;
    this.place();
    this.closeButton.focus({ preventScroll: true });
    document.body.classList.add("reading-letter");
    this.setState("opening");
    this.view = this.gsap?.timeline() ?? null;
    this.track = this.onFocus(this.view, flower, this.frame);
    this.arrive(this.turn);
    return true;
  }

  /** Every word is its own piece, a hair above or below the line as in real handwriting. */
  fill({ open, body, sign, again = false }) {
    const random = seededRandom(open.length * 31 + body.length);
    const parts = [["letter-open", open], ...body.map(text => ["", text]), ["letter-sign", sign]].filter(([, text]) => text);
    this.words.replaceChildren(...parts.map(([className, text]) => {
      const paragraph = element("p", className);
      text.split(/\s+/).forEach((part, i) => {
        const word = element("span", "word");
        word.textContent = part;
        word.style.setProperty("--lift", `${((random() - 0.5) * 2.4).toFixed(1)}px`);
        paragraph.append(...(i ? [" "] : []), word);
      });
      return paragraph;
    }));
    this.dialog.querySelector("#letter-full").textContent = parts.map(([, text]) => text).join(" ");
    // One that was read before is written already.
    this.again = again;
    this.sheet.classList.toggle("is-written", again);
    this.action.textContent = again ? "Put it back" : "Show it all";
  }

  /** Paper below the flower on tall screens and beside it on wide ones; tells the camera what is left. */
  place() {
    const { stage, dialog } = this, wide = dialog.clientWidth, high = dialog.clientHeight;
    // A long letter is written a little smaller, so that the flower keeps its place.
    this.sheet.classList.remove("is-long");
    this.sheet.classList.toggle("is-long", stage.offsetHeight > (wide / high < 0.85 ? 0.70 : 1) * high - 40);
    const width = stage.offsetWidth, height = stage.offsetHeight;
    this.shape = `${width} ${height}`;
    let left, top, x, y, size;
    if (wide / high < 0.85) {
      left = (wide - width) / 2;
      // Golden section, or less where the letter needs the room.
      top = clamp(high - height - 22, high * 0.25, high * 0.382);
      x = 0.5;
      y = top * 0.545 / high;
      size = Math.min(top * 0.86, wide * 0.70) / high;
    } else {
      left = clamp(wide * 0.691 - width / 2, 0, wide - width - 24);
      top = Math.max(24, (high - height) / 2);
      x = Math.min(0.309, left * 0.5 / wide);
      y = 0.47;
      size = Math.min(left * 0.80, high * 0.60) / high;
    }
    left = Math.round(left);
    top = Math.round(top);
    stage.style.left = `${left}px`;
    stage.style.marginTop = `${top}px`;
    dialog.dataset.layout = wide / high < 0.85 ? "tall" : "wide";
    dialog.style.setProperty("--paper-top", `${top}px`);
    dialog.style.setProperty("--paper-left", `${left}px`);
    /** Where the middle of the flower goes, as shares of the screen, and how much of its height it fills. */
    this.frame = { x, y, size };
    const seed = this.dialog.dataset.flower.length * 97;
    this.faces.forEach((face, i) => { face.style.clipPath = tornOutline(width, height, i ? { inset: 3.4, depth: 4.2, seed: seed + 5 } : { inset: 1.6, depth: 3, seed }); });
  }

  /** The heart of the flower, measured from the top left corner of the paper: so long after the camera set off, or at rest. */
  heart(milliseconds = Infinity) {
    const box = this.stage.getBoundingClientRect(), { x, y } = this.track?.(milliseconds / 1000) ?? this.frame;
    return { x: x * this.dialog.clientWidth - box.left, y: y * this.dialog.clientHeight - box.top };
  }

  /** Cuts a copy of the sheet into three panels that turn on their creases. */
  fold() {
    const height = this.sheet.offsetHeight, third = Math.round(height / 3);
    const folds = element("div", "letter-folds");
    folds.inert = true;
    folds.setAttribute("aria-hidden", "true");
    this.panels = [[0, third], [third, third], [third * 2, height - third * 2]].map(([top, tall]) => {
      const panel = element("div", "fold"), copy = this.sheet.cloneNode(true), shade = element("div", "fold-shade");
      copy.querySelectorAll("[id]").forEach(node => node.removeAttribute("id"));
      for (const part of [copy, shade]) Object.assign(part.style, { top: `${-top}px`, height: `${height}px` });
      shade.style.clipPath = this.faces[0].style.clipPath;
      Object.assign(panel.style, { top: `${top}px`, height: `${tall}px` });
      panel.append(copy, shade);
      return { panel, shade, words: copy.querySelector(".letter-words") };
    });
    folds.append(...this.panels.map(({ panel }) => panel));
    this.note.append(folds);
    this.folds = folds;
    this.sheet.classList.add("is-away");
  }

  unfold() {
    this.sheet.classList.remove("is-away");
    this.folds?.remove();
    this.folds = null;
  }

  /**
   * Out of the flower, down to its place, then open: first the lower flap, then the upper one.
   * `heart` gives the place of the flower at a moment of these moves, because the camera is moving too.
   */
  play(wait, heart) {
    this.fold();
    const lower = wait + LOWER, upper = wait + UPPER, end = wait + UNFOLDED;
    const move = (node, frames, delay, duration, easing = SOFT) => node.animate(frames, { delay, duration, endDelay: end - delay - duration, easing, fill: "both" });
    const inside = (milliseconds, x, y, turned) => {
      const spot = heart(milliseconds);
      return `translate3d(${spot.x - this.stage.offsetWidth / 2 + x}px, ${spot.y - this.stage.offsetHeight / 2 + y}px, 0) ${turned}`;
    };
    const [top, middle, bottom] = this.panels, back = "translateZ(-30px)";
    const turn = (flap, sign, delay) => [
      // A flap swings a little too far and settles, as paper does.
      move(flap.panel, [
        { transform: `translateZ(${sign < 0 ? 3 : 1}px) rotateX(${sign * 178}deg)` },
        { transform: `translateZ(0px) rotateX(${sign * -5}deg)`, offset: 0.8, easing: "ease-in-out" },
        { transform: "translateZ(0px) rotateX(0deg)" },
      ], delay, UNFOLD),
      move(flap.shade, [{ opacity: 0.12 }, { opacity: 0.62, offset: 0.34 }, { opacity: 0.05, offset: 0.8 }, { opacity: 0 }], delay, UNFOLD),
      // From behind, the ink only shines through. It changes while the flap is seen edge-on.
      move(flap.words, [{ opacity: 0.1 }, { opacity: 0.1, offset: 0.385 }, { opacity: 1, offset: 0.385 }, { opacity: 1 }], delay, UNFOLD),
    ];
    return this.moves = [
      move(this.note, [
        { transform: inside(wait, 0, 0, "rotateX(58deg) rotateZ(-16deg) scale(.02)"), easing: "cubic-bezier(.2, .7, .4, 1)" },
        { transform: inside(wait + FLIGHT * PEEK, 8, -14, "rotateX(40deg) rotateZ(-11deg) scale(.24)"), offset: PEEK, easing: "cubic-bezier(.5, 0, .2, 1)" },
        { transform: "translate3d(0px, 0px, 0) rotateX(0deg) rotateZ(0deg) scale(1)" },
      ], wait, FLIGHT, "linear"),
      ...turn(bottom, 1, lower),
      ...turn(top, -1, upper),
      move(middle.shade, [{ opacity: 0.42 }, { opacity: 0 }], lower, STAGGER + UNFOLD),
      move(this.shadow, [
        { opacity: 0, transform: `${back} translateY(0) scaleY(.32)` },
        { opacity: 1, transform: `${back} translateY(0) scaleY(.32)`, offset: 0.42 },
        { opacity: 1, transform: `${back} translateY(16.67%) scaleY(.64)`, offset: 0.70 },
        { opacity: 1, transform: `${back} translateY(0) scaleY(1)` },
      ], wait + FLIGHT * 0.5, end - wait - FLIGHT * 0.5, "linear"),
    ];
  }

  async arrive(turn) {
    const { calm } = this;
    this.dimming = this.dusk.animate([{ opacity: 0 }, { opacity: 1 }], { duration: calm ? 160 : 1300, easing: "ease-in-out", fill: "both" });
    if (calm) {
      this.moves = [this.note.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, fill: "both" })];
    } else {
      this.play(LEAN, milliseconds => this.heart(milliseconds));
      this.leadOut();
    }
    if (!await over(this.moves) || turn !== this.turn) return;
    this.unfold();
    this.still();
    this.setState("open");
    if (calm) this.written();
    else if (this.again) {
      this.written();
      this.flyBack({ ...this.spots()[0], width: 0 }, turn);
    } else this.write(turn);
  }

  /** The light leaves the flower with the letter and waits where the first word will be. */
  leadOut() {
    const start = LEAN - 320, length = LEAN + UNFOLDED - start, [first] = this.spots();
    const at = (time, scale, opacity = 1, aside = 0, below = 0) => {
      const { x, y } = this.heart(time);
      return { offset: (time - start) / length, opacity, transform: `translate(${x + aside}px, ${y + below}px) scale(${scale})`, easing: "ease-in-out" };
    };
    this.glow?.cancel();
    this.glow = this.light.animate([
      at(start, 0.2, 0), at((start + LEAN) / 2, 1.6), at(LEAN, 2.6), at(LEAN + FLIGHT * PEEK, 1.7, 1, 24, 22), at(LEAN + FLIGHT, 1.2, 1, 34, 70),
      { opacity: 1, transform: `translate(${first.x}px, ${first.y}px)` },
    ], { delay: start, duration: length, fill: "both" });
    this.onLight(this.flower, start / 1000);
  }

  /** Where each word stands on the paper, and on which line. */
  spots() {
    let line = -1, height = -Infinity, paragraph = -1, parent = null;
    return [...this.words.querySelectorAll(".word")].map(word => {
      const { offsetLeft: x, offsetTop: top, offsetWidth: width, offsetHeight: tall } = word;
      if (word.parentNode !== parent) { parent = word.parentNode; paragraph += 1; }
      if (Math.abs(top - height) > tall * 0.4) { line += 1; height = top; }
      return { word, text: word.textContent, x, width, y: top + tall * 0.60, line, paragraph };
    });
  }

  write(turn) {
    const spots = this.spots(), { times, duration } = writingSchedule(spots, CONFIG.letter);
    this.writing = this.following = true;
    this.ink = spots.map(({ word }, i) => word.animate([{ clipPath: UNWRITTEN }, { clipPath: WRITTEN }], { delay: times[i].at * 1000, duration: times[i].lasts * 1000, fill: "both" }));
    const path = [], random = seededRandom(spots.length);
    const mark = (time, x, y) => path.push({ offset: Math.min(1, time / duration), opacity: 1, transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)` });
    spots.forEach(({ x, y, width, text, line }, i) => {
      const { at, lasts } = times[i], strokes = Math.max(1, Math.round(text.length / 2));
      mark(at, x, y);
      // Up and down with the pen.
      for (let k = 1; k <= strokes; k += 1) mark(at + lasts * k / strokes, x + width * k / strokes, y + (k === strokes ? 0 : (random() - 0.5) * 11));
      if (i && line !== spots[i - 1].line) over([this.ink[i - 1]]).then(done => { if (done) this.follow(y); });
    });
    this.glow?.cancel();
    this.glow = this.light.animate(path, { duration: duration * 1000, fill: "both" });
    over(this.ink).then(done => {
      if (!done || turn !== this.turn) return;
      this.written();
      this.flyBack(spots.at(-1), turn);
    });
  }

  /** Keeps the line that is being written in view, on a screen too low for the whole letter. */
  follow(y) {
    const { dialog, stage } = this, line = stage.offsetTop + y;
    if (this.following && line - dialog.scrollTop > dialog.clientHeight * 0.88) dialog.scrollTo({ top: line - dialog.clientHeight * 0.6, behavior: "smooth" });
  }

  /** Its work done, the light goes back into the flower. */
  flyBack({ x, y, width }, turn) {
    const end = x + width, home = this.heart();
    const at = (offset, left, top, scale, opacity = 1) => ({ offset, opacity, transform: `translate(${left}px, ${top}px) scale(${scale})`, easing: "ease-in-out" });
    this.glow?.cancel();
    this.glow = this.light.animate([
      at(0, end, y, 1), at(0.2, end + 5, y - 3, 1.25), at(0.55, end + (home.x - end) * 0.35 + 22, y + (home.y - y) * 0.42, 1), at(0.9, home.x, home.y, 1.5), at(1, home.x, home.y, 0.2, 0),
    ], { duration: 1150, fill: "both" });
    over([this.glow]).then(done => { if (done && turn === this.turn) this.onLight(this.flower, 0); });
  }

  /** The rest of the letter in one quick sweep. */
  hurry() {
    this.following = false;
    for (const animation of [...this.ink, this.glow]) animation?.updatePlaybackRate(HURRY);
  }

  written() {
    this.writing = false;
    this.sheet.classList.add("is-written");
    this.ink.forEach(animation => animation.cancel());
    this.ink = [];
    this.action.textContent = "Put it back";
    // The second tap of a double tap should not put the letter away.
    this.justWritten = true;
    setTimeout(() => { this.justWritten = false; }, 450);
  }

  /** `dropped`: the dialog is gone already, only the garden has to come back. */
  async close(dropped = false) {
    if (this.status === "closed" || this.status === "closing") return;
    const turn = this.turn += 1, { calm } = this, half = this.status === "opening";
    this.view?.kill();
    this.setState("closing");
    this.view = this.gsap?.timeline() ?? null;
    this.track = this.onBlur(this.view, this.flower, dropped || calm ? 0 : 0.42);
    if (!dropped) {
      await this.goHome(half);
      if (turn !== this.turn) return;
    }
    this.tidy();
    if (this.view) await this.view.then();
    if (turn !== this.turn) return;
    this.setState("closed");
    this.previousFocus?.focus?.({ preventScroll: true });
  }

  async goHome(half) {
    const { calm } = this;
    this.glow?.cancel();
    this.glow = null;
    if (this.writing) {
      // Folded away unfinished: keep what stands there.
      this.ink.forEach(animation => animation.effect.target.classList.toggle("is-there", animation.playState === "finished"));
      this.ink.forEach(animation => animation.cancel());
      this.writing = false;
    }
    const shown = getComputedStyle(this.dusk).opacity;
    this.dimming?.cancel();
    this.dimming = this.dusk.animate([{ opacity: shown }, { opacity: 0 }], { delay: calm ? 0 : 260, duration: calm ? 140 : 620, easing: "ease-in-out", fill: "both" });
    if (calm) {
      this.moves.forEach(animation => animation.cancel());
      this.moves = [this.note.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, fill: "both" })];
      await over(this.moves);
      return;
    }
    let left; // what is left of the way, in milliseconds
    if (half) left = Math.max(0, (this.moves[0].currentTime ?? 0) - LEAN);
    else {
      left = UNFOLDED;
      this.play(0, milliseconds => this.heart((UNFOLDED - milliseconds) / HOMEWARD));
      for (const animation of this.moves) animation.currentTime = left;
    }
    for (const animation of this.moves) animation.playbackRate = -HOMEWARD;
    this.onLight(this.flower, left / HOMEWARD / 1000 - 0.2);
    await Promise.race([over(this.moves), new Promise(resolve => { setTimeout(resolve, left / HOMEWARD + 40); })]);
  }

  /** Drops the finished animations: without them the paper lies still and its text is drawn sharp. */
  still() {
    this.moves.forEach(animation => animation.cancel());
    this.moves = [];
  }

  tidy() {
    if (this.dialog.open) this.dialog.close();
    this.still();
    this.unfold();
    for (const animation of [...this.ink, this.glow, this.dimming]) animation?.cancel();
    this.ink = [];
    this.glow = this.dimming = null;
    this.writing = false;
    document.body.classList.remove("reading-letter");
  }

  resized() {
    if (!this.dialog.open || this.status === "closing") return;
    const { shape } = this;
    this.place();
    this.track = this.onPlace(this.frame);
    if (shape === this.shape) return;
    // The lines break elsewhere now: no use in finishing the fold or the line that was being written.
    this.glow?.cancel();
    if (this.status === "opening") this.moves.forEach(animation => animation.finish());
    else if (this.writing) this.written();
  }

  dispose() {
    this.events.abort();
    this.turn += 1;
    this.view?.kill();
    this.tidy();
  }
}
