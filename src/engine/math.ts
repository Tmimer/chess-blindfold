/** Median of a list, or null when empty. Does not mutate the input. */
export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 === 1 ? (s[mid] as number) : ((s[mid - 1] as number) + (s[mid] as number)) / 2;
}

/** Fraction in [0, 1], or null when empty. */
export function ratio(hits: number, total: number): number | null {
  return total === 0 ? null : hits / total;
}
