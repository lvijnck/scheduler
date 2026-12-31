export type Layer = {
  title: string;
  text: string;
  note: string;
  /** The frame in public/roof that shows this layer in place. */
  frame: number;
};

export const FRAME_COUNT = 96;

export const LAYERS: Layer[] = [
  {
    title: "Dakconstructie",
    text: "Onder elk dak zit een gebint van hout. Wij timmeren het nieuw, of herstellen en versterken wat er al ligt.",
    note: "Kepers, gordingen en nok",
    frame: 14.6,
  },
  {
    title: "Dakisolatie",
    text: "De isolatie sluit strak aan tussen de kepers. Zo blijft de warmte in de winter binnen en in de zomer buiten.",
    note: "Bij nieuwbouw en bij renovatie",
    frame: 27.4,
  },
  {
    title: "Onderdak en latten",
    text: "Het onderdak houdt regen en stuifsneeuw tegen. Op de latten komen straks de pannen te hangen, met ruimte om te ventileren.",
    note: "Onderdakfolie, tengellatten en panlatten",
    frame: 42,
  },
  {
    title: "Pannen en leien",
    text: "Rij per rij, van goot naar nok. U kiest de pan die bij uw huis past, van strak en vlak tot rustiek.",
    note: "Onder meer dakpannen van Edilians",
    frame: 58.5,
  },
  {
    title: "Zink, lood en daglicht",
    text: "Goten, afvoeren en de aansluiting rond de schoorsteen maken het dak waterdicht. Een dakraam brengt licht naar binnen.",
    note: "Lood, zink en koper, koepels en veluxen",
    frame: 71.2,
  },
  {
    title: "Plat dak en gevel",
    text: "Ook een aanbouw of bijgebouw nemen we volledig op ons: het platte dak, de lichtkoepel en de gevelbekleding in hout.",
    note: "Platte daken, gevelbekleding, bijgebouwen",
    frame: 87,
  },
];

// The story opens and closes with the finished house, one step before the first layer and one after the last.
const KEYS = [0, ...LAYERS.map((layer) => layer.frame), FRAME_COUNT - 1];
const HOLD = 0.16; // share of a step, on both sides, in which the model stands still

/** The frame for a scroll position: 0 is the first layer centred on the screen, 1 the second, and so on. */
export function frameAt(position: number, reducedMotion: boolean) {
  const at = Math.max(0, Math.min(KEYS.length - 1, position + 1));
  const from = Math.floor(at);
  const to = Math.min(KEYS.length - 1, from + 1);
  let share = Math.max(0, Math.min(1, (at - from - HOLD) / (1 - 2 * HOLD)));
  if (reducedMotion) share = Math.round(share); // jump from layer to layer
  return KEYS[from] + (KEYS[to] - KEYS[from]) * share;
}

/** Every 16th frame first, then every 8th, and so on, so that scrolling works before all frames are in. */
export function loadingOrder() {
  const all = Array.from({ length: FRAME_COUNT }, (_, i) => i);
  return [
    ...new Set([16, 8, 4, 2, 1].flatMap((n) => all.filter((i) => i % n === 0))),
  ];
}
