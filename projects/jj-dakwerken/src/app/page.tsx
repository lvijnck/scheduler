import {
  ArrowRightIcon,
  BrickWallIcon,
  CalendarCheckIcon,
  DropletsIcon,
  GemIcon,
  HardHatIcon,
  HouseIcon,
  LayersIcon,
  LightbulbIcon,
  type LucideIcon,
  MailIcon,
  MapPinIcon,
  PhoneIcon,
  ShieldCheckIcon,
  SunIcon,
  TriangleIcon,
  UserCheckIcon,
  UsersIcon,
  WarehouseIcon,
} from "lucide-react";
import Image from "next/image";
import { Cta } from "@/components/cta";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { ContactForm } from "./contact-form";
import { Projects } from "./projects";
import { RoofStory } from "./roof-story";
import { SiteHeader } from "./site-header";

const SERVICES = [
  {
    icon: HouseIcon,
    title: "Hellende en platte daken",
    text: "Nieuw dak of renovatie, in pannen, leien of een strakke platte afwerking.",
  },
  {
    icon: BrickWallIcon,
    title: "Gevelbekleding",
    text: "Een nieuwe voorgevel voor verweerde baksteen, of een hedendaagse look in hout.",
  },
  {
    icon: DropletsIcon,
    title: "Lood, koper en zink",
    text: "Goten, balkons, dakkapellen, schoorstenen en gevels, waterdicht afgewerkt.",
  },
];

const MORE_SERVICES = [
  { icon: LayersIcon, title: "Dakisolatie" },
  { icon: SunIcon, title: "Koepels en veluxen" },
  { icon: TriangleIcon, title: "Dakconstructie" },
  { icon: WarehouseIcon, title: "Bijgebouwen" },
];

const BENEFITS = [
  {
    icon: UserCheckIcon,
    title: "Eén aanspreekpunt",
    text: "U weet altijd bij wie u terechtkunt, van het plaatsbezoek tot de afwerking.",
  },
  {
    icon: LightbulbIcon,
    title: "Wij denken met u mee",
    text: "Advies over materiaal, isolatie en licht, afgestemd op uw woning en uw plannen.",
  },
  {
    icon: GemIcon,
    title: "Kwalitatieve materialen",
    text: "Onder meer dakpannen van Edilians, van vlak en strak tot rustiek.",
  },
];

function IconTile({
  icon: Icon,
  className,
}: {
  icon: LucideIcon;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "grid size-9 shrink-0 place-items-center bg-primary text-primary-foreground",
        className,
      )}
    >
      <Icon className="size-4.5" strokeWidth={1.75} aria-hidden />
    </span>
  );
}

function IconCard({
  icon,
  title,
  text,
}: {
  icon: LucideIcon;
  title: string;
  text: string;
}) {
  return (
    <Card className="[--card-spacing:--spacing(6)]">
      <CardHeader>
        <IconTile
          icon={icon}
          className="mb-6 dark:bg-foreground dark:text-background"
        />
        <CardTitle>
          <h3>{title}</h3>
        </CardTitle>
        <CardDescription>{text}</CardDescription>
      </CardHeader>
    </Card>
  );
}

