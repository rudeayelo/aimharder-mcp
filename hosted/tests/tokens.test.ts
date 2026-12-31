// Dense pure logic: the token stylesheet against Figma's own resolved values.
import { readFile } from 'node:fs/promises';
import { expect, test } from 'vitest';
import { brand, type Brand } from '../src/brand.js';
import { cssName, figmaTokens, tokenStylesheet } from '../src/ui/tokens.js';

/** Declarations of the block that starts with `selector{`, by property, each name counted. */
function block(css: string, selector: string) {
  const start = css.indexOf(`${selector}{`);
  const body = css.slice(start + selector.length + 1, css.indexOf('}', start));
  const values: Record<string, string> = {};
  const counts: Record<string, number> = {};
  for (const declaration of body.split(';')) {
    const at = declaration.indexOf(':');
    if (at < 0) continue;
    const name = declaration.slice(0, at).trim();
    values[name] = declaration.slice(at + 1).trim();
    counts[name] = (counts[name] ?? 0) + 1;
  }
  return { values, counts };
}

/**
 * The brand as Figma draws it, read from the export. The product reads brand.ts
 * instead, so a rebrand stays one file; this check is about the generator.
 */
function figmaBrand(): Brand {
  const value = (name: string) => String(Object.values(figmaTokens.collections.Brand!.variables[name]!.values)[0]);
  const depth = (mode: 'Light' | 'Dark', part: string) =>
    (figmaTokens.collections.Color!.variables[`button-depth/primary/${part}`] as unknown as { resolved: Record<string, string> }).resolved[mode]!.toLowerCase();
  return {
    ...brand,
    colors: {
      primary: value('brand/primary'), primary50: value('brand/primary-50'), primary300: value('brand/primary-300'), primary400: value('brand/primary-400'),
      primary700: value('brand/primary-700'), primary800: value('brand/primary-800'), primary900: value('brand/primary-900'), primary950: value('brand/primary-950'),
      accent: value('brand/accent'), accent100: value('brand/accent-100'), accent900: value('brand/accent-900'),
      buttonDepthPrimary: {
        light: { top: depth('Light', 'top'), hover: depth('Light', 'hover'), glow: depth('Light', 'glow') },
        dark: { top: depth('Dark', 'top'), bottom: depth('Dark', 'bottom'), ring: depth('Dark', 'ring'), glow: depth('Dark', 'glow') },
      },
    },
  };
}

test('every generated color role equals Figma in Light and Dark', () => {
  const css = tokenStylesheet(figmaBrand());
  const light = block(css, ':root');
  const dark = block(css, ':root[data-theme=dark]');
  const systemDark = block(css, '@media (prefers-color-scheme:dark){:root:not([data-theme=light])');
  const roles = Object.entries(figmaTokens.collections.Color!.variables) as [string, { web?: string; resolved?: Record<'Light' | 'Dark', string> }][];
  expect(roles.length).toBeGreaterThan(80);
  for (const [name, variable] of roles) {
    const property = cssName(name, variable as never);
    expect(light.values[property], `${name} Light`).toBe(variable.resolved!.Light.toLowerCase());
    expect(dark.values[property], `${name} Dark`).toBe(variable.resolved!.Dark.toLowerCase());
    expect(systemDark.values[property], `${name} system Dark`).toBe(variable.resolved!.Dark.toLowerCase());
  }
});

test('each token is declared once, and every token the component rules use exists', async () => {
  const tokens = tokenStylesheet(brand);
  const components = await readFile('src/ui/portal.css', 'utf8');
  for (const selector of [':root', ':root[data-theme=dark]'])
    for (const [name, count] of Object.entries(block(tokens, selector).counts)) expect(count, `${selector} ${name}`).toBe(1);
  const defined = new Set([...`${tokens}\n${components}`.matchAll(/(--[a-z0-9-]+)\s*:/g)].map(match => match[1]));
  const used = new Set([...`${tokens}\n${components}`.matchAll(/var\((--[a-z0-9-]+)/g)].map(match => match[1]));
  expect([...used].filter(name => !defined.has(name))).toEqual([]);
  // Component rules carry no raw color or font family; sizes come from tokens or the layout constants.
  expect(components).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|font-family\s*:/i);
});

/** A CSS value with every `var(--x)` replaced by its declaration in `values`. */
function resolved(value: string, values: Record<string, string>): string {
  for (let depth = 0; depth < 10 && value.includes('var('); depth++)
    value = value.replace(/var\((--[a-z0-9-]+)\)/g, (_, name: string) => values[name] ?? `missing(${name})`);
  return value;
}
/** A CSS length as Figma pixels: `1.5rem` → 24, `3px` → 3, `0` → 0. */
const pixels = (length: string) => length.endsWith('rem') ? parseFloat(length) * 16 : parseFloat(length);

