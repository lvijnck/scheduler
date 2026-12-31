"use client";

import { useEffect, useRef, useState } from "react";
import { frameAt, LAYERS, loadingOrder, positionOf } from "@/lib/roof-story";

const FOLLOW = 0.16; // how quickly the model catches up with the scroll, from 0 to 1
const TALL = "(max-aspect-ratio: 4/5)"; // the same as the variant `tall` in globals.css

const STEP =
  "flex items-center opacity-0 transition-opacity duration-300 data-[active=true]:opacity-100 motion-reduce:transition-none tall:items-end";
const STEP_TEXT = "pointer-events-auto max-w-80 tall:max-w-none";

/** One shot from the hero, given as children, to the roof that opens and is built up layer by layer. */
export function RoofStory({ children }: { children: React.ReactNode }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const steps = useRef<HTMLOListElement>(null);
  const [active, setActive] = useState(0);

  useEffect(() => {
    const canvasElement = canvas.current!;
    const context = canvasElement.getContext("2d")!;
    const stepElements = [...steps.current!.children];
    const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
    const tall = matchMedia(TALL);
    let images: HTMLImageElement[] = [];
    let current = 0;
    let request = 0;

    // Draws the wanted frame, or the nearest one that has loaded. Without a frame, the sharper hero image shows.
    function draw(frame: number) {
      context.clearRect(0, 0, canvasElement.width, canvasElement.height);
      if (frame < 0.5) return;
      let nearest: number | undefined;
      images.forEach((_, i) => {
        if (
          nearest === undefined ||
          Math.abs(i - frame) < Math.abs(nearest - frame)
        )
          nearest = i;
      });
      if (nearest) context.drawImage(images[nearest], 0, 0);
    }

    function tick() {
      request = 0;
      const middle = canvasElement.clientHeight / 2;
      const position = positionOf(
        stepElements.map((element) => {
          const box = element.getBoundingClientRect();
          return box.top + box.height / 2 - middle;
        }),
      );
      const target = frameAt(position, reducedMotion.matches);
      const gap = target - current;
      current =
        reducedMotion.matches || Math.abs(gap) < 0.05
          ? target
          : current + gap * FOLLOW;
      draw(current);
      setActive(
        Math.max(0, Math.min(stepElements.length - 1, Math.round(position))),
      );
      if (current !== target) wake();
    }
    function wake() {
      if (!request) request = requestAnimationFrame(tick);
    }

    function load() {
      const loaded: HTMLImageElement[] = [];
      images = loaded;
      const view = tall.matches ? "tall" : "wide";
      [canvasElement.width, canvasElement.height] = tall.matches
        ? [720, 1280]
        : [1600, 900];
      const queue = loadingOrder();
      function loadNext() {
        const i = queue.shift();
        if (i === undefined || images !== loaded) return; // done, or the screen was turned
        const image = new Image();
        image.onload = () => {
          loaded[i] = image;
          wake();
          loadNext();
        };
        image.onerror = loadNext;
        image.src = `/roof/${view}/${String(i).padStart(3, "0")}.webp`;
      }
      for (let n = 0; n < 6; n++) loadNext();
      wake();
    }

    load();
    tall.addEventListener("change", load);
    addEventListener("scroll", wake, { passive: true });
    addEventListener("resize", wake);
    return () => {
      images = [];
      cancelAnimationFrame(request);
      tall.removeEventListener("change", load);
      removeEventListener("scroll", wake);
      removeEventListener("resize", wake);
    };
  }, []);

  const activeLayer = active - 2; // after the hero and the introduction

  return (
    <section id="top" className="relative [--stage:max(100svh,38rem)]">
      <div className="dark sticky top-0 h-(--stage) overflow-clip bg-background text-foreground">
        <picture>
          <source media={TALL} srcSet="/roof/tall/hero.webp" />
          <img
            src="/roof/wide/hero.webp"
            alt="Witte woning met antraciet pannendak, hoge ramen en een houten aanbouw, in een groene tuin"
            fetchPriority="high"
            className="absolute inset-0 size-full object-cover tall:object-[50%_30%]"
          />
        </picture>
        <canvas
          ref={canvas}
          aria-hidden
          className="absolute inset-0 size-full object-cover tall:object-[50%_30%]"
        />
        <nav
          aria-label="Lagen van het dak"
          data-active={activeLayer >= 0}
          className="wrap invisible absolute inset-x-0 bottom-8 hidden opacity-0 transition-[opacity,visibility] duration-300 data-[active=true]:visible data-[active=true]:opacity-100 motion-reduce:transition-none lg:block"
        >
          <ol className="grid grid-cols-6 gap-3 text-sm">
            {LAYERS.map((layer, i) => (
              <li key={layer.title}>
                <a
                  href={`#laag-${i + 1}`}
                  aria-current={i === activeLayer ? "step" : undefined}
                  data-done={i <= activeLayer}
                  className="block border-t-2 pt-3 pb-2 text-muted-foreground transition-colors hover:text-foreground aria-[current]:font-medium aria-[current]:text-foreground data-[done=true]:border-primary"
                >
                  {layer.title}
                </a>
              </li>
            ))}
          </ol>
        </nav>
      </div>
      {/* The steps cover the stage, so let clicks through to the links under them. */}
      <ol
        ref={steps}
        className="pointer-events-none relative -mt-(--stage) pb-[calc(var(--stage)*0.125)]"
      >
        <li
          data-active={active === 0}
          className="h-(--stage) opacity-0 transition-opacity duration-300 data-[active=true]:opacity-100 motion-reduce:transition-none"
        >
          {children}
        </li>
        <li
          data-active={active === 1}
          className={`dark wrap h-(--stage) text-foreground tall:pb-14 ${STEP}`}
        >
          <div className={STEP_TEXT}>
            <h2 className="text-3xl md:text-4xl">Van gebint tot laatste pan</h2>
            <p className="mt-3 text-muted-foreground">
              Scroll en zie hoe wij een dak laag voor laag opbouwen.
            </p>
          </div>
        </li>
        {LAYERS.map((layer, i) => (
          <li
            key={layer.title}
            id={`laag-${i + 1}`}
            data-active={i === activeLayer}
            className={`dark wrap h-[calc(var(--stage)*0.75)] scroll-mt-[calc(var(--stage)*0.125)] text-foreground ${STEP}`}
          >
            <div className={STEP_TEXT}>
              <h3 className="text-2xl md:text-3xl">{layer.title}</h3>
              <p className="mt-3 text-muted-foreground">{layer.text}</p>
              <p className="mt-4 border-t pt-3 text-sm">{layer.note}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
