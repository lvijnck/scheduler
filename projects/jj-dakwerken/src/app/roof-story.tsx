"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { frameAt, LAYERS, loadingOrder } from "@/lib/roof-story";

const SIZE = 960;
const FOLLOW = 0.16; // how quickly the model catches up with the scroll, from 0 to 1

export function RoofStory() {
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const steps = useRef<HTMLOListElement>(null);
  const [active, setActive] = useState(0);

  useEffect(() => {
    const stageElement = stage.current!;
    const firstStep = steps.current!.children[0];
    const context = canvas.current!.getContext("2d")!;
    const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
    const images: HTMLImageElement[] = [];
    const queue = loadingOrder();
    let current = 0;
    let request = 0;
    let stopped = false;

    // Draws the wanted frame, or the nearest one that has loaded.
    function draw(frame: number) {
      let nearest: number | undefined;
      images.forEach((_, i) => {
        if (
          nearest === undefined ||
          Math.abs(i - frame) < Math.abs(nearest - frame)
        )
          nearest = i;
      });
      if (nearest !== undefined)
        context.drawImage(images[nearest], 0, 0, SIZE, SIZE);
    }

    function tick() {
      request = 0;
      const step = firstStep.getBoundingClientRect();
      const position =
        (stageElement.clientHeight / 2 - step.top) / step.height - 0.5;
      const target = frameAt(position, reducedMotion.matches);
      const gap = target - current;
      current =
        reducedMotion.matches || Math.abs(gap) < 0.05
          ? target
          : current + gap * FOLLOW;
      draw(current);
      setActive(Math.max(0, Math.min(LAYERS.length - 1, Math.round(position))));
      if (current !== target) wake();
    }
    function wake() {
      if (!request && !stopped) request = requestAnimationFrame(tick);
    }

    function loadNext() {
      const i = queue.shift();
      if (i === undefined || stopped) return;
      const image = new window.Image();
      image.onload = () => {
        images[i] = image;
        wake();
        loadNext();
      };
      image.onerror = loadNext;
      image.src = `/roof/${String(i).padStart(3, "0")}.webp`;
    }
    // The frames are 4 MB together, so wait until the visitor comes near.
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        for (let n = 0; n < 6; n++) loadNext();
      },
      { rootMargin: "100% 0px" },
    );
    observer.observe(stageElement);

    addEventListener("scroll", wake, { passive: true });
    addEventListener("resize", wake);
    wake();
    return () => {
      stopped = true;
      cancelAnimationFrame(request);
      observer.disconnect();
      removeEventListener("scroll", wake);
      removeEventListener("resize", wake);
    };
  }, []);

  return (
    <section
      id="opbouw"
      aria-labelledby="opbouw-titel"
      className="dark bg-background text-foreground [--stage:min(100svh,880px)]"
    >
      <div className="wrap pt-16 md:pt-20">
        <h2 id="opbouw-titel" className="text-3xl md:text-4xl">
          Van gebint tot laatste pan
        </h2>
        <p className="mt-3 text-muted-foreground">
          Scroll en zie hoe wij een dak laag voor laag opbouwen.
        </p>
      </div>
      <div className="relative">
        <div
          ref={stage}
          className="wrap sticky top-0 flex h-(--stage) justify-center overflow-clip md:items-center md:justify-end md:gap-8"
        >
          <div className="relative aspect-square h-[58%] shrink-0 md:h-auto md:w-[min(var(--stage),56%)]">
            <Image
              src="/roof/000.webp"
              alt=""
              width={SIZE}
              height={SIZE}
              className="absolute inset-0 size-full"
            />
            <canvas
              ref={canvas}
              width={SIZE}
              height={SIZE}
              aria-hidden
              className="absolute inset-0 size-full"
            />
          </div>
          <nav
            aria-label="Lagen van het dak"
            className="hidden gap-4 text-right text-[13px] lg:flex"
          >
            <ol>
              {LAYERS.map((layer, i) => (
                <li key={layer.title}>
                  <a
                    href={`#laag-${i + 1}`}
                    aria-current={i === active ? "step" : undefined}
                    className="block py-2 text-muted-foreground hover:text-foreground aria-[current]:font-medium aria-[current]:text-foreground"
                  >
                    {layer.title}
                  </a>
                </li>
              ))}
            </ol>
            <div className="w-0.5 bg-border">
              <div
                className="h-full origin-top bg-primary transition-transform duration-300 motion-reduce:transition-none"
                style={{ transform: `scaleY(${(active + 1) / LAYERS.length})` }}
              />
            </div>
          </nav>
        </div>
        {/* The steps cover the stage, so let clicks through to the links under them. */}
        <ol
          ref={steps}
          className="wrap pointer-events-none relative -mt-(--stage) py-[calc(var(--stage)*0.125)]"
        >
          {LAYERS.map((layer, i) => (
            <li
              key={layer.title}
              id={`laag-${i + 1}`}
              data-active={i === active}
              className="flex h-[calc(var(--stage)*0.75)] scroll-mt-[calc(var(--stage)*0.125)] items-end opacity-0 transition-opacity duration-300 data-[active=true]:opacity-100 motion-reduce:transition-none md:max-w-80 md:items-center"
            >
              <div className="pointer-events-auto">
                <h3 className="text-2xl md:text-3xl">{layer.title}</h3>
                <p className="mt-3 text-muted-foreground">{layer.text}</p>
                <p className="mt-4 border-t pt-3 text-sm">{layer.note}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