test('spacing, radius, elevation and type variables equal Figma', () => {
  const { values } = block(tokenStylesheet(brand), ':root');
  const collections = ['Spacing', 'Radius', 'Elevation', 'Typography'] as const;
  let checked = 0;
  for (const collection of collections) for (const [name, variable] of Object.entries(figmaTokens.collections[collection]!.variables)) {
    const expected = Object.values(variable.values)[0]!;
    const actual = values[cssName(name, variable)];
    expect(actual, name).toBeDefined();
    if (typeof expected === 'number') expect(name.startsWith('font/weight/') ? Number(actual) : pixels(actual!), name).toBe(expected);
    else expect(actual!.split(',')[0], name).toBe(`"${String(expected)}"`);
    checked++;
  }
  expect(checked).toBeGreaterThan(50);
});

test('every text style and effect style equals Figma', () => {
  const { values } = block(tokenStylesheet(brand), ':root');
  const styles = figmaTokens.textStyles as unknown as { name: string; fontName: { family: string; variationSettings?: { wght: number } }; fontSize: number; lineHeight: { value: number }; letterSpacing: { unit: string; value: number } }[];
  for (const style of styles) {
    const slug = style.name.toLowerCase().replaceAll('/', '-').replaceAll(' ', '-');
    const [, weight, size, leading, family] = /^(\d+) ([\d.]+rem)\/([\d.]+rem) "([^"]+)"/.exec(resolved(values[`--text-${slug}`]!, values)) ?? [];
    expect([Number(weight), pixels(size!), pixels(leading!), family], style.name).toEqual([style.fontName.variationSettings?.wght ?? 400, style.fontSize, style.lineHeight.value, style.fontName.family]);
    const tracking = style.letterSpacing.unit === 'PIXELS' ? style.letterSpacing.value : 0;
    expect(pixels(values[`--text-${slug}-tracking`]!), style.name).toBeCloseTo(tracking, 2);
  }
  const color = (name: string) => (figmaTokens.collections.Color!.variables[name] as unknown as { resolved: { Light: string } }).resolved.Light.toLowerCase();
  for (const style of figmaTokens.effectStyles) {
    const slug = style.name.toLowerCase().replaceAll('/', '-').replaceAll(' ', '-');
    // CSS paints its first shadow on top; Figma lists the bottom effect first.
    const shadows = resolved(values[`--shadow-${slug}`]!, values).split(',').reverse().map(shadow => {
      const parts = shadow.trim().split(/\s+/);
      const inset = parts[0] === 'inset';
      const [x, y, blur, spread, paint] = inset ? parts.slice(1) : parts;
      return { type: inset ? 'INNER_SHADOW' : 'DROP_SHADOW', x: pixels(x!), y: pixels(y!), blur: pixels(blur!), spread: pixels(spread!), color: paint };
    });
    expect(shadows, style.name).toEqual(style.effects.map(effect => ({
      type: effect.type, x: effect.offset.x, y: effect.offset.y, blur: effect.radius, spread: effect.spread,
      color: effect.bound?.color ? color(effect.bound.color) : effect.color.toLowerCase(),
    })));
  }
});

/** WCAG 2 contrast ratio of two opaque `#rrggbb` colors. */
function contrast(one: string, other: string): number {
  const luminance = (color: string) => {
    const [r, g, b] = [1, 3, 5].map(at => parseInt(color.slice(at, at + 2), 16) / 255).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [light, dark] = [luminance(one), luminance(other)].sort((a, b) => b - a) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

test('a button label reads at 4.5:1 or more on every color of its face, in Light and Dark', () => {
  const css = tokenStylesheet(brand);
  const unreadable: string[] = [];
  for (const [theme, selector] of [['Light', ':root'], ['Dark', ':root[data-theme=dark]']] as const) {
    const { values } = block(css, selector);
    for (const tone of ['primary', 'secondary', 'destructive']) for (const stop of ['top', 'bottom', 'hover']) {
      const ratio = contrast(values[`--color-action-${tone}-text`]!, values[`--button-depth-${tone}-${stop}`] ?? 'missing');
      if (!(ratio >= 4.5)) unreadable.push(`${theme} ${tone} ${stop} ${ratio.toFixed(2)}`);
    }
  }
  expect(unreadable).toEqual([]);
});
