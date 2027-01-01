type Prices = { basePrice: number; pricePerPerson: number; hasPrice: boolean };

/** Such as "€ 20,00 + € 10,00 p.p.". Leaves out what is zero, unless the activity is free. */
export const priceText = (
  { basePrice, pricePerPerson, hasPrice }: Prices,
  euros: (amount: number) => string,
  perPerson: string,
) =>
  [
    (basePrice || (hasPrice && !pricePerPerson)) && euros(basePrice),
    pricePerPerson && `${euros(pricePerPerson)} ${perPerson}`,
  ]
    .filter(Boolean)
    .join(" + ");