function Hero() {
  return (
    <section
      id="top"
      className="relative overflow-hidden bg-linear-to-b from-background to-secondary"
    >
      <div className="wrap relative z-10 grid gap-8 pt-26 md:grid-cols-[1fr_auto] md:pt-30">
        <div>
          <h1 className="max-w-lg text-[34px] leading-[1.08] md:text-[52px]">
            Uw dak gebouwd door vakmannen
          </h1>
          <p className="mt-4 max-w-sm text-muted-foreground">
            Totaalservice voor hellende en platte daken, gevels en zinkwerk. Van
            nieuwbouw tot renovatie.
          </p>
          <Cta asChild className="mt-6">
            <a href="#contact">
              Vraag uw offerte aan
              <ArrowRightIcon />
            </a>
          </Cta>
        </div>
        <ul className="grid grid-cols-2 gap-3 self-start md:w-84">
          {[
            {
              icon: ShieldCheckIcon,
              text: "Vrijblijvend plaatsbezoek en advies",
            },
            { icon: UsersIcon, text: "Jurgen & Jurgen, één aanspreekpunt" },
          ].map((fact) => (
            <li key={fact.text}>
              <Card className="h-full">
                <CardContent className="font-medium">
                  <IconTile icon={fact.icon} className="mb-3" />
                  {fact.text}
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      </div>
      {/* The sky is transparent and the roof starts lower on the left, so the house may slide up behind the text. */}
      <Image
        src="/renders/hero-house-transparent.webp"
        alt="Woning in lichte baksteen met een donker pannendak, een dakkapel en een houten aanbouw"
        width={2400}
        height={1250}
        preload
        className="aspect-4/3 w-full object-cover object-[62%_0] md:-mt-[5vw] md:aspect-12/5 md:max-h-155 md:object-top"
      />
      <dl className="dark wrap grid grid-cols-2 bg-background py-4 text-sm text-foreground md:absolute md:right-[max(1.5rem,calc((100%-75rem)/2))] md:bottom-8 md:gap-8 md:px-6">
        <div>
          <dt className="font-semibold">Limburg</dt>
          <dd className="text-muted-foreground">en ver daarbuiten</dd>
        </div>
        <div className="border-l pl-6 md:pl-8">
          <dt className="font-semibold">Nieuwbouw</dt>
          <dd className="text-muted-foreground">en renovatie</dd>
        </div>
      </dl>
    </section>
  );
}

function Services() {
  return (
    <section id="diensten" className="wrap py-16 md:py-24">
      <div className="grid items-end gap-4 md:grid-cols-2">
        <h2 className="max-w-xs text-3xl md:text-4xl">
          Alles voor uw dak en gevel
        </h2>
        <p className="max-w-md text-muted-foreground md:justify-self-end">
          Vanaf de planning tot de afwerking nemen wij alle zorgen over en
          bouwen we uw dak zoals u dat wenst.
        </p>
      </div>
      <div className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {SERVICES.map((service) => (
          <IconCard key={service.title} {...service} />
        ))}
        <a
          href="#contact"
          className="group flex min-h-44 flex-col justify-between bg-primary p-6 text-primary-foreground transition-colors hover:bg-primary-hover"
        >
          <span className="flex justify-between">
            <CalendarCheckIcon
              className="size-6"
              strokeWidth={1.5}
              aria-hidden
            />
            <ArrowRightIcon
              className="size-5 transition-transform motion-safe:group-hover:translate-x-1"
              aria-hidden
            />
          </span>
          <span className="text-lg leading-snug font-semibold">
            Plan een vrijblijvend plaatsbezoek
          </span>
        </a>
      </div>
      <div className="mt-6 flex flex-wrap gap-x-8 gap-y-3 text-sm">
        <p className="text-muted-foreground">Ook voor</p>
        <ul className="contents">
          {MORE_SERVICES.map(({ icon: Icon, title }) => (
            <li key={title} className="flex items-center gap-2 font-medium">
              <Icon className="size-4 text-primary" aria-hidden />
              {title}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function About() {
  return (
    <section id="over">
      <div className="relative bg-secondary md:min-h-120">
        <div className="wrap py-16 md:flex md:min-h-120 md:items-center">
          <div className="md:w-1/2 md:pr-16">
            <h2 className="text-3xl md:text-4xl">
              Al vele jaren samen{" "}
              <span className="text-primary">op het dak</span>
            </h2>
            <p className="mt-5 text-muted-foreground">
              Achter JJ Dakwerken staan Jurgen en Jurgen, dakwerkers uit Bilzen.
              Ervaring en advies, dat is wat wij aanbieden: grondige vakkennis
              en iemand die meedenkt over uw project.
            </p>
            <a
              href="#projecten"
              className="mt-6 inline-flex h-11 items-center gap-3 border-b border-foreground text-sm font-medium hover:border-primary hover:text-primary"
            >
              Bekijk ons werk
              <ArrowRightIcon className="size-4" aria-hidden />
            </a>
          </div>
        </div>
        <Image
          src="/renders/roof-in-progress.webp"
          alt="Dak in opbouw, met leien, panlatten en een schoorsteen"
          width={1200}
          height={900}
          className="aspect-4/3 w-full object-cover md:absolute md:inset-y-0 md:right-0 md:aspect-auto md:h-full md:w-1/2"
        />
      </div>
      <div className="wrap grid gap-6 py-16 md:grid-cols-[1fr_1.3fr_1fr] md:py-24">
        <Image
          src="/renders/zinc-detail.webp"
          alt="Zinken goot en regenpijp langs een bakstenen gevel"
          width={840}
          height={1050}
          className="aspect-4/3 h-full object-cover md:aspect-4/5"
        />
        <div className="flex flex-col items-center justify-center py-6 text-center md:px-8">
          <IconTile icon={HardHatIcon} />
          <h2 className="mt-5 text-3xl">Uw dak, ons vak</h2>
          <p className="mt-3 text-muted-foreground">
            Een dak moet jaren meegaan. Daarom werken we met kwalitatieve
            materialen en met aandacht voor elk detail, van de eerste panlat tot
            de laatste goot.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-1">
          <Image
            src="/renders/red-tiles.webp"
            alt="Rode tegelpannen"
            width={720}
            height={540}
            className="aspect-4/3 h-full object-cover"
          />
          <Image
            src="/renders/tile-stacks.webp"
            alt="Stapels pannen op de panlatten"
            width={800}
            height={600}
            className="aspect-4/3 h-full object-cover"
          />
        </div>
      </div>
    </section>
  );
}

function Benefits() {
  return (
    <section className="dark wrap bg-background py-16 text-foreground md:py-24">
      <h2 className="max-w-sm text-3xl md:text-4xl">
        Zorgeloos van plan tot afgewerkt dak
      </h2>
      <div className="mt-10 grid gap-3 md:grid-cols-3">
        {BENEFITS.map((benefit) => (
          <IconCard key={benefit.title} {...benefit} />
        ))}
      </div>
    </section>
  );
}

function Contact() {
  return (
    <section
      id="contact"
      className="wrap grid gap-10 bg-secondary py-16 md:grid-cols-2 md:gap-16 md:py-24"
    >
      <div>
        <h2 className="text-3xl md:text-4xl">
          Plannen met uw dak? Wij komen graag langs.
        </h2>
        <p className="mt-4 max-w-sm text-muted-foreground">
          Laat uw gegevens achter of bel ons. Het plaatsbezoek en de offerte
          zijn vrijblijvend.
        </p>
        <address className="mt-8 grid gap-3 not-italic">
          <a
            href="tel:+32473560896"
            className="flex min-h-11 items-center gap-4 text-xl font-semibold hover:text-primary"
          >
            <IconTile icon={PhoneIcon} />
            0473 56 08 96
          </a>
          <a
            href="mailto:info@jj-dakwerken.be"
            className="flex min-h-11 items-center gap-4 font-medium hover:text-primary"
          >
            <IconTile icon={MailIcon} />
            info@jj-dakwerken.be
          </a>
          <p className="flex min-h-11 items-center gap-4 font-medium">
            <IconTile icon={MapPinIcon} />
            Maastrichterpoort 2, 3740 Bilzen
          </p>
        </address>
      </div>
      <Card className="self-start [--card-spacing:--spacing(6)]">
        <CardContent>
          <ContactForm />
        </CardContent>
      </Card>
    </section>
  );
}

export default function Home() {
  return (
    <>
      <SiteHeader />
      <main>
        <Hero />
        <RoofStory />
        <Services />
        <About />
        <Benefits />
        <Projects />
        <Contact />
      </main>
      <footer className="dark wrap flex flex-wrap items-center justify-between gap-x-8 gap-y-2 bg-background py-6 text-sm text-foreground">
        <p className="font-semibold">JJ Dakwerken</p>
        <a
          href="https://www.instagram.com/jj_dakwerken/"
          className="py-3 underline underline-offset-4"
        >
          Instagram
        </a>
        {/* Concept: remove once real photos and project names are in. */}
        <p className="text-muted-foreground">
          Ontwerpconcept, niet de officiële website. Beelden en projecten zijn
          3D-voorbeelden.
        </p>
      </footer>
    </>
  );
}
