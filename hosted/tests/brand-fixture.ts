// A substitute brand bundled in place of src/brand.ts by tests/brand.test.ts.
// Its colors appear nowhere in the Figma export, so any of them in a page or
// stylesheet can only have come from this module.
import type { Brand } from '../src/brand.js';
export const brand: Brand = {
  name: 'Zentrovia',
  slug: 'zentrovia',
  domain: 'zentrovia.example',
  supportEmail: 'help@zentrovia.example',
  wordmark: { lead: 'ZEN', rest: 'TROVIA' },
  colors: {
    primary: '#0d7a5e', primary50: '#0e8b6f', primary300: '#1f9c70', primary400: '#2aad81', primary700: '#3bbe92',
    primary800: '#4ccfa3', primary900: '#5dd0b4', primary950: '#6ee1c5', accent: '#b05a1d', accent100: '#c16b2e', accent900: '#d27c3f',
    buttonDepthPrimary: {
      light: { top: '#e38d40', hover: '#f49e51', glow: '#c5a13bb2' },
      dark: { top: '#a5af62', bottom: '#96b073', ring: '#87c184', glow: '#78d29566' },
    },
  },
};
