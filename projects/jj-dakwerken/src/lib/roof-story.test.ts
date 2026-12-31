import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { LAYERS, liftOf, STACK } from "./roof-story.ts";

const lifts = (active: number) =>
  LAYERS.map((_, layer) => liftOf(layer, active));

test("the house is closed before the first layer and after the last", () => {
  for (const active of [-2, -1, LAYERS.length - 1])
    assert.ok(lifts(active).every((lift) => lift === 0));
});

test("the roof opens at the first layer, and every next layer comes down", () => {
  assert.ok(
    lifts(0)
      .slice(1)
      .every((lift) => lift > 0),
  );
  LAYERS.forEach((_, active) => {
    assert.deepEqual(
      lifts(active).map((lift) => lift === 0),
      LAYERS.map((_, layer) => layer <= active),
    );
  });
});

test("every image exists in both sizes", () => {
  const images: Record<string, { pixels: number[] }> = JSON.parse(
    readFileSync("src/lib/roof-images.json", "utf8"),
  );
  for (const name of [
    "garden_wide",
    "garden_tall",
    ...STACK.map(({ image }) => image),
  ])
    for (const width of images[name].pixels)
      assert.ok(existsSync(`public/roof/${name}-${width}.avif`), name);
});
