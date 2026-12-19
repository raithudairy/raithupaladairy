/**
 * Money helpers: money is ALWAYS stored as integer paise (₹1 = 100 paise).
 */

export function rupeesToPaise(rupees: number): number {
  if (!Number.isFinite(rupees)) {
    throw new Error('Invalid rupee amount');
  }
  return Math.round(rupees * 100);
}

export function paiseToRupees(paise: number): number {
  return paise / 100;
}

/**
 * Formats integer paise using Indian digit grouping (e.g. ₹1,25,000 or ₹72.50).
 */
export function formatInr(paise: number, options?: { showZeroDecimals?: boolean }): string {
  const isWholeRupee = paise % 100 === 0;
  const fractionDigits = isWholeRupee && !options?.showZeroDecimals ? 0 : 2;
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(paise / 100);
  return `₹${formatted}`;
}
