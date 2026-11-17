import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import {
  brandPalette,
  brandThemeStyle,
  DEFAULT_BRAND,
  foregroundOn,
  isHexColor,
  THEME_SURFACES,
} from '../src/lib/theme';

// Independent WCAG reference, including fractional sRGB alpha compositing.
// Do not import production contrast/mix helpers: their rounding is under test.
const channels = (hex: string) =>
  [0, 1, 2].map((i) => Number(`0x${hex.slice(1 + i * 2, 3 + i * 2)}`));
function ratio(a: number[], b: number[]) {
  const luminance = (rgb: number[]) =>
    rgb.reduce((sum, byte, i) => {
      const s = byte / 255;
      return (
        sum +
        [0.2126, 0.7152, 0.0722][i]! * (s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4)
      );
    }, 0);
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
const contrast = (a: string, b: string) => ratio(channels(a), channels(b));
const tokens = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8');
function declarations(selector: ':root' | '.dark') {
  const block = tokens.split(`${selector} {`)[1]!.split('}')[0]!;
  return Object.fromEntries(
    [...block.matchAll(/--([\w-]+):\s*(#[\da-f]{6});/gi)].map((m) => [m[1]!, m[2]!]),
  );
}
const invalidColors = [
  '',
  '#fff',
  '#ffff',
  '#fffff',
  '#fffffff',
  '#ffffffff',
  'e94f69',
  '#gggggg',
  ' #e94f69',
  '#e94f69 ',
  '#e94f69\n',
  '#e94f69\r\n',
  'red',
  '#e94f69;}body{display:none}',
  '</style><script>alert(1)</script>',
];
const brands = new Set([
  DEFAULT_BRAND,
  '#ff0000',
  '#00ff00',
  '#0000ff',
  '#ffff00',
  '#00ffff',
  '#ff00ff',
  '#777777',
]);
for (const r of [0, 64, 128, 192, 255]) {
  for (const g of [0, 64, 128, 192, 255]) {
    for (const b of [0, 64, 128, 192, 255]) {
      brands.add(`#${[r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')}`);
    }
  }
}

describe('brand color validation', () => {
  it('accepts opaque six-digit RGB, preserving the brand with canonical casing', () => {
    expect(isHexColor('#Ab12EF')).toBe(true);
    expect(brandPalette('#Ab12EF', 'light').brand).toBe('#ab12ef');
  });

  it.each(invalidColors)('rejects %j and emits only fallback CSS', (input) => {
    expect(isHexColor(input)).toBe(false);
    expect(brandThemeStyle(input)).toBe(brandThemeStyle(DEFAULT_BRAND));
  });

  it('chooses foreground by contrast, including mid-gray missed by brightness thresholds', () => {
    expect(contrast('#000000', '#ffffff')).toBe(21);
    expect(foregroundOn('#777777')).toBe('#000000');
    expect(contrast('#777777', '#ffffff')).toBeLessThan(4.5);
    expect(foregroundOn('#000000')).toBe('#ffffff');
    expect(foregroundOn('#ffffff')).toBe('#000000');
    expect(foregroundOn('invalid')).toBe(foregroundOn(DEFAULT_BRAND));
    for (const brand of brands)
      expect(contrast(brand, foregroundOn(brand)), brand).toBeGreaterThanOrEqual(4.5);
  });
});

describe.each(['light', 'dark'] as const)('%s functional palette', (mode) => {
  const css = declarations(mode === 'light' ? ':root' : '.dark');

  it('registers the actual CSS surfaces and keeps default tokens in sync', () => {
    for (const [name, value] of Object.entries(THEME_SURFACES[mode])) {
      expect(css[name], name).toBe(value);
    }
    expect(css.card).toBe(THEME_SURFACES[mode].surface);
    const palette = brandPalette(DEFAULT_BRAND, mode);
    expect(css.primary).toBe(palette.primary);
    expect(css['primary-foreground']).toBe(palette.foreground);
    expect(css['primary-hover']).toBe(palette.hover);
    expect(declarations(':root').brand).toBe(palette.brand);
  });

  it('keeps primary and hover text readable on opaque and 5%/10% tinted surfaces', () => {
    for (const brand of brands) {
      const palette = brandPalette(brand, mode);
      expect(palette.brand).toBe(brand);
      for (const color of [palette.primary, palette.hover]) {
        expect(
          contrast(color, palette.foreground),
          `${brand} solid ${color}`,
        ).toBeGreaterThanOrEqual(4.5);
        for (const [name, sheet] of Object.entries(THEME_SURFACES[mode])) {
          // Badges and selected fields tint with primary, including on hover.
          for (const alpha of [0, 0.05, 0.1]) {
            const background = channels(sheet).map(
              (c, i) => c * (1 - alpha) + channels(palette.primary)[i]! * alpha,
            );
            expect(
              ratio(channels(color), background),
              `${brand} ${color} on ${name}/${alpha}`,
            ).toBeGreaterThanOrEqual(4.5);
          }
        }
      }
    }
  });

  it('preserves an already-compliant functional brand', () => {
    const brand = mode === 'light' ? '#000000' : '#ffffff';
    expect(brandPalette(brand, mode).primary).toBe(brand);
  });

  it('keeps default secondary and error text readable on registered opaque surfaces', () => {
    for (const key of ['foreground', 'muted-foreground', 'body-muted', 'error', 'destructive']) {
      for (const [name, sheet] of Object.entries(THEME_SURFACES[mode])) {
        expect(contrast(css[key]!, sheet), `${key} on ${name}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('keeps destructive action foreground readable in normal and hover states', () => {
    for (const key of ['destructive', 'destructive-hover']) {
      expect(contrast(css[key]!, css['destructive-foreground']!), key).toBeGreaterThanOrEqual(4.5);
    }
  });
});

it('emits both mode overrides with specificity above the raw token defaults', () => {
  const css = brandThemeStyle('#00ff00');
  const light = brandPalette('#00ff00', 'light');
  const dark = brandPalette('#00ff00', 'dark');
  expect(css).toBe(
    `:root:root{--brand:#00ff00;--primary:${light.primary};--primary-foreground:${light.foreground};--primary-hover:${light.hover};}:root:root.dark{--primary:${dark.primary};--primary-foreground:${dark.foreground};--primary-hover:${dark.hover};}`,
  );
});
