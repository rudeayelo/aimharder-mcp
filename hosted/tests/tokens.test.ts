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
  const depth = (mode: 'Light' | 'Dark', stop: 'top' | 'bottom') =>
    (figmaTokens.collections.Color!.variables[`button-depth/primary/${stop}`] as unknown as { resolved: Record<string, string> }).resolved[mode]!.toLowerCase();
  return {
    ...brand,
    colors: {
      primary: value('brand/primary'), primary50: value('brand/primary-50'), primary300: value('brand/primary-300'), primary400: value('brand/primary-400'),
      primary700: value('brand/primary-700'), primary800: value('brand/primary-800'), primary900: value('brand/primary-900'), primary950: value('brand/primary-950'),
      accent: value('brand/accent'), accent100: value('brand/accent-100'), accent900: value('brand/accent-900'),
      buttonDepthPrimary: { light: { top: depth('Light', 'top'), bottom: depth('Light', 'bottom') }, dark: { top: depth('Dark', 'top'), bottom: depth('Dark', 'bottom') } },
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
