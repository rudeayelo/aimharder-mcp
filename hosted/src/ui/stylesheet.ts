/**
 * The one portal stylesheet, assembled at build time (build.mjs): the
 * self-hosted fonts, the design tokens and the component rules in portal.css.
 * Component rules use only `var(--…)` tokens, never a raw color, size or font.
 */
import { brand } from '../brand.js';
import { tokenStylesheet } from './tokens.js';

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
