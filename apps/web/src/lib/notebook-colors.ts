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

/** Folder colour for a notebook: its own valid hex colour, or a deterministic colour hashed from its name. */
export function notebookColor(nb: { name?: string; color?: string | null }, _index = 0): string {
  const c = nb.color?.trim();
  if (c && HEX.test(c) && c.toLowerCase() !== '#dfb6b2') return c;
  const seed = (nb.name ?? 'general').trim().toLowerCase();
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return NOTEBOOK_PALETTE[hash % NOTEBOOK_PALETTE.length]!;
}
