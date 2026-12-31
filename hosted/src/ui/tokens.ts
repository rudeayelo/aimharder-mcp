/**
 * Design tokens as CSS custom properties, generated from the Figma export
 * (figma-tokens.json) at build time. The export is the single list of tokens;
 * this module only resolves it. Every `brand/*` value, and the brand-derived
 * primary button-depth values, come from brand.ts instead, so that a rebrand
 * stays a change to that one file.
 *
 * Naming: a variable's CSS name is its Figma web code syntax when it has one
 * (`color/surface/page` → `--color-surface-page`), otherwise its path with
 * slashes as dashes (`layer/surface` → `--layer-surface`). Text styles become
 * `--text-<style>` font shorthands plus `--text-<style>-tracking`; effect
 * styles become `--shadow-<style>` box-shadows that reference the color roles,
 * so Dark mode follows. `icon/current` is not a value: icons draw with
 * `currentColor`, which every component sets to the role that mode names.
 */
import figma from './figma-tokens.json' with { type: 'json' };
import type { Brand } from '../brand.js';

type Value = string | number | { alias: string };
type Variable = { type: 'COLOR' | 'FLOAT' | 'STRING'; values: Record<string, Value>; web?: string };
type Collection = { modes: string[]; variables: Record<string, Variable> };
type Effect = { type: 'DROP_SHADOW' | 'INNER_SHADOW'; color: string; offset: { x: number; y: number }; radius: number; spread: number; bound?: Record<string, string> };
type TextStyle = { name: string; fontSize: number; lineHeight: { unit: string; value: number }; letterSpacing: { unit: string; value: number }; bound?: Record<string, string> };
export type FigmaTokens = { collections: Record<string, Collection>; textStyles: TextStyle[]; effectStyles: { name: string; effects: Effect[] }[] };
export type Mode = 'Light' | 'Dark';

export const figmaTokens = figma as unknown as FigmaTokens;

/** Lookup of every variable by its Figma name, with the collection it lives in. */
function index(tokens: FigmaTokens) {
  const variables = new Map<string, { collection: string; variable: Variable }>();
  for (const [collection, { variables: members }] of Object.entries(tokens.collections))
    for (const [name, variable] of Object.entries(members)) variables.set(name, { collection, variable });
  return variables;
}

/** The CSS custom property name of a Figma variable. */
export function cssName(name: string, variable?: Variable): string {
  const web = /^var\((--[a-z0-9-]+)\)$/.exec(variable?.web ?? '')?.[1];
  return web ?? `--${name.replaceAll('/', '-')}`;
}

/** Brand overrides: Figma `brand/*` names and the primary button's own values, read from brand.ts. */
function brandValue(name: string, mode: Mode, brand: Brand): string | undefined {
  const color = /^brand\/(primary|accent)(?:-(\d+))?$/.exec(name);
  if (color) {
    const key = `${color[1]}${color[2] ?? ''}` as keyof Omit<Brand['colors'], 'buttonDepthPrimary'>;
    return brand.colors[key];
  }
  const depth = /^button-depth\/primary\/(\w+)$/.exec(name);
  // A part missing here is an alias of a `brand/*` color in Figma, which resolveToken follows, or has no brand color in it.
  if (depth) return (brand.colors.buttonDepthPrimary[mode === 'Light' ? 'light' : 'dark'] as Record<string, string>)[depth[1]!];
  return undefined;
}

/**
 * Resolves a variable to its final value in a mode, following aliases. With a
 * brand, brand-owned values come from it; without one, everything comes from Figma.
 */
export function resolveToken(tokens: FigmaTokens, name: string, mode: Mode, brand?: Brand): string | number {
  const variables = index(tokens);
  let current = name;
  for (let depth = 0; depth < 10; depth++) {
    const fromBrand = brand && brandValue(current, mode, brand);
    if (fromBrand) return fromBrand;
    const entry = variables.get(current);
    if (!entry) throw new Error(`Unknown token ${current}`);
    const { values } = entry.variable;
    const value = values[mode] ?? Object.values(values)[0]!;
    if (typeof value === 'object') { current = value.alias; continue; }
    return value;
  }
  throw new Error(`Token alias loop at ${name}`);
}

const rem = (px: number) => `${px / 16}rem`;
const px = (value: number) => (value === 0 ? '0' : `${value}px`);

