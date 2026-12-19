/**
 * Milk quantity helpers: quantities are ALWAYS stored as integer millilitres (ml).
 * ¼ L = 250 ml, ½ L = 500 ml, ¾ L = 750 ml, 1 L = 1000 ml, 2 L = 2000 ml.
 */

export const MILK_SESSIONS = ['morning', 'evening'] as const;
export type MilkSession = (typeof MILK_SESSIONS)[number];

export const MILK_QUICK_QUANTITIES_ML = [250, 500, 750, 1000, 2000] as const;

/**
 * Formats integer millilitres as a crisp Indian dairy fraction label (e.g. `1½ L`, `¼ L`, `1 L`).
 */
export function formatLitres(quantityMl: number): string {
  const safe = Math.max(0, Math.round(quantityMl));
  const whole = Math.floor(safe / 1000);
  const rem = safe % 1000;

  let frac = '';
  if (rem === 0) {
    return `${whole} L`;
  } else if (rem === 250) {
    frac = '¼';
  } else if (rem === 500) {
    frac = '½';
  } else if (rem === 750) {
    frac = '¾';
  } else {
    const decimals = Number((safe / 1000).toFixed(3)).toString();
    return `${decimals} L`;
  }

  return whole > 0 ? `${whole}${frac} L` : `${frac} L`;
}

/**
 * Computes milk charges in integer paise using integer millilitres and price per litre in paise.
 */
export function computeMilkAmountPaise(quantityMl: number, pricePaisePerLitre: number): number {
  return Math.round((quantityMl * pricePaisePerLitre) / 1000);
}

/**
 * Formats session key to display label.
 */
export function formatSessionLabel(session: MilkSession): string {
  return session === 'morning' ? 'Morning' : 'Evening';
}
