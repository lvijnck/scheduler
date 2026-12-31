"use client";

import Image from "next/image";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from "@/components/ui/carousel";

// Placeholders: 3D renders with made-up names. Replace with real projects of JJ before launch.
const PROJECTS = [
  {
    image: "/projects/01-vlakke-pannen.webp",
    alt: "Woning in lichte baksteen met antraciete vlakke pannen",
    title: "Nieuwbouw met vlakke pannen",
    text: "Antraciete pannen, zinken goten en een strakke dakrand.",
  },
  {
    image: "/projects/02-tegelpannen.webp",
    alt: "Bakstenen woning met rode tegelpannen",
    title: "Renovatie met tegelpannen",
    text: "Rode tegelpannen op een steil zadeldak, met dakkapel en dakraam.",
  },
  {
    image: "/projects/03-houten-gevel.webp",
    alt: "Aanbouw met houten gevelbekleding tegen donkere baksteen",
    title: "Gevelbekleding in hout",
    text: "Horizontale houten latten rond een nieuwe aanbouw.",
  },
  {
    image: "/projects/04-plat-dak.webp",
    alt: "Plat dak met twee lichtkoepels en zinken dakrand",
    title: "Plat dak met lichtkoepels",
    text: "Donkere dakbedekking, zinken dakrand en twee koepels.",
  },
  {
    image: "/projects/05-dakkapel-zink.webp",
    alt: "Zinken dakkapel op een antraciet pannendak",
    title: "Dakkapel in zink",
    text: "Extra ruimte en licht onder het dak, afgewerkt in zink.",
  },
];

export function Projects() {
  return (
    <section id="projecten" className="py-16 md:py-24">
      <Carousel
        aria-labelledby="projecten-titel"
        opts={{
          align: "start",
          loop: true,
          breakpoints: { "(prefers-reduced-motion: reduce)": { duration: 0 } },
        }}
      >
        <div className="wrap flex items-end justify-between gap-6">
          <h2 id="projecten-titel" className="text-3xl md:text-4xl">
            Uitgelichte projecten
          </h2>
          <div className="flex gap-2">
            <CarouselPrevious
              className="static size-11 rounded-none"
              aria-label="Vorig project"
            />
            <CarouselNext
              className="static size-11 rounded-none"
              aria-label="Volgend project"
            />
          </div>
        </div>
        {/* From the left edge of the content to the right edge of the screen. */}
        <div className="wrap mt-8 pr-0">
          <CarouselContent>
            {PROJECTS.map((project, i) => (
              <CarouselItem
                key={project.title}
                className="basis-[88%] md:basis-[760px]"
              >
                <figure>
                  <Image
                    src={project.image}
                    alt={project.alt}
                    width={1400}
                    height={788}
                    className="aspect-3/2 w-full object-cover md:aspect-video"
                  />
                  <figcaption className="mt-4 flex gap-4">
                    <span className="text-3xl leading-none font-semibold text-input tabular-nums">
                      0{i + 1}
                    </span>
                    <div>
                      <h3>{project.title}</h3>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {project.text}
                      </p>
                    </div>
                  </figcaption>
                </figure>
              </CarouselItem>
            ))}
          </CarouselContent>
        </div>
      </Carousel>
    </section>
  );
}
