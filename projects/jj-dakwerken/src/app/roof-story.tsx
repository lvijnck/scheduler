"use client";

import { useEffect, useRef, useState } from "react";
import images from "@/lib/roof-images.json";
import { LAYERS, liftOf, STACK } from "@/lib/roof-story";
import { cn } from "@/lib/utils";

const TALL = "(max-aspect-ratio: 4/5)"; // the same as the variant `tall` in globals.css

const STEP =
  "flex items-center opacity-0 transition-opacity duration-500 data-[active=true]:opacity-100 motion-reduce:transition-none tall:items-end";
const STEP_TEXT = "pointer-events-auto max-w-80 tall:max-w-none";

type ImageName = keyof typeof images;

/** Where an image goes in the scene, and which file the browser needs for it. */
function place(name: ImageName) {
  const { left, top, width, height, pixels } = images[name];
  return {
    style: {
      left: `${left}%`,
      top: `${top}%`,
      width: `${width}%`,
      height: `${height}%`,
    },
    srcSet: pixels.map((w) => `/roof/${name}-${w}.avif ${w}w`).join(", "),
    // The width of the scene, see `scene` in globals.css.
    sizes: `calc(${width / 100} * ${name === "garden_tall" ? "min(184vw, 100vh)" : "max(160vh, 66.7vw)"})`,
    src: `/roof/${name}-${pixels[1]}.avif`,
  };
}

/** One view of the house, from the hero, given as children, to the roof of which the layers move up and down. */
export function RoofStory({ children }: { children: React.ReactNode }) {
  const steps = useRef<HTMLOListElement>(null);
  const [active, setActive] = useState(0);

  // The scroll only chooses the step. CSS transitions do the moving, on the GPU.
  useEffect(() => {
    const elements = [...steps.current!.children];
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries)
          if (entry.isIntersecting) setActive(elements.indexOf(entry.target));
      },
      { rootMargin: "-50% 0px -50% 0px" }, // the step in the middle of the screen
    );
    for (const element of elements) observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const activeLayer = active - 2; // after the hero and the introduction
  const tall = place("garden_tall");
  const wide = place("garden_wide");

  return (
    <section id="top" className="relative [--stage:max(100svh,38rem)]">
      <div className="dark sticky top-0 h-(--stage) overflow-clip bg-background text-foreground">
        <div
          className={cn(
            "sky absolute inset-0 transition-opacity duration-1000 motion-reduce:transition-none",
            active > 0 && "opacity-0",
          )}
        />
        <div className="scene">
          {STACK.map(({ image, layer }) => {
            const { style, ...source } = place(image);
            return (
              // eslint-disable-next-line @next/next/no-img-element -- a static export has no image optimizer
              <img
                key={image}
                {...source}
                alt=""
                decoding="async"
                className="absolute max-w-none transition-transform duration-1000 ease-in-out will-change-transform motion-reduce:transition-none"
                style={{
                  ...style,
                  transform: `translateY(${-liftOf(layer, activeLayer)}cqw)`,
                }}
              />
            );
          })}
          <picture
            className={cn(
              "transition-opacity duration-1000 motion-reduce:transition-none",
              "absolute top-(--top) left-(--left) h-(--height) w-(--width)",
              "tall:top-(--tall-top) tall:left-(--tall-left) tall:h-(--tall-height) tall:w-(--tall-width)",
              active > 0 && "opacity-0",
            )}
            style={
              {
                "--top": wide.style.top,
                "--left": wide.style.left,
                "--height": wide.style.height,
                "--width": wide.style.width,
                "--tall-top": tall.style.top,
                "--tall-left": tall.style.left,
                "--tall-height": tall.style.height,
                "--tall-width": tall.style.width,
              } as React.CSSProperties
            }
          >
            <source media={TALL} srcSet={tall.srcSet} sizes={tall.sizes} />
            <img
              src={wide.src}
              srcSet={wide.srcSet}
              sizes={wide.sizes}
              alt="Witte woning met antraciet pannendak, hoge ramen en een houten aanbouw, in een groene tuin"
              fetchPriority="high"
              className="size-full max-w-none"
            />
          </picture>
        </div>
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
