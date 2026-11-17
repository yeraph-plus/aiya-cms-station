/** Theme derivation is pure: the same validated brand feeds both color modes. */
export const DEFAULT_BRAND = '#e94f69';

/** These opaque sheets must match tokens.css; tests enforce the pairing. */
export const THEME_SURFACES = {
  light: {
    background: '#f6f6f8',
    surface: '#ffffff',
    popover: '#ffffff',
    secondary: '#f0f0f3',
    accent: '#ffe7ed',
    discussion: '#eef0f7',
  },
  dark: {
    background: '#16161b',
    surface: '#1f1f26',
    popover: '#1f1f26',
    secondary: '#26262e',
    accent: '#33222b',
    discussion: '#22222c',
  },
} as const;

type Mode = keyof typeof THEME_SURFACES;
type RGB = [number, number, number];

/** /site accepts six-digit, opaque RGB only — no alpha, short forms or CSS. */
export function isHexColor(value: string): boolean {
  return value.length === 7 && /^#[0-9a-fA-F]{6}$/.test(value);
}

function rgb(hex: string): RGB {
  return [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16)) as RGB;
}

function hex(channels: RGB): string {
  return `#${channels.map((channel) => Math.round(channel).toString(16).padStart(2, '0')).join('')}`;
}

function mix(from: string, to: string, weight: number): string {
  const a = rgb(from);
  const b = rgb(to);
  return hex(a.map((channel, i) => channel + (b[i]! - channel) * weight) as RGB);
}

function luminance(color: string): number {
  const linear = rgb(color).map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return linear[0]! * 0.2126 + linear[1]! * 0.7152 + linear[2]! * 0.0722;
}

function contrast(a: string, b: string): number {
  const first = luminance(a);
  const second = luminance(b);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

/** WCAG contrast, not a perceived-brightness threshold. Black or white
 * always offers at least 4.5:1 against an opaque sRGB fill. */
export function foregroundOn(color: string): string {
  const safe = isHexColor(color) ? color : DEFAULT_BRAND;
  return contrast(safe, '#000000') >= contrast(safe, '#ffffff') ? '#000000' : '#ffffff';
}

/** One functional shade works for links, selected states and solid actions.
 * Include 5%/10% tinted badges, not just a white-page comparison. */
export function brandPalette(primary: string, mode: Mode) {
  const brand = isHexColor(primary) ? primary.toLowerCase() : DEFAULT_BRAND;
  const endpoint = mode === 'light' ? '#000000' : '#ffffff';
  const sheets = Object.values(THEME_SURFACES[mode]);
  const readable = (candidate: string) =>
    sheets.every((sheet) =>
      // A small margin covers 8-bit rounding of alpha-composited sheets.
      [0, 0.05, 0.1].every((weight) => contrast(candidate, mix(sheet, candidate, weight)) >= 4.55),
    );
  let functional = brand;
  // Fixed RGB steps make the result deterministic after channel rounding.
  for (let step = 0; !readable(functional) && step < 255; step++) {
    functional = mix(brand, endpoint, (step + 1) / 255);
  }
  const foreground = foregroundOn(functional);
  const hover = mix(functional, endpoint, 0.08);
  return {
    brand,
    primary: functional,
    foreground,
    hover: readable(hover) && contrast(hover, foreground) >= 4.5 ? hover : functional,
  };
}

/** The doubled root selectors beat token defaults; the dark selector also
 * beats the light override when the existing color-mode controller toggles. */
export function brandThemeStyle(primary: string): string {
  const light = brandPalette(primary, 'light');
  const dark = brandPalette(primary, 'dark');
  const values = (palette: ReturnType<typeof brandPalette>) =>
    `--primary:${palette.primary};--primary-foreground:${palette.foreground};--primary-hover:${palette.hover};`;
  // Only derived hex values reach this inline <style set:html> boundary.
  return `:root:root{--brand:${light.brand};${values(light)}}:root:root.dark{${values(dark)}}`;
}
