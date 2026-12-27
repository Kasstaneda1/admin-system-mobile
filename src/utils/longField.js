// A field for a long text (the owner 2026-12-03, as on the site): not less than 3–4 lines, it grows
// with the text to about 10, the text 16. Without React Native (longField.test.mjs); the screens
// take it through useLongField.js.
export const LONG_TEXT = { fontSize: 16, lineHeight: 22 };
export const MAX_LINES = 10;
// Not more of the phone than this: the keyboard, the title and the button of a sheet stay on the
// screen with a large font of the iPhone and on a small phone — there are fewer lines there
const MAX_SHARE = 0.3;

// { minHeight, maxHeight } of the field: fontScale, height — of the phone (useWindowDimensions);
// around — the paddings and the border above and below the text; lines — at rest
export function longFieldSize({ fontScale = 1, height, around = 26, lines = 4 }) {
  const of = (n) => Math.round(n * LONG_TEXT.lineHeight * fontScale + around);
  const maxHeight = Math.min(of(MAX_LINES), Math.round(height * MAX_SHARE));
  return { minHeight: Math.min(of(lines), maxHeight), maxHeight };
}

// Where the list of a sheet has to stand so that its field is in sight: field — { y, height }
// inside the list, view — the height of the list on the screen, offset — where it stands now.
// The bottom of the field (the line being written) is worth more than its top
export function offsetToField(field, view, offset, gap = 4) {
  const lowest = Math.max(0, field.y - gap);
  const least = Math.max(0, field.y + field.height + gap - view);
  if (least >= lowest) return least;
  return Math.min(Math.max(offset, least), lowest);
}
