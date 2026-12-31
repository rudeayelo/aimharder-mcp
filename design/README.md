# Design

Figma is the design source of truth for AimDeeper ([decision](../docs/adr/2026-11-24-figma-design-source-of-truth.md)). This directory holds only what implementation needs from design; it does not mirror Figma.

## Figma file

[«AIHarder»](https://www.figma.com/design/YOZrPVcK7nyz7F6pgWJmal/AIHarder) holds the design system and every approved screen. Each implementation ticket links the frames it builds.

**The latest round wins.** Where two rounds draw the same screen or state, the later one is the design: Round 13 over 11 over 10 over 8 over 7 over 6 over 3. Rounds 2, 4 and 5 are history.

| Page | Contents |
| --- | --- |
| [Cover](https://www.figma.com/design/YOZrPVcK7nyz7F6pgWJmal/AIHarder?node-id=0-1) | File cover. |
| [Foundations](https://www.figma.com/design/YOZrPVcK7nyz7F6pgWJmal/AIHarder?node-id=2-216) | Variables: brand strings and colors, color roles in Light and Dark, typography, spacing, radius, elevation. |
| [Components](https://www.figma.com/design/YOZrPVcK7nyz7F6pgWJmal/AIHarder?node-id=2-217) | The component set every screen is built from, and the logo lockup. |
| [Review sheets](https://www.figma.com/design/YOZrPVcK7nyz7F6pgWJmal/AIHarder?node-id=2-218) | Sheets prepared for the maintainer's reviews. |
| [Journey map · Access + portal](https://www.figma.com/design/YOZrPVcK7nyz7F6pgWJmal/AIHarder?node-id=28-10) | The access and portal journey on one page. |
| [Portal · Round 2 · Final state](https://www.figma.com/design/YOZrPVcK7nyz7F6pgWJmal/AIHarder?node-id=41-668) | History, replaced by later rounds. |
| [Portal · Round 3 · Settings](https://www.figma.com/design/YOZrPVcK7nyz7F6pgWJmal/AIHarder?node-id=83-5) | Settings index, FAQ page (mobile). Its notice, AimHarder connection and Account are replaced by Round 11, and its AI apps list by Round 13. |
| [Portal · Round 4](https://www.figma.com/design/YOZrPVcK7nyz7F6pgWJmal/AIHarder?node-id=115-2570) and [Round 5](https://www.figma.com/design/YOZrPVcK7nyz7F6pgWJmal/AIHarder?node-id=138-10238) · Access + onboarding | History, replaced by Round 6. |
| [Portal · Round 6 · Access + onboarding](https://www.figma.com/design/YOZrPVcK7nyz7F6pgWJmal/AIHarder?node-id=173-5) | Mobile: ChatGPT's consent page, request expired, celebration, session expired. Invitation, verification, sign-in and recovery (A–C) are replaced by Round 11; the choice of AI app, the guides, the other consent pages, «This app can't connect» and revoking an app by Round 13. |
| [Portal · Round 7 · Desktop · Access + onboarding](https://www.figma.com/design/YOZrPVcK7nyz7F6pgWJmal/AIHarder?node-id=207-10011) | The same sections on desktop. |
| [Administration · Round 8](https://www.figma.com/design/YOZrPVcK7nyz7F6pgWJmal/AIHarder?node-id=289-12418) | Way in and index, invitations, permissions, no access and errors. Participants is replaced by Round 11 (the list) and Round 13 (its other states). |
| [Emails · Round 9](https://www.figma.com/design/YOZrPVcK7nyz7F6pgWJmal/AIHarder?node-id=304-13590) | Email layout, dark clients and a long link. The invitation's text is in Round 11; the verification and recovery emails no longer exist. |
| [Portal · Round 10 · Remaining states](https://www.figma.com/design/YOZrPVcK7nyz7F6pgWJmal/AIHarder?node-id=317-16072) | AI apps without any app (mobile), lifecycle and errors. Connection, Account and the three desktop tabs are replaced by Round 11; the results of saving, the desktop AI apps list and the account-deleted page by Round 13. |
| [Portal · Round 11 · AimHarder sign-in](https://www.figma.com/design/YOZrPVcK7nyz7F6pgWJmal/AIHarder?node-id=376-5) | Sign in and its results, invitation, saved password rejected, Account, first setup's gym step, Participants and the invitation email, on mobile and desktop. Its choice of AI app in first setup is replaced by Round 13. |
| [Privacy · Round 12](https://www.figma.com/design/YOZrPVcK7nyz7F6pgWJmal/AIHarder?node-id=400-5) | The Privacy page on mobile and desktop, in Light and Dark, with the Spanish text. The text's source is `hosted/src/messages/privacy.ts`. |
| [Portal · Round 13 · Published portal](https://www.figma.com/design/YOZrPVcK7nyz7F6pgWJmal/AIHarder?node-id=421-20218) | The generic guide «Connect an app», the ChatGPT and Hermes guides without a client ID, the three versions of the consent page, «This app can't connect», the AI apps list with several apps, revoking an app, the results of saving on Account, account deletion refused without the tick, account deleted, and the Participants states that name people by their address. It replaces those screens in Rounds 3, 6, 7, 8, 10 and 11. |
| [Landing · Approved](https://www.figma.com/design/YOZrPVcK7nyz7F6pgWJmal/AIHarder?node-id=407-11990) | The public landing, desktop and mobile, Light, Dark and Spanish, and its header on scroll. The pages of rounds 11 to 17 about it are superseded. |
| [Archive · Discarded directions](https://www.figma.com/design/YOZrPVcK7nyz7F6pgWJmal/AIHarder?node-id=78-8227) | Directions the maintainer rejected. Not a design. |

The brand variables (product name, domain, support email, brand colors) are the single place the brand is defined in design. See the [brand seam rule](../docs/product-experience.md#brand-seam-rule).

The iteration-1 file [AIHarder — Design](https://www.figma.com/design/9jDoWpeUEGTbtMoENvbzAB) is read-only: a reference for the landing study, the Kettle and the logo. Nothing new is drawn there.

## What is decided

[Product experience](../docs/product-experience.md) is the decision record: the approved design's decisions, the [navigation map](../docs/product-experience.md#navigation-map), the requirements, the landing content and the [screen inventory](../docs/product-experience.md#screen-inventory) that maps each area to its Figma page and ticket. Name and domain: [the product name is AimDeeper](../docs/adr/2026-12-27-product-name-aimdeeper.md).

## Assets

| Path | Contents |
| --- | --- |
| [assets/kettle/](assets/kettle/README.md) | The 3D Kettle body (`kettle-body-32k.sog`), its poster, provenance and licenses. The code that draws and animates it is the [Kettle module](../kettle/README.md). |

Assets that ship in the product live under `assets/`, each with its provenance and licenses beside it.

## Iteration 1 archive

The pen.dev file, HTML prototypes, identity and motion studies, generated videos, the source PLY and the vendored renderers live only at tag [`archive/95-iteration-1`](https://github.com/rudeayelo/aimharder-mcp/tree/archive/95-iteration-1). Read them with `git show archive/95-iteration-1:<path>`; never merge the tag.

## Variables ahead of Figma

`hosted/src/ui/figma-tokens.json` is the export of the design file, with these changes made in the browser for the landing ([#106](https://github.com/rudeayelo/aimharder-mcp/issues/106)). Until Figma has them, a new export would undo them:

| Variable | Light | Dark | Before |
| --- | --- | --- | --- |
| `chat/person-bg`, `chat/person-text` | neutral/100, neutral/ink | neutral/700, neutral/0 | ink and white; primary-700 and white |
| `chat/kettle-bg`, `chat/kettle-text` | primary-400, neutral/ink | primary-700, neutral/0 | New |
| `closing/bg` | the same | neutral/800 | neutral/850 |
| `closing/glow` | primary-900 | primary-900 | New |

The page itself is also ahead: the hero (its chat, which fades towards the Kettle and has a field at the bottom, the Kettle's size and the living background), the bubbles, the closing, and no pause buttons anywhere. [Product experience](../docs/product-experience.md#landing) describes it.
