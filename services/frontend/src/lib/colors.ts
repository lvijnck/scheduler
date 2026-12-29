/** The colours a visitor can choose from; globals.css has their values. The first is the default. */
export const COLORS = ["sand", "white", "brown", "navy"] as const;
export type Color = (typeof COLORS)[number];
