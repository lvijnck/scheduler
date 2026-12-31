import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import {
  FRAME_COUNT,
  frameAt,
  KEYS,
  LAYERS,
  loadingOrder,
  positionOf,
} from "./roof-story.ts";

test("a centred layer shows its own frame, and the model stands still around it", () => {
  LAYERS.forEach((layer, i) => {
    assert.equal(frameAt(i + 2, false), layer.frame);
    assert.equal(frameAt(i + 2.1, false), layer.frame);
  });
});

test("the story starts with the hero and ends with the finished house, however far you scroll", () => {
  assert.equal(frameAt(-50, false), 0);
  assert.ok(frameAt(0.05, false) > 0);
  assert.equal(frameAt(50, false), FRAME_COUNT - 1);
});

test("reduced motion never shows a frame between two layers", () => {
  for (let at = -1; at < 10; at += 0.05)
    assert.ok(KEYS.includes(frameAt(at, true)));
});

test("the position follows steps of different heights, also before the first and after the last", () => {
  assert.equal(positionOf([0, 900, 1600]), 0);
  assert.equal(positionOf([-450, 450, 1150]), 0.5);
  assert.equal(positionOf([-1250, -350, 350]), 1.5);
  assert.equal(positionOf([-1600, -700, 0]), 2);
  assert.equal(positionOf([-2300, -1400, -700]), 3);
  assert.ok(positionOf([90, 990, 1690]) < 0);
});

test("every frame loads once and exists for both views", () => {
  const order = loadingOrder();
  assert.deepEqual(order.slice(0, 3), [0, 16, 32]);
  assert.equal(new Set(order).size, FRAME_COUNT);
  for (const view of ["wide", "tall"])
    for (const i of order)
      assert.ok(
        existsSync(`public/roof/${view}/${String(i).padStart(3, "0")}.webp`),
      );
});
