export const CONTENT = Object.freeze({
  title: "Flowers for you.",
  heading: "A quiet little place,",
  headingAccent: "made for you.",
  subtitle: "For the days you need somewhere soft to land.",
  hints: {
    start: "Touch the ones that glow.",
    // After the first and the second letter.
    more: ["Two more are still glowing.", "One more is still glowing."],
    next: "There’s another garden, to the right.",
    arrive: "One blue, among the red.",
    blue: "Touch the blue one.",
    back: "Some are still glowing in the first garden.",
    centre: "One last letter, in the middle.",
  },
});

/**
 * The letters. The first three lie in the glowing flowers and are handed out in this
 * order, whichever flower is touched first, so the words always follow on. The last
 * one waits in the blue flower of the second garden.
 *
 * open: the first line, a little larger. body: the paragraphs. sign: the last line.
 * next: points to the last letter, and is left out once that one has been read.
 * alone: used instead where the second garden cannot be reached (see fallback.js).
 */
export const LETTERS = Object.freeze([
  {
    open: "Hi. You found one.",
    body: [
      "I’m not great at saying things. They sound fine in my head, then come out wrong. So I made you a place instead, and left the words in the flowers.",
      "Come back here whenever you want. And no rush, there are two more.",
    ],
  },
  {
    open: "That’s two.",
    body: [
      "I made most of this at night. I kept changing small things, a petal here, a star there, stuff nobody else would notice.",
      "You might not notice either, and that’s okay. I just liked having a reason to think about you in this much detail.",
      "One left in this garden.",
    ],
  },
  {
    open: "And that’s three.",
    body: [
      "Some days are just heavy. When you get one of those, come here for a bit. You don’t have to explain anything. And if you ever want to talk, you know where to find me.",
    ],
    next: "This isn’t all of it, though. There’s another garden to the right, and one last letter in the only blue flower.",
    alone: { next: "This isn’t all of it, though. There’s one last letter, in the big flower in the middle." },
  },
  {
    open: "You found the blue one.",
    body: [
      "So much red here, and I bet you still saw this one first. That’s how it is with you. A room can be full, and I still find you first.",
      "I don’t know why one person can feel that different. I stopped trying to figure it out and made you a garden.",
      "That’s the thing I could never say right. You don’t have to say anything back, Apryle. I just wanted you to know.",
    ],
    sign: "Always yours.",
    alone: {
      open: "This is the last one.",
      body: [
        "A room can be full of people, and I still find you first.",
        "I don’t know why one person can feel that different. I stopped trying to figure it out and made you a garden.",
        "That’s the thing I could never say right. You don’t have to say anything back, Apryle. I just wanted you to know.",
      ],
    },
  },
]);

export const CONFIG = Object.freeze({
  background: "#070e11",
  horizon: "#15272b",
  groundY: -1.08,

  modelPaths: {
    peony: "/static/models/peony.glb",
    cosmos: "/static/models/hero-flower.glb",
    daisy: "/static/models/flower.glb",
    tulip: "/static/models/tulip.glb",
  },

  wind: {
    strength: 0.045,
    speed: 0.68,
    focusMultiplier: 0.22,
  },

  butterflies: {
    size: 0.46,
  },

  growth: {
    duration: 5.0,
    stagger: 0.10,
    leafDelay: 0.90,
    bloomDelay: 2.90,
    bloomDuration: 3.60,
  },

  // How the words appear, in seconds: one character, and the short rests in between.
  letter: {
    characterSeconds: 0.027,
    rest: { word: 0.03, comma: 0.13, sentence: 0.30, line: 0.09, paragraph: 0.38 },
  },

  camera: {
    fov: 38,
    x: 0,
    y: 3.60,
    z: 13.7,
    targetY: 2.70,
    parallax: 0.13,
  },

  bloom: {
    strength: 0.28,
    radius: 0.48,
    threshold: 0.86,
  },

  // The second garden: spider lilies under the glowing tree, to the right of the first.
  grove: {
    x: 38,
    travel: 2.6,
    background: "#06050f",
    horizon: "#181530",
    // Lower and wider than in the first garden, looking up the hill to the tree.
    camera: { fov: 42, y: 4.0, targetY: 4.72 },
    haze: 0.0115,
    // Written in light by the giant butterfly. Two lines on phones, one on wide screens.
    // Times in seconds: the crossing, one beat of the wings, how long the words stay, the wait until it returns.
    // Where the moon stands and how large it is, in half screen heights from the middle: partly behind the tree.
    moon: { wide: { x: 0.655, y: 0.675, size: 0.108 }, phone: { x: 0.235, y: 0.685, size: 0.066 } },
    message: { lines: ["Especially for", "beautiful Apryle"], flight: 9.5, beat: 0.95, hold: 8, pause: 26 },
  },

  audio: {
    path: "/static/audio/night-garden.mp3",
    volume: 0.13,
  },
});

