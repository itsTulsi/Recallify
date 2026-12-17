export const NOTEBOOK_PALETTE = [
  '#3FA66B', // green
  '#3B82F6', // blue
  '#7C6CF0', // purple
  '#EC5B9E', // pink
  '#F5B83D', // yellow
  '#14B8A6', // teal
  '#F97316', // orange
];

const HEX = /^#[0-9a-f]{6}$/i;

/** Folder colour for a notebook: its own colour when valid, otherwise a palette colour by position. */
export function notebookColor(nb: { color?: string | null }, index: number): string {
  const c = nb.color?.trim();
  if (c && HEX.test(c) && c.toLowerCase() !== '#dfb6b2') return c;
  return NOTEBOOK_PALETTE[index % NOTEBOOK_PALETTE.length]!;
}
