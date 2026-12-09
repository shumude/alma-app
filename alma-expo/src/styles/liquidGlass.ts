export const liquidGlassPalette = {
  // Base tint - no tint for natural glass appearance
  base: undefined,
  // Surface tint - no tint for layered glass
  surface: undefined,
  // Accent tint - bright cyan for selection highlights (like official example's orange)
  accent: 'cyan',
  // Control tint - no tint for button visibility
  control: undefined,
};

export type LiquidGlassTint = keyof typeof liquidGlassPalette;

export const getLiquidGlassTint = (variant: LiquidGlassTint = 'base') =>
  liquidGlassPalette[variant];

// Note: tintColor should be a bright accent color (e.g., 'orange', 'cyan') or undefined.
// Low alpha white RGBAs make the glass appear dark - avoid them.
// The 'effect' prop ('clear' or 'regular') controls glass blur intensity.
// Use 'colorScheme="dark"' to optimize glass appearance for dark backgrounds.