export const FLOWERS = [
  {
    id: "moonflower",
    model: "peony",
    x: 0.04,
    z: 0.35,
    scale: 1.56,
    yaw: -0.04,
    lean: -0.03,
    trigger: true,
    regal: true,
    tint: "#f6e4e4",
    // Last to open: the garden builds towards it.
    delay: 2.1,
  },

  {
    id: "ivory",
    model: "daisy",
    x: -2.38,
    z: 0.23,
    scale: 0.94,
    yaw: 0.20,
    lean: 0.09,
    trigger: true,
    tint: "#fff5dd",
    delay: 0.24,
  },

  {
    id: "blush",
    model: "cosmos",
    x: 2.45,
    z: -0.10,
    scale: 0.90,
    yaw: -0.23,
    lean: -0.08,
    trigger: true,
    tint: "#f3d3e7",
    delay: 0.52,
  },

  {
    id: "d04",
    model: "tulip",
    x: -1.04,
    z: 0.80,
    scale: 0.75,
    yaw: 0.08,
    lean: -0.11,
    tint: "#ffe7f3",
    delay: 0.83,
  },

  {
    id: "d05",
    model: "tulip",
    x: 1.24,
    z: 0.97,
    scale: 0.62,
    yaw: -0.35,
    lean: 0.10,
    tint: "#ead4f2",
    delay: 0.95,
  },

  {
    id: "d06",
    model: "daisy",
    x: -3.53,
    z: -0.08,
    scale: 0.68,
    yaw: 0.09,
    lean: 0.14,
    tint: "#e9edf7",
    delay: 0.49,
  },

  {
    id: "d07",
    model: "cosmos",
    x: 3.60,
    z: 0.27,
    scale: 0.67,
    yaw: -0.15,
    lean: -0.11,
    tint: "#fff0f4",
    delay: 0.91,
  },

  {
    id: "d08",
    model: "tulip",
    x: -2.92,
    z: -1.55,
    scale: 0.86,
    yaw: 0.0,
    lean: 0.06,
    tint: "#f8d0de",
    delay: 1.15,
  },

  {
    id: "d09",
    model: "tulip",
    x: 3.11,
    z: -1.47,
    scale: 0.94,
    yaw: 0.35,
    lean: -0.10,
    tint: "#decbe7",
    delay: 1.32,
  },

  {
    id: "d10",
    model: "daisy",
    x: -4.74,
    z: -1.60,
    scale: 0.56,
    yaw: 0.17,
    lean: 0.12,
    tint: "#d1e1df",
    delay: 1.45,
  },

  {
    id: "d11",
    model: "cosmos",
    x: 4.87,
    z: -1.18,
    scale: 0.51,
    yaw: -0.30,
    lean: -0.14,
    tint: "#e2cddd",
    delay: 1.54,
  },

  {
    id: "d12",
    model: "daisy",
    x: -1.54,
    z: -2.80,
    scale: 0.84,
    yaw: 0.32,
    lean: 0.10,
    tint: "#d2e2d5",
    delay: 1.11,
  },

  {
    id: "d13",
    model: "tulip",
    x: 0.72,
    z: -2.60,
    scale: 0.90,
    yaw: -0.17,
    lean: -0.11,
    tint: "#e6c3d6",
    delay: 1.62,
  },

  {
    id: "d14",
    model: "cosmos",
    x: -4.31,
    z: 1.09,
    scale: 0.44,
    yaw: -0.20,
    lean: 0.22,
    tint: "#f4e2ed",
    delay: 1.75,
  },

  {
    id: "d15",
    model: "daisy",
    x: 4.36,
    z: 1.13,
    scale: 0.41,
    yaw: 0.17,
    lean: -0.18,
    tint: "#e5ead9",
    delay: 1.89,
  },

  {
    id: "d16",
    model: "tulip",
    x: -3.71,
    z: -2.68,
    scale: 0.78,
    yaw: 0.27,
    lean: 0.12,
    tint: "#dfcad4",
    delay: 1.32,
  },

  {
    id: "d17",
    model: "daisy",
    x: 4.20,
    z: -2.49,
    scale: 0.70,
    yaw: -0.31,
    lean: -0.08,
    tint: "#dbe1d3",
    delay: 2.02,
  },

  {
    id: "d18",
    model: "tulip",
    x: -1.62,
    z: 1.84,
    scale: 0.36,
    yaw: 0.41,
    lean: 0.08,
    tint: "#fde0e7",
    delay: 1.58,
  },

  {
    id: "d19",
    model: "tulip",
    x: 2.69,
    z: 1.78,
    scale: 0.39,
    yaw: 0.15,
    lean: -0.15,
    tint: "#edd3e7",
    delay: 1.99,
  },

  // Back rows: they give the bouquet depth.
  { id: "d20", model: "cosmos", x: -1.55, z: -1.35, scale: 0.82, yaw: -0.3, lean: -0.12, tint: "#f0c3d6", delay: 1.2 },
  { id: "d21", model: "daisy", x: 1.62, z: -1.55, scale: 0.86, yaw: 0.07, lean: -0.07, tint: "#fff0d6", delay: 1.37 },
  { id: "d22", model: "tulip", x: -0.62, z: -1.7, scale: 0.98, yaw: -0.16, lean: -0.02, tint: "#f3b7cd", delay: 1.54 },
  { id: "d23", model: "cosmos", x: 5.5, z: -2.5, scale: 0.74, yaw: 0.21, lean: 0.03, tint: "#e8bfd6", delay: 1.71 },
  { id: "d24", model: "cosmos", x: -5.6, z: -2.4, scale: 0.8, yaw: -0.02, lean: 0.08, tint: "#f1cede", delay: 1.88 },
  { id: "d25", model: "tulip", x: 2.05, z: -3.3, scale: 1.0, yaw: -0.25, lean: -0.11, tint: "#d9b2e0", delay: 2.05 },
  { id: "d26", model: "daisy", x: -2.75, z: -3.6, scale: 0.92, yaw: 0.12, lean: -0.06, tint: "#e2e4f2", delay: 1.2 },
  { id: "d27", model: "cosmos", x: 0.25, z: -4.2, scale: 0.98, yaw: -0.11, lean: -0.01, tint: "#dba9c4", delay: 1.37 },
  { id: "d28", model: "tulip", x: 5.05, z: -0.2, scale: 0.55, yaw: 0.26, lean: 0.04, tint: "#f2bfd1", delay: 1.54 },
  { id: "d29", model: "tulip", x: -5.1, z: -0.1, scale: 0.58, yaw: 0.03, lean: 0.09, tint: "#e2c1ea", delay: 1.71 },
  { id: "d30", model: "daisy", x: 6.7, z: -3.8, scale: 0.86, yaw: -0.2, lean: -0.1, tint: "#e8dfc8", delay: 1.88 },
  { id: "d31", model: "daisy", x: -6.8, z: -3.9, scale: 0.88, yaw: 0.17, lean: -0.05, tint: "#dfe6ea", delay: 2.05 },
  { id: "d32", model: "tulip", x: 3.9, z: -4.4, scale: 0.98, yaw: -0.06, lean: 0.0, tint: "#e6abc6", delay: 1.2 },
  { id: "d33", model: "cosmos", x: -4.4, z: -4.8, scale: 0.96, yaw: -0.29, lean: 0.05, tint: "#d6aecb", delay: 1.37 },
];

export const QUALITY = Object.freeze({
  high: {
    dpr: 1.75,
    flowers: 33,
    particles: 160,
    grass: 16000,
    wildflowers: 420,
    posies: 150,
    butterflies: 7,
    specks: 4600,
    tendrils: 12000,
    drifts: 3400,
    lilies: [22, 26, 96], // front rows, middle, far field
    bloom: true,
  },

  medium: {
    dpr: 1.35,
    flowers: 26,
    particles: 95,
    grass: 9000,
    wildflowers: 280,
    posies: 120,
    butterflies: 6,
    specks: 3600,
    tendrils: 8600,
    drifts: 2500,
    lilies: [20, 22, 70],
    bloom: true,
  },

  low: {
    dpr: 2,
    flowers: 19,
    particles: 45,
    grass: 5500,
    wildflowers: 300,
    posies: 110,
    butterflies: 5,
    specks: 3000,
    tendrils: 6200,
    drifts: 1800,
    lilies: [16, 14, 46],
    bloom: false,
  },
});
