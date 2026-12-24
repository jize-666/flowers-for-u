import test from "node:test";
import assert from "node:assert/strict";
import { CONFIG, CONTENT, FLOWERS, LETTERS, QUALITY } from "../static/js/config.js";
import { clamp, damp, seededRandom, windOffset, writingSchedule, isIntentionalClick, visibleFlowerIds } from "../static/js/utils.js";
import { dragDirection } from "../static/js/journey.js";
import { LetterBox } from "../static/js/letterbox.js";
import { nextHint } from "../static/js/guide.js";

test("only three specific flowers are letter triggers", () => {
  assert.deepEqual(FLOWERS.filter(f => f.trigger).map(f => f.id), ["moonflower", "ivory", "blush"]);
  assert.ok(FLOWERS.some(f => !f.trigger));
  assert.equal(new Set(FLOWERS.map(f => f.id)).size, FLOWERS.length);
});

test("every quality tier retains all interactive flowers", () => {
  for (const quality of Object.values(QUALITY)) {
    assert.equal(FLOWERS.slice(0, quality.flowers).filter(f => f.trigger).length, 3);
  }
  assert.ok(QUALITY.high.flowers >= QUALITY.medium.flowers);
  assert.ok(QUALITY.medium.flowers >= QUALITY.low.flowers);
});

test("growth and bloom use positive, overlapping durations", () => {
  assert.ok(CONFIG.growth.bloomDelay < CONFIG.growth.duration);
  assert.ok(CONFIG.growth.leafDelay < CONFIG.growth.bloomDelay);
});

test("the first garden has as many letters as glowing flowers, and one more waits beyond", () => {
  assert.equal(LETTERS.length, FLOWERS.filter(f => f.trigger).length + 1);
  for (const letter of LETTERS) assert.ok(letter.open && letter.body.length && letter.body.every(Boolean));
  assert.ok(LETTERS.at(-2).next && LETTERS.at(-1).sign);
});

test("letters follow on in the order they are opened, and a flower keeps its own", () => {
  const box = new LetterBox(LETTERS);
  assert.equal(box.left, 3);
  assert.deepEqual(["blush", "moonflower", "blush", "ivory"].map(id => box.open(id).number), [0, 1, 0, 2]);
  assert.equal(box.left, 0);
  assert.equal(box.finished, false);
  assert.equal(box.open("ivory").again, true);
  assert.equal(box.open("blue").again, false);
  assert.equal(box.open("blue").number, 3);
  assert.equal(box.finished, true);
  box.reset();
  assert.equal(box.open("ivory").number, 0);
});

test("the last letter can be read first, and is then no longer announced", () => {
  const box = new LetterBox(LETTERS), { next } = LETTERS.at(-2);
  assert.equal(box.open("blue").number, 3);
  assert.equal(box.left, 3);
  const third = ["ivory", "blush", "moonflower"].map(id => box.open(id)).at(-1);
  assert.equal(third.number, 2);
  assert.ok(!third.body.includes(next));
  box.reset();
  assert.ok(["ivory", "blush", "moonflower"].map(id => box.open(id)).at(-1).body.includes(next));
  box.open("blue");
  box.close("blue");
  assert.equal(box.finished, false);
});

test("without the second garden the centre flower gives the last letter", () => {
  const box = new LetterBox(LETTERS);
  box.alone = true;
  const opened = ["moonflower", "ivory", "blush"].map(id => box.open(id));
  assert.deepEqual(opened.map(letter => letter.number), [0, 1, 2]);
  assert.ok(opened[2].body.includes(LETTERS[2].alone.next));
  const last = box.open("moonflower");
  assert.equal(last.number, 3);
  assert.equal(last.open, LETTERS[3].alone.open);
  assert.equal(last.sign, LETTERS[3].sign);
});

test("the hint leads from flower to flower, then to the other garden and back", () => {
  const { hints } = CONTENT;
  const say = state => nextHint({ place: 0, left: 3, read: 0, finished: false, reachable: true, ...state }, hints);
  assert.deepEqual(say({}), { text: hints.start });
  assert.deepEqual(say({ left: 2, read: 1 }), { text: hints.more[0] });
  assert.deepEqual(say({ left: 1, read: 2 }), { text: hints.more[1] });
  assert.deepEqual(say({ left: 0, read: 3 }), { text: hints.next, to: 1 });
  assert.deepEqual(say({ idle: true }), { text: hints.next, to: 1 });
  assert.deepEqual(say({ idle: true, reachable: false }), { text: hints.start });
  assert.equal(say({ left: 0, read: 3, finished: true }), null);
  assert.deepEqual(say({ left: 0, read: 3, reachable: false, alone: true }), { text: hints.centre });
  assert.deepEqual(say({ place: 1 }), { text: hints.arrive });
  assert.deepEqual(say({ place: 1, ready: true }), { text: hints.blue });
  assert.deepEqual(say({ place: 1, finished: true, left: 1 }), { text: hints.back, to: 0 });
  assert.equal(say({ place: 1, finished: true, left: 0 }), null);
});

