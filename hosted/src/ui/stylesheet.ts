/**
 * The stylesheets, assembled at build time (build.mjs). `portal.css` is the one
 * every page links: the self-hosted fonts, the design tokens and the component
 * rules in portal.css. Component rules use only `var(--…)` tokens, never a raw
 * color, size or font. `landing.css` is linked after it by the landing alone.
 */
import { brand } from '../brand.js';
import { darkColors, tokenStylesheet } from './tokens.js';

const fonts: { family: string; file: string; weight: string }[] = [
  { family: 'Geist', file: 'fonts/geist-latin-wght-normal.woff2', weight: '100 900' },
  { family: 'Geist Mono', file: 'fonts/geist-mono-latin-wght-normal.woff2', weight: '100 900' },
  { family: 'Krona One', file: 'fonts/krona-one-latin-400-normal.woff2', weight: '400' },
];

export function stylesheet(components: string, manifest: Record<string, string>): string {
  const faces = fonts.map(({ family, file, weight }) => {
    const url = manifest[file];
    if (!url) throw new Error(`Missing font ${file}`);
    return `@font-face{font-family:"${family}";font-style:normal;font-weight:${weight};font-display:swap;src:url(${url}) format("woff2")}`;
  });
  return `${faces.join('\n')}\n${tokenStylesheet(brand)}\n${components}`;
}

/**
 * The landing's own color roles, per theme. They are variables in the Figma
 * file; figma-tokens.json does not have them yet, so they are written here and
 * go when an export brings them. What comes from the brand is read from brand.ts.
 */
const landingColors = (mode: 'light' | 'dark') => {
  const { primary50, primary300, primary700, primary900, primary950 } = brand.colors;
  return Object.entries(mode === 'light' ? {
    'hero-gradient-start': primary50, 'hero-gradient-end': primary300, 'hero-kettle-shadow': '#0d15217a',
    'chat-person-bg': '#14283f', 'chat-person-text': '#fff', 'texture-opacity': '.24',
    'bar-bg': 'rgb(255 255 255/.8)', 'end-bg': '#14283f',
  } : {
    'hero-gradient-start': primary950, 'hero-gradient-end': primary900, 'hero-kettle-shadow': '#000000a3',
    'chat-person-bg': primary700, 'chat-person-text': '#fff', 'texture-opacity': '.22',
    'bar-bg': 'rgb(20 30 44/.72)', 'end-bg': '#141e2c',
  }).map(([name, value]) => `--${name}:${value}`).join(';');
};

/** The landing's stylesheet: its color roles, then the rules in landing.css. */
export function landingStylesheet(rules: string): string {
  return [
    `:root{${landingColors('light')}}`,
    `@media (prefers-color-scheme:dark){:root:not([data-theme=light]){${landingColors('dark')}}}`,
    `:root[data-theme=dark]{${landingColors('dark')}}`,
    `.end{${darkColors(brand)}}`,
    rules,
  ].join('\n');
}
