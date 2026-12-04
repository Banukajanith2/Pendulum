// The only colors the game may use. See CLAUDE.md "Art rules".
export const PALETTE = {
  black: 0x0b0d10,
  dark: 0x1a1e23,
  mid: 0x3a4047,
  light: 0x77808a,
  pale: 0xb9c0c6,
  fog: 0xd4d9dc,
  /** Reserved: lamps, valve tags, the final lever. */
  amber: 0xe8a33d,
  /** Reserved: the runner's coat only. Nothing else in the world may use it. */
  rust: 0xa8432f,
  /** Reserved: the runner's face and hands. Muted, close to pale grey. */
  skin: 0xb49c8e,
  water: 0x5d7482,
} as const;

export type PaletteKey = keyof typeof PALETTE;
