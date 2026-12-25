# Portal static files

Files here are published by Workers Static Assets under `/assets/`. The build (`build.mjs`) copies each one with a content hash in its name (`fonts/geist-latin-wght-normal.<hash>.woff2`), writes the portal stylesheet next to them, and passes the resulting manifest to the Worker. Pages link the hashed names, so every file can be cached for a year. Nothing here may be secret: everything is public.

| Path | Contents | Source and license |
| --- | --- | --- |
| `fonts/geist-latin-wght-normal.woff2` | Geist, variable weight, Latin subset | `@fontsource-variable/geist` 5.3.1, [SIL OFL 1.1](fonts/OFL-Geist.txt) |
| `fonts/geist-mono-latin-wght-normal.woff2` | Geist Mono, variable weight, Latin subset | `@fontsource-variable/geist-mono` 5.3.1, [SIL OFL 1.1](fonts/OFL-Geist-Mono.txt) |
| `fonts/krona-one-latin-400-normal.woff2` | Krona One, the wordmark face, Latin subset | `@fontsource/krona-one` 5.3.1, [SIL OFL 1.1](fonts/OFL-Krona-One.txt) |

The Latin subset (U+0000–00FF and common punctuation) covers English and Spanish. The license files are published with the fonts.

Icons are not files: they are inline SVG in `src/ui/icons.ts`, which records their sources and licenses.