/** The value written into CSS for a single-mode (non-color) variable. */
function dimension(name: string, value: number | string): string {
  if (typeof value === 'string') return `"${value}"`;
  if (/^font\/weight\//.test(name)) return String(value);
  // Type sizes follow the reader's font-size preference; everything else is a fixed length.
  if (/^font\/(size|line-height)\//.test(name)) return rem(value);
  return px(value);
}

const fallbacks: Record<string, string> = {
  'font/family/ui': 'ui-sans-serif, system-ui, sans-serif',
  'font/family/mono': 'ui-monospace, monospace',
  'font/family/brand': 'ui-sans-serif, system-ui, sans-serif',
};

/** `:root` declarations for one color mode. */
function colorDeclarations(tokens: FigmaTokens, mode: Mode, brand: Brand): string[] {
  return Object.entries(tokens.collections.Color!.variables)
    .map(([name, variable]) => `${cssName(name, variable)}:${resolveToken(tokens, name, mode, brand)}`);
}

function shadow(effects: Effect[], tokens: FigmaTokens): string {
  const variables = index(tokens);
  // Figma lists effects bottom first; CSS paints the first shadow on top.
  return [...effects].reverse().map(effect => {
    const colorName = effect.bound?.color;
    const color = colorName ? `var(${cssName(colorName, variables.get(colorName)?.variable)})` : effect.color;
    const spread = effect.bound?.spread ? `var(${cssName(effect.bound.spread, variables.get(effect.bound.spread)?.variable)})` : px(effect.spread);
    return `${effect.type === 'INNER_SHADOW' ? 'inset ' : ''}${px(effect.offset.x)} ${px(effect.offset.y)} ${px(effect.radius)} ${spread} ${color}`;
  }).join(',');
}

const slug = (name: string) => name.toLowerCase().replaceAll('/', '-').replaceAll(' ', '-');

const shadowDeclarations = (tokens: FigmaTokens): string[] => tokens.effectStyles.map(style => `--shadow-${slug(style.name)}:${shadow(style.effects, tokens)}`);

/**
 * The Dark color roles, for a part of a page that is dark in both themes (the end
 * of the landing). The shadows come with them: a `var()` takes its value where the
 * property that has it is declared, so the ones of `:root` have the page's colors.
 */
export const darkColors = (brand: Brand, tokens: FigmaTokens = figmaTokens): string => [...colorDeclarations(tokens, 'Dark', brand), ...shadowDeclarations(tokens)].join(';');

/**
 * The token stylesheet: Light values on `:root`, Dark values when the saved
 * theme is dark or, with no saved theme, when the system prefers dark. The
 * server writes the saved theme on `<html data-theme>`, so no script runs and
 * the first paint already has the right theme.
 */
export function tokenStylesheet(brand: Brand, tokens: FigmaTokens = figmaTokens): string {
  const variables = index(tokens);
  const single: string[] = [];
  for (const [collection, { variables: members }] of Object.entries(tokens.collections)) {
    if (['Brand', 'Primitives', 'Color', 'Icon'].includes(collection)) continue;
    for (const [name, variable] of Object.entries(members)) {
      const value = resolveToken(tokens, name, 'Light', brand);
      single.push(`${cssName(name, variable)}:${dimension(name, value)}${fallbacks[name] ? `,${fallbacks[name]}` : ''}`);
    }
  }
  for (const style of tokens.textStyles) {
    const bound = style.bound ?? {};
    const ref = (key: string, fallback: string) => bound[key] ? `var(${cssName(bound[key]!, variables.get(bound[key]!)?.variable)})` : fallback;
    const weight = ref('fontWeight', '400');
    const size = ref('fontSize', rem(style.fontSize));
    const leading = ref('lineHeight', rem(style.lineHeight.value));
    single.push(`--text-${slug(style.name)}:${weight} ${size}/${leading} ${ref('fontFamily', 'inherit')}`);
    const tracking = style.letterSpacing.unit === 'PIXELS' ? style.letterSpacing.value : 0;
    single.push(`--text-${slug(style.name)}-tracking:${tracking ? `${Math.round(tracking * 100) / 100}px` : '0'}`);
  }
  single.push(...shadowDeclarations(tokens));
  const light = colorDeclarations(tokens, 'Light', brand).join(';');
  const dark = colorDeclarations(tokens, 'Dark', brand).join(';');
  return [
    `:root{${single.join(';')};${light};color-scheme:light}`,
    `@media (prefers-color-scheme:dark){:root:not([data-theme=light]){${dark};color-scheme:dark}}`,
    `:root[data-theme=dark]{${dark};color-scheme:dark}`,
  ].join('\n');
}
