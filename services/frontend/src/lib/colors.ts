/** The colours a visitor can choose from; globals.css has their values. A tenant picks one as its
 *  theme, so api.yaml has the same list. */
export const COLORS = ["sand", "white", "brown", "navy"] as const;
export type Color = (typeof COLORS)[number];
