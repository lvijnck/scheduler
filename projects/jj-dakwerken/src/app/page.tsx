import {
  ArrowRightIcon,
  type LucideIcon,
  PhoneIcon,
  ShieldCheckIcon,
  UsersIcon,
} from "lucide-react";
import { Cta } from "@/components/cta";
import { Card, CardContent } from "@/components/ui/card";
import { RoofStory } from "./roof-story";

const FACTS: { icon: LucideIcon; text: string }[] = [
  { icon: ShieldCheckIcon, text: "Vrijblijvend plaatsbezoek en advies" },
  { icon: UsersIcon, text: "Jurgen & Jurgen, één aanspreekpunt" },
];

function SiteHeader() {
  return (
    <header className="wrap absolute inset-x-0 top-0 z-20 flex h-18 items-center justify-between font-medium">
      <p className="text-lg font-semibold tracking-tight">JJ Dakwerken</p>
      <a
        href="tel:+32473560896"
        className="flex items-center gap-2 py-3 text-sm hover:text-primary"
      >
        <PhoneIcon className="size-4" aria-hidden />
        0473 56 08 96
      </a>
    </header>
  );
}

/** The text over the first shot of the roof story, which shows the house. */
function Hero() {
  return (
    <div className="wrap flex h-full flex-col justify-between pt-24 pb-6 md:pt-30 md:pb-8">
      <div className="flex flex-wrap items-start justify-between gap-6">
        <div className="pointer-events-auto">
          <h1 className="max-w-lg text-[34px] leading-[1.06] tracking-[-0.03em] md:text-[44px] xl:text-[56px]">
            Uw dak gebouwd door vakmannen
          </h1>
          <p className="mt-4 max-w-sm text-muted-foreground md:max-w-64 xl:max-w-sm">
            Totaalservice voor hellende en platte daken, gevels en zinkwerk. Van
            nieuwbouw tot renovatie.
          </p>
          <Cta asChild className="mt-6">
            <a href="mailto:info@jj-dakwerken.be?subject=Offerteaanvraag">
              Vraag uw offerte aan
              <ArrowRightIcon />
            </a>
          </Cta>
        </div>
        <ul className="hidden w-84 grid-cols-2 gap-3 lg:grid">
          {FACTS.map(({ icon: Icon, text }) => (
            <li key={text}>
              <Card className="h-full">
                <CardContent className="font-medium">
                  <span className="mb-3 grid size-9 place-items-center bg-primary text-primary-foreground">
                    <Icon className="size-4.5" strokeWidth={1.75} aria-hidden />
                  </span>
                  {text}
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      </div>
      <dl className="dark grid grid-cols-2 bg-background px-5 py-4 text-sm text-foreground sm:self-end sm:px-6">
        <div className="pr-6">
          <dt className="font-semibold">Limburg</dt>
          <dd className="text-muted-foreground">en ver daarbuiten</dd>
        </div>
        <div className="border-l pl-6">
          <dt className="font-semibold">Nieuwbouw</dt>
          <dd className="text-muted-foreground">en renovatie</dd>
        </div>
      </dl>
    </div>
  );
}

export default function Home() {
  return (
    <>
      <SiteHeader />
      <main>
        <RoofStory>
          <Hero />
        </RoofStory>
      </main>
    </>
  );
}
