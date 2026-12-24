export const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
export const damp = (current, target, speed, delta) => current + (target - current) * (1 - Math.exp(-speed * delta));

export function seededRandom(seed = 2026) {
  return () => {
    seed |= 0;
    seed = seed + 0x6D2B79F5 | 0;
    let n = Math.imul(seed ^ seed >>> 15, 1 | seed);
    n = n + Math.imul(n ^ n >>> 7, 61 | n) ^ n;
    return ((n ^ n >>> 14) >>> 0) / 4294967296;
  };
}

/** Keep this identical to flowerVertexShader in flowers.js for accurate picking. */
export function windOffset(time, phase, amplitude, height, growth = 1) {
  if (growth === 0 || amplitude === 0 || height === 0) return { x: 0, z: 0 };
  const a = Math.sin(time * 0.68 + phase) + 0.34 * Math.sin(time * 1.07 + phase * 1.8);
  const b = Math.sin(time * 0.47 + phase * 0.8) + 0.18 * Math.sin(time * 0.91 + phase);
  return { x: a * amplitude * height * growth * growth, z: b * amplitude * height * 0.4 * growth * growth };
}

/** When each word of a letter starts to appear and how long that takes, in seconds. */
export function writingSchedule(words, { characterSeconds, rest }) {
  let now = 0;
  const times = words.map((word, i) => {
    const before = words[i - 1];
    if (before) {
      now += word.paragraph !== before.paragraph ? rest.paragraph : word.line !== before.line ? rest.line : rest.word;
      now += /[.!?]$/u.test(before.text) ? rest.sentence : /[,;:]$/u.test(before.text) ? rest.comma : 0;
    }
    const at = now, lasts = Math.max(0.07, Array.from(word.text).length * characterSeconds);
    now += lasts;
    return { at, lasts };
  });
  return { times, duration: now };
}

export function isIntentionalClick(start, end, threshold = 7) {
  return Boolean(start) && start.id === end.id &&
    (start.maxDistance ?? 0) <= threshold &&
    Math.hypot(end.x - start.x, end.y - start.y) <= threshold &&
    end.time >= start.time && end.time - start.time < 650;
}

/** All trigger flowers survive lower quality, even after reordering the config. */
export function visibleFlowerIds(flowers, budget) {
  const visible = new Set(flowers.filter(flower => flower.trigger).map(flower => flower.id));
  for (const flower of flowers) {
    if (visible.size >= budget) break;
    visible.add(flower.id);
  }
  return visible;
}
