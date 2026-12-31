# ADR: the public landing at `/`

Status: accepted on 2026-12-29 for [#106](https://github.com/rudeayelo/aimharder-mcp/issues/106). It replaces «No public home» in [portal shell, static files, page CSP, language and theme](2026-12-25-portal-shell-assets-csp-and-preferences.md) and adds its scripts to that inventory.

## Context

The landing shares the root domain with the portal ([one hosted environment](2026-12-27-one-hosted-environment-on-the-final-domain.md)). Until now `/` sent everybody without a session to Sign in. The [approved page](../product-experience.md#landing) moves, shows a live 3D Kettle and has much more style and script than a portal page.

## Decision

- **The session decides what `/` is.** Without one, expired or never there, it is the landing (`200`). With one, nothing changes: first setup, the Settings index, the saved password that AimHarder rejected, or Sign in for a person whose access is suspended or who has no saved sign-in. The answer is in `signInFirst` (`hosted/src/portal.ts`), where `/` was redirected before. Signing out still ends at Sign in, and a private page still leads a signed-out reader there and back.
- **The landing builds its own document.** It has its own header and order of footer, so it does not go through `page()`. It uses the shell's logo, Language and Theme controls and response headers, the shared components, and `portal.css`. The rest is `landing.css` and its scripts, which no portal page links.
- **The same CSP as the celebration,** nothing wider: own files, no inline style or script, `connect-src 'self'` for the Kettle's body. What a drawing with a variable number of apps would need inline is an SVG attribute or a class.
- **Complete without a script.** The server writes the finished page: the conversation, two exchanges, the drawing and a `<details>` FAQ. Scripts only add movement, and on a page opened with reduced motion they add none. The hero's conversation waits hidden for its script only where scripts run, and shows by itself after three seconds.
- **What moves can be stopped.** The questions and the drawing repeat, so each has a pause. The hero plays once, but for more than five seconds, so WCAG 2.2.2 asks for a way to stop it too: its button ends it, finished, and does not resume. Reduced motion turned on while the page is open ends it the same way.
- **The live Kettle comes last.** `landing.js` imports `landing-kettle.js` (the Kettle module with three.js) only after the page's `load` event, in an idle moment, with the hero on screen and without reduced motion; it looks at both again before it asks for the Kettle's body. A picture of the same pose holds its place, stays or comes back when WebGL or the body is missing or fails, and then the live Kettle is destroyed; it is replaced only when the live one looks the same. A live Kettle that is already there when reduced motion is turned on stays: the module then applies its own reduced behavior, in which the eyes can still move. On a slow connection it can come after the conversation's first answer, or after all of it; the conversation does not wait.
- **One list of apps,** in `hosted/src/landing.ts`, used by the hero, the drawing and the FAQ. The drawing shows the six target apps ([decision](2026-12-28-ai-apps-register-themselves.md)). «Works with» names only those with a real connection to the hosted service on record, and the FAQ says which are not tested yet.

## Consequences

- A visitor without a session now reads the session store only if the browser sends a session cookie, and the page itself needs no account data. Like every request, it still needs the recovery lease: without it, the visitor gets «Something went wrong» with the way to Sign in.
- The logo of a public page, and Back on the FAQ without a page to return to, lead a signed-out reader to the landing instead of Sign in.
- three.js is published twice, in `celebration.js` and `landing-kettle.js`, because each is one self-contained file. Nobody downloads both on one page.
- The smoke check expects `200` and the way to Sign in at `/`.
- The landing's colors, sizes and text styles are variables of the Figma export like the portal's, so `portal.css` carries them on every page. What `landing.css` writes itself is layout: positions, breakpoints, limits for large text and the geometry shared with `landing-network.ts`.
