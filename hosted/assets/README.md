# Portal static files

Files here are published by Workers Static Assets under `/assets/`. The build (`build.mjs`) copies each one with a content hash in its name (`fonts/geist-latin-wght-normal.<hash>.woff2`), writes the portal stylesheet next to them, and passes the resulting manifest to the Worker. Pages link the hashed names, so every file can be cached for a year. Nothing here may be secret: everything is public.

| Path | Contents | Source and license |
| --- | --- | --- |
| `fonts/geist-latin-wght-normal.woff2` | Geist, variable weight, Latin subset | `@fontsource-variable/geist` 5.3.1, [SIL OFL 1.1](fonts/OFL-Geist.txt) |
| `fonts/geist-mono-latin-wght-normal.woff2` | Geist Mono, variable weight, Latin subset | `@fontsource-variable/geist-mono` 5.3.1, [SIL OFL 1.1](fonts/OFL-Geist-Mono.txt) |
| `fonts/krona-one-latin-400-normal.woff2` | Krona One, the wordmark face, Latin subset | `@fontsource/krona-one` 5.3.1, [SIL OFL 1.1](fonts/OFL-Krona-One.txt) |
| `email/logo-light-2x.png`, `email/logo-light-3x.png` | Email header logo: the lockup on its light plate (168 × 48 at 1x), the default image | Figma «Logo plate» 305:2206 exported at 2x and 3x; the plate's radius/md (10 px) corners cut transparent, as the Round 9 header draws them |
| `email/logo-dark-2x.png`, `email/logo-dark-3x.png` | Email header logo in our Dark, transparent, same box | Figma «R9 · Email header · 390 · Dark · Dark logo» 311:800 exported at 2x and 3x, cropped to the plate box, and the `surface/raised` Dark background removed against the two logo colors |
| `aimharder/logo-light.png`, `aimharder/logo-dark.png` | AimHarder's logo for each theme, in the landing's drawing: 600 × 150, 3x its largest size, transparent, the drawing in the middle and nothing else | Rendered from AimHarder's own SVG files, which Safari does not show. The Dark one holds a picture 366 px wide, so its edges were redrawn sharp at the larger size; its shapes and its white are the same. The trademark is theirs. Used without a recorded permission, by the maintainer's decision ([#106](https://github.com/rudeayelo/aimharder-mcp/issues/106)) |
| `social/card-es.png`, `social/card-en.png` | The card of a shared link to the landing, one per language, 1200 × 630 | Figma, page «Landing · Approved», frames «Share card · ES» 444:2206 and «Share card · EN» 444:2222, exported at 1x. A rebrand, or a change of the first question or its answer in `src/messages/landing.ts`, changes the frames and exports them again |

The marks of the AI apps are not files: they are drawn inline from `src/ui/icons.ts`, whose header records where each comes from. Muse's is used without a recorded permission, by the maintainer's decision ([#106](https://github.com/rudeayelo/aimharder-mcp/issues/106)), on the landing alone.

Page scripts are listed by the pages that load them (`scripts` in `src/ui/shell.ts`) and need `script-src 'self'` in that page's CSP:

| Path | What it does | Loaded by |
| --- | --- | --- |
| `copy.js` | The copy button next to a value | The AI app connection guide |
| `pending.js` | On a form marked `data-pending`, the pressed button shows Loading and a second press does not post again | The settings form on Account and its first setup step (choose your default gym); the administration send, save and confirmation forms |
| `settings-wide.js` | On a wide screen (48rem and up), replaces the Settings index with Account before drawing; loaded without `defer` | The Settings index (`/`), unless a layer covers it |
| `landing.js` | The landing's movement: the header that stays on screen, the hero's conversation, the questions, the drawing and the living backgrounds. Built from `../browser/landing.js`, not copied from here | The landing (`/` without a session) |
| `landing-kettle.js` | The hero's live Kettle, imported by `landing.js` once the page is usable; skipped under reduced motion. Built from `../browser/landing-kettle.js` with `../../kettle/src` and three.js | The landing; its CSP also adds `connect-src 'self'` for the body |
| `celebration.js` | Hands the celebration's poster to the Kettle module, which plays `tilted-spin` once; skipped under reduced motion. Built from `../browser/celebration.js` with `../../kettle/src` and three.js, not copied from here | The Settings index while it shows the celebration; its CSP also adds `connect-src 'self'` for the body |

The celebration also publishes two files from `design/assets/kettle/` under `/assets/kettle/`: `kettle-body-32k.sog` (the Kettle's body) and `kettle-poster-celebration.webp` (its still, shown before and instead of the animation); see [design/assets/kettle](../../design/assets/kettle/README.md) for their sources. The landing publishes three more from the same place: the hero's still, and a wide and a narrow file of the drawing's Kettle. three.js, bundled into `celebration.js` and `landing-kettle.js`, is MIT-licensed: the build publishes its `LICENSE` as `licenses/three.<hash>.txt`, and each bundle's first line names that address.

The Latin subset (U+0000–00FF and common punctuation) covers English and Spanish. The license files are published with the fonts.

The email logos bake in the wordmark, so a rebrand exports them again ([branded HTML emails](../../docs/adr/2026-12-25-branded-html-emails.md)).

Icons are not files: they are inline SVG in `src/ui/icons.ts`, which records their sources and licenses.
