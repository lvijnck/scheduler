import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { FRAME_COUNT, frameAt, LAYERS, loadingOrder } from "./roof-story.ts";

test("a centred layer shows its own frame, and the model stands still around it", () => {
  LAYERS.forEach((layer, i) => {
    assert.equal(frameAt(i, false), layer.frame);
    assert.equal(frameAt(i + 0.1, false), layer.frame);
  });
});

test("the story starts and ends with the finished house, however far you scroll", () => {
  assert.equal(frameAt(-50, false), 0);
  assert.equal(frameAt(50, false), FRAME_COUNT - 1);
});

test("reduced motion never shows a frame between two layers", () => {
  const still = [0, ...LAYERS.map((layer) => layer.frame), FRAME_COUNT - 1];
  for (let at = -2; at < 8; at += 0.05)
    assert.ok(still.includes(frameAt(at, true)));
});

test("every frame loads once and exists", () => {
  const order = loadingOrder();
  assert.deepEqual(order.slice(0, 3), [0, 16, 32]);
  assert.deepEqual(
    [...order].sort((a, b) => a - b),
    Array.from({ length: FRAME_COUNT }, (_, i) => i),
  );
  for (const i of order)
    assert.ok(existsSync(`public/roof/${String(i).padStart(3, "0")}.webp`));
});