test("words appear one after another, with a rest at line ends and full stops", () => {
  const words = list => list.map(([text, line = 0, paragraph = 0]) => ({ text, line, paragraph }));
  const plan = list => writingSchedule(words(list), CONFIG.letter);
  const { times, duration } = plan([["Hi."], ["You"], ["found"], ["one."]]);
  assert.equal(times[0].at, 0);
  times.slice(1).forEach((time, i) => assert.ok(time.at >= times[i].at + times[i].lasts));
  assert.ok(Math.abs(duration - times.at(-1).at - times.at(-1).lasts) < 1e-12);
  const pause = (first, second) => { const { times: t } = plan([first, second]); return t[1].at - t[0].lasts; };
  assert.ok(pause(["one,"], ["two"]) > pause(["one"], ["two"]));
  assert.ok(pause(["one."], ["two"]) > pause(["one,"], ["two"]));
  assert.ok(pause(["one"], ["two", 1]) > pause(["one"], ["two"]));
  assert.ok(pause(["one"], ["two", 1, 1]) > pause(["one"], ["two", 1]));
});

test("a click is not a drag, long press, or another pointer", () => {
  const start = { id: 1, x: 10, y: 10, time: 100 };
  assert.equal(isIntentionalClick(start, { id: 1, x: 12, y: 13, time: 200 }), true);
  assert.equal(isIntentionalClick(start, { id: 1, x: 40, y: 10, time: 200 }), false);
  assert.equal(isIntentionalClick(start, { id: 2, x: 10, y: 10, time: 200 }), false);
  assert.equal(isIntentionalClick(start, { id: 1, x: 10, y: 10, time: 900 }), false);
  assert.equal(isIntentionalClick(null, { id: 1, x: 10, y: 10, time: 200 }), false);
});

test("wind is smooth, finite, and anchored when growth is zero", () => {
  const a = windOffset(100, 2, .04, 3.15);
  const b = windOffset(100.0001, 2, .04, 3.15);
  assert.ok(Math.abs(a.x-b.x) < .0001);
  assert.ok(Math.abs(a.z-b.z) < .0001);
  assert.deepEqual(windOffset(100,2,.04,3.15,0), { x: 0, z: 0 });
});

test("damping is independent of frame rate", () => {
  let sixty = 0, oneTwenty = 0;
  for (let i=0; i<60; i++) sixty = damp(sixty, 1, 3, 1/60);
  for (let i=0; i<120; i++) oneTwenty = damp(oneTwenty, 1, 3, 1/120);
  assert.ok(Math.abs(sixty-oneTwenty) < 1e-12);
});

test("random scene layout helpers are deterministic", () => {
  const a = seededRandom(8), b = seededRandom(8);
  for (let i=0;i<100;i++) assert.equal(a(),b());
  assert.equal(clamp(10,0,1),1);
  assert.equal(clamp(-1,0,1),0);
});


test("a drag returning to its starting point is never a click", () => {
  const start = { id: 1, x: 10, y: 10, time: 100, maxDistance: 80 };
  assert.equal(isIntentionalClick(start, { id: 1, x: 10, y: 10, time: 300 }), false);
});

test("a negative pointer duration is rejected", () => {
  assert.equal(isIntentionalClick({ id: 1, x: 0, y: 0, time: 100 }, { id: 1, x: 0, y: 0, time: 50 }), false);
});

test("quality retains triggers after the user reorders flowers", () => {
  const flowers = [{id: "a"}, {id: "b"}, {id: "c", trigger: true}, {id: "d", trigger: true}];
  const visible = visibleFlowerIds(flowers, 3);
  assert.equal(visible.size, 3);
  assert.ok(visible.has("c") && visible.has("d"));
});

test("quality budget never hides a trigger, even if all flowers become triggers", () => {
  const visible = visibleFlowerIds([{ id: "a", trigger: true }, { id: "b", trigger: true }], 1);
  assert.deepEqual([...visible], ["a", "b"]);
});

test("configuration contains editable heading, hints and positive writing times", () => {
  assert.ok(CONTENT.heading && CONTENT.headingAccent && Object.values(CONTENT.hints).flat().every(Boolean));
  assert.ok(CONFIG.letter.characterSeconds > 0 && Object.values(CONFIG.letter.rest).every(seconds => seconds > 0));
});

test("a sideways drag travels only when it is long or quick", () => {
  const drag = values => dragDirection({ dy: 0, milliseconds: 600, width: 390, ...values });
  assert.equal(drag({ dx: -40 }), 0);
  assert.equal(drag({ dx: -130 }), 1);
  assert.equal(drag({ dx: 130 }), -1);
  assert.equal(drag({ dx: -130, dy: 120 }), 0);
  assert.equal(drag({ dx: -70, milliseconds: 90 }), 1);
  assert.equal(drag({ dx: -200, width: 1440 }), 0);
  assert.equal(drag({ dx: -320, width: 1440 }), 1);
});
