/** The colours a visitor can choose from; globals.css has their values. The first is the default. */
export const COLORS = ["white", "sand", "brown", "navy"] as const;
export type Color = (typeof COLORS)[number];
