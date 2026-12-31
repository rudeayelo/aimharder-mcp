/**
 * The product brand shown to users. This is the only place in the hosted
 * service that names the product, its domain, its support address or its
 * colors; every page, stylesheet, email, consent screen and MCP server
 * description reads from here. The name is decided in
 * docs/adr/2026-12-27-product-name-aimdeeper.md. A rebrand of user-facing text
 * and color is meant to be a change to this file only, plus the email logo
 * images and the share cards (assets/README.md), the logo's width in email.ts,
 * and the Figma export.
 *
 * Colors are Figma's «Brand» variables (plus the primary button's own values).
 * The design tokens (src/ui/tokens.ts) take every other color role from
 * the Figma export and resolve `brand/*` references here.
 *
 * Live hostnames are deployment configuration, not brand: the portal origin
 * comes from BASE_URL and the mail sender from MAIL_FROM. The OAuth grant claim
 * (oauth-grants.ts), the shared client IDs (ai-app-clients.ts) and the
 * smoke-test origin also contain the domain or name but are fixed deployment
 * identifiers; moving them is a host switch (docs/hosted-test-environment.md),
 * not a rebrand. `aimharder-mcp` stays the package and repository name.
 */
export type BrandColors = {
  primary: string; primary50: string; primary300: string; primary400: string; primary700: string;
  primary800: string; primary900: string; primary950: string;
  accent: string; accent100: string; accent900: string;
  /** The primary button's own values, per theme. The rest of its look (bottom and ring in Light, hover in Dark) is a brand color above, and its shadow in Dark is black. The Light `shadow` is `primary900` with opacity. */
  buttonDepthPrimary: { light: { top: string; hover: string; shadow: string }; dark: { top: string; bottom: string; ring: string } };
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
  name: 'AimDeeper',
  /** Lowercase identifier for places that need one, such as the MCP server name. */
  slug: 'aimdeeper',
  domain: 'aimdeeper.com',
  supportEmail: 'support@aimdeeper.com',
  wordmark: { lead: 'AIM', rest: 'DEEPER' },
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
    buttonDepthPrimary: {
      light: { top: '#1f70c1', hover: '#2577ca', shadow: '#0e4274cc' },
      dark: { top: '#62b0f8', bottom: '#4ea3f1', ring: '#2f7fca' },
    },
  },
};
