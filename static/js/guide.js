/**
 * What the line at the bottom should say next. With `to` it also leads to that garden.
 * left: letters still closed in the first garden. read: those already opened there.
 */
export function nextHint({ place, left, read, finished, reachable, alone = false, ready = false, idle = false }, hints) {
  if (place === 1) {
    if (!finished) return { text: ready ? hints.blue : hints.arrive };
    return left ? { text: hints.back, to: 0 } : null;
  }
  if (!finished && !alone && reachable && (idle || !left)) return { text: hints.next, to: 1 };
  if (left) return { text: hints.more[read - 1] ?? hints.start };
  return alone && !finished ? { text: hints.centre } : null;
}

/** Shows that line, and lights the arrow that points the same way. */
export class Guide {
  constructor(onGo = () => {}) {
    this.box = document.querySelector("#garden-hint");
    this.line = this.box.querySelector("span");
    this.link = this.box.querySelector("button");
    this.arrows = [document.querySelector("#garden-back"), document.querySelector("#garden-next")];
    this.text = null;
    this.link.addEventListener("click", () => onGo(this.to));
  }

  show(hint) {
    if ((hint?.text ?? null) === this.text) return;
    const speaking = this.text !== null;
    this.text = hint?.text ?? null;
    this.to = hint?.to;
    this.arrows.forEach((arrow, place) => arrow.classList.toggle("is-calling", place === this.to));
    this.box.classList.remove("is-shown");
    clearTimeout(this.timer);
    if (hint) this.timer = setTimeout(() => this.write(hint), speaking ? 520 : 0);
  }

  write({ text, to }) {
    const leads = to !== undefined;
    this.line.hidden = leads;
    this.link.hidden = !leads;
    (leads ? this.link : this.line).textContent = text;
    this.box.classList.add("is-shown");
  }

  hide() { this.show(null); }
  dispose() { clearTimeout(this.timer); }
}
