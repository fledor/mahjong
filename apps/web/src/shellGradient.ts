/* The app background's radial gradient. App.css spells it out for .app-shell; the ambient tile
 * covers draw it on canvas, so both must stay equal (checked in shellGradient.test.ts). */
export const SHELL_GRADIENT_STOPS: [number, string][] = [[0, "#3a2617"], [0.45, "#241810"], [1, "#150e09"]];

export const SHELL_GRADIENT_CENTER = { x: 0.5, y: 0.38 };

export const SHELL_GRADIENT_RADII = { x: 1.2, y: 0.9 };

const percent = (value: number) => `${Math.round(value * 100)}%`;

export function shellGradientCss(): string {
  const stops = SHELL_GRADIENT_STOPS.map(([offset, color]) => `${color} ${percent(offset)}`).join(", ");
  return `radial-gradient(${percent(SHELL_GRADIENT_RADII.x)} ${percent(SHELL_GRADIENT_RADII.y)} at ${percent(SHELL_GRADIENT_CENTER.x)} ${percent(SHELL_GRADIENT_CENTER.y)}, ${stops})`;
}
