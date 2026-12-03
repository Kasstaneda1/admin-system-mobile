// The font size of a one-line text in a place of a known width. Instead of adjustsFontSizeToFit: on
// iOS it drew amounts and times a few pixels high (Payments b7ca003; My day #137; QA 2026-12-02 Q1, the
// payment's «Collect now»), so it is not used anywhere (fitSize.test.mjs).
// size — the design's, never bigger; width — the place in points on the narrowest iPhone we support
// (375); em — how wide a character is on average: NUMBERS (digits, the widest), WORDS.
export const NUMBERS = 0.6;
export const WORDS = 0.5;
export function fitSize(text, size, width, em = NUMBERS) {
  const length = String(text ?? '').length;
  return length ? Math.max(11, Math.min(size, Math.floor(width / (length * em)))) : size;
}
