import { CONTENT } from "./config.js";

/** Uses textContent, so edited words are text and never executable HTML. */
export function applyContent() {
  document.title = CONTENT.title;
  const words = document.querySelectorAll(".hero-word");
  words[0].textContent = CONTENT.heading;
  words[1].textContent = CONTENT.headingAccent;
  document.querySelector(".hero-subtitle").textContent = CONTENT.subtitle;
}
