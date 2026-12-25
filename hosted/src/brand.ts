/**
 * The product brand shown to users. This is the only place in the hosted
 * service that names the product, its domain, its support address or its
 * colors; every page, stylesheet, email, consent screen and MCP server
 * description reads from here. The brand is provisional (docs/adr/2026-11-24-provisional-product-name-and-domain.md),
 * so a rebrand of user-facing text and color is meant to be a change to this file only.
 *
 * Colors are Figma's «Brand» variables (plus the two brand-derived button-depth
 * stops). The design tokens (src/ui/tokens.ts) take every other color role from
 * the Figma export and resolve `brand/*` references here.
 *
 * Live hostnames are deployment configuration, not brand: the portal origin
 * comes from BASE_URL and the mail sender from MAIL_FROM. The OAuth grant claim
 * (oauth-grants.ts) and the smoke-test origin also contain the domain but are
 * fixed deployment identifiers; moving them is a host switch like issue #142,
 * not a rebrand. `aimharder-mcp` stays the package and repository name.
 */
export type BrandColors = {
  primary: string; primary50: string; primary300: string; primary400: string; primary700: string;
  primary800: string; primary900: string; primary950: string;
  accent: string; accent100: string; accent900: string;
  /** The top and bottom stops of the primary button's sheen, per theme. */
  buttonDepthPrimary: { light: { top: string; bottom: string }; dark: { top: string; bottom: string } };
};
export type Brand = {
  name: string;
  slug: string;
  domain: string;
  supportEmail: string;
  /** The logo's two-tone wordmark: `lead` in the brand color, `rest` in the text color. */
  wordmark: { lead: string; rest: string };
  colors: BrandColors;
};
export const brand: Brand = {
  name: 'AskHarder',
  /** Lowercase identifier for places that need one, such as the MCP server name. */
  slug: 'askharder',
  domain: 'askharder.com',
  supportEmail: 'support@askharder.com',
  wordmark: { lead: 'ASK', rest: 'HARDER' },
  colors: {
    primary: '#2490f4',
    primary50: '#eaf4fe',
    primary300: '#8cc4f9',
    primary400: '#5aacf7',
    primary700: '#1765b0',
    primary800: '#12528f',
    primary900: '#0e4274',
    primary950: '#0b2540',
    accent: '#ffab62',
    accent100: '#fff0e2',
    accent900: '#3a2410',
    buttonDepthPrimary: { light: { top: '#2471bc', bottom: '#13589d' }, dark: { top: '#7dbef8', bottom: '#459dec' } },
  },
};
