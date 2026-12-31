export type Layer = {
  title: string;
  text: string;
  note: string;
  /** How far this layer hangs above its place while the roof is open, in percentages of the scene's width. */
  lift: number;
};

export const LAYERS: Layer[] = [
  {
    title: "Dakconstructie",
    text: "Onder elk dak zit een gebint van hout. Wij timmeren het nieuw, of herstellen en versterken wat er al ligt.",
    note: "Kepers, gordingen en nok",
    lift: 0,
  },
  {
    title: "Dakisolatie",
    text: "De isolatie sluit strak aan tussen de kepers. Zo blijft de warmte in de winter binnen en in de zomer buiten.",
    note: "Bij nieuwbouw en bij renovatie",
    lift: 4,
  },
  {
    title: "Onderdak en latten",
    text: "Het onderdak houdt regen en stuifsneeuw tegen. Op de latten komen straks de pannen te hangen, met ruimte om te ventileren.",
    note: "Onderdakfolie, tengellatten en panlatten",
    lift: 7.5,
  },
  {
    title: "Pannen en leien",
    text: "U kiest de pan die bij uw huis past, van strak en vlak tot rustiek.",
    note: "Onder meer dakpannen van Edilians",
    lift: 11.5,
  },
  {
    title: "Zink, lood en daglicht",
    text: "Goten, afvoeren en de aansluiting rond de schoorsteen maken het dak waterdicht. Een dakraam brengt licht naar binnen.",
    note: "Lood, zink en koper, koepels en veluxen",
    lift: 15,
  },
  {
    title: "Plat dak en gevel",
    text: "Ook een aanbouw of bijgebouw nemen we volledig op ons: het platte dak, de lichtkoepel en de gevelbekleding in hout.",
    note: "Platte daken, gevelbekleding, bijgebouwen",
    lift: 5.5,
  },
];

/**
 * The images of public/roof from back to front, with the number of the layer they move with. A layer on both slopes has
 * two images, because its back slope is behind the house.
 */
export const STACK = [
  { image: "tiles_back", layer: 3 },
  { image: "underlay_back", layer: 2 },
  { image: "insulation_back", layer: 1 },
  { image: "base", layer: 0 },
  { image: "flat", layer: 5 },
  { image: "insulation", layer: 1 },
  { image: "underlay", layer: 2 },
  { image: "tiles", layer: 3 },
  { image: "zinc", layer: 4 },
] as const;

/** How far a layer is lifted. `active` is the layer in view, and negative while the house is still closed. */
export function liftOf(layer: number, active: number) {
  return active >= 0 && layer > active ? LAYERS[layer].lift : 0;
}
